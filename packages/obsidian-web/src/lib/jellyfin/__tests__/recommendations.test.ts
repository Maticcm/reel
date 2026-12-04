import { describe, expect, it } from 'vitest';
import type { BaseItemDto } from '@jellyfin/sdk/lib/generated-client';
import { buildTasteProfile, buildTopPicks } from '../recommendations';

describe('Obsidian recommendation engine', () => {
  it('ranks matching unwatched genres higher and excludes watched/shown titles', () => {
    const history: BaseItemDto[] = [
      {
        Id: 'watched-sci-fi',
        Name: 'Blade Arrival',
        Genres: ['Sci-Fi', 'Thriller'],
        ProductionYear: 2016,
        UserData: { Key: 'watched-sci-fi', Played: true, IsFavorite: true }
      }
    ];

    const candidates: BaseItemDto[] = [
      {
        Id: 'candidate-romance',
        Name: 'Tea in Paris',
        Genres: ['Romance'],
        ProductionYear: 2021,
        CommunityRating: 7.2
      },
      {
        Id: 'candidate-scifi',
        Name: 'Orbital Horizon',
        Genres: ['Sci-Fi', 'Thriller'],
        ProductionYear: 2019,
        CommunityRating: 8.1
      },
      {
        Id: 'hero-already-shown',
        Name: 'Shown Blockbuster',
        Genres: ['Sci-Fi'],
        CommunityRating: 9.0
      }
    ];

    const profile = buildTasteProfile(history);
    expect(profile.seedItems[0]?.Id).toBe('watched-sci-fi');

    const picks = buildTopPicks(candidates, history, new Set(['hero-already-shown']));
    expect(picks.map((p) => p.Id)).toEqual(['candidate-scifi', 'candidate-romance']);
  });
});
