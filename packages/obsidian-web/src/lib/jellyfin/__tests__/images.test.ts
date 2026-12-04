import { describe, expect, it } from 'vitest';
import { ImageType, type BaseItemDto } from '@jellyfin/sdk/lib/generated-client';
import { getItemImageUrl } from '../images';

describe('Jellyfin image URL & responsive srcSet builder', () => {
  it('defaults to WebP encoding and generates responsive srcSet widths for posters and backdrops', () => {
    const item: BaseItemDto = {
      Id: 'item-42',
      Name: 'Solaris',
      ImageTags: {
        Primary: 'tag-primary-1'
      },
      BackdropImageTags: ['tag-backdrop-1'],
      ImageBlurHashes: {
        Primary: { 'tag-primary-1': 'LEHV6nWB2yk8pyo0adR*.7kCMdnj' },
        Backdrop: { 'tag-backdrop-1': 'LGF5]+Yk^6#M@-5c,1J5@[or[Q6.' }
      }
    };

    const poster = getItemImageUrl('https://jellyfin.local/', 'tok-1', item, ImageType.Primary);
    expect(poster.url).toContain('/Items/item-42/Images/Primary');
    expect(poster.url).toContain('format=Webp');
    expect(poster.url).toContain('quality=92');
    expect(poster.url).toContain('maxWidth=720');
    expect(poster.srcSet).toContain('240w');
    expect(poster.srcSet).toContain('360w');
    expect(poster.srcSet).toContain('480w');
    expect(poster.srcSet).toContain('720w');
    expect(poster.blurhash).toBe('LEHV6nWB2yk8pyo0adR*.7kCMdnj');

    const backdrop = getItemImageUrl('https://jellyfin.local', 'tok-1', item, ImageType.Backdrop);
    expect(backdrop.url).toContain('/Items/item-42/Images/Backdrop');
    expect(backdrop.url).toContain('format=Webp');
    expect(backdrop.url).toContain('quality=92');
    expect(backdrop.srcSet).toContain('640w');
    expect(backdrop.srcSet).toContain('1080w');
    expect(backdrop.srcSet).toContain('1600w');
    expect(backdrop.srcSet).toContain('1920w');
    expect(backdrop.srcSet).toContain('2560w');
  });

  it('scales responsive srcSet tiers cleanly up to large requested widths and bounds small explicit backdrops', () => {
    const item: BaseItemDto = {
      Id: 'item-uhd',
      Name: '4K Feature',
      ImageTags: { Primary: 'tag-p', Thumb: 'tag-t' },
      BackdropImageTags: ['tag-b']
    };

    const hdThumb = getItemImageUrl('https://jellyfin.local', 'tok-1', item, ImageType.Thumb, {
      maxWidth: 1280
    });
    expect(hdThumb.srcSet).toContain('720w');
    expect(hdThumb.srcSet).toContain('960w');
    expect(hdThumb.srcSet).toContain('1280w');

    const uhdHeroPoster = getItemImageUrl('https://jellyfin.local', 'tok-1', item, ImageType.Primary, {
      maxWidth: 1920
    });
    expect(uhdHeroPoster.srcSet).toContain('1920w');

    const uhdBackdrop = getItemImageUrl('https://jellyfin.local', 'tok-1', item, ImageType.Backdrop, {
      maxWidth: 3840
    });
    expect(uhdBackdrop.srcSet).toContain('3840w');

    const smallBackdrop = getItemImageUrl('https://jellyfin.local', 'tok-1', item, ImageType.Backdrop, {
      maxWidth: 480
    });
    expect(smallBackdrop.srcSet).toContain('320w');
    expect(smallBackdrop.srcSet).toContain('480w');
    expect(smallBackdrop.srcSet).not.toContain('1920w');
  });

  it('returns null URLs and srcSet gracefully when server or item id is missing', () => {
    expect(getItemImageUrl(undefined, undefined, null)).toEqual({
      url: null,
      srcSet: null,
      blurhash: null
    });
    expect(getItemImageUrl('https://jellyfin.local', 'tok', { Name: 'No Id' })).toEqual({
      url: null,
      srcSet: null,
      blurhash: null
    });
  });
});
