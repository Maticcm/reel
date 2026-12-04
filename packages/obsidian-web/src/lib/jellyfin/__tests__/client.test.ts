import { afterEach, describe, expect, it, vi } from 'vitest';
import { ImageType, type BaseItemDto, type UserDto } from '@jellyfin/sdk/lib/generated-client';
import {
  clearJellyfinApiCache,
  createJellyfinApi,
  getObsidianDeviceId,
  normalizeServerUrl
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
});
