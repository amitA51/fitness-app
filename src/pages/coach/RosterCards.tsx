// ============================================================================
// COACH PLATFORM — roster cards, overview tiles, quick links & attention rows
// ============================================================================

import { Check, MessageSquare, User } from 'lucide-react';
import type React from 'react';
import {
  type ClientOverviewRow,
  type RosterStanding,
  clientStatusMeta,
  rosterBucketMeta,
} from '../../services/coach/coachAnalytics';
import type { TodayScheduleCount } from '../../services/coach/scheduleService';
import { HE_NOUNS, pluralizeHe } from '../../utils/pluralizeHe';
import { RowSignalChips, StatusChip, StatusDot } from './RosterChips';
import { EMPTY_DASH, formatDate } from './_sharedUtils';

/** 44×44 icon-only button. accent=true swaps color to --fs-accent-text. */
export function RowIconBtn({
  onClick,
  label,
  accent = false,
  children,
}: {
  onClick: () => void;
  label: string;
  accent?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      className={`focus-ring shrink-0 inline-flex items-center justify-center size-11 border-0 bg-transparent cursor-pointer rounded-[var(--radius-md)] active:scale-[0.98] motion-reduce:active:scale-100 transition-[background-color,transform] duration-150 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-[var(--color-surface-hover)] ${
        accent ? 'text-[var(--fs-accent-text)]' : 'text-[var(--fs-muted)]'
      }`}
    >
      {children}
    </button>
  );
}

/**
 * A command-center overview stat. `indicator` adds a small status glyph beside
 * the number: a pulse-free dot for "due today" and a check for "trained today",
 * tinted to the stat's own color so it reads as one unit.
 */
export function OverviewStat({
  label,
  value,
  color,
  indicator,
  loading = false,
  onClick,
  ariaLabel,
}: {
  label: string;
  value: number;
  color?: string;
  indicator?: 'due' | 'trained';
  /** While the underlying signal is in flight, render a dash, not a hard 0. */
  loading?: boolean;
  /** When set, the stat tile becomes an interactive button navigating to a filtered roster view. */
  onClick?: () => void;
  ariaLabel?: string;
}) {
  const tone = color ?? 'var(--fs-heading)';
  const tileCls = `w-full text-start p-4 min-h-[44px] bg-[var(--fs-surface)] border border-[var(--color-border)] rounded-[var(--radius-xl)] shadow-[var(--elevation-1)] ${
    onClick
      ? 'focus-ring cursor-pointer active:scale-[0.98] motion-reduce:active:scale-100 transition-[background-color,border-color,transform] duration-150 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-[var(--color-surface-hover)] [@media(hover:hover)_and_(pointer:fine)]:hover:border-[var(--color-border-strong)]'
      : 'cursor-default'
  }`;

  const inner = (
    <>
      <div className="flex items-center gap-2">
        <div
          className="font-body text-2xl font-bold tabular-nums leading-none"
          style={{ color: loading ? 'var(--fs-muted)' : tone }}
        >
          {loading ? (
            <span aria-hidden="true">{EMPTY_DASH}</span>
          ) : (
            <span dir="ltr" className="kinetic-number">
              {value}
            </span>
          )}
        </div>
        {!loading && indicator === 'due' && value > 0 && (
          <span
            aria-hidden="true"
            className="size-2 rounded-full shrink-0"
            style={{ background: tone }}
          />
        )}
        {!loading && indicator === 'trained' && value > 0 && (
          <Check
            size={14}
            strokeWidth={3}
            className="shrink-0"
            style={{ color: tone }}
            aria-hidden="true"
          />
        )}
      </div>
      <div className="mt-1.5 font-body text-xs font-medium text-[var(--fs-muted)]">{label}</div>
    </>
  );

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        aria-label={ariaLabel ?? `${label}: ${loading ? 'טוען' : value}`}
        className={tileCls}
      >
        {inner}
      </button>
    );
  }
  return <div className={tileCls}>{inner}</div>;
}

export function QuickLink({
  icon,
  label,
  onClick,
  badge,
}: {
  icon: React.ReactNode;
  label: string;
  onClick: () => void;
  badge?: number;
}) {
  const hasUnread = typeof badge === 'number' && badge > 0;
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={hasUnread ? `${label}, ${badge} שלא נקראו` : label}
      className="focus-ring relative flex flex-col items-center justify-center gap-1.5 px-1.5 py-3 min-h-[60px] bg-[var(--fs-surface)] border border-[var(--color-border)] rounded-[var(--radius-xl)] shadow-[var(--elevation-1)] text-[var(--fs-heading)] cursor-pointer active:scale-[0.98] motion-reduce:active:scale-100 transition-[background-color,border-color,transform] duration-150 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-[var(--color-surface-hover)] [@media(hover:hover)_and_(pointer:fine)]:hover:border-[var(--color-border-strong)]"
    >
      <span className="relative inline-flex">
        {icon}
        {hasUnread && (
          <span
            aria-hidden="true"
            className="absolute -top-1.5 -end-2 min-w-[18px] h-[18px] px-1 inline-flex items-center justify-center bg-[var(--btn-primary-bg)] text-[var(--btn-primary-text)] border-[1.5px] border-[var(--fs-surface)] font-mono text-xs font-bold rounded-full leading-none"
          >
            <span dir="ltr">{badge}</span>
          </span>
        )}
      </span>
      <span className="font-body text-xs font-semibold">{label}</span>
    </button>
  );
}

// ── AttentionRow ──────────────────────────────────────────────────────────────
// Renders as a plain <div> — NOT a <button> — so the two action buttons inside
// are never nested inside an interactive element (nested <button> = invalid HTML).
export function AttentionRow({
  row,
  standing,
  onOpenClient,
  onMessage,
}: {
  row: ClientOverviewRow;
  /** The roster's standing: when given, the row uses its group and reason line. */
  standing?: RosterStanding;
  onOpenClient: () => void;
  onMessage: () => void;
}) {
  const name = row.client.clientProfile?.displayName ?? 'מתאמן';
  const days = row.analytics.daysSinceActivity;
  // Gender-neutral phrasing. Never "ללא אימון 1 ימים" for someone who trained yesterday.
  const dayMeta =
    days !== null && days >= 3
      ? `ללא אימון ${days} ימים`
      : days === 2
        ? 'ללא אימון יומיים'
        : days === 1
          ? 'אימון אחרון אתמול'
          : row.analytics.sessionsLast7 === 0
            ? 'ללא אימון השבוע'
            : clientStatusMeta(row.analytics.level).label;
  const bucket = standing ? rosterBucketMeta(standing.bucket) : null;
  const { color, label: statusLabel, dot } = bucket ?? clientStatusMeta(row.analytics.level);
  const meta = standing?.reason || dayMeta;

  return (
    <div className="flex items-center gap-3 px-4 py-2.5 mb-2 min-h-[56px] bg-[var(--fs-surface)] border border-[var(--color-border)] rounded-[var(--radius-xl)] shadow-[var(--elevation-1)]">
      <StatusDot shape={dot} color={color} size={8} />
      <div className="flex-1 min-w-0">
        <div className="font-body text-[15px] font-semibold text-[var(--fs-ink)] truncate">
          <bdi>{name}</bdi>
        </div>
        <div className="font-body text-xs font-semibold text-[var(--fs-warn)]">
          {/* The severity tier is conveyed visually only by the aria-hidden dot
              color, so expose it to assistive tech as visually-hidden text. */}
          <span className="sr-only">{statusLabel}: </span>
          <span>{meta}</span>
        </div>
      </div>
      <RowIconBtn onClick={onMessage} label={`שליחת הודעה ל${name}`}>
        <MessageSquare size={18} aria-hidden="true" />
      </RowIconBtn>
      <RowIconBtn onClick={onOpenClient} label={`פתיחת הפרופיל של ${name}`} accent>
        <User size={18} aria-hidden="true" />
      </RowIconBtn>
    </div>
  );
}

// ── RosterRow ─────────────────────────────────────────────────────────────────
export function RosterRow({
  row,
  onOpen,
  onMessage,
  unread = 0,
  hasRecentCheckIn = false,
  today,
  missed = 0,
  lowReadiness,
  highFatigue,
  standing,
}: {
  row: ClientOverviewRow;
  onOpen: () => void;
  onMessage: () => void;
  unread?: number;
  hasRecentCheckIn?: boolean;
  today?: TodayScheduleCount;
  missed?: number;
  lowReadiness?: boolean;
  highFatigue?: boolean;
  /**
   * The trainee's bucket. When set, the row stays quiet: ONE number (30-day
   * adherence) and ONE reason line replace the activity meta and status chip.
   */
  standing?: RosterStanding;
}) {
  const { client, analytics } = row;
  const effectiveLowReadiness = Boolean(lowReadiness ?? standing?.lowReadiness);
  const effectiveHighFatigue = Boolean(
    highFatigue ?? standing?.highFatigue ?? analytics.highFatigue
  );
  const name = client.clientProfile?.displayName ?? 'מתאמן';
  const meta = analytics.lastActivity
    ? `פעילות אחרונה ${formatDate(analytics.lastActivity)} · ${pluralizeHe(analytics.sessionsLast7, HE_NOUNS.workout)} השבוע`
    : `מחובר מאז ${formatDate(client.consentAt ?? client.createdAt)}`;
  const bucket = standing ? rosterBucketMeta(standing.bucket) : null;
  const percent = standing?.adherence30.percent ?? null;

  const listRow = (
    <div className="w-full flex items-center gap-3 px-4 py-3.5 text-start mb-2 min-h-[44px] bg-[var(--fs-surface)] border border-[var(--color-border)] rounded-[var(--radius-xl)] shadow-[var(--elevation-1)]">
      <div className="flex-1 min-w-0">
        <div className="font-body text-[15px] font-semibold text-[var(--fs-ink)]">
          <bdi>{name}</bdi>
        </div>
        {!standing && <div className="font-body text-xs text-[var(--fs-muted)]">{meta}</div>}
        {standing && bucket && (
          <div
            className={`mt-0.5 font-body text-xs tabular-nums ${
              standing.bucket === 'on_track' ? 'text-[var(--fs-muted)]' : 'text-[var(--fs-ink)]'
            }`}
          >
            <span className="sr-only">
              {bucket.label}
              {percent !== null ? `, ${percent}% מהאימונים בחודש` : ''}:{' '}
            </span>
            {standing.reason}
          </div>
        )}
      </div>
      <div className="flex items-center gap-1">
        <RowIconBtn onClick={onMessage} label={`שליחת הודעה ל${name}`}>
          <MessageSquare size={16} aria-hidden="true" />
        </RowIconBtn>
        <button
          type="button"
          onClick={onOpen}
          aria-label={`פתיחת הפרופיל של ${name}`}
          className={`focus-ring inline-flex items-center justify-start gap-1.5 min-h-[44px] px-1.5 border-0 bg-transparent cursor-pointer rounded-[var(--radius-md)] shrink-0 active:scale-[0.98] motion-reduce:active:scale-100 transition-[background-color,transform] duration-150 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-[var(--color-surface-hover)] ${
            standing ? 'min-w-[64px]' : ''
          }`}
        >
          {standing && bucket ? (
            <span
              className={`inline-flex items-center gap-1.5 font-body text-[15px] font-bold tabular-nums ${
                percent === null ? 'text-[var(--fs-muted)]' : 'text-[var(--fs-ink)]'
              }`}
            >
              <StatusDot shape={bucket.dot} color={bucket.color} size={8} />
              {percent === null ? <span>{EMPTY_DASH}</span> : <bdi dir="ltr">{percent}%</bdi>}
            </span>
          ) : (
            <StatusChip {...clientStatusMeta(analytics.level)} />
          )}
        </button>
      </div>
    </div>
  );

  if (
    unread === 0 &&
    !hasRecentCheckIn &&
    !today &&
    missed === 0 &&
    !effectiveLowReadiness &&
    !effectiveHighFatigue
  ) {
    return listRow;
  }
  return (
    <div>
      <RowSignalChips
        unread={unread}
        hasRecentCheckIn={hasRecentCheckIn}
        today={today}
        missed={missed}
        lowReadiness={effectiveLowReadiness}
        highFatigue={effectiveHighFatigue}
      />
      {listRow}
    </div>
  );
}
