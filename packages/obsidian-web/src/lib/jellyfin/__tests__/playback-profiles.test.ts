import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SubtitleDeliveryMethod } from '@jellyfin/sdk/lib/generated-client';
import { getDeviceProfile, resetCachedDeviceProfile } from '../playback-profiles';

describe('getDeviceProfile', () => {
  beforeEach(() => {
    resetCachedDeviceProfile();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    resetCachedDeviceProfile();
  });

  it('constructs browser codec profiles with full MaxStaticBitrate and clamps music transcoding bitrate cleanly', () => {
    const highProfile = getDeviceProfile(120_000_000);
    expect(highProfile.MaxStreamingBitrate).toBe(120_000_000);
    expect(highProfile.MaxStaticBitrate).toBe(120_000_000);
    expect(highProfile.MusicStreamingTranscodingBitrate).toBe(384_000);
    expect(highProfile.SubtitleProfiles).toEqual([
      { Format: 'vtt', Method: SubtitleDeliveryMethod.External },
      { Format: 'ass', Method: SubtitleDeliveryMethod.External },
      { Format: 'ssa', Method: SubtitleDeliveryMethod.External },
      { Format: 'pgssub', Method: SubtitleDeliveryMethod.External }
    ]);

    const lowProfile = getDeviceProfile(128_000);
    expect(lowProfile.MaxStreamingBitrate).toBe(128_000);
    expect(lowProfile.MaxStaticBitrate).toBe(128_000);
    expect(lowProfile.MusicStreamingTranscodingBitrate).toBe(128_000);
  });

  it('prefers fMP4 HLS with HEVC/H.264/AV1/VP9 + Opus before TS fallback and advertises HEVC 10-bit levels', () => {
    vi.stubGlobal('MediaSource', {
      isTypeSupported: (type: string) =>
        type.includes('avc1')
        || type.includes('hvc1')
        || type.includes('av01')
        || type.includes('vp09')
        || type.includes('opus')
    });

    const canPlay = (type: string) => {
      if (
        type.includes('avc1')
        || type.includes('hvc1')
        || type.includes('av01')
        || type.includes('vp8')
        || type.includes('vp9')
        || type.includes('mp4a')
        || type.includes('opus')
        || type.includes('flac')
        || type.includes('audio/ogg')
      ) {
        return 'probably';
      }
      return '';
    };

    vi.spyOn(HTMLMediaElement.prototype, 'canPlayType').mockImplementation(canPlay);

    const profile = getDeviceProfile(120_000_000);
    const hlsProfiles = (profile.TranscodingProfiles ?? []).filter((p) => p.Protocol === 'hls' && p.Type === 'Video');
    expect(hlsProfiles.length).toBeGreaterThanOrEqual(2);
    expect(hlsProfiles[0]?.Container).toBe('mp4');
    expect(hlsProfiles[0]?.VideoCodec).toContain('hevc');
    expect(hlsProfiles[0]?.VideoCodec).toContain('h264');
    expect(hlsProfiles[0]?.VideoCodec).toContain('av1');
    expect(hlsProfiles[0]?.VideoCodec).toContain('vp9');
    expect(hlsProfiles[0]?.AudioCodec).toContain('aac');
    expect(hlsProfiles[0]?.AudioCodec).toContain('opus');
    expect(hlsProfiles[1]?.Container).toBe('ts');

    const hevcCodec = (profile.CodecProfiles ?? []).find((c) => c.Codec === 'hevc');
    const profileCond = hevcCodec?.Conditions?.find((c) => c.Property === 'VideoProfile');
    const levelCond = hevcCodec?.Conditions?.find((c) => c.Property === 'VideoLevel');
    expect(profileCond?.Value).toBe('main|main 10');
    expect(Number(levelCond?.Value)).toBeGreaterThanOrEqual(153);
  });
});
