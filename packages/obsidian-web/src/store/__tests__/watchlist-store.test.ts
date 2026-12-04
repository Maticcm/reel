import { describe, expect, it, beforeEach } from 'vitest';
import type { BaseItemDto } from '@jellyfin/sdk/lib/generated-client';
import { useWatchlistStore } from '../watchlist-store';
import { useToastStore } from '@/components/obsidian/toast-provider';

describe('useWatchlistStore', () => {
  beforeEach(() => {
    useWatchlistStore.setState({
      myListIds: [],
      loading: false,
      userDataOverrides: {}
    });
    useToastStore.setState({ toasts: [], announcement: '', alertAnnouncement: '' });
  });

  it('adds and removes items with undo toast support', async () => {
    const item: BaseItemDto = { Id: 'm-100', Name: 'Solstice' };

    await useWatchlistStore.getState().toggleMyList(item);
    expect(useWatchlistStore.getState().isInMyList('m-100')).toBe(true);

    await useWatchlistStore.getState().toggleMyList(item);
    expect(useWatchlistStore.getState().isInMyList('m-100')).toBe(false);

    const undoToast = useToastStore.getState().toasts.find((t) => t.actionLabel === 'Undo');
    expect(undoToast).toBeDefined();

    undoToast?.onAction?.();
    expect(useWatchlistStore.getState().isInMyList('m-100')).toBe(true);
  });
});
