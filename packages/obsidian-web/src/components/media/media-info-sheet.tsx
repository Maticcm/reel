'use client';

import { MediaStreamType } from '@jellyfin/sdk/lib/generated-client';
import { useUiStore } from '@/store/ui-store';
import { getMediaStreams } from '@/lib/jellyfin/media-badges';
import { formatRuntime } from '@/lib/jellyfin/time';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle
} from '@/components/ui/sheet';

function formatBitrate(bps?: number | null): string | null {
  if (typeof bps !== 'number' || !Number.isFinite(bps) || bps <= 0) return null;
  const mbps = bps / 1_000_000;
  return mbps >= 1 ? `${mbps.toFixed(1)} Mbps` : `${Math.max(1, Math.round(bps / 1000))} kbps`;
}

function formatFileSize(bytes?: number | null): string {
  if (typeof bytes !== 'number' || !Number.isFinite(bytes) || bytes <= 0) return '—';
  if (bytes >= 1_073_741_824) return `${(bytes / 1_073_741_824).toFixed(2)} GB`;
  if (bytes >= 1_048_576) return `${(bytes / 1_048_576).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export function MediaInfoSheet() {
  const item = useUiStore((s) => s.quickInfoItem);
  const close = useUiStore((s) => s.closeQuickInfo);

  const source = item?.MediaSources?.[0];
  const streams = getMediaStreams(item);
  const videoStreams = streams.filter((s) => s.Type === MediaStreamType.Video);
  const audioStreams = streams.filter((s) => s.Type === MediaStreamType.Audio);
  const subtitleStreams = streams.filter((s) => s.Type === MediaStreamType.Subtitle);

  return (
    <Sheet open={Boolean(item)} onOpenChange={(open) => !open && close()}>
      <SheetContent side="right" className="px-[min(1.5rem,5vw)] wrap-anywhere">
        <SheetTitle className="pr-14">{item?.Name ?? 'Media specifications'}</SheetTitle>
        <SheetDescription className="pr-14">
          {[item?.Type, item?.ProductionYear, formatRuntime(item?.RunTimeTicks)]
            .filter(Boolean)
            .join(' · ')}
        </SheetDescription>

        {item ? (
          <div className="mt-6 space-y-6 text-sm tabular-nums">
            <section className="space-y-2 rounded-[var(--radius-card)] border border-white/10 bg-white/[0.03] p-[min(1rem,4vw)]">
              <h3 className="text-xs font-semibold text-text-secondary">Container</h3>
              <dl className="grid grid-cols-2 gap-x-3 gap-y-2 text-xs">
                <dt className="text-text-muted">Format</dt>
                <dd className="text-right font-medium text-text-primary uppercase">
                  {source?.Container ?? item.Container ?? '—'}
                </dd>
                <dt className="text-text-muted">Bitrate</dt>
                <dd className="text-right font-medium text-text-primary">
                  {formatBitrate(source?.Bitrate) ?? '—'}
                </dd>
                <dt className="text-text-muted">Size</dt>
                <dd className="text-right font-medium text-text-primary">
                  {formatFileSize(source?.Size)}
                </dd>
              </dl>
            </section>

            {videoStreams.length > 0 ? (
              <section className="space-y-2 rounded-[var(--radius-card)] border border-white/10 bg-white/[0.03] p-[min(1rem,4vw)]">
                <h3 className="text-xs font-semibold text-text-secondary">Video tracks</h3>
                {videoStreams.map((stream, i) => (
                  <div key={stream.Index ?? i} className="space-y-1 text-xs">
                    <p className="font-medium text-text-primary">
                      {stream.DisplayTitle || `${stream.Codec?.toUpperCase() ?? 'Video'}`}
                    </p>
                    <p className="text-text-muted">
                      {[
                        stream.Width && stream.Height ? `${stream.Width}×${stream.Height}` : null,
                        stream.Codec?.toUpperCase(),
                        stream.VideoRangeType || stream.VideoRange,
                        formatBitrate(stream.BitRate)
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                  </div>
                ))}
              </section>
            ) : null}

            {audioStreams.length > 0 ? (
              <section className="space-y-2 rounded-[var(--radius-card)] border border-white/10 bg-white/[0.03] p-[min(1rem,4vw)]">
                <h3 className="text-xs font-semibold text-text-secondary">
                  Audio tracks ({audioStreams.length})
                </h3>
                <ul className="space-y-2 text-xs">
                  {audioStreams.map((stream, i) => (
                    <li key={stream.Index ?? i} className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                      <span className="text-text-primary">
                        {stream.DisplayTitle || stream.Language?.toUpperCase() || `Track ${i + 1}`}
                      </span>
                      <span className="text-text-muted uppercase">
                        {[stream.Codec, stream.ChannelLayout].filter(Boolean).join(' · ')}
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}

            {subtitleStreams.length > 0 ? (
              <section className="space-y-2 rounded-[var(--radius-card)] border border-white/10 bg-white/[0.03] p-[min(1rem,4vw)]">
                <h3 className="text-xs font-semibold text-text-secondary">
                  Subtitles ({subtitleStreams.length})
                </h3>
                <ul className="space-y-1.5 text-xs">
                  {subtitleStreams.map((stream, i) => (
                    <li key={stream.Index ?? i} className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                      <span className="text-text-primary">
                        {stream.DisplayTitle || stream.Language?.toUpperCase() || `Subtitle ${i + 1}`}
                      </span>
                      <span className="text-text-muted uppercase">
                        {stream.Codec ?? 'Text'}
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}

            {videoStreams.length === 0 && audioStreams.length === 0 ? (
              <p className="text-xs text-text-muted">
                Stream metadata loads automatically when viewing full item details or starting playback.
              </p>
            ) : null}
          </div>
        ) : null}
      </SheetContent>
    </Sheet>
  );
}
