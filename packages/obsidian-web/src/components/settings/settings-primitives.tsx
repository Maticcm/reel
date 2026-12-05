'use client';

import { useId, type FocusEvent, type ReactNode } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  HardDrive,
  Info,
  type LucideIcon
} from 'lucide-react';
import { ReelButtonLoader } from '@/components/brand/reel-loader';
import { ContextualIconSwap } from '@/components/obsidian/motion-primitives';
import type { PreferenceSyncStatus } from '@/store/preferences-store';
import { cn } from '@/lib/utils';

export function revealFocusedSettingAction(event: FocusEvent<HTMLButtonElement>, block: ScrollLogicalPosition = 'nearest') {
  const button = event.currentTarget;
  if (button.matches(':focus-visible')) {
    button.scrollIntoView({ block, behavior: 'instant' });
  }
}

export function SettingsCategoryIcon({
  icon: Icon,
  tone = 'blue',
  className
}: {
  icon: LucideIcon;
  tone?: 'blue' | 'indigo' | 'emerald' | 'amber' | 'slate' | 'rose';
  className?: string;
}) {
  const toneClasses: Record<typeof tone, string> = {
    blue: 'bg-accent/18 text-accent ring-accent/25',
    indigo: 'bg-sky-500/16 text-sky-300 ring-sky-400/25',
    emerald: 'bg-emerald-500/16 text-emerald-300 ring-emerald-400/25',
    amber: 'bg-amber-500/16 text-amber-300 ring-amber-400/25',
    slate: 'bg-white/10 text-text-primary ring-white/15',
    rose: 'bg-rose-500/16 text-rose-300 ring-rose-400/25'
  };

  return (
    <span
      aria-hidden="true"
      className={cn(
        'inline-flex size-8 shrink-0 items-center justify-center rounded-[0.625rem] ring-1',
        toneClasses[tone],
        className
      )}
    >
      <Icon className="size-4" />
    </span>
  );
}

export function SettingsSection({
  title,
  description,
  action,
  children,
  className
}: {
  title: string;
  description?: string;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={cn('space-y-2.5', className)}>
      <div className="flex flex-wrap items-end justify-between gap-2 px-1">
        <div className="min-w-0">
          <h2 className="text-xs font-semibold uppercase tracking-[0.07em] text-text-muted">
            {title}
          </h2>
          {description ? (
            <p className="mt-1 text-xs leading-relaxed text-text-secondary text-pretty">
              {description}
            </p>
          ) : null}
        </div>
        {action ? <div className="shrink-0">{action}</div> : null}
      </div>

      <div className="overflow-hidden rounded-[var(--radius-panel)] border border-white/[0.08] bg-surface/90 divide-y divide-white/[0.07] shadow-[0_10px_30px_-18px_rgba(0,0,0,0.65)]">
        {children}
      </div>
    </section>
  );
}

export interface SettingsRowControlMeta {
  controlId: string;
  labelId: string;
  descriptionId?: string;
}

export function SettingsRow({
  id,
  label,
  description,
  scopeBadge,
  disabledReason,
  stacked = false,
  inlineOnMobile = false,
  control,
  className
}: {
  id?: string;
  label: string;
  description?: string;
  scopeBadge?: 'Synced' | 'This device' | 'Server';
  disabledReason?: string;
  stacked?: boolean;
  inlineOnMobile?: boolean;
  control: ReactNode | ((meta: SettingsRowControlMeta) => ReactNode);
  className?: string;
}) {
  const generatedId = useId();
  const controlId = id ?? `setting-${generatedId}`;
  const labelId = `${controlId}-label`;
  const hasDesc = Boolean(description || disabledReason);
  const descriptionId = hasDesc ? `${controlId}-desc` : undefined;

  const renderedControl =
    typeof control === 'function' ? control({ controlId, labelId, descriptionId }) : control;

  return (
    <div
      className={cn(
        'px-4 py-3.5 sm:px-5 sm:py-4 transition-colors duration-150 hover:bg-white/[0.02]',
        inlineOnMobile
          ? 'flex flex-row items-center justify-between gap-4'
          : stacked
            ? 'flex flex-col gap-3'
            : 'flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between sm:gap-6',
        className
      )}
    >
      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          <label
            id={labelId}
            htmlFor={controlId}
            className="text-sm font-medium leading-snug text-text-primary cursor-pointer"
          >
            {label}
          </label>
          {scopeBadge ? (
            <span className="inline-flex items-center rounded-full border border-white/10 bg-white/[0.05] px-2 py-0.5 text-[10px] font-medium tracking-wide text-text-muted">
              {scopeBadge}
            </span>
          ) : null}
        </div>
        {hasDesc ? (
          <div id={descriptionId} className="space-y-1">
            {description ? (
              <p className="text-xs leading-relaxed text-text-secondary text-pretty">
                {description}
              </p>
            ) : null}
            {disabledReason ? (
              <p className="text-[11px] font-medium text-warning/90">{disabledReason}</p>
            ) : null}
          </div>
        ) : null}
      </div>

      <div
        className={cn(
          'shrink-0',
          stacked ? 'w-full' : 'sm:max-w-[21rem]'
        )}
      >
        {renderedControl}
      </div>
    </div>
  );
}

export function SettingsStatusBanner({
  tone = 'info',
  title,
  description,
  action,
  className
}: {
  tone?: 'info' | 'success' | 'warning' | 'error';
  title: string;
  description?: string;
  action?: ReactNode;
  className?: string;
}) {
  const styles: Record<typeof tone, string> = {
    info: 'border-accent/30 bg-accent/10 text-text-primary',
    success: 'border-success/35 bg-success/10 text-text-primary',
    warning: 'border-warning/35 bg-warning/10 text-text-primary',
    error: 'border-error/40 bg-error/12 text-text-primary'
  };

  const Icon =
    tone === 'success'
      ? CheckCircle2
      : tone === 'warning'
        ? AlertTriangle
        : tone === 'error'
          ? AlertCircle
          : Info;

  const iconColor: Record<typeof tone, string> = {
    info: 'text-accent',
    success: 'text-success',
    warning: 'text-warning',
    error: 'text-error'
  };

  return (
    <div
      role={tone === 'error' || tone === 'warning' ? 'alert' : 'status'}
      className={cn(
        'flex flex-col gap-3 rounded-[var(--radius-panel)] border px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between',
        styles[tone],
        className
      )}
    >
      <div className="flex items-start gap-3 min-w-0">
        <Icon className={cn('mt-0.5 size-4 shrink-0', iconColor[tone])} aria-hidden="true" />
        <div className="min-w-0 space-y-0.5">
          <p className="text-sm font-medium leading-snug text-text-primary">{title}</p>
          {description ? (
            <p className="text-xs leading-relaxed text-text-secondary text-pretty">{description}</p>
          ) : null}
        </div>
      </div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </div>
  );
}

export function SyncStatusBadge({
  syncStatus,
  lastSavedAt,
  className
}: {
  syncStatus: PreferenceSyncStatus;
  lastSavedAt: number | null;
  className?: string;
}) {
  const formattedTime =
    lastSavedAt && typeof window !== 'undefined'
      ? new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' }).format(
          lastSavedAt
        )
      : null;

  const config =
    syncStatus === 'saving'
      ? {
          label: 'Saving…',
          toneClass: 'border-accent/35 bg-accent/12 text-accent',
          icon: <ReelButtonLoader className="size-3.5" />
        }
      : syncStatus === 'loading'
        ? {
            label: 'Syncing…',
            toneClass: 'border-white/15 bg-white/[0.06] text-text-secondary',
            icon: <ReelButtonLoader className="size-3.5" />
          }
        : syncStatus === 'error'
          ? {
              label: 'Sync failed',
              toneClass: 'border-error/40 bg-error/15 text-error',
              icon: <AlertCircle className="size-3.5" aria-hidden="true" />
            }
          : syncStatus === 'local_only'
            ? {
                label: 'Saved on device',
                toneClass: 'border-white/15 bg-white/[0.06] text-text-secondary',
                icon: <HardDrive className="size-3.5" aria-hidden="true" />
              }
            : {
                label: formattedTime ? `Synced · ${formattedTime}` : 'Synced',
                toneClass: 'border-success/35 bg-success/12 text-success',
                icon: <CheckCircle2 className="size-3.5" aria-hidden="true" />
              };

  return (
    <div
      role="status"
      aria-live="polite"
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium tabular-nums',
        config.toneClass,
        className
      )}
    >
      <ContextualIconSwap stateKey={syncStatus}>{config.icon}</ContextualIconSwap>
      <span>{config.label}</span>
    </div>
  );
}

export function SettingsSkeletonRows({ count = 3 }: { count?: number }) {
  return (
    <div
      aria-label="Loading settings"
      className="overflow-hidden rounded-[var(--radius-panel)] border border-white/[0.08] bg-surface/90 divide-y divide-white/[0.07]"
    >
      {Array.from({ length: count }).map((_, idx) => (
        <div
          key={idx}
          className="flex items-center justify-between gap-4 px-5 py-4"
        >
          <div className="space-y-2 flex-1">
            <div className="h-3.5 w-36 rounded-full bg-white/10 motion-safe:animate-pulse" />
            <div className="h-3 w-56 max-w-full rounded-full bg-white/[0.06] motion-safe:animate-pulse" />
          </div>
          <div className="h-8 w-24 rounded-full bg-white/10 motion-safe:animate-pulse" />
        </div>
      ))}
    </div>
  );
}

export function SettingsMetricTile({
  label,
  value,
  sublabel
}: {
  label: string;
  value: string;
  sublabel?: string;
}) {
  return (
    <div className="rounded-[var(--radius-card)] border border-white/[0.08] bg-elevated/45 p-3.5 min-w-0">
      <p className="text-[11px] font-medium text-text-muted">{label}</p>
      <p className="mt-1 truncate text-sm font-semibold text-text-primary tabular-nums">{value}</p>
      {sublabel ? (
        <p className="mt-0.5 truncate text-[11px] text-text-secondary tabular-nums">{sublabel}</p>
      ) : null}
    </div>
  );
}
