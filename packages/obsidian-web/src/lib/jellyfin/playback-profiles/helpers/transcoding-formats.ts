import {
  isEdge,
  isTizen,
  isTv,
  supportsMediaSource
} from '../../browser-detection';

export function canPlayNativeHls(videoTestElement: HTMLVideoElement): boolean {
  if (isTizen()) {
    return true;
  }

  return !!(
    videoTestElement.canPlayType('application/x-mpegURL').replace(/no/, '')
    || videoTestElement
      .canPlayType('application/vnd.apple.mpegURL')
      .replace(/no/, '')
  );
}

export function canPlayHlsWithMSE(): boolean {
  return supportsMediaSource();
}

export function hasMkvSupport(videoTestElement: HTMLVideoElement): boolean {
  if (isTv()) {
    return true;
  }

  if (
    videoTestElement.canPlayType('video/x-matroska').replace(/no/, '')
    || videoTestElement.canPlayType('video/mkv').replace(/no/, '')
  ) {
    return true;
  }

  return isEdge();
}
