'use client';

import { useState } from 'react';
import { ImageType, type BaseItemDto } from '@jellyfin/sdk/lib/generated-client';
import { AlertCircle, Check, Sparkles } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { JellyfinImage } from '@/components/obsidian/jellyfin-image';
import { getItemImageUrl } from '@/lib/jellyfin/images';
import type { OrbitMediaType, OrbitUserPreferences } from '@/orbit/core/types';
import { selectActiveServer, selectActiveSession, useAuthStore } from '@/store/auth-store';
import { cn } from '@/lib/utils';

export interface OrbitOnboardingDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  availableItems: BaseItemDto[];
  availableGenres: string[];
  mode?: 'onboarding' | 'edit';
  initialPreferences?: Pick<
    OrbitUserPreferences,
    'favoriteGenres' | 'seedItemIds' | 'preferredMediaTypes'
  >;
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  onSave: (payload: {
    favoriteGenres: string[];
    seedItemIds: string[];
    preferredMediaTypes: OrbitMediaType[];
  }) => Promise<void>;
  onSkip?: () => Promise<void>;
}

function deriveMediaPref(types?: OrbitMediaType[]): 'both' | 'Movie' | 'Series' {
  if (!types || types.length !== 1) return 'both';
  return types[0] === 'Movie' ? 'Movie' : 'Series';
}

function OrbitOnboardingForm({
  availableItems,
  availableGenres,
  mode,
  initialPreferences,
  loading,
  error,
  onRetry,
  onSave,
  onSkip,
  onClose
}: {
  availableItems: BaseItemDto[];
  availableGenres: string[];
  mode: 'onboarding' | 'edit';
  initialPreferences?: Pick<
    OrbitUserPreferences,
    'favoriteGenres' | 'seedItemIds' | 'preferredMediaTypes'
  >;
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  onSave: OrbitOnboardingDialogProps['onSave'];
  onSkip?: OrbitOnboardingDialogProps['onSkip'];
  onClose: () => void;
}) {
  const server = useAuthStore(selectActiveServer);
  const session = useAuthStore(selectActiveSession);

  const [selectedGenres, setSelectedGenres] = useState<string[]>(
    () => initialPreferences?.favoriteGenres ?? []
  );
  const [selectedItemIds, setSelectedItemIds] = useState<string[]>(
    () => initialPreferences?.seedItemIds ?? []
  );
  const [mediaPreference, setMediaPreference] = useState<'both' | 'Movie' | 'Series'>(() =>
    deriveMediaPref(initialPreferences?.preferredMediaTypes)
  );
  const [saving, setSaving] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const toggleGenre = (genre: string) => {
    setActionError(null);
    setSelectedGenres((prev) =>
      prev.includes(genre)
        ? prev.filter((g) => g !== genre)
        : prev.length >= 6
          ? prev
          : [...prev, genre]
    );
  };

  const toggleItem = (id: string) => {
    setActionError(null);
    setSelectedItemIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : prev.length >= 6 ? prev : [...prev, id]
    );
  };

  const handleSave = async () => {
    setSaving(true);
    setActionError(null);
    try {
      const preferredMediaTypes: OrbitMediaType[] =
        mediaPreference === 'both' ? ['Movie', 'Series'] : [mediaPreference];
      await onSave({
        favoriteGenres: selectedGenres,
        seedItemIds: selectedItemIds,
        preferredMediaTypes
      });
      onClose();
    } catch (err) {
      setActionError(
        err instanceof Error
          ? err.message
          : 'Unable to save discovery preferences. Please try again.'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleSecondaryAction = async () => {
    if (mode === 'edit' || !onSkip) {
      onClose();
      return;
    }

    setSaving(true);
    setActionError(null);
    try {
      await onSkip();
      onClose();
    } catch (err) {
      setActionError(
        err instanceof Error
          ? err.message
          : 'Unable to save discovery preferences. Please try again.'
      );
    } finally {
      setSaving(false);
    }
  };

  const pickableItems = availableItems.filter((item) => Boolean(item.Id)).slice(0, 12);
  const hasSeedChoices = availableGenres.length > 0 || pickableItems.length > 0;

  return (
    <>
      <div className="mt-4 max-h-[60dvh] space-y-6 overflow-y-auto pr-1">
        {actionError ? (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-[var(--radius-card)] border border-error/40 bg-error/12 px-3.5 py-2.5 text-xs text-error"
          >
            <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            <span>{actionError}</span>
          </div>
        ) : null}

        {/* Format preference */}
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.06em] text-text-muted">
            Preferred format
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            {(
              [
                { id: 'both', label: 'Movies & Series' },
                { id: 'Movie', label: 'Mostly Movies' },
                { id: 'Series', label: 'Mostly Series' }
              ] as const
            ).map((opt) => (
              <Button
                variant="bare"
                size="custom"
                key={opt.id}
                type="button"
                aria-pressed={mediaPreference === opt.id}
                disabled={saving}
                onClick={() => {
                  setActionError(null);
                  setMediaPreference(opt.id);
                }}
                className={cn(
                  'min-h-10 rounded-full border px-3.5 py-1.5 text-xs font-medium transition-colors cursor-pointer',
                  mediaPreference === opt.id
                    ? 'border-accent bg-accent/20 text-accent'
                    : 'border-white/12 bg-white/[0.04] text-text-secondary hover:text-text-primary'
                )}
              >
                {opt.label}
              </Button>
            ))}
          </div>
        </div>

        {loading ? (
          <div className="space-y-4" aria-label="Loading library catalog for seed selection">
            <div className="flex flex-wrap gap-2">
              {Array.from({ length: 8 }).map((_, i) => (
                <div
                  key={i}
                  className="h-8 w-20 rounded-full bg-white/10 motion-safe:animate-pulse"
                />
              ))}
            </div>
            <div className="grid grid-cols-3 sm:grid-cols-4 gap-3">
              {Array.from({ length: 8 }).map((_, i) => (
                <div
                  key={i}
                  className="aspect-[2/3] rounded-[var(--radius-card)] bg-white/10 motion-safe:animate-pulse"
                />
              ))}
            </div>
          </div>
        ) : error ? (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-card)] border border-error/40 bg-error/12 px-4 py-3 text-xs text-error"
          >
            <span>{error}</span>
            {onRetry ? (
              <Button type="button" size="sm" variant="secondary" onClick={onRetry}>
                Retry
              </Button>
            ) : null}
          </div>
        ) : (
          <>
            {/* Genre chips */}
            {availableGenres.length > 0 ? (
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.06em] text-text-muted">
                  Favorite genres ({selectedGenres.length}/6)
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {availableGenres.slice(0, 18).map((genre) => {
                    const selected = selectedGenres.includes(genre);
                    return (
                      <Button
                        variant="bare"
                        size="custom"
                        key={genre}
                        type="button"
                        aria-pressed={selected}
                        disabled={saving || (!selected && selectedGenres.length >= 6)}
                        onClick={() => toggleGenre(genre)}
                        className={cn(
                          'inline-flex min-h-9 items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-45',
                          selected
                            ? 'border-accent bg-accent/20 text-text-primary'
                            : 'border-white/12 bg-white/[0.04] text-text-secondary hover:border-white/25 hover:text-text-primary'
                        )}
                      >
                        {selected ? (
                          <Check className="size-3 text-accent" aria-hidden="true" />
                        ) : null}
                        <span>{genre}</span>
                      </Button>
                    );
                  })}
                </div>
              </div>
            ) : null}

            {/* Title seeds */}
            {pickableItems.length > 0 ? (
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.06em] text-text-muted">
                  Titles you already like ({selectedItemIds.length}/6)
                </p>
                <div className="mt-2.5 grid grid-cols-3 sm:grid-cols-4 gap-3">
                  {pickableItems.map((item) => {
                    const id = item.Id!;
                    const selected = selectedItemIds.includes(id);
                    const img = getItemImageUrl(
                      server?.url,
                      session?.accessToken,
                      item,
                      ImageType.Primary,
                      { maxWidth: 480 }
                    );
                    return (
                      <Button
                        variant="bare"
                        size="custom"
                        key={id}
                        type="button"
                        disabled={saving || (!selected && selectedItemIds.length >= 6)}
                        onClick={() => toggleItem(id)}
                        aria-pressed={selected}
                        className={cn(
                          'group relative overflow-hidden rounded-[var(--radius-card)] text-left transition-transform cursor-pointer disabled:cursor-not-allowed disabled:opacity-45',
                          selected
                            ? 'ring-2 ring-accent scale-[0.98]'
                            : 'ring-1 ring-white/10 hover:ring-white/30'
                        )}
                      >
                        <div className="aspect-[2/3] w-full bg-surface">
                          <JellyfinImage
                            src={img.url}
                            srcSet={img.srcSet}
                            sizes="(max-width: 640px) 33vw, 180px"
                            blurhash={img.blurhash}
                            alt={item.Name ?? 'Title'}
                            fallbackLabel={item.Name ?? ''}
                            className="h-full w-full"
                          />
                        </div>
                        <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 via-black/55 to-transparent p-2">
                          <p className="truncate text-[11px] font-medium text-text-primary">
                            {item.Name}
                          </p>
                        </div>
                        {selected ? (
                          <span className="absolute right-1.5 top-1.5 inline-flex size-6 items-center justify-center rounded-full bg-accent text-accent-ink">
                            <Check className="size-3.5" aria-hidden="true" />
                          </span>
                        ) : null}
                      </Button>
                    );
                  })}
                </div>
              </div>
            ) : null}

            {availableGenres.length === 0 && pickableItems.length === 0 ? (
              <p className="text-xs text-text-secondary">
                No catalog titles or genres were returned yet. Your preferred format selection can still be saved.
              </p>
            ) : null}
          </>
        )}
      </div>

      <DialogFooter className="mt-5 gap-2">
        <Button
          variant="secondary"
          disabled={saving}
          onClick={() => void handleSecondaryAction()}
        >
          {mode === 'edit' ? 'Cancel' : 'Skip for now'}
        </Button>
        <Button
          loading={saving}
          disabled={
            loading ||
            (mode === 'onboarding' &&
              hasSeedChoices &&
              selectedGenres.length === 0 &&
              selectedItemIds.length === 0)
          }
          onClick={() => void handleSave()}
        >
          Save preferences
        </Button>
      </DialogFooter>
    </>
  );
}

export function OrbitOnboardingDialog({
  open,
  onOpenChange,
  availableItems,
  availableGenres,
  mode = 'onboarding',
  initialPreferences,
  loading = false,
  error = null,
  onRetry,
  onSave,
  onSkip
}: OrbitOnboardingDialogProps) {
  const initialKey = JSON.stringify({
    g: initialPreferences?.favoriteGenres ?? [],
    i: initialPreferences?.seedItemIds ?? [],
    t: initialPreferences?.preferredMediaTypes ?? []
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <div className="inline-flex w-fit items-center gap-1.5 rounded-full border border-accent/35 bg-accent/15 px-3 py-1 text-xs font-semibold text-accent">
            <Sparkles className="size-3.5" aria-hidden="true" />
            <span>ORBIT Discovery Setup</span>
          </div>
          <DialogTitle className="mt-2">Tune your personal library discovery</DialogTitle>
          <DialogDescription>
            Choose a few genres and titles you enjoy so ORBIT can tailor your initial shelves
            locally. You can update or reset this anytime in Settings.
          </DialogDescription>
        </DialogHeader>

        {open ? (
          <OrbitOnboardingForm
            key={initialKey}
            availableItems={availableItems}
            availableGenres={availableGenres}
            mode={mode}
            initialPreferences={initialPreferences}
            loading={loading}
            error={error}
            onRetry={onRetry}
            onSave={onSave}
            onSkip={onSkip}
            onClose={() => onOpenChange(false)}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
