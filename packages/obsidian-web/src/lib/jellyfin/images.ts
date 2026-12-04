import { ImageType, type BaseItemDto, type UserDto } from '@jellyfin/sdk/lib/generated-client';

export interface ImageOptions {
  maxWidth?: number;
  maxHeight?: number;
  quality?: number;
  format?: 'Webp' | 'Jpg' | 'Png';
}

function buildImageUri(
  serverUrl: string,
  path: string,
  params: Record<string, string | number | undefined | null>
): string {
  const base = serverUrl.replace(/\/+$/, '');
  const search = new URLSearchParams();

  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') {
      search.set(key, String(value));
    }
  }

  const query = search.toString();
  return query ? `${base}${path}?${query}` : `${base}${path}`;
}

function buildItemImageUrlById(
  serverUrl: string,
  itemId: string,
  imageType: ImageType,
  options: ImageOptions & { tag?: string | null; accessToken?: string }
): string {
  return buildImageUri(
    serverUrl,
    `/Items/${encodeURIComponent(itemId)}/Images/${encodeURIComponent(imageType)}`,
    {
      maxWidth: options.maxWidth,
      maxHeight: options.maxHeight,
      quality: options.quality,
      format: options.format,
      tag: options.tag,
      api_key: options.accessToken
    }
  );
}

function buildResponsiveWidths(
  imageType: ImageType,
  maxWidth: number,
  hasExplicitMaxWidth: boolean
): number[] {
  if (imageType === ImageType.Backdrop) {
    if (hasExplicitMaxWidth && maxWidth <= 640) {
      const widths = [320, 480, 640].filter((w) => w <= maxWidth);
      if (!widths.includes(maxWidth)) widths.push(maxWidth);
      return widths.sort((a, b) => a - b);
    }

    const cap = Math.max(maxWidth, 2560);
    const widths = [640, 1080, 1600, 1920, 2560, 3840].filter((w) => w <= cap);
    if (!widths.includes(maxWidth)) widths.push(maxWidth);
    return widths.sort((a, b) => a - b);
  }

  const widths = [240, 360, 480, 720, 960, 1280, 1920].filter((w) => w <= maxWidth);
  if (!widths.includes(maxWidth)) widths.push(maxWidth);
  return widths.sort((a, b) => a - b);
}

function buildItemSrcSet(
  serverUrl: string,
  itemId: string,
  imageType: ImageType,
  widths: number[],
  options: ImageOptions & { tag?: string | null; accessToken?: string }
): string {
  return widths
    .map(
      (w) =>
        `${buildItemImageUrlById(serverUrl, itemId, imageType, {
          ...options,
          maxWidth: w
        })} ${w}w`
    )
    .join(', ');
}

export function getImageBlurhash(
  item?: BaseItemDto | null,
  type: ImageType = ImageType.Primary,
  tag?: string
): string | null {
  if (!item?.ImageBlurHashes) {
    return null;
  }

  const bucket = item.ImageBlurHashes[type];

  if (!bucket) {
    return null;
  }

  if (tag && bucket[tag]) {
    return bucket[tag] ?? null;
  }

  const firstKey = Object.keys(bucket)[0];

  return firstKey ? (bucket[firstKey] ?? null) : null;
}

export function getItemImageUrl(
  serverUrl: string | undefined,
  accessToken: string | undefined,
  item: BaseItemDto | null | undefined,
  imageType: ImageType = ImageType.Primary,
  options: ImageOptions = {}
): { url: string | null; srcSet: string | null; blurhash: string | null } {
  if (!serverUrl || !item?.Id) {
    return { url: null, srcSet: null, blurhash: null };
  }

  const hasExplicitMaxWidth = typeof options.maxWidth === 'number';
  const isBackdrop = imageType === ImageType.Backdrop;
  const isLogo = imageType === ImageType.Logo;
  const maxWidth = options.maxWidth ?? (isBackdrop ? 1920 : isLogo ? 1000 : 720);
  const quality = options.quality ?? (isLogo ? 95 : 92);
  const format = options.format ?? 'Webp';
  const responsiveWidths = buildResponsiveWidths(imageType, maxWidth, hasExplicitMaxWidth);

  if (imageType === ImageType.Backdrop) {
    const backdropTag = item.BackdropImageTags?.[0];

    if (backdropTag) {
      const opts = {
        tag: backdropTag,
        maxWidth,
        maxHeight: options.maxHeight,
        quality,
        format
      };
      return {
        url: buildItemImageUrlById(serverUrl, item.Id, ImageType.Backdrop, opts),
        srcSet: buildItemSrcSet(serverUrl, item.Id, ImageType.Backdrop, responsiveWidths, opts),
        blurhash: getImageBlurhash(item, ImageType.Backdrop, backdropTag)
      };
    }

    if (item.ParentBackdropItemId && item.ParentBackdropImageTags?.[0]) {
      const opts = {
        tag: item.ParentBackdropImageTags[0],
        maxWidth,
        maxHeight: options.maxHeight,
        quality,
        format
      };
      return {
        url: buildItemImageUrlById(serverUrl, item.ParentBackdropItemId, ImageType.Backdrop, opts),
        srcSet: buildItemSrcSet(
          serverUrl,
          item.ParentBackdropItemId,
          ImageType.Backdrop,
          responsiveWidths,
          opts
        ),
        blurhash: null
      };
    }

    return { url: null, srcSet: null, blurhash: null };
  }

  if (imageType === ImageType.Primary && !item.ImageTags?.Primary) {
    if (item.AlbumId && item.AlbumPrimaryImageTag) {
      const opts = {
        tag: item.AlbumPrimaryImageTag,
        maxWidth,
        maxHeight: options.maxHeight,
        quality,
        format
      };
      return {
        url: buildItemImageUrlById(serverUrl, item.AlbumId, ImageType.Primary, opts),
        srcSet: buildItemSrcSet(serverUrl, item.AlbumId, ImageType.Primary, responsiveWidths, opts),
        blurhash: null
      };
    }

    if (item.SeriesId && item.SeriesPrimaryImageTag) {
      const opts = {
        tag: item.SeriesPrimaryImageTag,
        maxWidth,
        maxHeight: options.maxHeight,
        quality,
        format
      };
      return {
        url: buildItemImageUrlById(serverUrl, item.SeriesId, ImageType.Primary, opts),
        srcSet: buildItemSrcSet(serverUrl, item.SeriesId, ImageType.Primary, responsiveWidths, opts),
        blurhash: null
      };
    }

    return { url: null, srcSet: null, blurhash: null };
  }

  if (imageType === ImageType.Logo && !item.ImageTags?.Logo) {
    if (item.ParentLogoItemId && item.ParentLogoImageTag) {
      return {
        url: buildItemImageUrlById(serverUrl, item.ParentLogoItemId, ImageType.Logo, {
          tag: item.ParentLogoImageTag,
          maxWidth: options.maxWidth ?? 1000,
          maxHeight: options.maxHeight,
          quality: options.quality ?? 95,
          format
        }),
        srcSet: null,
        blurhash: null
      };
    }

    return { url: null, srcSet: null, blurhash: null };
  }

  if (imageType === ImageType.Thumb && !item.ImageTags?.Thumb) {
    if (item.SeriesId && item.SeriesThumbImageTag) {
      const opts = {
        tag: item.SeriesThumbImageTag,
        maxWidth,
        maxHeight: options.maxHeight,
        quality,
        format
      };
      return {
        url: buildItemImageUrlById(serverUrl, item.SeriesId, ImageType.Thumb, opts),
        srcSet: buildItemSrcSet(serverUrl, item.SeriesId, ImageType.Thumb, responsiveWidths, opts),
        blurhash: null
      };
    }

    return { url: null, srcSet: null, blurhash: null };
  }

  const tag = item.ImageTags?.[imageType];

  if (!tag) {
    return { url: null, srcSet: null, blurhash: null };
  }

  const opts = {
    maxWidth,
    maxHeight: options.maxHeight,
    quality: isLogo ? (options.quality ?? 95) : quality,
    format,
    tag,
    accessToken: accessToken && !tag ? accessToken : undefined
  };

  return {
    url: buildItemImageUrlById(serverUrl, item.Id, imageType, opts),
    srcSet:
      imageType === ImageType.Primary || imageType === ImageType.Thumb
        ? buildItemSrcSet(serverUrl, item.Id, imageType, responsiveWidths, opts)
        : null,
    blurhash: getImageBlurhash(item, imageType, tag)
  };
}

export function getPersonImageUrl(
  serverUrl: string | undefined,
  accessToken: string | undefined,
  personId?: string | null,
  tag?: string | null,
  maxWidth = 480
): string | null {
  if (!serverUrl || !personId) {
    return null;
  }

  return buildItemImageUrlById(serverUrl, personId, ImageType.Primary, {
    tag: tag ?? undefined,
    maxWidth,
    quality: 92,
    format: 'Webp',
    accessToken: accessToken && !tag ? accessToken : undefined
  });
}

export function getChapterImageUrl(
  serverUrl: string | undefined,
  accessToken: string | undefined,
  itemId?: string | null,
  chapterIndex = 0,
  tag?: string | null
): string | null {
  if (!serverUrl || !itemId || !tag) {
    return null;
  }

  return buildImageUri(
    serverUrl,
    `/Items/${encodeURIComponent(itemId)}/Images/Chapter/${chapterIndex}`,
    {
      tag,
      maxWidth: 720,
      quality: 90,
      format: 'Webp',
      api_key: accessToken
    }
  );
}

export function getUserAvatarUrl(
  serverUrl: string | undefined,
  _accessToken: string | undefined,
  user?: UserDto | null
): string | null {
  if (!serverUrl || !user?.Id || !user.PrimaryImageTag) {
    return null;
  }

  return buildImageUri(
    serverUrl,
    `/Users/${encodeURIComponent(user.Id)}/Images/Primary`,
    {
      maxWidth: 384,
      quality: 92,
      tag: user.PrimaryImageTag
    }
  );
}
