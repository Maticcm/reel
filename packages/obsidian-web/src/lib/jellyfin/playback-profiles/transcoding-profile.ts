import {
  DlnaProfileType,
  EncodingContext,
  type TranscodingProfile
} from '@jellyfin/sdk/lib/generated-client';
import { getSupportedAudioCodecs } from './helpers/audio-formats';
import { getSupportedFmp4AudioCodecs } from './helpers/fmp4-audio-formats';
import { getSupportedFmp4VideoCodecs } from './helpers/fmp4-video-formats';
import { getSupportedMP4AudioCodecs } from './helpers/mp4-audio-formats';
import {
  getSupportedMP4VideoCodecs,
  hasVp8Support
} from './helpers/mp4-video-formats';
import {
  canPlayNativeHls,
  canPlayHlsWithMSE,
  hasMkvSupport
} from './helpers/transcoding-formats';
import { getSupportedTsAudioCodecs } from './helpers/ts-audio-formats';
import { getSupportedTsVideoCodecs } from './helpers/ts-video-formats';
import {
  isTv,
  isApple,
  isEdge,
  isChromiumBased,
  isAndroid,
  isTizen
} from '../browser-detection';

export function getTranscodingProfiles(
  videoTestElement: HTMLVideoElement
): TranscodingProfile[] {
  const transcodingProfiles: TranscodingProfile[] = [];
  const physicalAudioChannels = isTv() ? 6 : 2;

  const hlsBreakOnNonKeyFrames = !!(
    isApple()
    || (isEdge() && !isChromiumBased())
    || !canPlayNativeHls(videoTestElement)
  );

  const mp4AudioCodecs = getSupportedMP4AudioCodecs(videoTestElement);
  const mp4VideoCodecs = getSupportedMP4VideoCodecs(videoTestElement);
  const canPlayHls = canPlayNativeHls(videoTestElement) || canPlayHlsWithMSE();

  if (canPlayHls) {
    transcodingProfiles.push({
      Container:
        !canPlayNativeHls(videoTestElement)
        || (isEdge() && !isChromiumBased())
        || isAndroid()
          ? 'ts'
          : 'aac',
      Type: DlnaProfileType.Audio,
      AudioCodec: 'aac',
      Context: EncodingContext.Streaming,
      Protocol: 'hls',
      MaxAudioChannels: physicalAudioChannels.toString(),
      MinSegments: isApple() ? 2 : 1,
      BreakOnNonKeyFrames: hlsBreakOnNonKeyFrames
    });
  }

  for (const audioFormat of ['aac', 'mp3', 'opus', 'wav'].filter((format) =>
    getSupportedAudioCodecs(format)
  )) {
    transcodingProfiles.push({
      Container: audioFormat,
      Type: DlnaProfileType.Audio,
      AudioCodec: audioFormat,
      Context: EncodingContext.Streaming,
      Protocol: 'http',
      MaxAudioChannels: physicalAudioChannels.toString()
    });
  }

  const hlsInFmp4VideoCodecs = getSupportedFmp4VideoCodecs(videoTestElement);
  const hlsInFmp4AudioCodecs = getSupportedFmp4AudioCodecs(videoTestElement);

  if (
    canPlayHls
    && hlsInFmp4VideoCodecs.length
    && hlsInFmp4AudioCodecs.length
  ) {
    transcodingProfiles.push({
      Container: 'mp4',
      Type: DlnaProfileType.Video,
      AudioCodec: hlsInFmp4AudioCodecs.join(','),
      VideoCodec: hlsInFmp4VideoCodecs.join(','),
      Context: EncodingContext.Streaming,
      Protocol: 'hls',
      MaxAudioChannels: physicalAudioChannels.toString(),
      MinSegments: isApple() ? 2 : 1,
      BreakOnNonKeyFrames: hlsBreakOnNonKeyFrames
    });
  }

  const hlsInTsVideoCodecs = getSupportedTsVideoCodecs(videoTestElement);
  const hlsInTsAudioCodecs = getSupportedTsAudioCodecs(videoTestElement);

  if (
    canPlayHls
    && hlsInTsVideoCodecs.length
    && hlsInTsAudioCodecs.length
  ) {
    transcodingProfiles.push({
      Container: 'ts',
      Type: DlnaProfileType.Video,
      AudioCodec: hlsInTsAudioCodecs.join(','),
      VideoCodec: hlsInTsVideoCodecs.join(','),
      Context: EncodingContext.Streaming,
      Protocol: 'hls',
      MaxAudioChannels: physicalAudioChannels.toString(),
      MinSegments: isApple() ? 2 : 1,
      BreakOnNonKeyFrames: hlsBreakOnNonKeyFrames
    });
  }

  if (hasMkvSupport(videoTestElement) && !isTizen()) {
    transcodingProfiles.push({
      Container: 'mkv',
      Type: DlnaProfileType.Video,
      AudioCodec: mp4AudioCodecs.join(','),
      VideoCodec: mp4VideoCodecs.join(','),
      Context: EncodingContext.Streaming,
      MaxAudioChannels: physicalAudioChannels.toString(),
      CopyTimestamps: true
    });
  }

  if (hasVp8Support(videoTestElement)) {
    transcodingProfiles.push({
      Container: 'webm',
      Type: DlnaProfileType.Video,
      AudioCodec: 'vorbis',
      VideoCodec: 'vpx',
      Context: EncodingContext.Streaming,
      Protocol: 'http',
      MaxAudioChannels: physicalAudioChannels.toString()
    });
  }

  return transcodingProfiles;
}
