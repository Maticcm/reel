import { describe, expect, it, vi } from 'vitest';
import {
  fetchSearchPage,
  normalizeSearch,
  rankSearchItems,
  searchItemHref,
  titleRelevance,
  DEFAULT_SEARCH_FILTERS
} from '../search';
import { fetchMusicSearch } from '../music-queries';
import { createJellyfinApi } from '../client';
import type { BaseItemDto } from '@jellyfin/sdk/lib/generated-client';

describe('unified search', () => {
  it('keeps exact and alternate titles above personalized prefix and fuzzy matches', () => {
    const items: BaseItemDto[] = [
      {
        Id: 'fuzzy',
        Name: 'Moanna',
        Genres: ['Drama'],
        UserData: { Key: 'x', IsFavorite: true, PlayCount: 100 },
        CommunityRating: 10
      },
      {
        Id: 'prefix',
        Name: 'Moana 2',
        Genres: ['Drama'],
        UserData: { Key: 'x', IsFavorite: true },
        CommunityRating: 10
      },
      { Id: 'exact', Name: 'Moana' },
      { Id: 'alternate', Name: 'Vaiana', OriginalTitle: 'Moana' },
      { Id: 'hidden', Name: 'Moana', PlayAccess: 'None' },
      { Id: 'exact', Name: 'Duplicate' }
    ];
    expect(rankSearchItems(items, 'moana', ['Drama']).map((item) => item.Id)).toEqual([
      'exact',
      'alternate',
      'prefix',
      'fuzzy'
    ]);
    expect(normalizeSearch('  Amélie:  THE Film ')).toBe('amelie the film');
    expect(titleRelevance('Interstellar', 'interstelar')).toBe(200);
    expect(titleRelevance('Moana', 'm')).toBe(600);
    expect(titleRelevance('unrelated', 'xxxx')).toBe(0);
  });
  it('routes all music containers and tracks to the music experience', () => {
    expect(searchItemHref({ Id: 'artist', Type: 'MusicArtist' })).toBe('/music/artist/artist');
    expect(searchItemHref({ Id: 'playlist', Type: 'Playlist' })).toBe('/music/playlists/playlist');
    expect(searchItemHref({ Id: 'track', Type: 'Audio', AlbumId: 'album' })).toBe(
      '/music/album/album'
    );
    expect(searchItemHref({ Id: 'track', Type: 'Audio', Name: 'A song' })).toBe(
      '/music/search?q=A%20song'
    );
    expect(searchItemHref({ Id: 'season', Type: 'Season' })).toBe('/item/season');
  });
  it('sends real filters, minimal fields, bounded fallback and cancellation', async () => {
    const api = createJellyfinApi('https://search.test', 'fake');
    const get = vi
      .spyOn(api.axiosInstance, 'request')
      .mockResolvedValueOnce({ data: { Items: [], TotalRecordCount: 0 } })
      .mockResolvedValueOnce({
        data: {
          Items: [
            { Id: 'hit', Name: 'Interstellar' },
            { Id: 'wrong', Name: 'Internet' }
          ]
        }
      });
    const signal = new AbortController().signal;
    const page = await fetchSearchPage(
      api,
      'u',
      'interstelar',
      { ...DEFAULT_SEARCH_FILTERS, genre: 'Drama', year: '2014', favorites: true },
      0,
      signal
    );
    expect(page.items.map((item) => item.Id)).toEqual(['hit']);
    expect(page.fuzzy).toBe(true);
    expect(get).toHaveBeenCalledTimes(2);
    const config = get.mock.calls[0]![0]!;
    expect(config.signal).toBe(signal);
    expect(config.url).toContain('genres=Drama');
    expect(config.url).toContain('years=2014');
    expect(config.url).toContain('isFavorite=true');
    expect(config.url).not.toContain('MediaSources');
    expect(config.url).toContain('limit=60');
    get.mockRestore();
  });

  it('BH-59: prevents symbol-only queries from returning unfiltered Jellyfin catalog dumps while keeping literal symbol matches', async () => {
    const api = createJellyfinApi('https://search.test', 'fake');
    const spy = vi
      .spyOn(api.axiosInstance, 'request')
      .mockResolvedValueOnce({
        data: {
          Items: [
            { Id: 'm1', Name: '2 Fast 2 Furious', Type: 'Movie' },
            { Id: 'm2', Name: 'Beast Games', Type: 'Series' }
          ],
          TotalRecordCount: 155
        }
      })
      .mockResolvedValueOnce({
        data: {
          Items: [
            { Id: 'm3', Name: '2 Fast 2 Furious', Type: 'Movie' },
            { Id: 'm4', Name: '???', Type: 'Movie' }
          ],
          TotalRecordCount: 155
        }
      });

    const signal = new AbortController().signal;
    const noMatchPage = await fetchSearchPage(
      api,
      'u',
      '%%%$$$',
      DEFAULT_SEARCH_FILTERS,
      0,
      signal
    );
    expect(noMatchPage.items).toEqual([]);
    expect(noMatchPage.total).toBe(0);
    expect(noMatchPage.next).toBeUndefined();
    expect(noMatchPage.fuzzy).toBe(false);

    const literalPage = await fetchSearchPage(
      api,
      'u',
      '???',
      DEFAULT_SEARCH_FILTERS,
      0,
      signal
    );
    expect(literalPage.items.map((item) => item.Id)).toEqual(['m4']);
    expect(literalPage.total).toBe(1);
    expect(titleRelevance('???', '???')).toBe(700);
    expect(titleRelevance('2 Fast 2 Furious', '%%%$$$')).toBe(0);
    spy.mockRestore();
  });

  it('BH-59: filters unfiltered music search catalog dumps on symbol-only queries', async () => {
    const api = createJellyfinApi('https://search.test', 'fake');
    const spy = vi.spyOn(api.axiosInstance, 'request').mockResolvedValue({
      data: {
        Items: [
          { Id: 't1', Name: 'Unrelated Track', Type: 'Audio' },
          { Id: 't2', Name: '$$$ Remix', Type: 'Audio' }
        ]
      }
    });

    const signal = new AbortController().signal;
    const dumpRes = await fetchMusicSearch(api, 'u', '%%%$$$', signal);
    expect(dumpRes.tracks).toEqual([]);
    expect(dumpRes.albums).toEqual([]);
    expect(dumpRes.artists).toEqual([]);
    expect(dumpRes.playlists).toEqual([]);

    const literalRes = await fetchMusicSearch(api, 'u', '$$$', signal);
    expect(literalRes.tracks.map((t) => t.Id)).toEqual(['t2']);
    spy.mockRestore();
  });
});
