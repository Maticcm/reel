'use client';

import { useRef, useState, type RefObject } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ListPlus, Plus } from 'lucide-react';
import { ReelCompactLoader } from '@/components/brand/reel-loader';
import { notify } from '@/components/obsidian/toast-provider';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import {
  addTracksToPlaylist,
  createMusicPlaylist,
  fetchMusicPlaylists,
  musicQueryKeys
} from '@/lib/jellyfin/music-queries';
import { useAuthStore } from '@/store/auth-store';

export function AddToPlaylistDialog({
  open,
  onOpenChange,
  trackIds,
  trackLabel,
  returnFocusRef
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  trackIds: string[];
  trackLabel?: string;
  returnFocusRef?: RefObject<HTMLButtonElement | null>;
}) {
  const queryClient = useQueryClient();
  const api = useAuthStore((s) => s.getApi());
  const server = useAuthStore((s) => s.getActiveServer());
  const session = useAuthStore((s) => s.getActiveSession());
  const userId = session?.user.Id;

  const playlistList = useRef<HTMLDivElement>(null);
  const [newName, setNewName] = useState('');
  const [busy, setBusy] = useState(false);

  const playlistsQuery = useQuery({
    queryKey: musicQueryKeys.playlists(server?.url, userId),
    enabled: Boolean(open && api && userId),
    queryFn: ({ signal }) => fetchMusicPlaylists(api!, userId!, signal)
  });

  const handleAddToExisting = async (playlistId: string, playlistName: string) => {
    if (!api || !userId || trackIds.length === 0) return;
    setBusy(true);
    try {
      await addTracksToPlaylist(api, playlistId, userId, trackIds);
      await queryClient.invalidateQueries({ queryKey: musicQueryKeys.all });
      notify(`Added to "${playlistName}"`, { tone: 'success', persistent: false });
      onOpenChange(false);
    } catch {
      notify('Unable to modify playlist — check your Jellyfin playlist permissions.', {
        tone: 'error'
      });
    } finally {
      setBusy(false);
    }
  };

  const handleCreate = async () => {
    if (!api || !userId || !newName.trim()) return;
    setBusy(true);
    try {
      await createMusicPlaylist(api, userId, newName.trim(), trackIds);
      await queryClient.invalidateQueries({ queryKey: musicQueryKeys.all });
      notify(`Created playlist "${newName.trim()}"`, { tone: 'success', persistent: false });
      setNewName('');
      onOpenChange(false);
    } catch {
      notify('Unable to create playlist on this Jellyfin account.', { tone: 'error' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="max-w-md"
        {...(returnFocusRef && {
          onCloseAutoFocus: (event: Event) => {
            const trigger = returnFocusRef.current;
            if (!trigger?.isConnected) return;
            event.preventDefault();
            trigger.focus({ preventScroll: true });
          }
        })}
      >
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <ListPlus className="size-4 text-accent" aria-hidden="true" />
            <span>Add to Playlist</span>
          </DialogTitle>
          <DialogDescription>
            {trackLabel
              ? `Choose a playlist for "${trackLabel}"`
              : 'Select an existing playlist or create a new one.'}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="flex gap-2">
            <Input
              aria-label="New playlist name"
              name="playlistName"
              placeholder="New playlist name…"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && newName.trim() && !busy) {
                  e.preventDefault();
                  void handleCreate();
                }
              }}
            />
            <Button
              type="button"
              loading={busy}
              disabled={!newName.trim()}
              onClick={() => void handleCreate()}
            >
              <Plus className="size-4" aria-hidden="true" />
              <span>Create</span>
            </Button>
          </div>

          <div
            ref={playlistList}
            role="group"
            aria-label="Existing playlists"
            aria-busy={playlistsQuery.isFetching}
            tabIndex={-1}
            className="max-h-56 space-y-1.5 overflow-y-auto overscroll-contain rounded-md pr-1 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent"
          >
            {playlistsQuery.isPending || playlistsQuery.isError ? (
              <ReelCompactLoader
                layout="inline"
                size="sm"
                active={playlistsQuery.isPending}
                delayMs={180}
                label="Loading playlists…"
                error={playlistsQuery.isError ? 'Unable to load playlists.' : null}
                onRetry={() => {
                  playlistList.current?.focus();
                  void playlistsQuery.refetch();
                }}
                className="justify-center py-3"
              />
            ) : (playlistsQuery.data ?? []).length === 0 ? (
              <p className="py-4 text-center text-xs text-text-muted">
                No existing playlists found. Create your first playlist above.
              </p>
            ) : (
              (playlistsQuery.data ?? []).map((pl) => (
                <Button
                  variant="bare"
                  size="custom"
                  key={pl.Id}
                  type="button"
                  disabled={busy || !pl.Id}
                  onClick={() => void handleAddToExisting(pl.Id!, pl.Name ?? 'Playlist')}
                  className="flex min-h-11 w-full items-center justify-between rounded-[var(--radius-control)] border border-white/10 bg-surface/80 px-3.5 py-2.5 text-left text-sm text-text-primary transition-[border-color,background-color,transform] duration-150 ease-out enabled:active:scale-[0.99] hover:border-white/25 hover:bg-white/[0.08] cursor-pointer"
                >
                  <span className="truncate font-medium">{pl.Name}</span>
                  <span className="text-xs text-text-muted tabular-nums">
                    {pl.ChildCount ? `${pl.ChildCount} tracks` : 'Add'}
                  </span>
                </Button>
              ))
            )}
          </div>
        </div>

        <DialogFooter>
          <Button variant="secondary" onClick={() => onOpenChange(false)}>
            Close
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
