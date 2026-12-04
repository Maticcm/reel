import type { BaseItemDto } from '@jellyfin/sdk/lib/generated-client';
import {
  accumulateSparseVector,
  canonicalToken,
  clamp,
  cosineSparseVectors,
  exponentialDecay,
  normalizeSparseVector
} from '../core/normalization';
import type { SparseFeatureVector } from '../core/types';
import type {
  MusicFeatureRecord,
  MusicTasteProfile,
  MusicUserItemState,
  OrbitMusicEventType,
  OrbitMusicFeedbackType,
  OrbitMusicRecommendedEntry,
  OrbitMusicShelf,
  OrbitMusicShelfId
} from './types';

function buildMusicFeatureVector(f: MusicFeatureRecord): SparseFeatureVector {
  const raw: SparseFeatureVector = {
    [`kind:${f.kind.toLowerCase()}`]: 0.35
  };
  for (const artist of f.artistNames) {
    const t = canonicalToken(artist);
    if (t) raw[`artist:${t}`] = 1.6;
  }
  for (const genre of f.genres) {
    const t = canonicalToken(genre);
    if (t) raw[`mgenre:${t}`] = 1.4;
  }
  if (f.albumName) {
    const t = canonicalToken(f.albumName);
    if (t) raw[`album:${t}`] = 0.7;
  }
  if (f.productionYear && f.productionYear >= 1940) {
    raw[`era:${Math.floor(f.productionYear / 10) * 10}`] = 0.5;
  }
  return normalizeSparseVector(raw);
}

function hydrateMusicDto(feature: MusicFeatureRecord, userState: MusicUserItemState): BaseItemDto {
  let base: BaseItemDto;
  try {
    base = JSON.parse(feature.rawDtoJson) as BaseItemDto;
  } catch {
    base = { Id: feature.itemId, Name: feature.title, Type: feature.kind };
  }
  return {
    ...base,
    Id: feature.itemId,
    Name: base.Name ?? feature.title,
    Type: base.Type ?? feature.kind,
    UserData: {
      ...(base.UserData ?? {}),
      Key: feature.itemId,
      Played: userState.played,
      IsFavorite: userState.isFavorite,
      PlayCount: userState.playCount,
      LastPlayedDate: userState.lastPlayedMs
        ? new Date(userState.lastPlayedMs).toISOString()
        : base.UserData?.LastPlayedDate
    }
  };
}

export function buildMusicTasteProfile(input: {
  serverKey: string;
  userId: string;
  catalog: Array<{ feature: MusicFeatureRecord; userState: MusicUserItemState }>;
  events: Array<{ eventType: OrbitMusicEventType; itemId: string; timestamp: number }>;
  feedback: Map<string, OrbitMusicFeedbackType>;
  now?: number;
}): {
  profile: MusicTasteProfile;
  vectors: Map<string, SparseFeatureVector>;
} {
  const now = input.now ?? Date.now();
  const vectors = new Map<string, SparseFeatureVector>();
  const byId = new Map<string, { feature: MusicFeatureRecord; userState: MusicUserItemState }>();

  for (const entry of input.catalog) {
    byId.set(entry.feature.itemId, entry);
    vectors.set(entry.feature.itemId, buildMusicFeatureVector(entry.feature));
  }

  const tasteRaw: SparseFeatureVector = {};
  const negRaw: SparseFeatureVector = {};
  const displayNames = new Map<string, string>();
  const recentTracks: Array<{ id: string; ts: number }> = [];
  const favoriteTracks: string[] = [];

  for (const { feature, userState } of input.catalog) {
    const fb = input.feedback.get(feature.itemId);
    const vec = vectors.get(feature.itemId) ?? {};
    for (const g of feature.genres) displayNames.set(`mgenre:${canonicalToken(g)}`, g);
    for (const a of feature.artistNames) displayNames.set(`artist:${canonicalToken(a)}`, a);

    if (fb === 'dislike' || fb === 'not_interested') {
      accumulateSparseVector(negRaw, vec, 2.0);
      continue;
    }

    const ageMs = userState.lastPlayedMs ? Math.max(0, now - userState.lastPlayedMs) : 30 * 86_400_000;
    const decay = exponentialDecay(ageMs, 45);
    let signal = 0;
    if (userState.isFavorite) {
      signal += 2.6;
      if (feature.kind === 'Audio') favoriteTracks.push(feature.itemId);
    }
    if (userState.playCount > 0) {
      signal += Math.min(2.5, Math.log1p(userState.playCount) * 0.9);
    } else if (userState.played) {
      signal += 1.2;
    }
    if (fb === 'like') signal += 2.4;

    if (signal > 0) {
      accumulateSparseVector(tasteRaw, vec, signal * decay);
    }
    if (feature.kind === 'Audio' && userState.lastPlayedMs) {
      recentTracks.push({ id: feature.itemId, ts: userState.lastPlayedMs });
    }
  }

  for (const ev of input.events) {
    const vec = vectors.get(ev.itemId);
    if (!vec) continue;
    const decay = exponentialDecay(Math.max(0, now - ev.timestamp), 21);
    if (ev.eventType === 'music_play_complete' || ev.eventType === 'music_favorite') {
      accumulateSparseVector(tasteRaw, vec, 1.8 * decay);
      if (byId.get(ev.itemId)?.feature.kind === 'Audio') {
        recentTracks.push({ id: ev.itemId, ts: ev.timestamp });
      }
    } else if (ev.eventType === 'music_play_start') {
      accumulateSparseVector(tasteRaw, vec, 0.75 * decay);
      if (byId.get(ev.itemId)?.feature.kind === 'Audio') {
        recentTracks.push({ id: ev.itemId, ts: ev.timestamp });
      }
    } else if (ev.eventType === 'music_skip') {
      accumulateSparseVector(negRaw, vec, 0.75 * decay);
    }
  }

  const tasteVector = normalizeSparseVector(tasteRaw);
  const negativeVector = normalizeSparseVector(negRaw);

  const topGenres = Object.entries(tasteVector)
    .filter(([k, v]) => k.startsWith('mgenre:') && v > 0)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([k, w]) => ({ name: displayNames.get(k) ?? k.slice(7), weight: Math.round(w * 1000) / 1000 }));

  const topArtists = Object.entries(tasteVector)
    .filter(([k, v]) => k.startsWith('artist:') && v > 0)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([k, w]) => ({ name: displayNames.get(k) ?? k.slice(7), weight: Math.round(w * 1000) / 1000 }));

  recentTracks.sort((a, b) => b.ts - a.ts);
  const seenRecent = new Set<string>();
  const dedupRecent: string[] = [];
  for (const t of recentTracks) {
    if (!seenRecent.has(t.id)) {
      seenRecent.add(t.id);
      dedupRecent.push(t.id);
    }
  }

  return {
    profile: {
      serverKey: input.serverKey,
      userId: input.userId,
      tasteVector,
      negativeVector,
      topGenres,
      topArtists,
      recentTrackIds: dedupRecent.slice(0, 18),
      favoriteTrackIds: favoriteTracks.slice(0, 20),
      updatedAt: now
    },
    vectors
  };
}

function diversifyByArtist<T extends { feature: MusicFeatureRecord }>(
  items: T[],
  limit: number,
  maxPerArtist = 2
): T[] {
  const counts = new Map<string, number>();
  const picked: T[] = [];
  const deferred: T[] = [];
  for (const entry of items) {
    const key = (entry.feature.artistNames[0] ?? entry.feature.title).toLowerCase();
    const count = counts.get(key) ?? 0;
    if (count < maxPerArtist) {
      counts.set(key, count + 1);
      picked.push(entry);
      if (picked.length >= limit) break;
    } else {
      deferred.push(entry);
    }
  }
  while (picked.length < limit && deferred.length > 0) {
    picked.push(deferred.shift()!);
  }
  return picked;
}

export function assembleMusicShelves(input: {
  catalog: Array<{ feature: MusicFeatureRecord; userState: MusicUserItemState }>;
  profile: MusicTasteProfile;
  vectors: Map<string, SparseFeatureVector>;
  feedback: Map<string, OrbitMusicFeedbackType>;
  now?: number;
}): OrbitMusicShelf[] {
  const now = input.now ?? Date.now();
  const isExcluded = (id: string) => {
    const fb = input.feedback.get(id);
    return fb === 'dislike' || fb === 'not_interested';
  };
  const hasProfile = Object.keys(input.profile.tasteVector).length > 0;

  const scoreItem = (entry: { feature: MusicFeatureRecord; userState: MusicUserItemState }) => {
    const vec = input.vectors.get(entry.feature.itemId) ?? {};
    const pos = hasProfile ? clamp(cosineSparseVectors(vec, input.profile.tasteVector), 0, 1) : 0.45;
    const neg = clamp(cosineSparseVectors(vec, input.profile.negativeVector), 0, 1);
    const freshness =
      entry.feature.dateCreatedMs > 0
        ? exponentialDecay(Math.max(0, now - entry.feature.dateCreatedMs), 60)
        : 0.3;
    const favBoost = entry.userState.isFavorite ? 0.12 : 0;
    return 0.68 * pos + 0.20 * freshness + favBoost - 0.55 * neg;
  };

  const toEntry = (
    item: { feature: MusicFeatureRecord; userState: MusicUserItemState },
    shelfId: OrbitMusicShelfId,
    reason: string
  ): OrbitMusicRecommendedEntry => ({
    item: hydrateMusicDto(item.feature, item.userState),
    kind: item.feature.kind,
    shelfId,
    reason,
    userFeedback: input.feedback.get(item.feature.itemId) ?? null
  });

  const tracks = input.catalog.filter(
    (c) => c.feature.kind === 'Audio' && !isExcluded(c.feature.itemId)
  );
  const albums = input.catalog.filter(
    (c) => c.feature.kind === 'MusicAlbum' && !isExcluded(c.feature.itemId)
  );
  const artists = input.catalog.filter(
    (c) => c.feature.kind === 'MusicArtist' && !isExcluded(c.feature.itemId)
  );
  const byId = new Map(input.catalog.map((c) => [c.feature.itemId, c]));

  const shelves: OrbitMusicShelf[] = [];

  // 1. Made for You (hybrid tracks across artists)
  const madeForYouPool = diversifyByArtist(
    [...tracks].sort((a, b) => scoreItem(b) - scoreItem(a)),
    14,
    2
  );
  if (madeForYouPool.length > 0) {
    shelves.push({
      id: 'made_for_you',
      title: 'Made for You',
      subtitle: hasProfile
        ? 'Personalized mix balanced across your artists, genres, and recent listens'
        : 'Curated tracks from your accessible Jellyfin music library',
      items: madeForYouPool.map((t) => {
        const g = t.feature.genres[0];
        const a = t.feature.artistNames[0];
        return toEntry(
          t,
          'made_for_you',
          hasProfile && a && input.profile.topArtists.some((pa) => pa.name === a)
            ? `Features ${a}`
            : g
              ? `Matches your ${g} taste`
              : 'Curated from your music library'
        );
      })
    });
  }

  // 2. Recently Played
  const recentEntries = input.profile.recentTrackIds
    .map((id) => byId.get(id))
    .filter((c): c is NonNullable<typeof c> => Boolean(c && !isExcluded(c.feature.itemId)))
    .slice(0, 12);
  if (recentEntries.length > 0) {
    shelves.push({
      id: 'recently_played',
      title: 'Recently Played',
      subtitle: 'Jump back into tracks from your recent listening sessions',
      items: recentEntries.map((t) => toEntry(t, 'recently_played', 'Recently played'))
    });
  }

  // 3. Your Favorite Artists
  const favArtists = [...artists]
    .filter(
      (a) =>
        a.userState.isFavorite
        || input.profile.topArtists.some((pa) => pa.name.toLowerCase() === a.feature.title.toLowerCase())
    )
    .sort((a, b) => scoreItem(b) - scoreItem(a))
    .slice(0, 12);
  if (favArtists.length > 0) {
    shelves.push({
      id: 'favorite_artists',
      title: 'Your Favorite Artists',
      subtitle: 'Artists shaping your music taste profile',
      items: favArtists.map((a) =>
        toEntry(
          a,
          'favorite_artists',
          a.userState.isFavorite ? 'Favorited artist' : 'Top played artist'
        )
      )
    });
  }

  // 4. Because You Listened To <Seed>
  const seedTrackId = input.profile.favoriteTrackIds[0] ?? input.profile.recentTrackIds[0];
  const seedTrack = seedTrackId ? byId.get(seedTrackId) : undefined;
  if (seedTrack) {
    const seedVec = input.vectors.get(seedTrack.feature.itemId) ?? {};
    const simTracks = diversifyByArtist(
      tracks
        .filter((t) => t.feature.itemId !== seedTrack.feature.itemId)
        .map((t) => ({
          entry: t,
          sim: cosineSparseVectors(seedVec, input.vectors.get(t.feature.itemId) ?? {})
        }))
        .filter((x) => x.sim > 0.1)
        .sort((a, b) => b.sim - a.sim)
        .map((x) => x.entry),
      12,
      2
    );
    if (simTracks.length >= 2) {
      shelves.push({
        id: 'because_you_listened',
        title: `Because You Listened To ${seedTrack.feature.title}`,
        subtitle: 'Shared artist, genre, and sonic era connections',
        items: simTracks.map((t) =>
          toEntry(
            t,
            'because_you_listened',
            t.feature.genres[0]
              ? `Similar ${t.feature.genres[0]} vibe`
              : `Related to ${seedTrack.feature.title}`
          )
        )
      });
    }
  }

  // 5. Discover New Music (unplayed tracks)
  const unplayedTracks = diversifyByArtist(
    tracks
      .filter((t) => !t.userState.played && t.userState.playCount === 0)
      .sort((a, b) => scoreItem(b) - scoreItem(a)),
    14,
    2
  );
  if (unplayedTracks.length > 0) {
    shelves.push({
      id: 'discover_new_music',
      title: 'Discover New Music',
      subtitle: 'Fresh tracks in your library you haven’t spun yet',
      items: unplayedTracks.map((t) =>
        toEntry(
          t,
          'discover_new_music',
          t.feature.genres[0] ? `Unplayed ${t.feature.genres[0]} track` : 'Unplayed track in your library'
        )
      )
    });
  }

  // 6. Albums You Might Like
  const rankedAlbums = [...albums].sort((a, b) => scoreItem(b) - scoreItem(a)).slice(0, 14);
  if (rankedAlbums.length > 0) {
    shelves.push({
      id: 'albums_you_might_like',
      title: 'Albums You Might Like',
      subtitle: 'Full records aligned with your listening tastes',
      items: rankedAlbums.map((a) =>
        toEntry(
          a,
          'albums_you_might_like',
          a.feature.artistNames[0]
            ? `By ${a.feature.artistNames[0]}`
            : a.feature.genres[0]
              ? `${a.feature.genres[0]} release`
              : 'Recommended album'
        )
      )
    });
  }

  // 7. Rediscover Your Favorites
  const favOrReplayed = tracks
    .filter((t) => t.userState.isFavorite || t.userState.playCount >= 2)
    .sort((a, b) => (b.userState.playCount - a.userState.playCount) || scoreItem(b) - scoreItem(a))
    .slice(0, 12);
  if (favOrReplayed.length > 0) {
    shelves.push({
      id: 'rediscover_favorites',
      title: 'Rediscover Your Favorites',
      subtitle: 'Your most-loved and replayed tracks',
      items: favOrReplayed.map((t) =>
        toEntry(
          t,
          'rediscover_favorites',
          t.userState.isFavorite ? 'In your Favorites' : `Played ${t.userState.playCount} times`
        )
      )
    });
  }

  // 8. Similar Artists
  const rankedArtists = [...artists]
    .sort((a, b) => scoreItem(b) - scoreItem(a))
    .slice(0, 14);
  if (rankedArtists.length > 0) {
    shelves.push({
      id: 'similar_artists',
      title: 'Similar Artists',
      subtitle: 'Artists in your library matching your favorite genres',
      items: rankedArtists.map((a) =>
        toEntry(
          a,
          'similar_artists',
          a.feature.genres[0] ? `${a.feature.genres[0]} artist` : 'Explore artist discography'
        )
      )
    });
  }

  return shelves;
}
