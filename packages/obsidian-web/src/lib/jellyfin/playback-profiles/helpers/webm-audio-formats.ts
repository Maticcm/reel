import { isWebOS } from '../../browser-detection';

export function getSupportedWebMAudioCodecs(
  videoTestElement: HTMLVideoElement
): string[] {
  const codecs = ['vorbis'];

  if (
    !isWebOS()
    && videoTestElement.canPlayType('audio/ogg; codecs="opus"').replace(/no/, '')
  ) {
    codecs.push('opus');
  }

  return codecs;
}
