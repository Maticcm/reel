import {
  isApple,
  isTizen,
  isTizen55,
  isTv,
  isWebOS5
} from '../../browser-detection';

function canPlayOrMse(videoTestElement: HTMLVideoElement, mimeType: string): boolean {
  if (videoTestElement.canPlayType?.(mimeType).replace(/no/, '')) {
    return true;
  }

  return (
    typeof MediaSource !== 'undefined'
    && typeof MediaSource.isTypeSupported === 'function'
    && MediaSource.isTypeSupported(mimeType)
  );
}

export function hasH264Support(videoTestElement: HTMLVideoElement): boolean {
  return !!videoTestElement
    .canPlayType('video/mp4; codecs="avc1.42E01E, mp4a.40.2"')
    .replace(/no/, '');
}

export function hasH265Support(videoTestElement: HTMLVideoElement): boolean {
  if (isTv()) {
    return true;
  }

  return [
    'video/mp4; codecs="hvc1.1.L120"',
    'video/mp4; codecs="hev1.1.L120"',
    'video/mp4; codecs="hvc1.1.0.L120"',
    'video/mp4; codecs="hev1.1.0.L120"',
    'video/mp4; codecs="hvc1.1.6.L120.90"',
    'video/mp4; codecs="hev1.1.6.L120.90"',
    'video/mp4; codecs="hvc1.2.4.L150.B0"',
    'video/mp4; codecs="hvc1.2.4.L153.B0"'
  ].some((mimeType) => canPlayOrMse(videoTestElement, mimeType));
}

export function hasHevcSupport(videoTestElement: HTMLVideoElement): boolean {
  return hasH265Support(videoTestElement);
}

export function hasAv1Support(videoTestElement: HTMLVideoElement): boolean {
  if (
    (isTizen() && isTizen55())
    || (isWebOS5() && typeof outerHeight !== 'undefined' && outerHeight >= 2160)
  ) {
    return true;
  }

  return [
    'video/mp4; codecs="av01.0.04M.08"',
    'video/mp4; codecs="av01.0.08M.08"',
    'video/mp4; codecs="av01.0.15M.10"',
    'video/webm; codecs="av01.0.04M.08"',
    'video/webm; codecs="av01.0.15M.10"'
  ].some((mimeType) => canPlayOrMse(videoTestElement, mimeType));
}

function hasVc1Support(videoTestElement: HTMLVideoElement): boolean {
  return !!(
    isTv()
    || videoTestElement.canPlayType('video/mp4; codecs="vc-1"').replace(/no/, '')
  );
}

export function hasVp8Support(videoTestElement: HTMLVideoElement): boolean {
  return !!videoTestElement
    .canPlayType('video/webm; codecs="vp8"')
    .replace(/no/, '');
}

export function hasVp9Support(videoTestElement: HTMLVideoElement): boolean {
  return !!videoTestElement
    .canPlayType('video/webm; codecs="vp9"')
    .replace(/no/, '');
}

export function hasMp4Vp9Support(videoTestElement: HTMLVideoElement): boolean {
  return (
    canPlayOrMse(videoTestElement, 'video/mp4; codecs="vp09.00.10.08"')
    || canPlayOrMse(videoTestElement, 'video/mp4; codecs="vp09.02.10.10"')
  );
}

export function getSupportedMP4VideoCodecs(
  videoTestElement: HTMLVideoElement
): string[] {
  const codecs: string[] = [];

  if (hasH264Support(videoTestElement)) {
    codecs.push('h264');
  }

  if (hasHevcSupport(videoTestElement) && !isApple()) {
    codecs.push('hevc');
  }

  if (isTv()) {
    codecs.push('mpeg2video');
  }

  if (hasVc1Support(videoTestElement)) {
    codecs.push('vc1');
  }

  if (isTizen()) {
    codecs.push('msmpeg4v2');
  }

  if (hasVp8Support(videoTestElement)) {
    codecs.push('vp8');
  }

  if (hasVp9Support(videoTestElement)) {
    codecs.push('vp9');
  }

  if (hasAv1Support(videoTestElement)) {
    codecs.push('av1');
  }

  return codecs;
}
