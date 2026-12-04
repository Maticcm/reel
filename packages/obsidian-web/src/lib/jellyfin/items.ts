import {
  BaseItemKind,
  type BaseItemDto,
  type BaseItemPerson
} from '@jellyfin/sdk/lib/generated-client';

export function canPlayItem(item?: BaseItemDto | null): boolean {
  if (!item?.Id) {
    return false;
  }

  if (
    item.Type === BaseItemKind.Movie ||
    item.Type === BaseItemKind.Episode ||
    item.Type === BaseItemKind.Series ||
    item.Type === BaseItemKind.Season ||
    item.Type === BaseItemKind.Video ||
    item.Type === BaseItemKind.MusicVideo ||
    item.Type === BaseItemKind.BoxSet
  ) {
    return true;
  }

  return Boolean(item.IsFolder === false && item.MediaType === 'Video');
}

export function getResumePositionTicks(item?: BaseItemDto | null): number {
  const value = item?.UserData?.PlaybackPositionTicks ?? 0;
  return Number.isFinite(value) && value > 0 ? value : 0;
}

export function canResumeItem(item?: BaseItemDto | null): boolean {
  return getResumePositionTicks(item) > 0;
}

export function getWatchedProgressPercent(item?: BaseItemDto | null): number {
  if (!item) {
    return 0;
  }

  if (
    typeof item.UserData?.PlayedPercentage === 'number' &&
    Number.isFinite(item.UserData.PlayedPercentage)
  ) {
    return Math.min(100, Math.max(0, Math.round(item.UserData.PlayedPercentage)));
  }

  const position = getResumePositionTicks(item);
  const runtime = item.RunTimeTicks ?? 0;

  if (position <= 0 || runtime <= 0 || !Number.isFinite(runtime)) {
    return 0;
  }

  return Math.min(100, Math.max(0, Math.round((position / runtime) * 100)));
}

export function canMarkWatched(item?: BaseItemDto | null): boolean {
  if (!item?.Id) {
    return false;
  }

  return (
    item.Type === BaseItemKind.Movie ||
    item.Type === BaseItemKind.Series ||
    item.Type === BaseItemKind.Season ||
    item.Type === BaseItemKind.Episode ||
    item.Type === BaseItemKind.Video ||
    item.Type === BaseItemKind.MusicVideo
  );
}

export function getDisplayTitle(item?: BaseItemDto | null): string {
  if (!item) {
    return 'Untitled';
  }

  if (item.Type === BaseItemKind.Episode && item.SeriesName) {
    const seasonPart =
      typeof item.ParentIndexNumber === 'number' ? `S${item.ParentIndexNumber}` : '';
    const episodePart = typeof item.IndexNumber === 'number' ? `E${item.IndexNumber}` : '';
    const code = seasonPart || episodePart ? `${seasonPart}${episodePart} · ` : '';

    return `${code}${item.Name ?? 'Episode'}`;
  }

  return item.Name ?? 'Untitled';
}

export function getEpisodeSubtitle(item?: BaseItemDto | null): string {
  if (!item || item.Type !== BaseItemKind.Episode) {
    return '';
  }

  const parts: string[] = [];

  if (item.SeriesName) {
    parts.push(item.SeriesName);
  }

  if (typeof item.ParentIndexNumber === 'number' && typeof item.IndexNumber === 'number') {
    parts.push(`Season ${item.ParentIndexNumber}, Episode ${item.IndexNumber}`);
  }

  return parts.join(' · ');
}

export interface MergedPerson {
  Id: string;
  Name: string;
  Roles: string[];
  PrimaryImageTag?: string | null;
}

export function getMergedPeople(item?: BaseItemDto | null): {
  cast: BaseItemPerson[];
  crew: MergedPerson[];
} {
  const people = item?.People ?? [];
  const cast = people.filter((person) => person.Type === 'Actor' && Boolean(person.Name));
  const crewRaw = people.filter((person) => person.Type !== 'Actor' && Boolean(person.Name));

  const mergedMap = new Map<string, MergedPerson>();

  for (const person of crewRaw) {
    const key = person.Id ?? person.Name ?? '';

    if (!key) {
      continue;
    }

    const roleLabel = person.Role || person.Type || 'Crew';
    const existing = mergedMap.get(key);

    if (existing) {
      if (!existing.Roles.includes(roleLabel)) {
        existing.Roles.push(roleLabel);
      }
    } else {
      mergedMap.set(key, {
        Id: person.Id ?? key,
        Name: person.Name ?? 'Unknown',
        Roles: [roleLabel],
        PrimaryImageTag: person.PrimaryImageTag
      });
    }
  }

  return {
    cast,
    crew: Array.from(mergedMap.values())
  };
}
