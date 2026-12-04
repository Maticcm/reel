'use client';

import { create } from 'zustand';
import type { BaseItemDto } from '@jellyfin/sdk/lib/generated-client';

interface UiStoreState {
  commandSearchOpen: boolean;
  quickInfoItem: BaseItemDto | null;
  setCommandSearchOpen: (open: boolean) => void;
  openQuickInfo: (item: BaseItemDto) => void;
  closeQuickInfo: () => void;
}

export const useUiStore = create<UiStoreState>((set) => ({
  commandSearchOpen: false,
  quickInfoItem: null,
  setCommandSearchOpen: (open) => set({ commandSearchOpen: open }),
  openQuickInfo: (item) => set({ quickInfoItem: item }),
  closeQuickInfo: () => set({ quickInfoItem: null })
}));
