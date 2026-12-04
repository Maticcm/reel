import { describe, expect, it } from 'vitest';
import { QueryClient } from '@tanstack/react-query';
import type { BaseItemDto } from '@jellyfin/sdk/lib/generated-client';
import {
  belongsToSeason,
  canonicalMediaHref,
  cachedMediaPreview,
  chooseContinuation,
  episodeCode,
  formatMediaDate,
  isPlayableVideo,
  orderEpisodes,
  playbackHref,
  playbackLabel,
  safeTrailerUrl,
  uniqueItems
} from '../media-detail';

const episode = (
  id: string,
  season: number,
  number: number,
  patch: Partial<BaseItemDto> = {}
): BaseItemDto => ({
  Id: id,
  Type: 'Episode',
  Name: 'Same name',
  SeriesId: 'show',
  ParentIndexNumber: season,
  IndexNumber: number,
  ...patch
});

describe('media detail decisions', () => {
  it('respects explicit season IDs instead of matching unrelated season numbers', () => {
    const season: BaseItemDto = { Id: 'season-a', IndexNumber: 1 };
    expect(
      belongsToSeason({ Id: 'episode', SeasonId: 'season-b', ParentIndexNumber: 1 }, season)
    ).toBe(false);
    expect(
      belongsToSeason({ Id: 'episode', ParentId: 'season-b', ParentIndexNumber: 1 }, season)
    ).toBe(false);
    expect(belongsToSeason({ Id: 'episode', ParentIndexNumber: 1 }, season)).toBe(true);
    expect(belongsToSeason({ Id: 'episode', SeasonId: 'season-a' }, season)).toBe(true);
    expect(
      belongsToSeason({ Id: 'episode', ParentIndexNumber: 1 }, { Id: 'sparse-season' }, true)
    ).toBe(true);
    expect(belongsToSeason({ Id: 'episode', ParentIndexNumber: 1 }, { Id: 'sparse-season' })).toBe(
      false
    );
  });
  it('resolves music containers to their supported detail views', () => {
    expect(canonicalMediaHref({ Id: 'album', Type: 'MusicAlbum' })).toBe('/music/album/album');
    expect(canonicalMediaHref({ Id: 'artist', Type: 'MusicArtist' })).toBe('/music/artist/artist');
    expect(canonicalMediaHref({ Id: 'playlist', Type: 'Playlist', MediaType: 'Audio' })).toBe(
      '/music/playlists/playlist'
    );
    expect(canonicalMediaHref({ Id: 'playlist', Type: 'Playlist', MediaType: 'Video' })).toBeNull();
  });
  it('orders actual episode numbers, preserves duplicate titles and multi-part entries', () => {
    const result = orderEpisodes([
      episode('two', 2, 1),
      episode('one-b', 1, 2, { IndexNumberEnd: 3 }),
      episode('special', 0, 1),
      episode('one-a', 1, 1),
      episode('one-a', 1, 1)
    ]);
    expect(result.map((item) => item.Id)).toEqual(['special', 'one-a', 'one-b', 'two']);
    expect(episodeCode(result[0]!)).toBe('Specials E1');
    expect(episodeCode(result[2]!)).toBe('S1 E2-3');
  });
  it('uses resumable episodes before Next Up, then starts a regular season without history', () => {
    const special = episode('special', 0, 1);
    const first = episode('first', 1, 1);
    const next = episode('next', 2, 1);
    const resume = episode('resume', 1, 2, {
      UserData: { Key: 'resume', PlaybackPositionTicks: 100 }
    });
    expect(chooseContinuation([resume], [next], [special, first], 'show')?.Id).toBe('resume');
    expect(chooseContinuation([], [next], [special, first], 'show')?.Id).toBe('next');
    expect(chooseContinuation([], [], [special, first], 'show')?.Id).toBe('first');
    expect(
      chooseContinuation([episode('other', 1, 1, { SeriesId: 'other' })], [], [first], 'show')?.Id
    ).toBe('first');
  });
  it('never exposes direct playback for containers, placeholders, offline or restricted files', () => {
    for (const patch of [
      { Type: 'Season' },
      { Type: 'Series' },
      { IsPlaceHolder: true },
      { LocationType: 'Virtual' },
      { LocationType: 'Offline' },
      { PlayAccess: 'None' }
    ])
      expect(isPlayableVideo({ Id: 'item', Type: 'Movie', ...patch } as BaseItemDto)).toBe(false);
    expect(isPlayableVideo({ Id: 'movie', Type: 'Movie' })).toBe(true);
    expect(
      chooseContinuation([], [], [episode('missing', 1, 1, { IsPlaceHolder: true })], 'show')
    ).toBeNull();
  });
  it('restarts completed or out-of-range files and forwards actual resume ticks and version IDs', () => {
    const item: BaseItemDto = {
      Id: 'movie',
      Type: 'Movie',
      RunTimeTicks: 1000,
      UserData: { Key: 'movie', PlaybackPositionTicks: 400 }
    };
    expect(playbackLabel(item)).toBe('Resume');
    expect(playbackHref(item, 'source & 2')).toBe('/watch/movie?t=400&source=source+%26+2');
    expect(
      playbackHref({
        ...item,
        UserData: { Key: 'movie', Played: true, PlaybackPositionTicks: 950 }
      })
    ).toBe('/watch/movie?t=0');
    expect(playbackHref({ ...item, UserData: { Key: 'movie', PlaybackPositionTicks: 2000 } })).toBe(
      '/watch/movie?t=0'
    );
  });
  it('deduplicates recommendations by item ID and rejects untrusted trailer protocols', () => {
    expect(
      uniqueItems(
        [{ Id: 'a' }, { Id: 'a' }, { Id: 'current' }, { Id: 'hidden', PlayAccess: 'None' }, {}],
        'current'
      )
    ).toEqual([{ Id: 'a' }]);
    expect(safeTrailerUrl('javascript:alert(1)')).toBeNull();
    expect(safeTrailerUrl('https://example.com/trailer')).toBe('https://example.com/trailer');
    expect(formatMediaDate('bad date')).toBe('');
    expect(formatMediaDate('2025-01-12T00:00:00Z')).toContain('2025');
  });
  it('only uses cached previews from the same server and user', () => {
    const client = new QueryClient();
    client.setQueryData(['obsidian', 'home', 'server', 'other-user'], {
      latestMovies: [{ Id: 'film', Type: 'Movie', Name: 'Private' }]
    });
    expect(cachedMediaPreview(client, 'server', 'user', 'film')).toBeUndefined();
    client.setQueryData(['obsidian', 'home', 'server', 'user'], {
      latestMovies: [{ Id: 'film', Type: 'Movie', Name: 'Allowed' }]
    });
    expect(cachedMediaPreview(client, 'server', 'user', 'film')?.Name).toBe('Allowed');
    client.setQueryData(['reel', 'search', 'server', 'user', 'term'], {
      pages: [{ items: [{ Id: 'new-film', Type: 'Movie', Name: 'Search preview' }] }]
    });
    expect(cachedMediaPreview(client, 'server', 'user', 'new-film')?.Name).toBe('Search preview');
  });
});
