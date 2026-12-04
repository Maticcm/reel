import { describe, expect, it } from 'vitest';
import { MediaStreamType, type BaseItemDto } from '@jellyfin/sdk/lib/generated-client';
import { extractMediaBadges } from '../media-badges';

describe('extractMediaBadges', () => {
  it('identifies 4K Dolby Vision and Dolby Atmos streams', () => {
    const item: BaseItemDto = {
      Id: 'movie-1',
      Name: 'Sample Film',
      MediaStreams: [
        {
          Type: MediaStreamType.Video,
          Width: 3840,
          Height: 2160,
          Codec: 'hevc',
          VideoRangeType: 'DOVIWithHDR10'
        },
        {
          Type: MediaStreamType.Audio,
          IsDefault: true,
          Codec: 'truehd',
          Profile: 'Dolby Atmos',
          Channels: 8
        },
        {
          Type: MediaStreamType.Subtitle,
          Codec: 'ass'
        }
      ]
    };

    expect(extractMediaBadges(item)).toEqual({
      resolution: '4K',
      hdr: 'Dolby Vision',
      videoCodec: 'HEVC',
      audioBadge: 'Dolby Atmos',
      channels: '7.1',
      hasSubtitles: true
    });
  });

  it('handles 1080p SDR fallback gracefully', () => {
    const item: BaseItemDto = {
      Id: 'movie-2',
      MediaStreams: [
        {
          Type: MediaStreamType.Video,
          Width: 1920,
          Height: 1080,
          Codec: 'h264'
        }
      ]
    };

    expect(extractMediaBadges(item)).toEqual({
      resolution: '1080p',
      hdr: undefined,
      videoCodec: 'H.264',
      audioBadge: undefined,
      channels: undefined,
      hasSubtitles: false
    });
  });
});
