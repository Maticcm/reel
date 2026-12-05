import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AxiosAdapter } from 'axios';
import { ImageType, type BaseItemDto, type UserDto } from '@jellyfin/sdk/lib/generated-client';
import {
  clearJellyfinApiCache,
  createJellyfinApi,
  getObsidianDeviceId,
  normalizeServerUrl,
  setUnauthorizedHandler
} from '../client';
import { getItemImageUrl, getUserAvatarUrl } from '../images';

describe('Obsidian Jellyfin client & image URLs', () => {
  afterEach(() => {
    clearJellyfinApiCache();
  });

  it('memoizes createJellyfinApi by normalized URL and access token', () => {
    const a1 = createJellyfinApi('https://media.example.com/', 'token-a');
    const a2 = createJellyfinApi('https://media.example.com', 'token-a');
    const b = createJellyfinApi('https://media.example.com', 'token-b');
    const c = createJellyfinApi('https://other.example.com', 'token-a');

    expect(a1).toBe(a2);
    expect(a1).not.toBe(b);
    expect(a1).not.toBe(c);

    clearJellyfinApiCache();
    const a3 = createJellyfinApi('https://media.example.com', 'token-a');
    expect(a3).not.toBe(a1);
  });

  it('generates pure deterministic Jellyfin item and user avatar URLs', () => {
    const item: BaseItemDto = {
      Id: 'movie-9',
      ImageTags: { Primary: 'tag-p' },
      ImageBlurHashes: { Primary: { 'tag-p': 'L6PZfSi_.AyE_3t7t7R**0o#DgR4' } }
    };
    const user: UserDto = {
      Id: 'user-7',
      PrimaryImageTag: 'avatar-tag'
    };

    const poster = getItemImageUrl('https://media.example.com/', undefined, item, ImageType.Primary, {
      maxWidth: 420
    });
    expect(poster.url).toBe(
      'https://media.example.com/Items/movie-9/Images/Primary?maxWidth=420&quality=92&format=Webp&tag=tag-p'
    );
    expect(poster.blurhash).toBe('L6PZfSi_.AyE_3t7t7R**0o#DgR4');

    const avatar = getUserAvatarUrl('https://media.example.com/', undefined, user);
    expect(avatar).toBe(
      'https://media.example.com/Users/user-7/Images/Primary?maxWidth=384&quality=92&tag=avatar-tag'
    );
  });

  it('rejects non-http schemes/credentials, strips query/hash, and survives localStorage failures (BH-28)', () => {
    expect(() => normalizeServerUrl('ftp://files.example.com')).toThrow(/http:\/\/ or https:\/\//);
    expect(() => normalizeServerUrl('javascript:alert(1)')).toThrow(/http:\/\/ or https:\/\//);
    expect(() => normalizeServerUrl('https://user:pass@media.example.com')).toThrow(
      /must not include embedded credentials/
    );
    expect(normalizeServerUrl('https://media.example.com:8096/jellyfin/?foo=1#frag')).toBe(
      'https://media.example.com:8096/jellyfin'
    );

    const getSpy = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('Blocked', 'SecurityError');
    });
    const setSpy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('Quota exceeded', 'QuotaExceededError');
    });

    const id = getObsidianDeviceId();
    expect(id.length).toBeGreaterThan(8);
    expect(getObsidianDeviceId()).toBe(id);

    getSpy.mockRestore();
    setSpy.mockRestore();
  });

  it('BH-83: extracts failed token from X-Emby-Authorization, X-Emby-Token, and api_key query params on 401', async () => {
    const unauthorizedCalls: Array<{ serverUrl: string; token?: string }> = [];
    setUnauthorizedHandler((serverUrl, token) => {
      unauthorizedCalls.push({ serverUrl, token });
    });

    try {
      const api = createJellyfinApi('https://media.example.com', 'sdk-tok');
      const reject401Adapter: AxiosAdapter = async (config) => {
        const err = Object.assign(new Error('Unauthorized'), {
          isAxiosError: true,
          config,
          response: { status: 401, data: {}, headers: {}, config }
        });
        throw err;
      };

      await api.axiosInstance
        .get('https://media.example.com/Items', {
          adapter: reject401Adapter,
          headers: { 'X-Emby-Authorization': 'MediaBrowser Client="Reel", Token="emby-hdr-tok"' }
        })
        .catch(() => {});

      await api.axiosInstance
        .get('https://media.example.com/Items', {
          adapter: reject401Adapter,
          headers: { 'X-Emby-Token': 'x-emby-tok-123' }
        })
        .catch(() => {});

      await api.axiosInstance
        .get('https://media.example.com/Videos/1/stream?api_key=query-tok-999', {
          adapter: reject401Adapter,
          headers: {}
        })
        .catch(() => {});

      await api.axiosInstance
        .post('https://media.example.com/Users/AuthenticateByName', {}, { adapter: reject401Adapter })
        .catch(() => {});

      expect(unauthorizedCalls).toEqual([
        { serverUrl: 'https://media.example.com/Items', token: 'emby-hdr-tok' },
        { serverUrl: 'https://media.example.com/Items', token: 'x-emby-tok-123' },
        {
          serverUrl: 'https://media.example.com/Videos/1/stream?api_key=query-tok-999',
          token: 'query-tok-999'
        }
      ]);
    } finally {
      setUnauthorizedHandler(() => {});
    }
  });
});
