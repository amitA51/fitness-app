import { Trophy } from 'lucide-react';
import React from 'react';
import { HE_NOUNS, pluralizeHe } from '../../../utils/pluralizeHe';
import { formatDuration } from '../../../utils/workoutFormatters';
import type { ComputedSummaryStats } from './workoutSummaryStats';

interface SummaryMastheadProps {
  mastheadRef: React.RefObject<HTMLDivElement | null>;
  headlineRef: React.RefObject<HTMLSpanElement | null>;
  isPrCelebration: boolean;
  prsCount: number;
  dateLabel: string;
  stats: ComputedSummaryStats;
}

const SummaryMasthead: React.FC<SummaryMastheadProps> = ({
  mastheadRef,
  headlineRef,
  isPrCelebration,
  prsCount,
  dateLabel,
  stats,
}) => (
  <div
    ref={mastheadRef}
    className="premium-dark-surface scrim-noise shrink-0 relative overflow-hidden"
    style={{
      borderBottom: '1px solid rgba(255,255,255,0.08)',
      backgroundImage: isPrCelebration
        ? 'radial-gradient(ellipse 84% 72% at 50% 0%, color-mix(in srgb, var(--fs-signal) 16%, transparent) 0%, transparent 72%)'
        : 'radial-gradient(ellipse 84% 72% at 50% 0%, color-mix(in srgb, var(--fs-accent) 16%, transparent) 0%, transparent 72%)',
    }}
  >
    <div
      className="flex items-center justify-between gap-3 px-5 pt-4 pb-3"
      style={{ borderBottom: '1px solid rgba(255,255,255,0.08)' }}
    >
      <div className="flex items-center gap-2">
        <span
          className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-bold [font-family:var(--font-body)]"
          style={{
            background: 'color-mix(in srgb, var(--fs-accent) 18%, transparent)',
            color: 'var(--fs-accent)',
            border: '1px solid color-mix(in srgb, var(--fs-accent) 32%, transparent)',
          }}
        >
          סיכום אימון
        </span>
        {isPrCelebration && (
          <span
            data-testid="summary-pr-badge"
            className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold [font-family:var(--font-body)]"
            style={{
              background: 'var(--fs-signal)',
              color: 'var(--color-on-mustard)',
              boxShadow: '0 2px 12px color-mix(in srgb, var(--fs-signal) 34%, transparent)',
            }}
          >
            <Trophy size={12} strokeWidth={2.5} aria-hidden="true" />
            <span>{prsCount === 1 ? 'שיא אישי חדש' : `${prsCount} שיאים חדשים`}</span>
          </span>
        )}
      </div>
      <span
        className="text-xs font-medium [font-family:var(--font-body)]"
        style={{ color: 'rgba(255,255,255,0.68)' }}
      >
        {dateLabel}
      </span>
    </div>

    <div className="px-5 pt-5 pb-5">
      <h2 className="[font-family:var(--font-display)] font-bold text-[44px] leading-[0.96] tracking-[-0.03em] text-start text-[var(--color-ink-on-dark)]">
        {prsCount > 0 ? (
          <>
            <span
              ref={headlineRef}
              dir="ltr"
              className="kinetic-number inline-block tabular-nums text-[56px] font-bold tracking-[-0.023em] text-[var(--fs-signal)]"
            >
              {prsCount}
            </span>
            <br />
            <span className="text-[22px]" style={{ color: 'rgba(var(--text-on-navy-rgb), 0.78)' }}>
              {prsCount === 1 ? 'שיא חדש' : 'שיאים חדשים'}
            </span>
          </>
        ) : (
          'אימון הושלם'
        )}
      </h2>

      <p
        className="mt-2 text-xs font-medium tracking-[-0.01em] tabular-nums [font-family:var(--font-body)]"
        style={{ color: 'rgba(255,255,255,0.8)' }}
      >
        {pluralizeHe(stats.exerciseCount, HE_NOUNS.exercise)} ·{' '}
        {pluralizeHe(stats.totalSets, HE_NOUNS.set)} ·{' '}
        {stats.totalVolume > 0 ? (
          <>
            <span dir="ltr" className="kinetic-number">
              {stats.totalVolume.toLocaleString()}
            </span>{' '}
            ק״ג
          </>
        ) : stats.totalReps > 0 ? (
          pluralizeHe(stats.totalReps, HE_NOUNS.rep)
        ) : (
          '—'
        )}{' '}
        · {stats.durationSec > 0 ? formatDuration(stats.durationSec) : '—'}
      </p>
    </div>
  </div>
);

export default React.memo(SummaryMasthead);
