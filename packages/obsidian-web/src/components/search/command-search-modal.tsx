'use client';
import { useEffect, useRef } from 'react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useUiStore } from '@/store/ui-store';
import { SearchExperience } from './search-experience';
export function CommandSearchModal() {
  const open = useUiStore((state) => state.commandSearchOpen);
  const setOpen = useUiStore((state) => state.setCommandSearchOpen);
  const content = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const viewport = window.visualViewport;
    const sync = () => {
      content.current?.style.setProperty('--reel-search-viewport-height', `${viewport?.height ?? innerHeight}px`);
      content.current?.style.setProperty('--reel-search-viewport-top', `${viewport?.offsetTop ?? 0}px`);
    };
    const frame = requestAnimationFrame(sync);
    viewport?.addEventListener('resize', sync);
    viewport?.addEventListener('scroll', sync);
    return () => {
      cancelAnimationFrame(frame);
      viewport?.removeEventListener('resize', sync);
      viewport?.removeEventListener('scroll', sync);
    };
  }, [open]);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent ref={content} className="reel-search-dialog max-w-2xl">
        <DialogHeader>
          <DialogTitle>Search your library</DialogTitle>
          <DialogDescription className="sr-only">
            Search movies, series, episodes, and music across your Jellyfin library.
          </DialogDescription>
        </DialogHeader>
        {open && <SearchExperience compact onNavigate={() => setOpen(false)} />}
      </DialogContent>
    </Dialog>
  );
}
