import { describe, expect, it } from 'vitest';
import {
  formatClock,
  formatRuntime,
  msToTicks,
  secondsToTicks,
  ticksToMs,
  ticksToSeconds
} from '../time';

describe('Jellyfin tick & time utilities', () => {
  it('converts ticks cleanly to ms and seconds', () => {
    expect(ticksToMs(10_000)).toBe(1);
    expect(msToTicks(250)).toBe(2_500_000);
    expect(ticksToSeconds(120 * 10_000_000)).toBe(120);
    expect(secondsToTicks(45)).toBe(450_000_000);
  });

  it('formats durations cleanly across seconds, minutes, and hours', () => {
    expect(formatClock(0)).toBe('0:00');
    expect(formatClock(65)).toBe('1:05');
    expect(formatClock(3661)).toBe('1:01:01');
    expect(formatRuntime(90 * 60 * 10_000_000)).toBe('1h 30m');
    expect(formatRuntime(45 * 60 * 10_000_000)).toBe('45m');
    expect(formatRuntime(null)).toBe('');
  });
});
