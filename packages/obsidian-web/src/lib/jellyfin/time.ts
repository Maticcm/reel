const TICKS_PER_MS = 10_000;
const TICKS_PER_SECOND = 10_000_000;

export function ticksToMs(ticks?: number | null): number {
  if (!ticks || !Number.isFinite(ticks)) {
    return 0;
  }

  return Math.round(ticks / TICKS_PER_MS);
}

export function msToTicks(ms: number): number {
  if (!ms || !Number.isFinite(ms)) {
    return 0;
  }

  return Math.round(ms * TICKS_PER_MS);
}

export function ticksToSeconds(ticks?: number | null): number {
  if (!ticks || !Number.isFinite(ticks)) {
    return 0;
  }

  return ticks / TICKS_PER_SECOND;
}

export function secondsToTicks(seconds: number): number {
  if (!seconds || !Number.isFinite(seconds)) {
    return 0;
  }

  return Math.round(seconds * TICKS_PER_SECOND);
}

export function formatRuntime(ticks?: number | null): string {
  const totalMinutes = Math.round(ticksToMs(ticks) / 60_000);

  if (totalMinutes <= 0) {
    return '';
  }

  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;

  if (hours > 0 && minutes > 0) {
    return `${hours}h ${minutes}m`;
  }

  if (hours > 0) {
    return `${hours}h`;
  }

  return `${minutes}m`;
}

export function formatClock(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) {
    return '0:00';
  }

  const total = Math.floor(seconds);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const secs = total % 60;

  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }

  return `${minutes}:${String(secs).padStart(2, '0')}`;
}

export function formatEndsAt(
  runTimeTicks?: number | null,
  positionTicks = 0
): string {
  if (!runTimeTicks || runTimeTicks <= 0) {
    return '';
  }

  const remainingMs = Math.max(0, ticksToMs(runTimeTicks - positionTicks));

  if (remainingMs <= 0) {
    return '';
  }

  const endDate = new Date(Date.now() + remainingMs);

  return `Ends at ${new Intl.DateTimeFormat(undefined, {
    hour: 'numeric',
    minute: '2-digit'
  }).format(endDate)}`;
}
