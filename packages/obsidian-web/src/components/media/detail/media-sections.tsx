import Link from 'next/link';
import { ImageType, MediaStreamType, type BaseItemDto } from '@jellyfin/sdk/lib/generated-client';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select';
import { JellyfinImage } from '@/components/obsidian/jellyfin-image';
import { getChapterImageUrl, getItemImageUrl, getPersonImageUrl } from '@/lib/jellyfin/images';
import { getMergedPeople } from '@/lib/jellyfin/items';
import { formatClock, formatRuntime, ticksToSeconds } from '@/lib/jellyfin/time';

export function MediaAbout({
  item,
  serverUrl,
  token,
  explanation
}: {
  item: BaseItemDto;
  serverUrl?: string;
  token?: string;
  explanation?: string;
}) {
  const { cast, crew } = getMergedPeople(item);
  const poster = getItemImageUrl(serverUrl, token, item, ImageType.Primary, { maxWidth: 480 });
  const facts = [
    ['Genres', item.Genres?.join(', ')],
    [
      'Studio',
      item.Studios?.map((studio) => studio.Name)
        .filter(Boolean)
        .join(', ')
    ],
    [
      'Original title',
      item.OriginalTitle && item.OriginalTitle !== item.Name ? item.OriginalTitle : null
    ],
    ['Release year', item.ProductionYear ? String(item.ProductionYear) : null],
    ['Content rating', item.OfficialRating],
    ...crew.slice(0, 6).map((person) => [person.Roles.join(', '), person.Name])
  ].filter((fact) => fact[1]);
  return (
    <>
      {(item.Overview || facts.length > 0) && (
        <section className="reel-detail-container reel-detail-about" aria-label="About this title">
          <div className="min-w-0">
            <h2 className="reel-detail-heading">
              About{' '}
              {item.Type === 'Episode'
                ? 'this episode'
                : item.Type === 'Season'
                  ? 'this season'
                  : item.Name}
            </h2>
            {item.Taglines?.[0] && (
              <p className="mt-4 font-medium text-text-primary">{item.Taglines[0]}</p>
            )}
            {item.Overview && (
              <p className="mt-4 max-w-[66ch] text-sm leading-7 text-text-secondary sm:text-base">
                {item.Overview}
              </p>
            )}
            {explanation && (
              <p className="mt-5 max-w-[60ch] text-sm text-text-secondary">{explanation}</p>
            )}
          </div>
          {facts.length > 0 && (
            <div className="flex gap-5">
              {poster.url && item.Type !== 'Episode' && (
                <div className="hidden aspect-[2/3] w-28 shrink-0 self-start overflow-hidden rounded-xl xl:block">
                  <JellyfinImage
                    src={poster.url}
                    srcSet={poster.srcSet}
                    sizes="112px"
                    alt=""
                    decorative
                    className="h-full w-full"
                  />
                </div>
              )}
              <dl className="min-w-0 flex-1 space-y-4 text-sm">
                {facts.map(([label, value], index) => (
                  <div
                    key={`${label}-${index}`}
                    className="grid grid-cols-[7rem_minmax(0,1fr)] gap-4"
                  >
                    <dt className="text-text-secondary">{label}</dt>
                    <dd className="text-text-primary">{value}</dd>
                  </div>
                ))}
              </dl>
            </div>
          )}
        </section>
      )}
      {cast.length > 0 && (
        <section className="reel-detail-container" aria-label="Cast and crew">
          <h2 className="reel-detail-heading">Cast &amp; Crew</h2>
          <div className="reel-cast-strip -mx-1 mt-6 px-1 pt-1">
            {cast.slice(0, 24).map((person, index) => {
              const image = person.PrimaryImageTag
                ? getPersonImageUrl(serverUrl, token, person.Id, person.PrimaryImageTag, 480)
                : null;
              const content = (
                <>
                  <div className="aspect-[4/5] overflow-hidden rounded-xl bg-surface">
                    <JellyfinImage
                      src={image}
                      alt=""
                      decorative
                      fallbackLabel={person.Name ?? ''}
                      className="h-full w-full !outline-none"
                      imgClassName="object-top"
                    />
                  </div>
                  <p className="mt-3 text-sm font-medium leading-snug">{person.Name}</p>
                  {person.Role && (
                    <p className="mt-1 text-xs leading-snug text-text-secondary">{person.Role}</p>
                  )}
                </>
              );
              return person.Id ? (
                <Link
                  key={`${person.Id}-${index}`}
                  href={`/search?personId=${encodeURIComponent(person.Id)}&personName=${encodeURIComponent(person.Name ?? '')}`}
                  className="block min-w-0 scroll-m-1 hover:text-accent"
                  onFocus={(event) => {
                    const link = event.currentTarget;
                    if (link.matches(':focus-visible')) {
                      link.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
                    }
                  }}
                >
                  {content}
                </Link>
              ) : (
                <div key={index}>{content}</div>
              );
            })}
          </div>
        </section>
      )}
    </>
  );
}

export function PlaybackDetails({
  item,
  sourceId,
  onSourceChange
}: {
  item: BaseItemDto;
  sourceId?: string;
  onSourceChange: (value: string) => void;
}) {
  const sources = item.MediaSources ?? [];
  const source = sources.find((entry) => entry.Id === sourceId) ?? sources[0];
  const streams = source?.MediaStreams ?? item.MediaStreams ?? [];
  const video = streams.find((stream) => stream.Type === MediaStreamType.Video);
  const audio = streams.filter((stream) => stream.Type === MediaStreamType.Audio);
  const subtitles = streams.filter((stream) => stream.Type === MediaStreamType.Subtitle);
  const facts = [
    [
      'Video',
      [
        video?.Width && video?.Height ? `${video.Width} × ${video.Height}` : null,
        video?.Codec?.toUpperCase(),
        video?.VideoRangeType
      ]
        .filter(Boolean)
        .join(' / ')
    ],
    [
      'Audio',
      [
        ...new Set(
          audio.map(
            (stream) =>
              stream.DisplayTitle ||
              [stream.Language, stream.Codec?.toUpperCase(), stream.ChannelLayout]
                .filter(Boolean)
                .join(' / ')
          )
        )
      ]
        .filter(Boolean)
        .join(', ')
    ],
    [
      'Subtitles',
      [
        ...new Set(
          subtitles.map((stream) => stream.DisplayTitle || stream.Language || stream.Codec)
        )
      ]
        .filter(Boolean)
        .join(', ')
    ],
    ['Container', (source?.Container ?? item.Container)?.toUpperCase()],
    ['Runtime', formatRuntime(source?.RunTimeTicks ?? item.RunTimeTicks)]
  ].filter((entry) => entry[1]);
  if (facts.length === 0 && sources.length < 2) return null;
  return (
    <section className="reel-detail-container" aria-label="Playback details">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h2 className="reel-detail-heading">Playback details</h2>
        {sources.filter((entry) => entry.Id).length > 1 && (
          <div className="w-full max-w-sm">
            <label htmlFor="media-version" className="mb-2 block text-xs text-text-secondary">
              Version
            </label>
            <Select value={source?.Id ?? ''} onValueChange={onSourceChange}>
              <SelectTrigger id="media-version">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {sources
                  .filter((entry) => entry.Id)
                  .map((entry, index) => (
                    <SelectItem key={entry.Id} value={entry.Id!}>
                      {entry.Name ||
                        [entry.Container?.toUpperCase(), formatRuntime(entry.RunTimeTicks)]
                          .filter(Boolean)
                          .join(' / ') ||
                        `Version ${index + 1}`}
                    </SelectItem>
                  ))}
              </SelectContent>
            </Select>
          </div>
        )}
      </div>
      <dl className="mt-6 grid gap-x-12 gap-y-5 text-sm sm:grid-cols-2 lg:grid-cols-3">
        {facts.map(([label, value]) => (
          <div key={label} className="min-w-0">
            <dt className="text-text-secondary">{label}</dt>
            <dd className="mt-2 break-words leading-relaxed text-text-primary">{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

export function ChapterList({
  item,
  serverUrl,
  token,
  sourceId
}: {
  item: BaseItemDto;
  serverUrl?: string;
  token?: string;
  sourceId?: string;
}) {
  if (!item.Chapters?.length) return null;
  return (
    <section className="reel-detail-container" aria-label="Chapters">
      <h2 className="reel-detail-heading">Chapters</h2>
      <div className="-mx-1 mt-5 flex gap-4 overflow-x-auto px-1 pt-1 pb-3">
        {item.Chapters.map((chapter, index) => {
          const query = new URLSearchParams({ t: String(chapter.StartPositionTicks ?? 0) });
          if (sourceId) query.set('source', sourceId);
          return (
            <Link
              key={index}
              href={`/watch/${item.Id}?${query}`}
              className="w-52 shrink-0 scroll-m-1"
              onFocus={(event) => {
                const link = event.currentTarget;
                if (link.matches(':focus-visible')) {
                  link.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
                }
              }}
            >
              <div className="aspect-video overflow-hidden rounded-xl">
                <JellyfinImage
                  src={getChapterImageUrl(serverUrl, token, item.Id, index, chapter.ImageTag)}
                  alt=""
                  decorative
                  fallbackLabel={chapter.Name ?? `Chapter ${index + 1}`}
                  className="h-full w-full"
                />
              </div>
              <p className="mt-3 text-sm font-medium">{chapter.Name ?? `Chapter ${index + 1}`}</p>
              <p className="mt-1 text-xs text-text-secondary tabular-nums">
                {formatClock(ticksToSeconds(chapter.StartPositionTicks))}
              </p>
            </Link>
          );
        })}
      </div>
    </section>
  );
}
