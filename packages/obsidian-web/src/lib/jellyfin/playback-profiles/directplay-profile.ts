import {
  type DirectPlayProfile,
  DlnaProfileType
} from '@jellyfin/sdk/lib/generated-client';
import { getSupportedMP4VideoCodecs } from './helpers/mp4-video-formats';
import { getSupportedMP4AudioCodecs } from './helpers/mp4-audio-formats';
import { hasMkvSupport } from './helpers/transcoding-formats';
import { getSupportedWebMAudioCodecs } from './helpers/webm-audio-formats';
import { getSupportedWebMVideoCodecs } from './helpers/webm-video-formats';
import { getSupportedAudioCodecs } from './helpers/audio-formats';

export function getDirectPlayProfiles(
  videoTestElement: HTMLVideoElement
): DirectPlayProfile[] {
  const directPlayProfiles: DirectPlayProfile[] = [];

  const webmVideoCodecs = getSupportedWebMVideoCodecs(videoTestElement);
  const webmAudioCodecs = getSupportedWebMAudioCodecs(videoTestElement);

  const mp4VideoCodecs = getSupportedMP4VideoCodecs(videoTestElement);
  const mp4AudioCodecs = getSupportedMP4AudioCodecs(videoTestElement);

  if (webmVideoCodecs.length) {
    directPlayProfiles.push({
      Container: 'webm',
      Type: DlnaProfileType.Video,
      VideoCodec: webmVideoCodecs.join(','),
      AudioCodec: webmAudioCodecs.join(',')
    });
  }

  if (mp4VideoCodecs.length) {
    directPlayProfiles.push({
      Container: 'mp4,m4v',
      Type: DlnaProfileType.Video,
      VideoCodec: mp4VideoCodecs.join(','),
      AudioCodec: mp4AudioCodecs.join(',')
    });
  }

  if (hasMkvSupport(videoTestElement) && mp4VideoCodecs.length) {
    directPlayProfiles.push({
      Container: 'mkv',
      Type: DlnaProfileType.Video,
      VideoCodec: mp4VideoCodecs.join(','),
      AudioCodec: mp4AudioCodecs.join(',')
    });
  }

  const supportedAudio = [
    'opus',
    'mp3',
    'mp2',
    'aac',
    'flac',
    'alac',
    'webma',
    'wma',
    'wav',
    'ogg',
    'oga'
  ];

  for (const audioFormat of supportedAudio.filter((format) =>
    getSupportedAudioCodecs(format)
  )) {
    directPlayProfiles.push({
      Container: audioFormat,
      Type: DlnaProfileType.Audio
    });

    if (audioFormat === 'opus' || audioFormat === 'webma') {
      directPlayProfiles.push({
        Container: 'webm',
        Type: DlnaProfileType.Audio,
        AudioCodec: audioFormat
      });
    }

    if (audioFormat === 'aac' || audioFormat === 'alac') {
      directPlayProfiles.push(
        {
          Container: 'm4a',
          AudioCodec: audioFormat,
          Type: DlnaProfileType.Audio
        },
        {
          Container: 'm4b',
          AudioCodec: audioFormat,
          Type: DlnaProfileType.Audio
        }
      );
    }
  }

  return directPlayProfiles;
}
