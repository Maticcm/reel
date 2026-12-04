import type { VideoAspectMode } from '@/components/player/player-types';
import type { SubtitlePosition } from './caption-config';

export interface RenderedVideoRect {
  left: number;
  top: number;
  width: number;
  height: number;
  bottomInset: number;
  rightInset: number;
  topInset: number;
  leftInset: number;
}

export interface VideoBoundsInput {
  containerWidth: number;
  containerHeight: number;
  videoWidth: number;
  videoHeight: number;
  aspectMode: VideoAspectMode;
}

/**
 * Compute the visible rectangular bounds of the `<video>` picture inside the player stage,
 * accounting for `fit` letterboxing/pillarboxing, `fill`, and `zoom` (`object-cover`).
 */
export function computeRenderedVideoRect({
  containerWidth,
  containerHeight,
  videoWidth,
  videoHeight,
  aspectMode
}: VideoBoundsInput): RenderedVideoRect {
  const safeW = Math.max(containerWidth, 0);
  const safeH = Math.max(containerHeight, 0);

  if (safeW === 0 || safeH === 0) {
    return {
      left: 0,
      top: 0,
      width: 0,
      height: 0,
      bottomInset: 0,
      rightInset: 0,
      topInset: 0,
      leftInset: 0
    };
  }

  if (aspectMode === 'fill' || aspectMode === 'zoom' || videoWidth <= 0 || videoHeight <= 0) {
    return {
      left: 0,
      top: 0,
      width: safeW,
      height: safeH,
      bottomInset: 0,
      rightInset: 0,
      topInset: 0,
      leftInset: 0
    };
  }

  const containerAspect = safeW / safeH;
  const videoAspect = videoWidth / videoHeight;

  let width = safeW;
  let height = safeH;
  let left = 0;
  let top = 0;

  if (videoAspect > containerAspect) {
    // Letterboxed (black bars above and below)
    width = safeW;
    height = safeW / videoAspect;
    top = (safeH - height) / 2;
  } else {
    // Pillarboxed (black bars left and right)
    height = safeH;
    width = safeH * videoAspect;
    left = (safeW - width) / 2;
  }

  return {
    left,
    top,
    width,
    height,
    leftInset: left,
    topInset: top,
    rightInset: Math.max(0, safeW - (left + width)),
    bottomInset: Math.max(0, safeH - (top + height))
  };
}

export interface CaptionLayoutMetrics {
  fontSizePx: number;
  maxWidthPx: number;
  horizontalPaddingPx: number;
  verticalPaddingPx: number;
  borderRadiusPx: number;
  bottomOffsetPx: number;
  topOffsetPx: number;
  horizontalMarginPx: number;
}

export interface ComputeCaptionLayoutInput {
  videoRect: RenderedVideoRect;
  containerHeight: number;
  scale: number;
  position: SubtitlePosition;
  isFullscreen: boolean;
  isHudVisible: boolean;
  hudBottomClearancePx?: number;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/**
 * Derive responsive subtitle typography and safe-area positioning from actual rendered video dimensions.
 */
export function computeCaptionLayoutMetrics({
  videoRect,
  containerHeight,
  scale,
  position,
  isFullscreen,
  isHudVisible,
  hudBottomClearancePx = 164
}: ComputeCaptionLayoutInput): CaptionLayoutMetrics {
  const effectiveHeight = videoRect.height > 0 ? videoRect.height : Math.max(containerHeight, 240);
  const effectiveWidth = videoRect.width > 0 ? videoRect.width : 426;

  // Base cinema size targets ~25px at 720p video height, ~32px at 1080p, ~15px on mobile portrait/landscape
  const heightDriven = effectiveHeight * 0.0365;
  const widthCeiling = effectiveWidth * 0.052;
  const rawBasePx = Math.min(heightDriven, widthCeiling) * (isFullscreen ? 1.04 : 1);
  const fontSizePx = Math.round(clamp(rawBasePx * scale, 13.5, 52) * 10) / 10;

  const horizontalMarginPx = Math.round(clamp(effectiveWidth * 0.045, 16, 56));
  const maxWidthByVideo = Math.max(180, effectiveWidth - horizontalMarginPx * 2);
  const optimalMeasurePx = fontSizePx * 33;
  const maxWidthPx = Math.round(Math.min(maxWidthByVideo, optimalMeasurePx));

  const horizontalPaddingPx = Math.round(clamp(fontSizePx * 0.56, 10, 26));
  const verticalPaddingPx = Math.round(clamp(fontSizePx * 0.28, 5, 14));
  const borderRadiusPx = Math.round(clamp(fontSizePx * 0.4, 8, 16));

  // Keep subtitles comfortably anchored inside the visible video area
  const baseVideoBottomGap = clamp(
    effectiveHeight * (position === 'lower-third' ? 0.14 : 0.058),
    16,
    position === 'lower-third' ? 128 : 56
  );

  // Respect playback controls when HUD is visible by keeping container bottom >= hudBottomClearancePx
  const baseContainerBottom = videoRect.bottomInset + baseVideoBottomGap;
  const bottomOffsetPx = Math.round(
    isHudVisible ? Math.max(baseContainerBottom, hudBottomClearancePx) : baseContainerBottom
  );

  const baseVideoTopGap = clamp(effectiveHeight * 0.06, 18, 54);
  const topOffsetPx = Math.round(
    videoRect.topInset +
      (isHudVisible ? Math.max(baseVideoTopGap, 92) : baseVideoTopGap)
  );

  return {
    fontSizePx,
    maxWidthPx,
    horizontalPaddingPx,
    verticalPaddingPx,
    borderRadiusPx,
    bottomOffsetPx,
    topOffsetPx,
    horizontalMarginPx
  };
}
