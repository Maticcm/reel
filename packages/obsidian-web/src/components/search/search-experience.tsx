'use client';
import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import type { BaseItemDto } from '@jellyfin/sdk/lib/generated-client';
import { getGenreApi } from '@jellyfin/sdk/lib/utils/api/genre-api';
import { getYearApi } from '@jellyfin/sdk/lib/utils/api/year-api';
import { getLibraryApi } from '@jellyfin/sdk/lib/utils/api/library-api';
import { ArrowRight, Clock3, Search, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select';
import { JellyfinImage } from '@/components/obsidian/jellyfin-image';
import { getItemImageUrl } from '@/lib/jellyfin/images';
import {
  DEFAULT_SEARCH_FILTERS,
  SEARCH_TYPES,
  normalizeSearch,
  searchItemHref,
  searchTypeLabel,
  titleRelevance,
  type SearchFilters,
  type SearchType
} from '@/lib/jellyfin/search';
import {
  fetchSeerrSearch,
  fetchSeerrStatus,
  orbitQueryKeys,
  trackOrbitEvent
} from '@/orbit/client/orbit-client';
import { useSearchHistory, useReelSearch } from './use-reel-search';

export interface SearchExperienceProps {
  initialQuery?: string;
  initialFilters?: SearchFilters;
  compact?: boolean;
  onNavigate?: () => void;
  personName?: string | null;
}
export function SearchExperience({
  initialQuery = '',
  initialFilters = DEFAULT_SEARCH_FILTERS,
  compact = false,
  onNavigate,
  personName
}: SearchExperienceProps) {
  const router = useRouter();
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const recentRemoveButtons = useRef(new Map<string, HTMLButtonElement>());
  const blurTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (blurTimer.current) clearTimeout(blurTimer.current);
    },
    []
  );
  const [query, setQuery] = useState(initialQuery.slice(0, 160));
  const [filters, setFilters] = useState(initialFilters);
  const [composing, setComposing] = useState(false);
  const [focused, setFocused] = useState(false);
  const [active, setActive] = useState(-1);
  const [external, setExternal] = useState(false);
  const lastWrittenUrl = useRef('');
  const initialSignature = JSON.stringify([initialQuery, initialFilters]);
  const lastInitial = useRef(initialSignature);
  useEffect(() => {
    if (lastInitial.current === initialSignature) return;
    lastInitial.current = initialSignature;
    if (`${location.pathname}${location.search}` === lastWrittenUrl.current) return;
    const frame = requestAnimationFrame(() => {
      setQuery(initialQuery.slice(0, 160));
      setFilters(initialFilters);
      setActive(-1);
    });
    return () => cancelAnimationFrame(frame);
  }, [initialSignature, initialQuery, initialFilters]);
  const search = useReelSearch(query, filters, true, composing);
  const history = useSearchHistory(search.server?.url, search.userId);
  const scope = `${search.server?.url}:${search.userId}`;
  const facets = useQuery({
    queryKey: ['reel', 'search-facets', scope],
    queryFn: async ({ signal }) => {
      const [genres, years] = await Promise.allSettled([
        getGenreApi(search.api!).getGenres({ userId: search.userId, limit: 100 }, { signal }),
        getYearApi(search.api!).getYears(
          { userId: search.userId, recursive: true, limit: 200 },
          { signal }
        )
      ]);
      return {
        Genres:
          genres.status === 'fulfilled'
            ? (genres.value.data.Items ?? []).flatMap((item) => (item.Name ? [item.Name] : []))
            : [],
        Years:
          years.status === 'fulfilled'
            ? (years.value.data.Items ?? []).flatMap((item) =>
                /^\d{4}$/.test(item.Name ?? '') ? [Number(item.Name)] : []
              )
            : []
      };
    },
    enabled: !compact && Boolean(search.api && search.userId),
    staleTime: 10 * 60_000,
    retry: false
  });
  const popular = useQuery({
    queryKey: ['reel', 'search-rated', scope],
    queryFn: async ({ signal }) =>
      (
        await getLibraryApi(search.api!).getItems(
          {
            userId: search.userId,
            recursive: true,
            includeItemTypes: ['Movie', 'Series'],
            sortBy: ['CommunityRating'],
            sortOrder: ['Descending'],
            minCommunityRating: 7,
            limit: 12,
            imageTypeLimit: 1
          },
          { signal }
        )
      ).data.Items ?? [],
    enabled: !compact && !search.hasCriteria && Boolean(search.api && search.userId),
    staleTime: 10 * 60_000,
    retry: false
  });
  const seerr = useQuery({
    queryKey: orbitQueryKeys.seerrStatus(search.server?.url, search.userId),
    queryFn: ({ signal }) => fetchSeerrStatus(signal),
    enabled: !compact && Boolean(search.api && search.userId),
    staleTime: 60_000,
    retry: false
  });
  const canSearchExternal =
    external &&
    !filters.genre &&
    !filters.year &&
    !filters.favorites &&
    !filters.personId &&
    ['all', 'Movie', 'Series'].includes(filters.type);
  const externalSearch = useQuery({
    queryKey: ['reel', 'seerr-search', scope, normalizeSearch(search.settled)],
    queryFn: ({ signal }) => fetchSeerrSearch(search.settled, signal),
    enabled:
      !compact && canSearchExternal && Boolean(seerr.data?.enabled && search.settled.length >= 2),
    staleTime: 2 * 60_000,
    retry: false
  });
  useEffect(() => {
    if (!compact) document.title = 'Search | Reel';
  }, [compact]);
  useEffect(() => {
    if (compact) return;
    const params = new URLSearchParams();
    if (search.settled) params.set('q', search.settled);
    if (filters.type !== 'all') params.set('type', filters.type);
    if (filters.genre) params.set('genre', filters.genre);
    if (filters.year) params.set('year', filters.year);
    if (filters.favorites) params.set('favorites', '1');
    if (filters.personId) {
      params.set('personId', filters.personId);
      if (personName) params.set('personName', personName);
    }
    const next = `/search${params.size ? `?${params}` : ''}`;
    lastWrittenUrl.current = next;
    if (`${location.pathname}${location.search}` !== next)
      window.history.replaceState(null, '', next);
  }, [compact, search.settled, filters, personName]);
  useEffect(() => {
    if (compact) return;
    const restore = () => {
      const params = new URLSearchParams(location.search);
      setQuery(params.get('q') ?? '');
      setActive(-1);
      setFilters({
        type: SEARCH_TYPES.some(([type]) => type === params.get('type'))
          ? (params.get('type') as SearchType)
          : 'all',
        genre: params.get('genre') ?? '',
        year: params.get('year') ?? '',
        favorites: params.get('favorites') === '1',
        personId: params.get('personId') ?? undefined
      });
    };
    window.addEventListener('popstate', restore);
    return () => window.removeEventListener('popstate', restore);
  }, [compact]);
  const remember = () => {
    history.remember(query);
    if (query.trim())
      trackOrbitEvent({
        eventType: 'search_query',
        itemId: '__search__',
        metadata: { query: query.trim() }
      });
  };
  const navigate = (item: BaseItemDto) => {
    remember();
    onNavigate?.();
    router.push(searchItemHref(item));
  };
  const recent = !query.trim()
    ? history.values.slice(0, 5)
    : history.values
        .filter(
          (term) =>
            normalizeSearch(term).startsWith(normalizeSearch(query)) &&
            normalizeSearch(term) !== normalizeSearch(query)
        )
        .slice(0, 3);
  const suggestions = query.trim() ? search.items.slice(0, compact ? 8 : 5) : [];
  const suggestionCount = suggestions.length + recent.length;
  const expanded = (compact || focused) && suggestionCount > 0;
  const selectSuggestion = (index: number) => {
    const item = suggestions[index];
    if (item) navigate(item);
    else {
      const term = recent[index - suggestions.length];
      if (term) {
        setQuery(term);
        setActive(-1);
        input.current?.focus();
      }
    }
  };
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.nativeEvent.isComposing || composing) return;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      if (!suggestionCount) return;
      event.preventDefault();
      setFocused(true);
      setActive((value) =>
        event.key === 'ArrowDown'
          ? (value + 1) % suggestionCount
          : value <= 0
            ? suggestionCount - 1
            : value - 1
      );
    } else if (event.key === 'Escape') {
      if (!compact) event.preventDefault();
      setFocused(false);
      setActive(-1);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      if (active >= 0 && expanded) selectSuggestion(active);
      else {
        remember();
        setFocused(false);
        if (compact) {
          onNavigate?.();
          router.push(`/search?q=${encodeURIComponent(query.trim())}`);
        } else input.current?.blur();
      }
    }
  };
  useEffect(() => {
    if (active < 0) return;
    const option = document.getElementById(`${id}-option-${active}`);
    const list = option?.parentElement;
    if (!option || !list) return;
    // Scroll the suggestion list, never the page or the search field above it.
    if (option.offsetTop < list.scrollTop) list.scrollTop = option.offsetTop;
    else if (option.offsetTop + option.offsetHeight > list.scrollTop + list.clientHeight)
      list.scrollTop = option.offsetTop + option.offsetHeight - list.clientHeight;
  }, [active, id]);
  const updateFilters = (patch: Partial<SearchFilters>) => {
    setFilters((value) => ({ ...value, ...patch }));
    setActive(-1);
    setFocused(false);
  };
  const cards = search.hasCriteria
    ? search.items
    : (popular.data ?? []).filter((item) => item.Id && item.PlayAccess !== 'None');
  const top =
    search.hasCriteria && cards[0] && titleRelevance(cards[0].Name, search.settled) >= 600
      ? cards[0]
      : undefined;
  const status =
    search.hasCriteria && search.updating
      ? 'Searching your library…'
      : search.isSearchError
        ? 'Library search is unavailable.'
        : search.hasCriteria
          ? `${cards.length}${search.hasNextPage ? '+' : ''} ${cards.length === 1 ? 'match' : 'matches'}${search.settled ? ` for “${search.settled}”` : ''}${search.fuzzy ? ', including close matches' : ''}`
          : '';
  return (
    <div className={compact ? 'reel-search-compact' : 'reel-search-page'}>
      {!compact && (
        <header className="reel-search-heading">
          <h1>{personName ? `Featuring ${personName}` : 'Search'}</h1>
          <p>Movies, series and music. One search.</p>
        </header>
      )}
      <div className="reel-search-workspace">
        <div
          className="reel-search-field-wrap"
          onBlur={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget)) {
              // Let the receiving control finish its pointer click before collapsing
              // the inline suggestions and moving the controls beneath them.
              if (blurTimer.current) clearTimeout(blurTimer.current);
              blurTimer.current = setTimeout(() => setFocused(false), 180);
              setActive(-1);
            }
          }}
        >
          <div className="reel-search-field obsidian-glass-medium">
            <Search aria-hidden="true" className="size-5 shrink-0 text-text-secondary" />
            <label className="sr-only" htmlFor={`${id}-input`}>
              Search library
            </label>
            <input
              ref={input}
              id={`${id}-input`}
              type="search"
              role="combobox"
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
              enterKeyHint="search"
              maxLength={160}
              placeholder="Titles, artists, albums…"
              value={query}
              aria-autocomplete="list"
              aria-expanded={expanded}
              aria-controls={expanded ? `${id}-suggestions` : undefined}
              aria-activedescendant={
                expanded && active >= 0 && active < suggestionCount
                  ? `${id}-option-${active}`
                  : undefined
              }
              onFocus={() => {
                if (blurTimer.current) clearTimeout(blurTimer.current);
                setFocused(true);
              }}
              onClick={() => setFocused(true)}
              onChange={(event) => {
                setQuery(event.target.value);
                setFocused(true);
                setActive(-1);
              }}
              onCompositionStart={() => setComposing(true)}
              onCompositionEnd={() => setComposing(false)}
              onKeyDown={onKeyDown}
            />
            {query && (
              <Button
                variant="ghost"
                size="icon"
                aria-label="Clear search query"
                onClick={() => {
                  setQuery('');
                  setActive(-1);
                  input.current?.focus();
                }}
              >
                <X aria-hidden="true" className="size-4" />
              </Button>
            )}
            {!compact && (
              <Button variant="bare" size="custom" aria-label="Submit search" className="reel-search-submit"
                onClick={() => { remember(); setFocused(false); input.current?.blur(); }}>
                <ArrowRight className="size-5" aria-hidden="true" />
              </Button>
            )}
          </div>
          {expanded && (
            <div
              id={`${id}-suggestions`}
              role="listbox"
              aria-label="Search suggestions"
              className={
                compact
                  ? 'reel-search-suggestions is-compact'
                  : 'reel-search-suggestions reel-overlay'
              }
            >
              {suggestions.map((item, index) => (
                <div
                  role="option"
                  aria-selected={active === index}
                  id={`${id}-option-${index}`}
                  key={item.Id}
                  className="reel-search-suggestion"
                  onPointerDown={(event) => event.preventDefault()}
                  onPointerMove={() => setActive(index)}
                  onClick={() => selectSuggestion(index)}
                >
                  <SearchArt
                    item={item}
                    server={search.server?.url}
                    token={search.session?.accessToken}
                  />
                  <span>
                    <strong>{item.Name}</strong>
                    <small>
                      {[
                        searchTypeLabel(item),
                        item.SeriesName || item.AlbumArtist,
                        item.ProductionYear
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </small>
                  </span>
                  <ArrowRight className="size-4 shrink-0" aria-hidden="true" />
                </div>
              ))}
              {recent.map((term, index) => (
                <div
                  role="option"
                  aria-selected={active === index + suggestions.length}
                  id={`${id}-option-${index + suggestions.length}`}
                  key={term}
                  className="reel-search-suggestion"
                  onPointerDown={(event) => event.preventDefault()}
                  onPointerMove={() => setActive(index + suggestions.length)}
                  onClick={() => selectSuggestion(index + suggestions.length)}
                >
                  <Clock3 className="size-4" aria-hidden="true" />
                  <span>
                    <strong>{term}</strong>
                    <small>Recent search</small>
                  </span>
                  <ArrowRight className="size-4" aria-hidden="true" />
                </div>
              ))}
            </div>
          )}
        </div>
        {!compact && (
          <>
            <div className="reel-search-types" role="group" aria-label="Media type">
              {SEARCH_TYPES.map(([type, label]) => (
                <Button
                  key={type}
                  variant="bare"
                  size="custom"
                  aria-pressed={filters.type === type}
                  onClick={() => updateFilters({ type })}
                >
                  {label}
                </Button>
              ))}
            </div>
            <div className="reel-search-filters" role="group" aria-label="Search filters">
              <Select
                value={filters.genre || 'all'}
                onValueChange={(value) => updateFilters({ genre: value === 'all' ? '' : value })}
              >
                <SelectTrigger aria-label="Genre">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All genres</SelectItem>
                  {Array.from(
                    new Set([
                      ...(facets.data?.Genres ?? []),
                      ...(filters.genre ? [filters.genre] : [])
                    ])
                  )
                    .sort()
                    .map((genre) => (
                      <SelectItem key={genre} value={genre}>
                        {genre}
                      </SelectItem>
                    ))}
                </SelectContent>
              </Select>
              <Select
                value={filters.year || 'all'}
                onValueChange={(value) => updateFilters({ year: value === 'all' ? '' : value })}
              >
                <SelectTrigger aria-label="Year">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Any year</SelectItem>
                  {Array.from(
                    new Set([
                      ...(facets.data?.Years ?? []).map(String),
                      ...(filters.year ? [filters.year] : [])
                    ])
                  )
                    .sort((a, b) => Number(b) - Number(a))
                    .map((year) => (
                      <SelectItem key={year} value={year}>
                        {year}
                      </SelectItem>
                    ))}
                </SelectContent>
              </Select>
              <Button
                variant={filters.favorites ? 'secondary' : 'ghost'}
                aria-pressed={filters.favorites}
                onClick={() => updateFilters({ favorites: !filters.favorites })}
              >
                Favorites
              </Button>
              {(filters.genre ||
                filters.year ||
                filters.favorites ||
                filters.personId ||
                filters.type !== 'all') && (
                <Button
                  variant="ghost"
                  onClick={() => updateFilters({ ...DEFAULT_SEARCH_FILTERS, personId: undefined })}
                >
                  Clear filters
                </Button>
              )}
            </div>
          </>
        )}
      </div>
      <p role="status" aria-live="polite" aria-atomic="true" className="reel-search-status">
        {status}
      </p>
      {search.isSearchError && (
        <div className="reel-search-message">
          <h2>Couldn’t reach your library</h2>
          <p>Check your connection and try again.</p>
          <Button variant="secondary" onClick={() => void search.refetch()}>
            Retry search
          </Button>
        </div>
      )}
      {compact ? (
        <>
          <Button
            variant="secondary"
            className="mt-3 w-full"
            onClick={() => {
              remember();
              onNavigate?.();
              router.push(
                query.trim() ? `/search?q=${encodeURIComponent(query.trim())}` : '/search'
              );
            }}
          >
            Open full search <ArrowRight className="size-4" aria-hidden="true" />
          </Button>
          <p className="mt-3 text-xs text-text-secondary">Use ↑ ↓ to choose, Enter to open.</p>
        </>
      ) : (
        <>
          {!search.hasCriteria && history.values.length > 0 && (
            <section className="reel-search-recents">
              <div className="reel-search-section-heading">
                <h2>Recent searches</h2>
                <Button
                  variant="ghost"
                  onClick={() => {
                    history.clear();
                    input.current?.focus();
                  }}
                >
                  Clear history
                </Button>
              </div>
              <div>
                {history.values.map((term, index) => (
                  <span key={term}>
                    <Button
                      variant="ghost"
                      onClick={() => {
                        setQuery(term);
                        input.current?.focus();
                      }}
                    >
                      <Clock3 className="size-4" aria-hidden="true" />
                      {term}
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={`Remove ${term} from recent searches`}
                      ref={(button) => {
                        if (button) recentRemoveButtons.current.set(term, button);
                        else recentRemoveButtons.current.delete(term);
                      }}
                      onClick={() => {
                        const adjacentTerm = history.values[index + 1] ?? history.values[index - 1];
                        const adjacent = adjacentTerm ? recentRemoveButtons.current.get(adjacentTerm) : undefined;
                        history.remove(term);
                        (adjacent ?? input.current)?.focus();
                      }}
                    >
                      <X className="size-3.5" aria-hidden="true" />
                    </Button>
                  </span>
                ))}
              </div>
            </section>
          )}
          {!search.hasCriteria && (
            <div className="reel-search-section-heading">
              <div>
                <h2>
                  {cards.length ? 'Highly rated in your library' : 'Your library, within reach'}
                </h2>
                {cards.length === 0 && (
                  <p>Search a title or choose a media type to start exploring.</p>
                )}
              </div>
            </div>
          )}
          {top && (
            <section className="reel-search-top">
              <h2>Top match</h2>
              <Link data-reel-return-focus={top.Id} href={searchItemHref(top)} onClick={remember} className="obsidian-glass-subtle">
                <SearchArt
                  item={top}
                  server={search.server?.url}
                  token={search.session?.accessToken}
                />
                <span>
                  <small>{searchTypeLabel(top)}</small>
                  <strong>{top.Name}</strong>
                  <span>
                    {[
                      top.SeriesName || top.AlbumArtist,
                      top.ProductionYear,
                      top.Genres?.slice(0, 3).join(', ')
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                </span>
                <ArrowRight aria-hidden="true" className="size-5 shrink-0" />
              </Link>
            </section>
          )}
          <div aria-label="Library results" className="reel-search-grid">
            {cards
              .filter((item) => item.Id !== top?.Id)
              .map((item) => (
                <SearchCard
                  key={item.Id}
                  item={item}
                  server={search.server?.url}
                  token={search.session?.accessToken}
                  onChoose={remember}
                />
              ))}
          </div>
          {!search.isSearchError && !search.updating && search.hasCriteria && cards.length === 0 && (
            <div className="reel-search-message">
              <Search className="size-8 text-text-secondary" aria-hidden="true" />
              <h2>No matches{search.settled ? ` for “${search.settled}”` : ''}</h2>
              <p>Try a shorter title, another spelling, or fewer filters.</p>
              <Button
                variant="secondary"
                onClick={() => {
                  setFilters({ ...DEFAULT_SEARCH_FILTERS, personId: undefined });
                  setQuery('');
                  input.current?.focus();
                }}
              >
                Reset search
              </Button>
            </div>
          )}
          {search.hasNextPage && (
            <div className="mt-8 text-center">
              {search.isFetchNextPageError && (
                <p role="alert" className="mb-3 text-sm text-text-secondary">
                  Couldn’t load more results.
                </p>
              )}
              <Button
                variant="secondary"
                disabled={search.updating || search.isFetchingNextPage}
                onClick={() => void search.fetchNextPage()}
              >
                {search.isFetchingNextPage
                  ? 'Loading more…'
                  : search.isFetchNextPageError ? 'Retry loading more results' : 'Show more results'}
              </Button>
            </div>
          )}
          {seerr.data?.enabled && (
            <section className="reel-search-external">
              <div className="reel-search-section-heading">
                <div>
                  <h2>Beyond your library</h2>
                  <p>Movies and series from Seerr. Request permissions apply.</p>
                </div>
                <Button
                  variant={external ? 'secondary' : 'ghost'}
                  aria-pressed={external}
                  onClick={() => setExternal(!external)}
                >
                  {external ? 'Hide external results' : 'Include external results'}
                </Button>
              </div>
              {external && !canSearchExternal && (
                <p className="text-sm text-text-secondary">
                  External results support title and movie or series filters. Clear the other
                  filters to see them.
                </p>
              )}
              {external && externalSearch.isError && (
                <p className="text-sm text-text-secondary">
                  Seerr is unavailable. Your library results are ready.{' '}
                  <Button variant="ghost" onClick={() => void externalSearch.refetch()}>
                    Retry external search
                  </Button>
                </p>
              )}
              {external && externalSearch.isFetching && (
                <p className="text-sm text-text-secondary" role="status">
                  Searching beyond your library…
                </p>
              )}
              {canSearchExternal && search.settled.length < 2 && (
                <p className="text-sm text-text-secondary">
                  Enter at least two characters to search beyond your library.
                </p>
              )}
              {canSearchExternal &&
                externalSearch.isSuccess &&
                externalSearch.data.items.length === 0 && (
                  <p className="text-sm text-text-secondary">
                    No additional movies or series found on Seerr.
                  </p>
                )}
              {canSearchExternal && (
                <div className="reel-search-grid">
                  {externalSearch.data?.items
                    .filter(
                      (item) =>
                        (filters.type === 'all' ||
                          item.mediaType === (filters.type === 'Movie' ? 'movie' : 'tv')) &&
                        !search.items.some(
                          (local) =>
                            (item.mediaType === 'movie'
                              ? local.Type === 'Movie'
                              : local.Type === 'Series') &&
                            Number(local.ProviderIds?.Tmdb ?? local.ProviderIds?.tmdb) ===
                              item.tmdbId
                        )
                    )
                    .map((item) => (
                      <Link
                        data-reel-return-focus={`seerr:${item.mediaType}:${item.tmdbId}`}
                        className="reel-search-card"
                        key={`${item.mediaType}:${item.tmdbId}`}
                        href={`/discover/${item.mediaType}/${item.tmdbId}`}
                        onClick={remember}
                      >
                        <JellyfinImage
                          src={item.posterUrl}
                          alt=""
                          fallbackLabel={item.title}
                          className="reel-search-art"
                        />
                        <strong>{item.title}</strong>
                        <span>
                          {item.mediaType === 'movie' ? 'Movie' : 'Series'}
                          {item.releaseYear ? ` · ${item.releaseYear}` : ''}
                        </span>
                        <small>
                          {item.availability === 'requestable'
                            ? seerr.data?.canRequest
                              ? 'External · Request available'
                              : 'External · View details'
                            : `External · ${item.availability.replaceAll('_', ' ')}`}
                        </small>
                      </Link>
                    ))}
                </div>
              )}
            </section>
          )}
        </>
      )}
    </div>
  );
}
function SearchArt({
  item,
  server,
  token
}: {
  item: BaseItemDto;
  server?: string;
  token?: string;
}) {
  const image = getItemImageUrl(server, token, item);
  return (
    <JellyfinImage
      src={image.url}
      srcSet={image.srcSet}
      sizes="(max-width: 599px) 46vw, (max-width: 899px) 30vw, (max-width: 1199px) 22vw, 220px"
      blurhash={image.blurhash}
      alt=""
      fallbackLabel={item.Name ?? 'Title'}
      className={`reel-search-art ${item.Type === 'MusicArtist' ? 'is-artist' : ['Audio', 'MusicAlbum', 'Playlist'].includes(item.Type ?? '') ? 'is-music' : item.Type === 'Episode' ? 'is-episode' : ''}`}
    />
  );
}
function SearchCard({
  item,
  server,
  token,
  onChoose
}: {
  item: BaseItemDto;
  server?: string;
  token?: string;
  onChoose: () => void;
}) {
  return (
    <Link data-reel-return-focus={item.Id} href={searchItemHref(item)} onClick={onChoose} className="reel-search-card">
      <SearchArt item={item} server={server} token={token} />
      <strong>{item.Name}</strong>
      <span>{[searchTypeLabel(item), item.ProductionYear].filter(Boolean).join(' · ')}</span>
      {(item.SeriesName || item.AlbumArtist) && (
        <small>{item.SeriesName || item.AlbumArtist}</small>
      )}
    </Link>
  );
}
