// ============================================================================
// ExerciseProgressRow — one scannable row in the strength master list.
// ============================================================================

import { ChevronLeft, TrendingDown, TrendingUp } from 'lucide-react';
import { memo } from 'react';
import { type Zone, zoneColor } from '../../../utils/zoneColor';
import '../progress.css';
import { STRENGTH_STATUS_LABEL, STRENGTH_STATUS_ZONE } from '../progressMetrics';
import { exerciseLabel, formatDaysAgo } from '../strengthFormat';
import type { ExerciseProgress } from '../types';
import { Sparkline } from './Sparkline';

function zoneTextColor(zone: Zone): string {
  if (zone === 'good') return 'var(--fs-accent-text)';
  if (zone === 'attention') return 'var(--atmo-strength-text)';
  return 'var(--fs-muted)';
}

export const ExerciseProgressRow = memo(function ExerciseProgressRow({
  progress,
  onOpen,
}: {
  progress: ExerciseProgress;
  onOpen: () => void;
}) {
  const { exerciseName, currentE1RM, deltaE1RM, status, daysSinceLast, points } = progress;
  const statusZone = STRENGTH_STATUS_ZONE[status];
  const statusColor = zoneColor(statusZone);
  const statusInk = zoneTextColor(statusZone);
  const label = exerciseLabel(exerciseName);
  const showDelta = (status === 'improving' || status === 'declining') && deltaE1RM !== 0;
  const up = deltaE1RM > 0;

  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={`${label}. אחד חזרה מרבי משוער ${currentE1RM} קילוגרם. ${STRENGTH_STATUS_LABEL[status]}. פתיחת פירוט`}
      className="pg-exercise-row focus-ring active:scale-[0.99] motion-reduce:active:scale-100"
    >
      <span className="flex-1 min-w-0 block">
        {/* Line 1 — exercise + current e1RM */}
        <span className="flex items-baseline justify-between gap-2">
          <span className="line-clamp-1 text-sm font-semibold text-[var(--fs-ink)] min-w-0">
            {label}
          </span>
          <span className="inline-flex items-baseline gap-1 shrink-0">
            <span
              className="kinetic-number text-[22px] font-semibold leading-none text-[var(--fs-ink)]"
              dir="ltr"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              {currentE1RM}
            </span>
            <span
              dir="ltr"
              className="text-xs font-bold text-[var(--fs-muted)]"
              style={{ fontFamily: 'var(--font-mono)' }}
            >
              1RM
            </span>
          </span>
        </span>

        {/* Line 2 — status + recency + delta + sparkline */}
        <span className="flex items-center justify-between gap-2 mt-1.5">
          <span className="inline-flex items-center gap-1.5 min-w-0">
            <span
              className="pg-status-pill"
              style={{
                color: statusInk,
                background: `color-mix(in srgb, ${statusColor} 14%, var(--fs-surface))`,
              }}
            >
              {STRENGTH_STATUS_LABEL[status]}
            </span>
            <span className="text-xs text-[var(--fs-muted)] truncate">
              {formatDaysAgo(daysSinceLast)}
            </span>
          </span>
          <span className="inline-flex items-center gap-2 shrink-0">
            {showDelta && (
              <span dir="ltr" className="kinetic-number pg-delta-chip" style={{ color: statusInk }}>
                {up ? (
                  <TrendingUp size={12} aria-hidden="true" />
                ) : (
                  <TrendingDown size={12} aria-hidden="true" />
                )}
                {up ? '+' : '−'}
                {Math.abs(deltaE1RM)}
              </span>
            )}
            <Sparkline values={points.map((p) => p.e1RM)} color={statusColor} />
          </span>
        </span>
      </span>

      <ChevronLeft
        size={18}
        aria-hidden="true"
        className="text-[var(--fs-muted)] shrink-0 ltr:rotate-180"
      />
    </button>
  );
});

export default ExerciseProgressRow;
