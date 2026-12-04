import { MediaStreamType, type BaseItemDto, type MediaStream } from '@jellyfin/sdk/lib/generated-client';

export interface MediaTechnicalBadges {
  resolution?: '4K' | '1080p' | '720p' | 'SD';
  hdr?: 'Dolby Vision' | 'HDR10+' | 'HDR10' | 'HLG' | 'HDR';
  videoCodec?: string;
  audioBadge?: string;
  channels?: string;
  hasSubtitles: boolean;
}

export function getMediaStreams(item?: BaseItemDto | null): MediaStream[] {
  if (!item) {
    return [];
  }

  if (item.MediaStreams?.length) {
    return item.MediaStreams;
  }

  return item.MediaSources?.[0]?.MediaStreams ?? [];
}

export function extractMediaBadges(item?: BaseItemDto | null): MediaTechnicalBadges {
  const streams = getMediaStreams(item);
  const video = streams.find((stream) => stream.Type === MediaStreamType.Video);
  const audio =
    streams.find((stream) => stream.Type === MediaStreamType.Audio && stream.IsDefault)
    ?? streams.find((stream) => stream.Type === MediaStreamType.Audio);
  const hasSubtitles = streams.some((stream) => stream.Type === MediaStreamType.Subtitle);

  let resolution: MediaTechnicalBadges['resolution'];
  const width = video?.Width ?? item?.Width ?? 0;
  const height = video?.Height ?? item?.Height ?? 0;

  if (width >= 3800 || height >= 2000) {
    resolution = '4K';
  } else if (width >= 1900 || height >= 1000) {
    resolution = '1080p';
  } else if (width >= 1200 || height >= 700) {
    resolution = '720p';
  } else if (width > 0 || height > 0) {
    resolution = 'SD';
  }

  let hdr: MediaTechnicalBadges['hdr'];
  const rangeType = (video?.VideoRangeType ?? video?.VideoRange ?? '').toUpperCase();

  if (rangeType.includes('DOVI')) {
    hdr = 'Dolby Vision';
  } else if (rangeType.includes('HDR10PLUS')) {
    hdr = 'HDR10+';
  } else if (rangeType.includes('HDR10')) {
    hdr = 'HDR10';
  } else if (rangeType.includes('HLG')) {
    hdr = 'HLG';
  } else if (rangeType.includes('HDR')) {
    hdr = 'HDR';
  }

  const rawCodec = (video?.Codec ?? '').toUpperCase();
  const videoCodec = rawCodec === 'H264' ? 'H.264' : rawCodec || undefined;

  let audioBadge: string | undefined;
  const profile = `${audio?.Profile ?? ''} ${audio?.Title ?? ''}`.toUpperCase();
  const audioCodec = (audio?.Codec ?? '').toUpperCase();

  if (profile.includes('ATMOS')) {
    audioBadge = 'Dolby Atmos';
  } else if (profile.includes('DTS:X') || profile.includes('DTS-X')) {
    audioBadge = 'DTS:X';
  } else if (audioCodec === 'EAC3') {
    audioBadge = 'Dolby Digital+';
  } else if (audioCodec === 'AC3') {
    audioBadge = 'Dolby Digital';
  } else if (audioCodec) {
    audioBadge = audioCodec;
  }

  let channels: string | undefined;
  const ch = audio?.Channels ?? 0;

  if (ch >= 8) {
    channels = '7.1';
  } else if (ch >= 6) {
    channels = '5.1';
  } else if (ch === 2) {
    channels = '2.0';
  }

  return {
    resolution,
    hdr,
    videoCodec,
    audioBadge,
    channels,
    hasSubtitles
  };
}
