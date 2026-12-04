import { getSupportedAudioCodecs } from './audio-formats';
import {
  hasAacSupport,
  hasAc3InHlsSupport,
  hasAc3Support,
  hasEac3Support,
  hasMp3AudioSupport
} from './mp4-audio-formats';
import { isEdge } from '../../browser-detection';

export function getSupportedFmp4AudioCodecs(
  videoTestElement: HTMLVideoElement
): string[] {
  const codecs: string[] = [];

  if (hasAacSupport(videoTestElement)) {
    codecs.push('aac');
  }

  if (hasMp3AudioSupport(videoTestElement)) {
    codecs.push('mp3');
  }

  if (hasAc3Support(videoTestElement) && hasAc3InHlsSupport(videoTestElement)) {
    codecs.push('ac3');

    if (hasEac3Support(videoTestElement)) {
      codecs.push('eac3');
    }
  }

  if (getSupportedAudioCodecs('flac') && !isEdge()) {
    codecs.push('flac');
  }

  if (getSupportedAudioCodecs('alac')) {
    codecs.push('alac');
  }

  if (
    getSupportedAudioCodecs('opus')
    && (Boolean(videoTestElement.canPlayType?.('audio/mp4; codecs="opus"').replace(/no/, ''))
      || (typeof MediaSource !== 'undefined'
        && typeof MediaSource.isTypeSupported === 'function'
        && MediaSource.isTypeSupported('audio/mp4; codecs="opus"')))
  ) {
    codecs.push('opus');
  }

  return codecs;
}
