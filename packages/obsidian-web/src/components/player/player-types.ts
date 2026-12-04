import {
  MediaStreamType,
  PlayMethod,
  type ChapterInfo,
  type MediaSourceInfo
} from '@jellyfin/sdk/lib/generated-client';
import { ticksToSeconds } from '@/lib/jellyfin/time';

export type VideoAspectMode = 'fit' | 'fill' | 'zoom';

export type PlayerMenuId = 'tracks' | 'settings' | 'chapters' | null;

export interface BufferedRange {
  start: number;
  end: number;
}

export interface ActionFeedbackState {
  id: number;
  kind: 'play' | 'pause' | 'rewind' | 'forward' | 'volume' | 'mute' | 'aspect' | 'speed' | 'quality';
  label: string;
}

export interface AspectModeOption {
  id: VideoAspectMode;
  label: string;
  shortLabel: string;
  description: string;
}

export const ASPECT_MODE_OPTIONS: AspectModeOption[] = [
  {
    id: 'fit',
    label: 'Fit (Original)',
    shortLabel: 'Fit',
    description: 'Preserves full frame and native aspect ratio'
  },
  {
    id: 'fill',
    label: 'Fill Screen',
    shortLabel: 'Fill',
    description: 'Crops outer edges to fill screen completely'
  },
  {
    id: 'zoom',
    label: 'Cinema Zoom',
    shortLabel: 'Zoom',
    description: 'Removes horizontal matte bars on ultrawide screens'
  }
];

export function getVideoObjectClass(mode: VideoAspectMode): string {
  switch (mode) {
    case 'fill':
      return 'object-cover scale-100';
    case 'zoom':
      return 'object-cover scale-[1.16]';
    case 'fit':
    default:
      return 'object-contain scale-100';
  }
}

export function formatAspectRatioLabel(width?: number, height?: number): string | null {
  if (!width || !height || width <= 0 || height <= 0) {
    return null;
  }

  const ratio = width / height;
  if (ratio >= 2.28 && ratio <= 2.45) return '2.39:1';
  if (ratio >= 1.82 && ratio <= 1.92) return '1.85:1';
  if (ratio >= 1.72 && ratio <= 1.81) return '16:9';
  if (ratio >= 1.56 && ratio <= 1.64) return '16:10';
  if (ratio >= 1.3 && ratio <= 1.38) return '4:3';
  return `${ratio.toFixed(2)}:1`;
}

export function findActiveChapterIndex(
  chapters: ChapterInfo[],
  currentTimeSec: number
): number {
  if (chapters.length === 0) return -1;

  let active = -1;
  for (let i = 0; i < chapters.length; i += 1) {
    const startSec = ticksToSeconds(chapters[i]?.StartPositionTicks);
    if (startSec <= currentTimeSec + 0.5) {
      active = i;
    } else {
      break;
    }
  }
  return active;
}

export function formatPlayMethodLabel(method: PlayMethod): string {
  switch (method) {
    case PlayMethod.DirectPlay:
      return 'Direct Play';
    case PlayMethod.DirectStream:
      return 'Direct Stream (Remux)';
    case PlayMethod.Transcode:
    default:
      return 'Transcode';
  }
}

export function formatStreamSummary(
  mediaSource: MediaSourceInfo | null | undefined,
  videoDimensions: { width: number; height: number } | null
): string | null {
  const videoStream = mediaSource?.MediaStreams?.find((s) => s.Type === MediaStreamType.Video);
  const width = videoDimensions?.width || videoStream?.Width;
  const height = videoDimensions?.height || videoStream?.Height;
  const codec = videoStream?.Codec ? videoStream.Codec.toUpperCase() : null;
  const rawBitrate = mediaSource?.Bitrate ?? videoStream?.BitRate ?? null;
  const bitrateMbps =
    typeof rawBitrate === 'number' && Number.isFinite(rawBitrate) && rawBitrate > 0
      ? `${(rawBitrate / 1_000_000).toFixed(1)} Mbps`
      : null;

  const parts = [width && height ? `${width}×${height}` : null, codec, bitrateMbps].filter(Boolean);
  return parts.length > 0 ? parts.join(' · ') : null;
}
