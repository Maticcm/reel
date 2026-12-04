import { hasH264Support, hasH265Support } from './mp4-video-formats';
import { hasAacSupport, hasEac3Support } from './mp4-audio-formats';
import { getSupportedAudioCodecs } from './audio-formats';
import { isTv } from '../../browser-detection';

function supportsAc3InHls(
  videoTestElement: HTMLVideoElement
): boolean | string {
  if (isTv()) {
    return true;
  }

  if (videoTestElement.canPlayType) {
    return (
      videoTestElement
        .canPlayType('application/x-mpegurl; codecs="avc1.42E01E, ac-3"')
        .replace(/no/, '')
      || videoTestElement
        .canPlayType('application/vnd.apple.mpegURL; codecs="avc1.42E01E, ac-3"')
        .replace(/no/, '')
    );
  }

  return false;
}

export function getHlsVideoCodecs(videoTestElement: HTMLVideoElement): string[] {
  const hlsVideoCodecs: string[] = [];

  if (hasH264Support(videoTestElement)) {
    hlsVideoCodecs.push('h264');
  }

  if (hasH265Support(videoTestElement) || isTv()) {
    hlsVideoCodecs.push('h265', 'hevc');
  }

  return hlsVideoCodecs;
}

export function getHlsAudioCodecs(videoTestElement: HTMLVideoElement): string[] {
  const hlsVideoAudioCodecs: string[] = [];

  if (supportsAc3InHls(videoTestElement)) {
    hlsVideoAudioCodecs.push('ac3');

    if (hasEac3Support(videoTestElement)) {
      hlsVideoAudioCodecs.push('eac3');
    }
  }

  if (hasAacSupport(videoTestElement)) {
    hlsVideoAudioCodecs.push('aac');
  }

  if (getSupportedAudioCodecs('opus')) {
    hlsVideoAudioCodecs.push('opus');
  }

  return hlsVideoAudioCodecs;
}
