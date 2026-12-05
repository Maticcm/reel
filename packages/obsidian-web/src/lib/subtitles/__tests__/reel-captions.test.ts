import { describe, expect, it } from 'vitest';
import {
  CAPTION_PRESETS,
  DEFAULT_CAPTION_APPEARANCE,
  applyCaptionPreset,
  formatTimingOffset,
  resolveCaptionVisualStyle,
  sanitizeCaptionAppearance
} from '../caption-config';
import {
  deduplicateActiveCues,
  findActiveCues,
  parseSubtitleText,
  parseTimestampToSeconds
} from '../caption-parser';
import {
  computeCaptionLayoutMetrics,
  computeRenderedVideoRect
} from '../video-bounds';

describe('Reel Captions parser & deduplication', () => {
  it('parses WebVTT and SRT cues with Unicode, formatting, speaker tags, and top alignment', () => {
    const vtt = `\uFEFFWEBVTT

NOTE comment block ignored

1
00:00:01.000 --> 00:00:04.500
<v Maya Lin>Čas je že &amp; we are <i>ready</i> to move.</v>

2
00:00:05.000 --> 00:00:08.000 line:8%
[DISTANT THUNDER]

3
00:00:09.000 --> 00:00:12.000
{\\an8}<b>Chapter II</b> — Ljubljana`;

    const cues = parseSubtitleText(vtt, 'vtt');
    expect(cues).toHaveLength(3);

    expect(cues[0]?.speaker).toBe('Maya Lin');
    expect(cues[0]?.plainText).toBe('Čas je že & we are ready to move.');
    expect(cues[0]?.lines[0]?.some((seg) => seg.italic && seg.text === 'ready')).toBe(true);

    expect(cues[1]?.alignTop).toBe(true);
    expect(cues[1]?.isSoundCue).toBe(true);

    expect(cues[2]?.alignTop).toBe(true);
    expect(cues[2]?.plainText).toBe('Chapter II — Ljubljana');
    expect(cues[2]?.lines[0]?.some((seg) => seg.bold && seg.text === 'Chapter II')).toBe(true);

    const srt = `1
00:01:02,450 --> 00:01:05,500
Na zdravje, prijatelji!

2
00:01:06,000 --> 00:01:09,000
Second line<br/>continues cleanly.`;

    const srtCues = parseSubtitleText(srt, 'srt');
    expect(srtCues).toHaveLength(2);
    expect(srtCues[0]?.startSec).toBeCloseTo(62.45, 3);
    expect(srtCues[0]?.endSec).toBeCloseTo(65.5, 3);
    expect(srtCues[1]?.lines).toHaveLength(2);
  });

  it('deduplicates identical overlapping cues so double subtitles never render twice', () => {
    const duplicatedVtt = `WEBVTT

00:00:01.000 --> 00:00:05.000
We hold this line together.

00:00:01.500 --> 00:00:05.200
We hold   this line together.`;

    const cues = parseSubtitleText(duplicatedVtt);
    const active = findActiveCues(cues, 2.5, 0);
    expect(active).toHaveLength(1);
    expect(active[0]?.plainText).toBe('We hold this line together.');

    // Simultaneous cues in opposite zones (bottom + top) must both stay visible.
    const dualZone = deduplicateActiveCues([
      ...active,
      {
        id: 'top-title',
        startSec: 1,
        endSec: 5,
        lines: [[{ text: 'OSLO — 05:00' }]],
        plainText: 'OSLO — 05:00',
        alignTop: true,
        isSoundCue: false
      }
    ]);
    expect(dualZone).toHaveLength(2);
  });

  it('applies user timing offset accurately (+delays subtitles, -advances them)', () => {
    const cues = parseSubtitleText(`WEBVTT\n\n00:00:10.000 --> 00:00:12.000\nSync check.`);
    expect(findActiveCues(cues, 10.5, 0)).toHaveLength(1);
    // Delay by +1.0s => 10.0..12.0 cue plays during 11.0..13.0
    expect(findActiveCues(cues, 10.5, 1.0)).toHaveLength(0);
    expect(findActiveCues(cues, 11.5, 1.0)).toHaveLength(1);
    // Advance by -1.0s => cue plays during 9.0..11.0
    expect(findActiveCues(cues, 9.5, -1.0)).toHaveLength(1);
    expect(parseTimestampToSeconds('01:02:03,045')).toBeCloseTo(3723.045, 3);
  });
});

describe('Reel Captions config, typography, and video bounds', () => {
  it('computes safe letterboxed and pillarboxed bounds without overflowing the frame', () => {
    // 2.39:1 scope film inside a 16:9 1440x900 desktop viewport
    const scopeRect = computeRenderedVideoRect({
      containerWidth: 1440,
      containerHeight: 900,
      videoWidth: 1920,
      videoHeight: 800,
      aspectMode: 'fit'
    });
    expect(scopeRect.leftInset).toBe(0);
    expect(scopeRect.topInset).toBeCloseTo(150, 0);
    expect(scopeRect.bottomInset).toBeCloseTo(150, 0);

    const layout = computeCaptionLayoutMetrics({
      videoRect: scopeRect,
      containerHeight: 900,
      scale: 1,
      position: 'bottom',
      isFullscreen: false,
      isHudVisible: true,
      hudBottomClearancePx: 114
    });
    expect(layout.bottomOffsetPx).toBeGreaterThanOrEqual(scopeRect.bottomInset + 16);
    expect(layout.fontSizePx).toBeGreaterThanOrEqual(18);
    expect(layout.maxWidthPx).toBeLessThanOrEqual(1440);

    // 4:3 pillarboxed content in 1920x1080 TV viewport
    const pillarRect = computeRenderedVideoRect({
      containerWidth: 1920,
      containerHeight: 1080,
      videoWidth: 1440,
      videoHeight: 1080,
      aspectMode: 'fit'
    });
    expect(pillarRect.leftInset).toBe(240);
    expect(pillarRect.width).toBe(1440);
  });

  it('adapts presets and contrast styling cleanly across bright scenes and OS accessibility modes', () => {
    const signature = resolveCaptionVisualStyle(DEFAULT_CAPTION_APPEARANCE);
    expect(signature.colorHex).toBe('#F5F6F7');
    expect(signature.hasPlate).toBe(true);
    expect(signature.backgroundColor).toContain('0.42');

    const cinema = applyCaptionPreset(
      { ...DEFAULT_CAPTION_APPEARANCE, timingOffsetSec: 0.7 },
      'classic-cinema'
    );
    expect(cinema.preset).toBe('classic-cinema');
    expect(cinema.backgroundOpacity).toBe(0);
    expect(cinema.timingOffsetSec).toBe(0.7);
    expect(CAPTION_PRESETS['classic-cinema'].appearance.textColor).toBe('warm-cream');

    const forcedContrast = resolveCaptionVisualStyle(
      applyCaptionPreset(DEFAULT_CAPTION_APPEARANCE, 'minimal'),
      { prefersHighContrast: true, reduceTransparency: true }
    );
    expect(forcedContrast.colorHex).toBe('#FFFFFF');
    expect(forcedContrast.fontWeight).toBeGreaterThanOrEqual(600);

    const clamped = sanitizeCaptionAppearance({
      scale: 9,
      timingOffsetSec: -50,
      backgroundOpacity: 2,
      fontWeight: 999
    });
    expect(clamped.scale).toBe(1.65);
    expect(clamped.timingOffsetSec).toBe(-10);
    expect(clamped.backgroundOpacity).toBe(1);
    expect(formatTimingOffset(0.5)).toBe('+0.5s');
    expect(formatTimingOffset(0)).toBe('0.0s');
  });

  it('handles >3-digit subsecond fractions, rejects invalid clock bounds, and finds long overlapping cues via prefixMaxEnd (BH-22)', () => {
    expect(parseTimestampToSeconds('00:01:02.5000')).toBeCloseTo(62.5, 3);
    expect(parseTimestampToSeconds('00:01:60.000')).toBeNull();
    expect(parseTimestampToSeconds('01:65:00.000')).toBeNull();

    const cues = [
      {
        id: 'banner',
        startSec: 0,
        endSec: 300,
        lines: [[{ text: 'ACT I SIGN' }]],
        plainText: 'ACT I SIGN',
        alignTop: true,
        isSoundCue: false
      },
      ...Array.from({ length: 40 }, (_, i) => ({
        id: `d-${i}`,
        startSec: 10 + i * 5,
        endSec: 12 + i * 5,
        lines: [[{ text: `Line ${i}` }]],
        plainText: `Line ${i}`,
        alignTop: false,
        isSoundCue: false
      }))
    ];

    // At 206s: both the long-spanning banner and d-39 (205..207s) are active; at 208s only banner remains
    expect(findActiveCues(cues, 206).map((c) => c.id)).toEqual(['banner', 'd-39']);
    expect(findActiveCues(cues, 208).map((c) => c.id)).toEqual(['banner']);

    // Silent gap after all cues returns empty cleanly
    expect(findActiveCues(cues, 350)).toEqual([]);
  });

  it('BH-69: preserves literal angle brackets in dialogue and parses VTT cue IDs starting with NOTE/STYLE', () => {
    const vtt = `WEBVTT

NOTE standalone comment block ignored

STYLE
::cue { color: white; }

NOTE-1
00:00:01.000 --> 00:00:04.000
<v Maya>If x < 5 and y > 2, pick <i>A</i>.</v>

STYLE_2
00:00:05.000 --> 00:00:08.000
<00:00:05.200><c.yellow><font color="#fff">&lt;3 you &gt; all and x < 10 > 1</font></c>`;

    const cues = parseSubtitleText(vtt, 'vtt');
    expect(cues).toHaveLength(2);

    expect(cues[0]?.id).toBe('3:NOTE-1');
    expect(cues[0]?.speaker).toBe('Maya');
    expect(cues[0]?.plainText).toBe('If x < 5 and y > 2, pick A.');
    expect(cues[0]?.lines[0]?.some((seg) => seg.italic && seg.text === 'A')).toBe(true);

    expect(cues[1]?.id).toBe('4:STYLE_2');
    expect(cues[1]?.plainText).toBe('<3 you > all and x < 10 > 1');
  });
});
