import {
  hasAv1Support,
  hasH264Support,
  hasHevcSupport,
  hasMp4Vp9Support,
  hasVp9Support
} from './mp4-video-formats';
import {
  isChrome,
  isEdge,
  isFirefox
} from '../../browser-detection';

function canPlayFmp4Av1(videoTestElement: HTMLVideoElement): boolean {
  const mseCheck = (mimeType: string) =>
    Boolean(videoTestElement.canPlayType?.(mimeType).replace(/no/, ''))
    || (typeof MediaSource !== 'undefined'
      && typeof MediaSource.isTypeSupported === 'function'
      && MediaSource.isTypeSupported(mimeType));

  return (
    mseCheck('video/mp4; codecs="av01.0.04M.08"')
    || mseCheck('video/mp4; codecs="av01.0.08M.08"')
    || mseCheck('video/mp4; codecs="av01.0.15M.10"')
  );
}

export function getSupportedFmp4VideoCodecs(
  videoTestElement: HTMLVideoElement
): string[] {
  const codecs: string[] = [];

  if (hasHevcSupport(videoTestElement)) {
    codecs.push('hevc');
  }

  if (hasH264Support(videoTestElement)) {
    codecs.push('h264');
  }

  if (hasAv1Support(videoTestElement) && canPlayFmp4Av1(videoTestElement)) {
    codecs.push('av1');
  }

  if (
    hasMp4Vp9Support(videoTestElement)
    || ((isChrome() || isEdge() || isFirefox())
      && typeof MediaSource !== 'undefined'
      && hasVp9Support(videoTestElement))
  ) {
    codecs.push('vp9');
  }

  return codecs;
}
