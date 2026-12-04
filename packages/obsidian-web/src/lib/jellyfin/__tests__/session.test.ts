import { describe, expect, it } from 'vitest';
import { unauthorizedSessionTarget } from '../session';
describe('expired request ownership', () => {
  const sessions = {
    'https://first.test/jellyfin': { accessToken: 'new-user-token' },
    'https://second.test': { accessToken: 'second-token' }
  };
  it('does not log out a newly signed-in user when an old request returns 401', () => {
    expect(
      unauthorizedSessionTarget(
        sessions,
        'https://first.test/jellyfin',
        'https://first.test/jellyfin/Items/item',
        'old-token'
      )
    ).toBeNull();
    expect(
      unauthorizedSessionTarget(
        sessions,
        'https://first.test/jellyfin',
        'https://first.test/jellyfin/Items/item',
        'new-user-token'
      )
    ).toBe('https://first.test/jellyfin');
  });
  it('resolves absolute request URLs and server base paths without clearing another server', () => {
    expect(
      unauthorizedSessionTarget(
        sessions,
        'https://second.test',
        'https://first.test/jellyfin/Items/item',
        'new-user-token'
      )
    ).toBe('https://first.test/jellyfin');
    expect(
      unauthorizedSessionTarget(
        sessions,
        'https://second.test',
        'https://unknown.test/Items/item',
        'second-token'
      )
    ).toBeNull();
  });
});
