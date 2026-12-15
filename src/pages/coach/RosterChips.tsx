// ============================================================================
// COACH PLATFORM — roster status dots, signal chips, and bucket filter chips
// ============================================================================

import { m } from 'framer-motion';
import { Check, MessageSquare } from 'lucide-react';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import {
  type RosterBucket,
  type StatusDotShape,
  rosterBucketMeta,
} from '../../services/coach/coachAnalytics';
import type { TodayScheduleCount } from '../../services/coach/scheduleService';
import { missedLabel } from './rosterSignals';

/**
 * Severity dot — a NON-color cue distinguishing same-color status tiers:
 * `filled` = graver (inactive/active), `ring` = lighter (at_risk), `none` = no
 * dot. Mirrors WeekGrid's filled-vs-ring scheduled indicator. aria-hidden — the
 * tier is exposed to assistive tech via the row's sr-only / chip label text.
 */
export function StatusDot({
  shape,
  color,
  size = 7,
}: {
  shape: StatusDotShape;
  color: string;
  size?: number;
}) {
  if (shape === 'none') return null;
  return (
    <span
      aria-hidden="true"
      className="rounded-full shrink-0"
      style={{
        width: size,
        height: size,
        background: shape === 'filled' ? color : 'transparent',
        border: shape === 'ring' ? `1.5px solid ${color}` : 'none',
      }}
    />
  );
}

export function StatusChip({
  label,
  color,
  dot = 'filled',
}: {
  label: string;
  color: string;
  dot?: StatusDotShape;
}) {
  return (
    <span
      className="inline-flex items-center gap-1.5 font-body text-xs font-bold tracking-[-0.01em]"
      style={{ color }}
    >
      <StatusDot shape={dot} color={color} />
      {label}
    </span>
  );
}

function SignalChip({
  label,
  color,
  background,
  borderColor,
}: {
  label: string;
  color: string;
  background: string;
  borderColor?: string;
}) {
  return (
    <span
      className="inline-flex items-center font-body text-xs font-bold rounded-full px-2.5 py-0.5 leading-[1.4]"
      style={{
        color,
        background,
        border: `1px solid ${borderColor ?? `color-mix(in srgb, ${color} 35%, transparent)`}`,
      }}
    >
      {label}
    </span>
  );
}

// Trained-today confirmation chip: uses --fs-accent-text on a soft accent-tinted
// surface (clears WCAG AA in light, dark, and HC; reserves --fs-signal for PRs).
// prefers-reduced-motion: no pop, no entrance — the chip renders immediately.
function WinChip({ label }: { label: string }) {
  const reduced = useReducedMotion();

  return (
    <span
      className="inline-flex items-center gap-1 font-body text-xs font-bold text-[var(--fs-accent-text)] rounded-full px-2.5 py-0.5 leading-[1.4]"
      style={{
        background: 'color-mix(in srgb, var(--fs-accent) 14%, var(--fs-surface))',
        border: '1px solid color-mix(in srgb, var(--fs-accent) 35%, var(--color-border))',
      }}
    >
      {reduced ? (
        <Check size={12} strokeWidth={3} aria-hidden="true" />
      ) : (
        <m.span
          initial={{ scale: 0.92, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ type: 'spring', bounce: 0, duration: 0.3 }}
          className="inline-flex"
        >
          <Check size={12} strokeWidth={3} aria-hidden="true" />
        </m.span>
      )}
      {label}
    </span>
  );
}

function MissedChip({ count }: { count: number }) {
  return (
    <span
      className="inline-flex items-center font-body text-xs font-bold text-[var(--fs-warn)] rounded-full px-2.5 py-0.5 leading-[1.4]"
      style={{
        background: 'color-mix(in srgb, var(--fs-warn) 12%, var(--fs-surface))',
        border: '1px solid color-mix(in srgb, var(--fs-warn) 38%, var(--color-border))',
      }}
    >
      {count === 1 ? (
        missedLabel(1)
      ) : (
        <>
          <span dir="ltr" className="kinetic-number tabular-nums">
            {count}
          </span>
          &nbsp;אימונים מתוכננים לא בוצעו
        </>
      )}
    </span>
  );
}

export function RowSignalChips({
  unread,
  hasRecentCheckIn,
  today,
  missed = 0,
  lowReadiness = false,
  highFatigue = false,
}: {
  unread: number;
  hasRecentCheckIn: boolean;
  today?: TodayScheduleCount;
  /** Planned workouts of the last 7 days that were not done. */
  missed?: number;
  /** Latest recent check-in reported low energy or low mood (<= 2). */
  lowReadiness?: boolean;
  /** Recent sustained high RPE (>= 9) or sharp WoW volume drop (>= 35%). */
  highFatigue?: boolean;
}) {
  const trainedToday = (today?.done ?? 0) > 0;
  const dueToday = (today?.planned ?? 0) > 0;
  const hasAny =
    hasRecentCheckIn ||
    unread > 0 ||
    trainedToday ||
    dueToday ||
    missed > 0 ||
    lowReadiness ||
    highFatigue;
  if (!hasAny) return null;

  return (
    <div className="flex flex-wrap items-center gap-1.5 px-1 mb-1.5">
      {missed > 0 && <MissedChip count={missed} />}
      {lowReadiness && (
        <SignalChip
          label="אנרגיה נמוכה"
          color="var(--fs-warn)"
          background="color-mix(in srgb, var(--fs-warn) 12%, var(--fs-surface))"
          borderColor="color-mix(in srgb, var(--fs-warn) 38%, var(--color-border))"
        />
      )}
      {highFatigue && (
        <SignalChip
          label="עומס גבוה"
          color="var(--fs-warn)"
          background="color-mix(in srgb, var(--fs-warn) 12%, var(--fs-surface))"
          borderColor="color-mix(in srgb, var(--fs-warn) 38%, var(--color-border))"
        />
      )}
      {hasRecentCheckIn && (
        <SignalChip
          label="צ׳ק-אין חדש"
          color="var(--fs-accent-text)"
          background="color-mix(in srgb, var(--fs-accent) 12%, var(--fs-surface))"
          borderColor="color-mix(in srgb, var(--fs-accent) 35%, var(--color-border))"
        />
      )}
      {unread > 0 && (
        <span
          aria-label={`${unread} הודעות שלא נקראו`}
          className="inline-flex items-center gap-1 font-mono text-xs font-bold text-[var(--btn-primary-text)] bg-[var(--btn-primary-bg)] rounded-full px-2 py-0.5 leading-[1.3]"
        >
          <MessageSquare size={12} aria-hidden="true" />
          <span dir="ltr">{unread}</span>
        </span>
      )}
      {trainedToday ? (
        <WinChip label="התאמן" />
      ) : dueToday ? (
        <SignalChip
          label="מתאמן היום"
          color="var(--fs-muted)"
          background="var(--fs-surface)"
          borderColor="var(--color-border)"
        />
      ) : null}
    </div>
  );
}

// ── Percent caption ───────────────────────────────────────────────────────────
// ONE caption over the roster's percent column, so "80%" reads as "80% this
// month" without a badge on every row.
export function RosterPercentCaption() {
  return (
    <div aria-hidden="true" className="flex justify-end pe-5 mb-1">
      <span className="min-w-[56px] text-start font-body text-xs font-semibold text-[var(--fs-muted)]">
        בחודש
      </span>
    </div>
  );
}

// ── Bucket chips ──────────────────────────────────────────────────────────────
const BUCKET_ORDER: readonly RosterBucket[] = ['on_track', 'attention', 'at_risk'];

export function RosterBucketChips({
  counts,
  active,
  onChange,
}: {
  counts: Record<RosterBucket, number>;
  active: RosterBucket | null;
  onChange: (next: RosterBucket | null) => void;
}) {
  return (
    <fieldset aria-label="סינון לפי מצב" className="grid grid-cols-3 gap-2 border-0 p-0 m-0">
      {BUCKET_ORDER.map((bucket) => {
        const meta = rosterBucketMeta(bucket);
        const selected = active === bucket;
        const count = counts[bucket];
        const disabled = count === 0 && !selected;
        return (
          <button
            key={bucket}
            type="button"
            aria-label={`${meta.label}, ${count}`}
            aria-pressed={selected}
            disabled={disabled}
            onClick={() => onChange(selected ? null : bucket)}
            className={`focus-ring flex flex-col items-start justify-center gap-1 min-h-[56px] px-3 py-2 text-start rounded-[var(--radius-xl)] shadow-[var(--elevation-1)] cursor-pointer active:scale-[0.98] motion-reduce:active:scale-100 transition-[background-color,border-color,transform] duration-150 disabled:cursor-default ${
              selected
                ? 'border-2 border-[var(--fs-accent)] bg-[var(--nav-pill-bg)] text-[var(--nav-pill-text)]'
                : 'border border-[var(--color-border)] bg-[var(--fs-surface)] text-[var(--fs-ink)]'
            } ${disabled ? 'opacity-55' : ''} ${
              selected || disabled
                ? ''
                : '[@media(hover:hover)_and_(pointer:fine)]:hover:bg-[var(--color-surface-hover)] [@media(hover:hover)_and_(pointer:fine)]:hover:border-[var(--color-border-strong)]'
            }`}
          >
            <span className="inline-flex items-center gap-1.5 font-body text-xl font-bold leading-none tabular-nums">
              <StatusDot
                shape={meta.dot}
                color={selected ? 'var(--nav-pill-text)' : meta.color}
                size={8}
              />
              <bdi dir="ltr">{count}</bdi>
            </span>
            <span
              className={`font-body text-xs font-semibold whitespace-nowrap ${
                selected ? 'text-[var(--nav-pill-text)]' : 'text-[var(--fs-muted)]'
              }`}
            >
              {meta.label}
            </span>
          </button>
        );
      })}
    </fieldset>
  );
}
