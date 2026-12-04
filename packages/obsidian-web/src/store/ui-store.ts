'use client';

import { create } from 'zustand';
import type { BaseItemDto } from '@jellyfin/sdk/lib/generated-client';

export interface LoginArrivalFrame {
  src: string;
  position: string;
  transform: string;
  opacity: number;
}

interface UiStoreState {
  commandSearchOpen: boolean;
  quickInfoItem: BaseItemDto | null;
  loginArrival: LoginArrivalFrame[] | null;
  setCommandSearchOpen: (open: boolean) => void;
  openQuickInfo: (item: BaseItemDto) => void;
  closeQuickInfo: () => void;
  setLoginArrival: (frames: LoginArrivalFrame[] | null) => void;
}

export const useUiStore = create<UiStoreState>((set) => ({
  commandSearchOpen: false,
  quickInfoItem: null,
  loginArrival: null,
  setCommandSearchOpen: (open) => set({ commandSearchOpen: open }),
  openQuickInfo: (item) => set({ quickInfoItem: item }),
  closeQuickInfo: () => set({ quickInfoItem: null }),
  setLoginArrival: (loginArrival) => set({ loginArrival })
}));
