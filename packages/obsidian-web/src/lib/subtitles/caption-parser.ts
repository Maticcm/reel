export interface CueLineSegment {
  text: string;
  italic?: boolean;
  bold?: boolean;
  underline?: boolean;
}

export interface ParsedSubtitleCue {
  id: string;
  startSec: number;
  endSec: number;
  speaker?: string;
  lines: CueLineSegment[][];
  plainText: string;
  alignTop: boolean;
  isSoundCue: boolean;
}

const NAMED_ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: '\u00A0',
  ndash: '\u2013',
  mdash: '\u2014',
  hellip: '\u2026',
  lrm: '',
  rlm: ''
};

export function decodeHtmlEntities(input: string): string {
  if (!input.includes('&')) return input;
  return input.replace(/&(#x?[0-9a-fA-F]+|[a-zA-Z]+);/g, (full, entity: string) => {
    const lower = entity.toLowerCase();
    if (lower in NAMED_ENTITIES) {
      return NAMED_ENTITIES[lower] ?? full;
    }
    if (lower.startsWith('#x')) {
      const code = Number.parseInt(lower.slice(2), 16);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : full;
    }
    if (lower.startsWith('#')) {
      const code = Number.parseInt(lower.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : full;
    }
    return full;
  });
}

/**
 * Parse WebVTT (`HH:MM:SS.mmm` or `MM:SS.mmm`) and SRT (`HH:MM:SS,mmm`) timestamps into seconds.
 */
export function parseTimestampToSeconds(raw: string): number | null {
  const cleaned = raw.trim().replace(',', '.');
  const match = cleaned.match(/^(?:(\d+):)?(\d{1,2}):(\d{2})(?:\.(\d+))?$/);
  if (!match) return null;

  const hours = match[1] ? Number.parseInt(match[1], 10) : 0;
  const minutes = Number.parseInt(match[2] ?? '0', 10);
  const seconds = Number.parseInt(match[3] ?? '0', 10);
  const fractionRaw = match[4] ?? '0';
  const millis = Number.parseInt(fractionRaw.padEnd(3, '0').slice(0, 3), 10);

  if (
    !Number.isFinite(hours) ||
    !Number.isFinite(minutes) ||
    !Number.isFinite(seconds) ||
    !Number.isFinite(millis) ||
    seconds >= 60 ||
    (Boolean(match[1]) && minutes >= 60)
  ) {
    return null;
  }

  return hours * 3600 + minutes * 60 + seconds + millis / 1000;
}

interface ActiveFormatting {
  italic: boolean;
  bold: boolean;
  underline: boolean;
}

const CAPTION_TAG_SPLIT_PATTERN =
  /(<\/?(?:i|b|u|v|c|lang|ruby|rt|font)(?:\.[^>\s]*|\s[^>]*)?>|<\d{1,2}:\d{2}(?::\d{2})?(?:[.,]\d+)?>)/gi;
const CAPTION_TAG_EXACT_PATTERN =
  /^(?:<\/?(?:i|b|u|v|c|lang|ruby|rt|font)(?:\.[^>\s]*|\s[^>]*)?>|<\d{1,2}:\d{2}(?::\d{2})?(?:[.,]\d+)?>)$/i;

function parseLineTokens(
  line: string,
  state: ActiveFormatting
): { segments: CueLineSegment[]; speaker?: string } {
  const segments: CueLineSegment[] = [];
  let detectedSpeaker: string | undefined;

  // Match inline VTT/SRT styling tags (`<i>`, `<b>`, `<u>`, `<v Name>`, `<c.*>`, `<font ...>`)
  // and WebVTT timestamp tags `<00:01:02.000>` while preserving literal `<` / `>` comparisons.
  const parts = line.split(CAPTION_TAG_SPLIT_PATTERN);

  for (const part of parts) {
    if (!part) continue;

    if (CAPTION_TAG_EXACT_PATTERN.test(part)) {
      const inner = part.slice(1, -1).trim();
      const lower = inner.toLowerCase();

      if (lower === 'i' || lower.startsWith('i ')) {
        state.italic = true;
      } else if (lower === '/i') {
        state.italic = false;
      } else if (lower === 'b' || lower.startsWith('b ')) {
        state.bold = true;
      } else if (lower === '/b') {
        state.bold = false;
      } else if (lower === 'u' || lower.startsWith('u ')) {
        state.underline = true;
      } else if (lower === '/u') {
        state.underline = false;
      } else if (lower.startsWith('v ') || lower.startsWith('v.')) {
        const speakerMatch = inner.match(/^v(?:\.[^ ]+)?\s+(.+)$/i);
        const speakerCandidate = speakerMatch?.[1]?.trim();
        if (speakerCandidate && speakerCandidate.length <= 42) {
          detectedSpeaker = decodeHtmlEntities(speakerCandidate);
        }
      }
      // Closing tags (`</v>`, `</c>`, `</font>`) and `<00:00:00.000>` leave no literal markup.
      continue;
    }

    const decoded = decodeHtmlEntities(part);
    if (!decoded) continue;

    const prev = segments[segments.length - 1];
    if (
      prev &&
      Boolean(prev.italic) === state.italic &&
      Boolean(prev.bold) === state.bold &&
      Boolean(prev.underline) === state.underline
    ) {
      prev.text += decoded;
    } else {
      segments.push({
        text: decoded,
        ...(state.italic ? { italic: true } : {}),
        ...(state.bold ? { bold: true } : {}),
        ...(state.underline ? { underline: true } : {})
      });
    }
  }

  return { segments, speaker: detectedSpeaker };
}

function detectCueMetadata(
  rawBody: string,
  cueSettings: string
): {
  lines: CueLineSegment[][];
  speaker?: string;
  alignTop: boolean;
  isSoundCue: boolean;
  plainText: string;
} {
  const hasTopAssTag = /\{\\an[789]\}/.test(rawBody);
  const lineSettingMatch = cueSettings.match(/(?:^|\s)line:(-?\d+(?:\.\d+)?%?)/i);
  let hasTopVttSetting = false;
  if (lineSettingMatch?.[1]) {
    const rawVal = lineSettingMatch[1];
    const numVal = Number.parseFloat(rawVal);
    if (rawVal.endsWith('%')) {
      hasTopVttSetting = Number.isFinite(numVal) && numVal >= 0 && numVal <= 28;
    } else {
      hasTopVttSetting = Number.isFinite(numVal) && numVal >= 0 && numVal <= 3;
    }
  }

  // Strip ASS override blocks like `{\an8}`, `{\i1}`, etc. while converting HTML `<br>` breaks.
  const normalized = rawBody
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/\{\\i1\}/gi, '<i>')
    .replace(/\{\\i0\}/gi, '</i>')
    .replace(/\{\\b1\}/gi, '<b>')
    .replace(/\{\\b0\}/gi, '</b>')
    .replace(/\{\\[^}]*\}/g, '');

  const rawLines = normalized.split('\n');
  const formattingState: ActiveFormatting = {
    italic: false,
    bold: false,
    underline: false
  };

  const lines: CueLineSegment[][] = [];
  const speakers = new Set<string>();

  for (const rawLine of rawLines) {
    const { segments, speaker } = parseLineTokens(rawLine, formattingState);
    if (speaker) speakers.add(speaker);

    const lineText = segments
      .map((s) => s.text)
      .join('')
      .trim();
    if (lineText.length > 0) {
      lines.push(segments);
    }
  }

  // Fallback speaker extraction if no `<v Name>` tag was present and a clean `Name: dialogue`
  // or `NAME: dialogue` prefix appears (excluding timestamps like `10:30` or URLs).
  let resolvedSpeaker = speakers.size === 1 ? Array.from(speakers)[0] : undefined;
  if (!resolvedSpeaker && lines.length > 0 && speakers.size === 0) {
    const firstPlain = lines[0]!.map((s) => s.text).join('');
    const colonMatch = firstPlain.match(/^([A-ZČŠŽĐĆ][A-Za-zÀ-ÖØ-öø-ÿČčŠšŽžĐđĆć' .-]{1,22}):\s+(.+)$/);
    if (colonMatch?.[1] && colonMatch?.[2]) {
      const candidate = colonMatch[1].trim();
      if (!/^\d+$/.test(candidate)) {
        resolvedSpeaker = candidate;
      }
    }
  }

  const plainText = lines
    .map((segs) => segs.map((s) => s.text).join('').trim())
    .filter(Boolean)
    .join('\n');

  const trimmedSingle = plainText.replace(/\s+/g, ' ').trim();
  const isSoundCue =
    trimmedSingle.length > 0 &&
    (/^\[[^\]]+\]$/.test(trimmedSingle) ||
      /^\([^)]+\)$/.test(trimmedSingle) ||
      /^♪.*♪$/.test(trimmedSingle));

  return {
    lines,
    speaker: resolvedSpeaker,
    alignTop: hasTopAssTag || hasTopVttSetting,
    isSoundCue,
    plainText
  };
}

/**
 * Parse WebVTT or SRT subtitle text into sorted structured cues.
 */
export function parseSubtitleText(
  rawText: string,
  formatHint?: 'vtt' | 'srt'
): ParsedSubtitleCue[] {
  if (!rawText) return [];

  const text = rawText
    .replace(/^\uFEFF/, '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n');

  const blocks = text.split(/\n{2,}/);
  const cues: ParsedSubtitleCue[] = [];
  const isLikelyVtt = formatHint === 'vtt' || /^WEBVTT(?:\s|$)/m.test(text);

  for (let blockIdx = 0; blockIdx < blocks.length; blockIdx += 1) {
    const rawBlock = blocks[blockIdx]?.trim();
    if (!rawBlock) continue;

    if (
      isLikelyVtt &&
      /^(?:WEBVTT|NOTE|STYLE|REGION)(?:\s|$)/.test(rawBlock)
    ) {
      continue;
    }

    const blockLines = rawBlock.split('\n');
    const timingLineIdx = blockLines.findIndex((line) => line.includes('-->'));
    if (timingLineIdx === -1) continue;

    const timingLine = blockLines[timingLineIdx] ?? '';
    const arrowIndex = timingLine.indexOf('-->');
    const startRaw = timingLine.slice(0, arrowIndex).trim();
    const restAfterArrow = timingLine.slice(arrowIndex + 3).trim();
    const endTokenMatch = restAfterArrow.match(/^([^\s]+)(?:\s+(.*))?$/);
    if (!endTokenMatch?.[1]) continue;

    const startSec = parseTimestampToSeconds(startRaw);
    const endSec = parseTimestampToSeconds(endTokenMatch[1]);
    if (startSec === null || endSec === null || endSec <= startSec) continue;

    const cueSettings = endTokenMatch[2] ?? '';
    const payload = blockLines.slice(timingLineIdx + 1).join('\n').trim();
    if (!payload) continue;

    const cueMeta = detectCueMetadata(payload, cueSettings);
    if (!cueMeta.plainText) continue;

    const rawCueId = timingLineIdx > 0 ? blockLines.slice(0, timingLineIdx).join(' ').trim() : '';
    const id = rawCueId ? `${blockIdx}:${rawCueId}` : `cue-${blockIdx}`;

    cues.push({
      id,
      startSec,
      endSec,
      speaker: cueMeta.speaker,
      lines: cueMeta.lines,
      plainText: cueMeta.plainText,
      alignTop: cueMeta.alignTop,
      isSoundCue: cueMeta.isSoundCue
    });
  }

  cues.sort((a, b) => a.startSec - b.startSec || a.endSec - b.endSec);
  return cues;
}

/**
 * Remove duplicate/redundant active cues (same normalized text & placement zone),
 * which fixes subtitles that appear twice due to duplicated cue entries or overlapping tracks.
 */
export function deduplicateActiveCues(
  cues: readonly ParsedSubtitleCue[]
): ParsedSubtitleCue[] {
  if (cues.length <= 1) return cues.slice();

  const deduped: ParsedSubtitleCue[] = [];
  const seenKeys = new Set<string>();

  for (const cue of cues) {
    const normalized = cue.plainText.replace(/\s+/g, ' ').trim();
    if (!normalized) continue;
    const key = `${cue.alignTop ? 'T' : 'B'}:${normalized}`;
    if (seenKeys.has(key)) continue;
    seenKeys.add(key);
    deduped.push(cue);
  }

  return deduped;
}

const prefixMaxEndCache = new WeakMap<readonly ParsedSubtitleCue[], Float64Array>();

function getPrefixMaxEnd(cues: readonly ParsedSubtitleCue[]): Float64Array {
  const cached = prefixMaxEndCache.get(cues);
  if (cached && cached.length === cues.length) {
    return cached;
  }
  const maxEnds = new Float64Array(cues.length);
  let runningMax = -Infinity;
  for (let i = 0; i < cues.length; i += 1) {
    runningMax = Math.max(runningMax, cues[i]!.endSec);
    maxEnds[i] = runningMax;
  }
  prefixMaxEndCache.set(cues, maxEnds);
  return maxEnds;
}

/**
 * Find active cues at `mediaTimeSec`, accounting for user sync offset (`+offset` = delayed subtitles).
 */
export function findActiveCues(
  cues: readonly ParsedSubtitleCue[],
  mediaTimeSec: number,
  offsetSec = 0
): ParsedSubtitleCue[] {
  if (cues.length === 0 || !Number.isFinite(mediaTimeSec)) return [];

  const targetSec = mediaTimeSec - offsetSec;
  if (targetSec < 0) return [];

  // Binary search for the rightmost cue with startSec <= targetSec
  let lo = 0;
  let hi = cues.length - 1;
  let lastStartIdx = -1;

  while (lo <= hi) {
    const mid = (lo + hi) >>> 1;
    if (cues[mid]!.startSec <= targetSec + 0.002) {
      lastStartIdx = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }

  if (lastStartIdx === -1) return [];

  const prefixMaxEnd = getPrefixMaxEnd(cues);
  const active: ParsedSubtitleCue[] = [];
  for (let i = lastStartIdx; i >= 0; i -= 1) {
    if ((prefixMaxEnd[i] ?? -Infinity) <= targetSec) {
      break;
    }
    const cue = cues[i]!;
    if (cue.endSec > targetSec) {
      active.unshift(cue);
    }
  }

  return deduplicateActiveCues(active);
}
