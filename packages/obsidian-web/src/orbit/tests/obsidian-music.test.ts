import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { BaseItemKind, type BaseItemDto } from '@jellyfin/sdk/lib/generated-client';
import {
  buildMusicStreamUrl,
  getTrackArtistLabel,
  groupTracksByDisc,
  normalizeMusicGenres,
  sortAlbumTracks
} from '@/lib/jellyfin/music-queries';
import {
  pauseActiveMusicIfPlaying,
  pauseActiveVideoIfPlaying,
  useMusicPlayerStore
} from '@/store/music-player-store';
import { usePlaybackStore } from '@/store/playback-store';
import { closeOrbitDb, openOrbitDb } from '../storage/db';
import { OrbitRepository } from '../storage/repositories';
import { OrbitMusicRepository } from '../music/repository';
import { OrbitAuthError } from '../ingestion/jellyfin-auth';
import { getOrbitMusicService, OrbitMusicService } from '../music/service';
import type { VerifiedJellyfinUser } from '../core/types';

const tempDirs: string[] = [];

afterEach(() => {
  closeOrbitDb();
  useMusicPlayerStore.setState({
    queue: [],
    currentIndex: -1,
    playing: false,
    shuffle: false,
    repeatMode: 'off',
    error: null
  });
  usePlaybackStore.setState({
    item: null,
    paused: true
  });
  for (const dir of tempDirs.splice(0, tempDirs.length)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

function makeTrack(partial: Partial<BaseItemDto> & { Id: string; Name: string }): BaseItemDto {
  return {
    Type: BaseItemKind.Audio,
    MediaType: 'Audio',
    RunTimeTicks: 180 * 10_000_000,
    ...partial
  };
}

describe('Obsidian Music metadata, sorting, and player store', () => {
  it('sorts multi-disc tracks properly and handles missing tags & compilation albums gracefully', () => {
    const raw: BaseItemDto[] = [
      makeTrack({ Id: 't4', Name: 'Disc 2 Opener', ParentIndexNumber: 2, IndexNumber: 1 }),
      makeTrack({ Id: 't2', Name: 'Unnumbered Track', ParentIndexNumber: null, IndexNumber: null, Artists: [] }),
      makeTrack({ Id: 't1', Name: 'Intro', ParentIndexNumber: 1, IndexNumber: 1, Artists: ['Artist A'] }),
      makeTrack({ Id: 't3', Name: 'Disc 2 Second', ParentIndexNumber: 2, IndexNumber: 2, AlbumArtist: 'Various Artists', Artists: ['Guest B'] }),
      makeTrack({ Id: 't1b', Name: 'Duplicate Name', ParentIndexNumber: 1, IndexNumber: 2 })
    ];

    const sorted = sortAlbumTracks(raw);
    expect(sorted.map((t) => t.Id)).toEqual(['t1', 't1b', 't2', 't4', 't3']);

    const groups = groupTracksByDisc(raw);
    expect(groups).toHaveLength(2);
    expect(groups.map((g) => g.label)).toEqual(['Disc 1', 'Disc 2']);
    expect(groups[0]!.tracks.map((t) => t.Id)).toEqual(['t1', 't1b', 't2']);
    expect(groups[1]!.tracks.map((t) => t.Id)).toEqual(['t4', 't3']);

    expect(getTrackArtistLabel(raw[1]!)).toBe('Unknown Artist');
    expect(getTrackArtistLabel(raw[3]!)).toBe('Guest B');
    expect(getTrackArtistLabel({ AlbumArtists: [{ Name: 'Compilation Crew' }] })).toBe('Compilation Crew');

    const primaryUrl = buildMusicStreamUrl('https://jf.local', 'tok-99', 'dev-1', 'u-1', 't-1', false);
    expect(primaryUrl).toContain('ApiKey=tok-99');
    expect(primaryUrl).not.toContain('api_key=');

    const fallbackUrl = buildMusicStreamUrl('https://jf.local', 'tok-99', 'dev-1', 'u-1', 't-1', true);
    expect(fallbackUrl).toContain('ApiKey=tok-99');
    expect(fallbackUrl).toContain('AudioBitRate=320000');

    expect(
      normalizeMusicGenres([
        'Electronic; Dance-Pop; House Music',
        'electronic, Synthwave',
        'A Very Long Unreasonably Verbose Compound Genre Label That Exceeds Limit'
      ])
    ).toEqual(['Electronic', 'Dance-Pop', 'House Music', 'Synthwave']);
  });

  it('handles playNext, addToQueue, reorderQueue, repeat modes, shuffle, and mutual playback pause', () => {
    const a = makeTrack({ Id: 'a', Name: 'Track A' });
    const b = makeTrack({ Id: 'b', Name: 'Track B' });
    const c = makeTrack({ Id: 'c', Name: 'Track C' });
    const d = makeTrack({ Id: 'd', Name: 'Track D' });

    const store = useMusicPlayerStore.getState();
    expect(store.hydrated).toBe(false);
    store.playQueue([a, b], 0);
    expect(useMusicPlayerStore.getState().playing).toBe(true);

    // Queue manipulation
    store.playNext(c);
    expect(useMusicPlayerStore.getState().queue.map((t) => t.Id)).toEqual(['a', 'c', 'b']);

    store.addToQueue(d);
    expect(useMusicPlayerStore.getState().queue.map((t) => t.Id)).toEqual(['a', 'c', 'b', 'd']);

    store.reorderQueue(1, 2);
    expect(useMusicPlayerStore.getState().queue.map((t) => t.Id)).toEqual(['a', 'b', 'c', 'd']);

    // Repeat one keeps current track on auto advance
    store.setRepeatMode('one');
    store.next(true);
    expect(useMusicPlayerStore.getState().currentIndex).toBe(0);

    // Manual next moves forward, repeat off stops at end
    store.setRepeatMode('off');
    useMusicPlayerStore.setState({ currentIndex: 3, playing: true });
    store.next(true);
    expect(useMusicPlayerStore.getState().playing).toBe(false);

    // Repeat all wraps to index 0
    store.setRepeatMode('all');
    store.next(false);
    expect(useMusicPlayerStore.getState().currentIndex).toBe(0);
    expect(useMusicPlayerStore.getState().playing).toBe(true);

    // Mutual playback coordination: video pause / music pause
    pauseActiveMusicIfPlaying();
    expect(useMusicPlayerStore.getState().playing).toBe(false);

    usePlaybackStore.setState({ paused: false, item: { Id: 'vid-1', Name: 'Movie' } });
    pauseActiveVideoIfPlaying();
    expect(usePlaybackStore.getState().paused).toBe(true);
  });
});

describe('ORBIT Music isolated recommendation domain', () => {
  it('separates music taste profiles from video profiles and never contacts Seerr', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'orbit-music-test-'));
    tempDirs.push(dir);
    const db = openOrbitDb(path.join(dir, 'orbit.sqlite'));
    const videoRepo = new OrbitRepository(db);
    const musicRepo = new OrbitMusicRepository(db);
    const service = new OrbitMusicService(musicRepo);

    const user: VerifiedJellyfinUser = {
      serverUrl: 'http://mock-music.local',
      serverKey: 'srv-music',
      serverId: 'srv-music',
      serverName: 'MockMusic',
      userId: 'user-1',
      username: 'listener',
      isAdmin: false,
      policyHash: 'policy-abc'
    };

    // Seed an existing Movie/Series taste profile in ORBIT video domain to prove zero cross-pollination.
    db.prepare(
      'INSERT INTO orbit_user_profiles (server_key, user_id, model_version, profile_json, confidence_score, updated_at) VALUES (?, ?, ?, ?, ?, ?)'
    ).run(
      user.serverKey,
      user.userId,
      'v1',
      JSON.stringify({ tasteVector: { 'genre:sci-fi': 10, 'genre:horror': 8 } }),
      0.8,
      Date.now()
    );

    // Enable Seerr in config to verify Music domain NEVER reads or calls Seerr.
    videoRepo.saveSeerrConfig({
      ...videoRepo.getSeerrConfig(user.serverKey),
      enabled: true,
      baseUrl: 'http://seerr.forbidden.local',
      apiKeyEnc: 'enc-dummy'
    });

    const requestedUrls: string[] = [];
    const items: BaseItemDto[] = [
      {
        Id: 'artist-1',
        Name: 'Midnight Telemetry',
        Type: BaseItemKind.MusicArtist,
        Genres: ['Ambient', 'Electronic'],
        DateCreated: '2026-01-10T00:00:00Z',
        UserData: { Key: 'artist-1', IsFavorite: true }
      },
      {
        Id: 'artist-2',
        Name: 'Acoustic Horizon',
        Type: BaseItemKind.MusicArtist,
        Genres: ['Jazz'],
        DateCreated: '2026-01-12T00:00:00Z'
      },
      {
        Id: 'album-1',
        Name: 'Signal Drift',
        Type: BaseItemKind.MusicAlbum,
        AlbumArtist: 'Midnight Telemetry',
        Artists: ['Midnight Telemetry'],
        ArtistItems: [{ Id: 'artist-1', Name: 'Midnight Telemetry' }],
        Genres: ['Ambient'],
        ProductionYear: 2025,
        DateCreated: '2026-01-11T00:00:00Z'
      },
      {
        Id: 'album-2',
        Name: 'Brass Solitude',
        Type: BaseItemKind.MusicAlbum,
        AlbumArtist: 'Acoustic Horizon',
        Artists: ['Acoustic Horizon'],
        ArtistItems: [{ Id: 'artist-2', Name: 'Acoustic Horizon' }],
        Genres: ['Jazz'],
        ProductionYear: 2024,
        DateCreated: '2026-01-08T00:00:00Z'
      },
      makeTrack({
        Id: 'track-1',
        Name: 'Glass Resonance',
        AlbumId: 'album-1',
        Album: 'Signal Drift',
        Artists: ['Midnight Telemetry'],
        ArtistItems: [{ Id: 'artist-1', Name: 'Midnight Telemetry' }],
        Genres: ['Ambient'],
        UserData: { Key: 'track-1', Played: true, IsFavorite: true, PlayCount: 6, LastPlayedDate: new Date().toISOString() }
      }),
      makeTrack({
        Id: 'track-2',
        Name: 'Warm Sine',
        AlbumId: 'album-1',
        Album: 'Signal Drift',
        Artists: ['Midnight Telemetry'],
        ArtistItems: [{ Id: 'artist-1', Name: 'Midnight Telemetry' }],
        Genres: ['Ambient', 'Electronic']
      }),
      makeTrack({
        Id: 'track-3',
        Name: 'Blue Quartet',
        AlbumId: 'album-2',
        Album: 'Brass Solitude',
        Artists: ['Acoustic Horizon'],
        ArtistItems: [{ Id: 'artist-2', Name: 'Acoustic Horizon' }],
        Genres: ['Jazz']
      })
    ];

    const mockFetch = (async (input: string | URL | Request) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      requestedUrls.push(url);
      return new Response(
        JSON.stringify({ Items: items, TotalRecordCount: items.length }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }) as typeof fetch;

    service.recordEvent(user, {
      eventType: 'music_play_complete',
      itemId: 'track-1'
    });

    const home = await service.getMusicRecommendations(user, 'token-1', {
      forceRefresh: true,
      fetchImpl: mockFetch
    });

    expect(home.domain).toBe('music');
    expect(home.itemCount).toBe(items.length);
    expect(home.shelves.length).toBeGreaterThan(0);

    // Zero Seerr calls, zero Movie/Series contamination
    expect(requestedUrls.every((u) => !u.includes('seerr') && !u.includes('/api/v1/'))).toBe(true);
    const allRecIds = home.shelves.flatMap((s) => s.items.map((e) => e.item.Id));
    expect(allRecIds.length).toBeGreaterThan(0);
    expect(home.shelves.every((s) => s.items.every((e) => ['Audio', 'MusicAlbum', 'MusicArtist'].includes(e.kind)))).toBe(true);

    const savedProfile = musicRepo.getMusicProfile(user.serverKey, user.userId);
    expect(savedProfile?.tasteVector['mgenre:sci-fi']).toBeUndefined();
    expect(savedProfile?.tasteVector['mgenre:ambient']).toBeGreaterThan(0);

    // Negative feedback filters disliked album out
    service.submitFeedback(user, 'album-2', 'not_interested');
    const afterDislike = await service.getMusicRecommendations(user, 'token-1', {
      forceRefresh: false,
      fetchImpl: mockFetch
    });
    const albumsAfter =
      afterDislike.shelves.find((s) => s.id === 'albums_you_might_like')?.items.map((e) => e.item.Id) ?? [];
    expect(albumsAfter).not.toContain('album-2');
  });

  it('rolls back the catalog when writing its sync state fails and allows a clean retry', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'orbit-music-atomic-test-'));
    tempDirs.push(dir);
    const db = openOrbitDb(path.join(dir, 'orbit.sqlite'));
    const repo = new OrbitMusicRepository(db);
    const service = new OrbitMusicService(repo);
    const user: VerifiedJellyfinUser = {
      serverUrl: 'http://mock-music.local',
      serverKey: 'srv-atomic',
      serverId: 'srv-atomic',
      serverName: 'MockMusic',
      userId: 'atomic-user',
      username: 'listener',
      isAdmin: false,
      policyHash: 'atomic-policy'
    };
    const catalog = () => repo.getAccessibleMusicCatalog(user.serverKey, user.userId)
      .map(({ feature }) => ({ id: feature.itemId, title: feature.title }))
      .sort((a, b) => a.id.localeCompare(b.id));
    const syncState = () => repo.getSyncState(user.serverKey, user.userId);
    const retained = makeTrack({ Id: 'original', Name: 'Original Track' });
    const removed = makeTrack({ Id: 'retired', Name: 'Retired Track' });
    await service.getMusicRecommendations(user, 'fixture-token', {
      forceRefresh: true,
      fetchImpl: async () => Response.json({ Items: [retained, removed], TotalRecordCount: 2 })
    });
    const previousCatalog = catalog();
    const previousSyncState = syncState();
    expect(previousSyncState?.itemCount).toBe(2);

    db.exec(`
      CREATE TEMP TRIGGER fail_scan_metadata
      BEFORE UPDATE ON orbit_music_sync_state
      BEGIN
        SELECT RAISE(ABORT, 'fixture metadata write failure');
      END;
    `);
    const changed = { ...retained, Name: 'Updated Track Title' };
    const newTracks = [
      changed,
      makeTrack({ Id: 'new-a', Name: 'New Track A' }),
      makeTrack({ Id: 'new-b', Name: 'New Track B' })
    ];
    const refresh = () => service.getMusicRecommendations(user, 'fixture-token', {
      forceRefresh: true,
      fetchImpl: async () => Response.json({ Items: newTracks, TotalRecordCount: newTracks.length })
    });

    await expect(refresh()).rejects.toThrow('Jellyfin music catalog refresh failed.');
    expect(catalog()).toEqual(previousCatalog);
    expect(syncState()).toEqual(previousSyncState);
    const newFeature = db.prepare('SELECT item_id FROM orbit_music_features WHERE server_key = ? AND item_id = ?');
    expect(newFeature.get(user.serverKey, 'new-a')).toBeUndefined();
    expect(newFeature.get(user.serverKey, 'new-b')).toBeUndefined();

    db.exec('DROP TRIGGER fail_scan_metadata');
    await expect(refresh()).resolves.toMatchObject({ itemCount: 3 });
    expect(syncState()?.itemCount).toBe(3);
    expect(catalog()).toEqual([
      { id: 'new-a', title: 'New Track A' },
      { id: 'new-b', title: 'New Track B' },
      { id: 'original', title: 'Updated Track Title' }
    ]);
  });

  it.each([200, 503])('queues a manual catalog scan after an earlier scan returns %i', async (status) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'orbit-music-overlap-test-'));
    tempDirs.push(dir);
    const service = getOrbitMusicService(path.join(dir, 'orbit.sqlite'));
    const user: VerifiedJellyfinUser = {
      serverUrl: 'http://mock-music.local',
      serverKey: 'srv-overlap',
      serverId: 'srv-overlap',
      serverName: 'MockMusic',
      userId: 'overlap-user',
      username: 'listener',
      isAdmin: false,
      policyHash: 'overlap-policy'
    };
    const original = makeTrack({ Id: 'original', Name: 'Original Track' });
    const newTrack = makeTrack({ Id: 'new-track', Name: 'New Track' });
    const reply = Promise.withResolvers<Response>();
    const older = service.getMusicRecommendations(user, 'fixture-token', {
      forceRefresh: true,
      fetchImpl: () => reply.promise
    });

    let newerScans = 0;
    const newer = service.getMusicRecommendations(user, 'fixture-token', {
      forceRefresh: true,
      fetchImpl: async () => {
        newerScans++;
        return Response.json({ Items: [original, newTrack], TotalRecordCount: 2 });
      }
    });
    const newerScansBeforeReply = newerScans;
    reply.resolve(Response.json({ Items: [original], TotalRecordCount: 1 }, { status }));
    if (status === 503) {
      await expect(older).rejects.toThrow('Jellyfin music catalog refresh failed.');
    } else {
      await expect(older).resolves.toMatchObject({ itemCount: 1 });
    }
    await expect(newer).resolves.toMatchObject({ itemCount: 2 });
    expect(newerScansBeforeReply).toBe(0);
    expect(newerScans).toBe(1);
    expect(service.repo.getSyncState(user.serverKey, user.userId)?.itemCount).toBe(2);
    expect(service.repo.getAccessibleMusicCatalog(user.serverKey, user.userId).map((entry) => entry.feature.itemId))
      .toEqual(expect.arrayContaining(['original', 'new-track']));
  });

  it('reports explicit catalog refresh failures and preserves the snapshot for ordinary loads', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'orbit-music-refresh-test-'));
    tempDirs.push(dir);
    const service = getOrbitMusicService(path.join(dir, 'orbit.sqlite'));
    const user: VerifiedJellyfinUser = {
      serverUrl: 'http://mock-music.local',
      serverKey: 'srv-refresh',
      serverId: 'srv-refresh',
      serverName: 'MockMusic',
      userId: 'refresh-user',
      username: 'listener',
      isAdmin: false,
      policyHash: 'refresh-policy'
    };
    const track = makeTrack({ Id: 'cached-track', Name: 'Cached Track' });
    const successfulScan = async () => Response.json({ Items: [track], TotalRecordCount: 1 });
    await service.getMusicRecommendations(user, 'fixture-token', { fetchImpl: successfulScan });

    const snapshot = service.repo.getSyncState(user.serverKey, user.userId)!;
    const staleTime = Date.now() - 11 * 60_000;
    service.repo.saveSyncState(user.serverKey, user.userId, staleTime, snapshot.itemCount, snapshot.policyHash);
    let failedScans = 0;
    const failScan = async () => {
      failedScans++;
      return Response.json({}, { status: 503 });
    };

    const cached = await service.getMusicRecommendations(user, 'fixture-token', { fetchImpl: failScan });
    expect(failedScans).toBe(1);
    expect(cached.itemCount).toBe(1);
    expect(cached.shelves.flatMap((shelf) => shelf.items.map((entry) => entry.item.Id))).toContain('cached-track');

    await expect(service.getMusicRecommendations(user, 'fixture-token', {
      forceRefresh: true,
      fetchImpl: failScan
    })).rejects.toThrow('Jellyfin music catalog refresh failed.');
    expect(failedScans).toBe(2);
    expect(service.repo.getSyncState(user.serverKey, user.userId)?.lastSyncAt).toBe(staleTime);
    expect(service.repo.getAccessibleMusicCatalog(user.serverKey, user.userId)).toHaveLength(1);
  });

  it('enforces redirect:error, rethrows 401 errors, coalesces syncs, recovers closed DBs, and avoids event ID collisions (BH-26, BH-27)', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'orbit-music-bh26-'));
    tempDirs.push(dir);
    const dbPath = path.join(dir, 'orbit.sqlite');
    const service = getOrbitMusicService(dbPath);

    const user: VerifiedJellyfinUser = {
      serverUrl: 'https://music.local',
      serverKey: 'srv-m-26',
      serverId: 'srv-m-26',
      serverName: 'Music',
      userId: 'u-26',
      username: 'u-26',
      isAdmin: false,
      policyHash: 'pol-26'
    };

    const seenRedirects: Array<RequestRedirect | undefined> = [];
    let fetchCount = 0;

    const okFetch = (async (_input: string | URL | Request, init?: RequestInit) => {
      seenRedirects.push(init?.redirect);
      fetchCount += 1;
      await new Promise((r) => setTimeout(r, 20));
      return new Response(
        JSON.stringify({
          Items: [makeTrack({ Id: 't-co', Name: 'Coalesced Track' })],
          TotalRecordCount: 1
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }) as typeof fetch;

    await Promise.all([
      service.getMusicRecommendations(user, 'tok-1', { fetchImpl: okFetch }),
      service.getMusicRecommendations(user, 'tok-1', { fetchImpl: okFetch })
    ]);
    expect(fetchCount).toBe(1);
    expect(seenRedirects).toEqual(['error']);

    // Force stale and return 401 -> must throw OrbitAuthError cleanly
    const authFailFetch = (async () => new Response('Unauthorized', { status: 401 })) as typeof fetch;
    await expect(
      service.getMusicRecommendations(user, 'expired', { forceRefresh: true, fetchImpl: authFailFetch })
    ).rejects.toBeInstanceOf(OrbitAuthError);

    // Rapid same-millisecond events without explicit eventId must all persist distinctly
    for (let i = 0; i < 5; i += 1) {
      service.recordEvent(user, { eventType: 'music_play_start', itemId: 't-co' });
    }
    expect(service.repo.getMusicEvents(user.serverKey, user.userId, 20)).toHaveLength(5);

    // Closing DB invalidates singleton cache cleanly
    closeOrbitDb(dbPath);
    const reopened = getOrbitMusicService(dbPath);
    expect(reopened !== service).toBe(true);
    expect(reopened.repo.getAccessibleMusicCatalog(user.serverKey, user.userId)).toHaveLength(1);
  });
});
