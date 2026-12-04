'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, ListMusic, Plus } from 'lucide-react';
import { AuthGuard } from '@/components/auth/auth-guard';
import { ReelCompactLoader } from '@/components/brand/reel-loader';
import { MusicPlaylistCard } from '@/components/music/music-cards';
import { MusicSubnav } from '@/components/music/music-subnav';
import { LiquidGlassSurface } from '@/components/obsidian/liquid-glass';
import { notify } from '@/components/obsidian/toast-provider';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import {
  createMusicPlaylist,
  fetchMusicPlaylists,
  musicQueryKeys
} from '@/lib/jellyfin/music-queries';
import { selectActiveServer, selectActiveSession, useAuthStore } from '@/store/auth-store';
import { usePreferencesStore } from '@/store/preferences-store';

export default function MusicPlaylistsPage() {
  return (
    <AuthGuard>
      <MusicPlaylistsContent />
    </AuthGuard>
  );
}

function MusicPlaylistsContent() {
  const queryClient = useQueryClient();
  const api = useAuthStore((s) => s.getApi());
  const server = useAuthStore(selectActiveServer);
  const session = useAuthStore(selectActiveSession);
  const glassQuality = usePreferencesStore((s) => s.glassQuality);

  const [newName, setNewName] = useState('');
  const [creating, setCreating] = useState(false);

  const userId = session?.user.Id;

  const playlistsQuery = useQuery({
    queryKey: musicQueryKeys.playlists(server?.url, userId),
    enabled: Boolean(api && userId),
    queryFn: ({ signal }) => fetchMusicPlaylists(api!, userId!, signal)
  });

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!api || !userId || !newName.trim()) return;
    setCreating(true);
    try {
      await createMusicPlaylist(api, userId, newName.trim());
      await queryClient.invalidateQueries({ queryKey: musicQueryKeys.all });
      notify(`Created playlist "${newName.trim()}"`, { tone: 'success', persistent: false });
      setNewName('');
    } catch {
      notify('Unable to create playlist on this Jellyfin account.', { tone: 'error' });
    } finally {
      setCreating(false);
    }
  };

  const playlists = playlistsQuery.data ?? [];

  return (
    <div className="mx-auto w-full max-w-[1500px] px-4 pt-24 pb-16 sm:px-6 lg:px-10 space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <Link href="/music" className="inline-flex items-center gap-2 text-sm text-text-secondary hover:text-text-primary">
          <ArrowLeft className="size-4" aria-hidden="true" />
          <span>Back to Music</span>
        </Link>
        <MusicSubnav />
      </div>

      <LiquidGlassSurface
        tier="medium"
        glassQuality={glassQuality}
        className="rounded-[var(--radius-panel)] p-6 sm:p-8 space-y-5"
      >
        <div>
          <p className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-widest text-accent">
            <ListMusic className="size-3.5" aria-hidden="true" />
            <span>Playlists</span>
          </p>
          <h1 className="mt-1 text-3xl font-bold text-text-primary sm:text-4xl">Music Playlists</h1>
        </div>

        <form onSubmit={(e) => void handleCreate(e)} className="flex flex-wrap items-center gap-2.5 max-w-lg">
          <Input
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="New playlist name…"
            aria-label="New playlist name"
            className="flex-1 min-w-[200px]"
          />
          <Button type="submit" loading={creating} disabled={!newName.trim()}>
            <Plus className="size-4" aria-hidden="true" />
            <span>Create Playlist</span>
          </Button>
        </form>
      </LiquidGlassSurface>

      {playlistsQuery.isError ? (
        <ReelCompactLoader
          error="Unable to load your Jellyfin playlists. Check your connection and retry."
          onRetry={() => void playlistsQuery.refetch()}
        />
      ) : playlistsQuery.isLoading ? (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
          {Array.from({ length: 6 }).map((_, idx) => (
            <Skeleton key={idx} className="aspect-square w-full rounded-[var(--radius-panel)]" />
          ))}
        </div>
      ) : playlists.length === 0 ? (
        <LiquidGlassSurface tier="subtle" glassQuality={glassQuality} className="rounded-[var(--radius-panel)] p-8 text-center">
          <p className="text-base font-medium text-text-primary">No music playlists yet</p>
          <p className="mt-1 text-sm text-text-muted">
            Create one above or add any song from an album or track menu.
          </p>
        </LiquidGlassSurface>
      ) : (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
          {playlists.map((pl) => (
            <MusicPlaylistCard key={pl.Id} playlist={pl} />
          ))}
        </div>
      )}
    </div>
  );
}
