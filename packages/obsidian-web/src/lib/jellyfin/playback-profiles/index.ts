import type { DeviceProfile } from '@jellyfin/sdk/lib/generated-client';
import { getCodecProfiles } from './helpers/codec-profiles';
import { getDirectPlayProfiles } from './directplay-profile';
import { getTranscodingProfiles } from './transcoding-profile';
import { getSubtitleProfiles } from './subtitle-profile';

let cachedProfile: DeviceProfile | null = null;

export function resetCachedDeviceProfile(): void {
  cachedProfile = null;
}

export function getDeviceProfile(maxStreamingBitrate = 120_000_000): DeviceProfile {
  if (typeof document === 'undefined') {
    return {
      MaxStreamingBitrate: maxStreamingBitrate,
      MaxStaticBitrate: maxStreamingBitrate,
      MusicStreamingTranscodingBitrate: Math.min(maxStreamingBitrate, 384_000),
      DirectPlayProfiles: [],
      TranscodingProfiles: [],
      ContainerProfiles: [],
      CodecProfiles: [],
      SubtitleProfiles: getSubtitleProfiles()
    };
  }

  if (!cachedProfile) {
    const videoTestElement = document.createElement('video');

    cachedProfile = {
      MaxStreamingBitrate: 120_000_000,
      MaxStaticBitrate: 120_000_000,
      MusicStreamingTranscodingBitrate: Math.min(120_000_000, 384_000),
      DirectPlayProfiles: getDirectPlayProfiles(videoTestElement),
      TranscodingProfiles: getTranscodingProfiles(videoTestElement),
      ContainerProfiles: [],
      CodecProfiles: getCodecProfiles(videoTestElement),
      SubtitleProfiles: getSubtitleProfiles()
    };
  }

  return {
    ...cachedProfile,
    MaxStreamingBitrate: maxStreamingBitrate,
    MaxStaticBitrate: maxStreamingBitrate,
    MusicStreamingTranscodingBitrate: Math.min(maxStreamingBitrate, 384_000)
  };
}
