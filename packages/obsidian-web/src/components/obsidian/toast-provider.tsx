'use client';

import { Button } from '@/components/ui/button';
import { useEffect, useRef, useState } from 'react';
import { create } from 'zustand';
import { AlertCircle, AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { cn } from '@/lib/utils';
import { useMusicPlayerStore } from '@/store/music-player-store';

export type ToastTone = 'info' | 'success' | 'warning' | 'error';

export interface ToastEntry {
  id: string;
  message: string;
  tone: ToastTone;
  actionLabel?: string;
  onAction?: () => void;
  persistent?: boolean;
}

interface ToastState {
  toasts: ToastEntry[];
  announcement: string;
  alertAnnouncement: string;
  push: (entry: Omit<ToastEntry, 'id'>) => string;
  dismiss: (id: string) => void;
}

export const useToastStore = create<ToastState>((set) => ({
  toasts: [],
  announcement: '',
  alertAnnouncement: '',
  push: (entry) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const isUrgent = entry.tone === 'error';
    const isPersistent = entry.persistent ?? (isUrgent || Boolean(entry.actionLabel));

    set((state) => ({
      toasts: [...state.toasts.slice(-3), { ...entry, id, persistent: isPersistent }],
      announcement: isUrgent ? state.announcement : entry.message,
      alertAnnouncement: isUrgent ? entry.message : state.alertAnnouncement
    }));

    return id;
  },
  dismiss: (id) =>
    set((state) => ({
      toasts: state.toasts.filter((toast) => toast.id !== id)
    }))
}));

export function notify(
  message: string,
  options?: Partial<Omit<ToastEntry, 'id' | 'message'>>
): string {
  return useToastStore.getState().push({
    message,
    tone: options?.tone ?? 'info',
    actionLabel: options?.actionLabel,
    onAction: options?.onAction,
    persistent: options?.persistent
  });
}

function ToastCard({ toast, onDismiss }: { toast: ToastEntry; onDismiss: (id: string) => void }) {
  const reduced = useReducedMotion();
  const [hovered, setHovered] = useState(false);
  const [focusWithin, setFocusWithin] = useState(false);
  const paused = hovered || focusWithin;
  const remainingRef = useRef(4500);

  useEffect(() => {
    if (toast.persistent || paused) {
      return;
    }

    const startedAt = Date.now();
    const timer = window.setTimeout(
      () => onDismiss(toast.id),
      Math.max(0, remainingRef.current)
    );

    return () => {
      window.clearTimeout(timer);
      remainingRef.current = Math.max(0, remainingRef.current - (Date.now() - startedAt));
    };
  }, [toast.id, toast.persistent, paused, onDismiss]);

  const icon =
    toast.tone === 'success' ? (
      <CheckCircle2 className="size-4 shrink-0 text-success" aria-hidden="true" />
    ) : toast.tone === 'error' ? (
      <AlertCircle className="size-4 shrink-0 text-error" aria-hidden="true" />
    ) : toast.tone === 'warning' ? (
      <AlertTriangle className="size-4 shrink-0 text-warning" aria-hidden="true" />
    ) : (
      <Info className="size-4 shrink-0 text-accent" aria-hidden="true" />
    );

  return (
    <motion.div
      layout={reduced ? undefined : 'position'}
      initial={reduced ? { opacity: 0 } : { opacity: 0, y: 10, scale: 0.97 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={
        reduced
          ? { opacity: 0, transition: { duration: 0.08 } }
          : { opacity: 0, y: -6, scale: 0.97, transition: { duration: 0.14, ease: 'easeOut' } }
      }
      transition={
        reduced
          ? { duration: 0.1 }
          : { type: 'spring', stiffness: 440, damping: 32, mass: 0.8 }
      }
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocusCapture={() => setFocusWithin(true)}
      onBlurCapture={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
          setFocusWithin(false);
        }
      }}
      className={cn(
        'pointer-events-auto flex w-full max-w-sm items-center gap-3 rounded-[var(--radius-panel)]',
        'obsidian-glass-prominent px-4 py-3 text-sm text-text-primary'
      )}
    >
      {icon}
      <p className="min-w-0 flex-1 leading-snug">{toast.message}</p>
      {toast.actionLabel && toast.onAction ? (
        <Button
          variant="bare"
          size="custom"
          type="button"
          onClick={() => {
            toast.onAction?.();
            onDismiss(toast.id);
          }}
          className="min-h-8 shrink-0 rounded-md px-2.5 py-1 text-xs font-semibold text-accent hover:bg-white/10"
        >
          {toast.actionLabel}
        </Button>
      ) : null}
      <Button
        variant="ghost"
        size="icon"
        type="button"
        aria-label="Dismiss notification"
        onClick={() => onDismiss(toast.id)}
        className="shrink-0 text-text-secondary hover:bg-white/10 hover:text-text-primary"
      >
        <X className="size-3.5" aria-hidden="true" />
      </Button>
    </motion.div>
  );
}

export function ToastViewport() {
  const toasts = useToastStore((s) => s.toasts);
  const announcement = useToastStore((s) => s.announcement);
  const alertAnnouncement = useToastStore((s) => s.alertAnnouncement);
  const dismiss = useToastStore((s) => s.dismiss);
  const hasActiveMusic = useMusicPlayerStore(
    (s) => s.currentIndex >= 0 && Boolean(s.queue[s.currentIndex])
  );

  return (
    <>
      {/* Pre-mounted empty live regions so screen readers announce updates reliably */}
      <div role="status" aria-live="polite" className="sr-only">
        {announcement}
      </div>
      <div role="alert" aria-live="assertive" className="sr-only">
        {alertAnnouncement}
      </div>

      <div
        className={cn(
          'pointer-events-none fixed right-4 z-[var(--z-toast)] flex w-[calc(100%-2rem)] max-w-sm flex-col gap-2 sm:right-6',
          hasActiveMusic
            ? 'bottom-[calc(11.75rem+env(safe-area-inset-bottom))] md:bottom-[max(7.5rem,env(safe-area-inset-bottom))]'
            : 'bottom-[max(5rem,env(safe-area-inset-bottom))] sm:bottom-6'
        )}
      >
        <AnimatePresence initial={false}>
          {toasts.map((toast) => (
            <ToastCard key={toast.id} toast={toast} onDismiss={dismiss} />
          ))}
        </AnimatePresence>
      </div>
    </>
  );
}
