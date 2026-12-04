'use client';

import { useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Send, Sparkles } from 'lucide-react';
import { ReelCompactLoader } from '@/components/brand/reel-loader';
import { Checkbox } from '@/components/ui/checkbox';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog';
import { notify } from '@/components/obsidian/toast-provider';
import {
  fetchSeerrTitleDetail,
  orbitQueryKeys,
  submitSeerrRequest
} from '@/orbit/client/orbit-client';
import type { SeerrAvailabilityState, SeerrMediaType, SeerrSeasonInfo } from '@/orbit/seerr/types';
import { cn } from '@/lib/utils';
import { selectActiveServer, selectActiveSession, useAuthStore } from '@/store/auth-store';

export function SeerrRequestDialog({
  open,
  onOpenChange,
  mediaType,
  tmdbId,
  title,
  releaseYear,
  overview,
  initialSeasons,
  onRequested
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  mediaType: SeerrMediaType;
  tmdbId: number;
  title: string;
  releaseYear?: number | null;
  overview?: string;
  initialSeasons?: SeerrSeasonInfo[];
  onRequested?: (nextState: SeerrAvailabilityState) => void;
}) {
  const queryClient = useQueryClient();
  const server = useAuthStore(selectActiveServer);
  const session = useAuthStore(selectActiveSession);
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);
  const [errorState, setErrorState] = useState<{ key: string; message: string } | null>(null);
  const [selectionState, setSelectionState] = useState<{ key: string; seasons: number[] } | null>(
    null
  );

  const targetKey = `${mediaType}:${tmdbId}`;
  const hasInitialSeasons = Boolean(initialSeasons && initialSeasons.length > 0);
  const needsSeasonDetail = mediaType === 'tv' && !hasInitialSeasons;
  const customSelection = selectionState?.key === targetKey ? selectionState.seasons : null;
  const errorMsg = errorState?.key === targetKey ? errorState.message : null;

  const detailQuery = useQuery({
    queryKey: orbitQueryKeys.seerrTitle(server?.url, session?.user.Id, mediaType, tmdbId),
    enabled: Boolean(open && server && session && needsSeasonDetail),
    queryFn: ({ signal }) => fetchSeerrTitleDetail(mediaType, tmdbId, signal),
    retry: 0
  });

  const seasons = useMemo(
    () =>
      initialSeasons && initialSeasons.length > 0
        ? initialSeasons
        : (detailQuery.data?.seasons ?? []),
    [initialSeasons, detailQuery.data?.seasons]
  );

  const requestableSeasons = useMemo(
    () => seasons.filter((s) => s.status === 'requestable'),
    [seasons]
  );

  const selectedSeasons = useMemo(() => {
    if (customSelection !== null) return customSelection;
    if (mediaType === 'tv' && requestableSeasons.length > 0) {
      return [requestableSeasons[0]!.seasonNumber];
    }
    return [];
  }, [customSelection, mediaType, requestableSeasons]);

  const handleOpenChange = (nextOpen: boolean) => {
    if (submitting || submittingRef.current) return;
    if (!nextOpen) {
      setErrorState(null);
      setSelectionState(null);
    }
    onOpenChange(nextOpen);
  };

  const toggleSeason = (seasonNumber: number) => {
    setSelectionState({
      key: targetKey,
      seasons: selectedSeasons.includes(seasonNumber)
        ? selectedSeasons.filter((s) => s !== seasonNumber)
        : [...selectedSeasons, seasonNumber].sort((a, b) => a - b)
    });
  };

  const handleConfirm = async () => {
    if (submittingRef.current) return;
    submittingRef.current = true;
    setSubmitting(true);
    setErrorState(null);
    try {
      const res = await submitSeerrRequest({
        mediaType,
        tmdbId,
        seasons: mediaType === 'tv' ? selectedSeasons : undefined
      });
      await queryClient.invalidateQueries({ queryKey: orbitQueryKeys.root });
      onRequested?.(res.availability);
      notify(
        res.pendingApproval
          ? `Request submitted for "${title}" — pending Seerr approval`
          : `Requested "${title}" via Seerr`,
        { tone: 'success', persistent: false }
      );
      setErrorState(null);
      setSelectionState(null);
      onOpenChange(false);
    } catch (err) {
      setErrorState({
        key: targetKey,
        message: err instanceof Error ? err.message : 'Unable to submit Seerr request.'
      });
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Sparkles className="size-4 text-accent" aria-hidden="true" />
            <span>Request {title}</span>
          </DialogTitle>
          <DialogDescription>
            {releaseYear ? `${releaseYear} · ` : ''}
            {mediaType === 'tv'
              ? 'Choose which seasons to request through Seerr.'
              : 'Send a request to Seerr for download approval and library acquisition.'}
          </DialogDescription>
        </DialogHeader>

        {overview ? (
          <p className="line-clamp-3 text-xs leading-relaxed text-text-secondary">{overview}</p>
        ) : null}

        {mediaType === 'tv' ? (
          <div className="space-y-2.5">
            {needsSeasonDetail && (detailQuery.isLoading || detailQuery.isError) ? (
              <ReelCompactLoader
                layout="inline"
                size="sm"
                active={detailQuery.isLoading}
                delayMs={150}
                label="Loading season availability from Seerr…"
                error={
                  detailQuery.isError ? 'Unable to load season availability from Seerr.' : null
                }
                onRetry={() => void detailQuery.refetch()}
                className="py-2"
              />
            ) : seasons.length === 0 ? (
              <p className="text-xs text-text-muted">
                Season information is currently unavailable.
              </p>
            ) : (
              <>
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-text-primary">Seasons</span>
                  {requestableSeasons.length > 1 ? (
                    <Button
                      variant="bare"
                      size="custom"
                      type="button"
                      onClick={() =>
                        setSelectionState({
                          key: targetKey,
                          seasons:
                            selectedSeasons.length === requestableSeasons.length
                              ? []
                              : requestableSeasons.map((s) => s.seasonNumber)
                        })
                      }
                      className="text-accent hover:underline cursor-pointer"
                    >
                      {selectedSeasons.length === requestableSeasons.length
                        ? 'Clear selection'
                        : 'Select all available'}
                    </Button>
                  ) : null}
                </div>

                <div className="max-h-56 space-y-1.5 overflow-y-auto overscroll-contain pr-1">
                  {seasons.map((season) => {
                    const isDisabled = season.status !== 'requestable';
                    const checked = selectedSeasons.includes(season.seasonNumber);
                    return (
                      <label
                        key={season.seasonNumber}
                        className={cn(
                          'flex w-full items-center justify-between rounded-[var(--radius-control)] border px-3 py-2 text-left text-xs transition-colors',
                          isDisabled
                            ? 'border-white/8 bg-surface/40 text-text-muted cursor-not-allowed'
                            : checked
                              ? 'border-accent bg-accent/15 text-text-primary cursor-pointer'
                              : 'border-white/12 bg-surface/80 text-text-secondary hover:border-white/25 cursor-pointer'
                        )}
                      >
                        <div className="flex items-center gap-2.5">
                          <Checkbox
                            aria-label={season.name}
                            checked={checked}
                            disabled={isDisabled || submitting}
                            onCheckedChange={() => toggleSeason(season.seasonNumber)}
                          />
                          <span className="font-medium">{season.name}</span>
                          {season.episodeCount > 0 ? (
                            <span className="text-text-muted tabular-nums">({season.episodeCount} ep)</span>
                          ) : null}
                        </div>

                        <span className="text-[11px] capitalize text-text-muted">
                          {season.status === 'requestable'
                            ? 'Request'
                            : season.status.replace('_', ' ')}
                        </span>
                      </label>
                    );
                  })}
                </div>
              </>
            )}
          </div>
        ) : null}

        {errorMsg ? (
          <p
            role="alert"
            className="rounded-lg border border-error/40 bg-error/12 px-3 py-2 text-xs text-error"
          >
            {errorMsg}
          </p>
        ) : null}

        <DialogFooter>
          <Button variant="secondary" onClick={() => handleOpenChange(false)} disabled={submitting}>
            Cancel
          </Button>
          <Button
            onClick={() => void handleConfirm()}
            loading={submitting}
            disabled={mediaType === 'tv' && selectedSeasons.length === 0}
          >
            <Send className="size-4" aria-hidden="true" />
            <span>
              {mediaType === 'tv'
                ? `Request ${selectedSeasons.length} ${selectedSeasons.length === 1 ? 'Season' : 'Seasons'}`
                : 'Submit Request'}
            </span>
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
