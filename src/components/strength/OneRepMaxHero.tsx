// ============================================================================
// OneRepMaxHero — estimated 1RM dark panel hero + plate breakdown CTA.
// ============================================================================

import { Disc3 } from 'lucide-react';
import { memo } from 'react';
import { MAX_ESTIMATE_REPS } from '../../utils/strengthStandards';
import './one-rep-max.css';
import { formatHeroTitle, formatKg } from './oneRepMaxHelpers';

interface OneRepMaxHeroProps {
  exerciseName?: string | undefined;
  estimatedOneRm: number;
  parsedWeight: number;
  wholeReps: number;
  highContrast: boolean;
  onOpenPlates: (weightKg: number) => void;
}

export const OneRepMaxHero = memo(function OneRepMaxHero({
  exerciseName,
  estimatedOneRm,
  parsedWeight,
  wholeReps,
  highContrast,
  onOpenPlates,
}: OneRepMaxHeroProps) {
  const heroTitle = formatHeroTitle(exerciseName);

  return (
    <div
      aria-live="polite"
      aria-atomic="true"
      className={highContrast ? 'orm-hero orm-hero--hc' : 'orm-hero'}
    >
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <span className="orm-hero-title">{heroTitle}</span>
        {estimatedOneRm > 0 && (
          <span className="kinetic-number orm-hero-badge" dir="ltr">
            {formatKg(parsedWeight)} × {Math.min(wholeReps, MAX_ESTIMATE_REPS)}
          </span>
        )}
      </div>

      <div className="flex items-end justify-between gap-3 flex-wrap mt-3">
        <div className="inline-flex items-baseline gap-2">
          <span
            data-testid="estimated-1rm-value"
            className="kinetic-number orm-hero-value"
            dir="ltr"
          >
            {estimatedOneRm > 0 ? formatKg(estimatedOneRm) : '—'}
          </span>
          <span className="orm-hero-unit">ק״ג</span>
        </div>

        <button
          type="button"
          onClick={() => onOpenPlates(estimatedOneRm)}
          disabled={estimatedOneRm <= 0}
          className={`focus-ring inline-flex items-center justify-center gap-2 whitespace-nowrap active:scale-[0.98] motion-reduce:active:scale-100 orm-plate-cta${highContrast ? ' orm-plate-cta--hc' : ''}`}
        >
          <Disc3 size={16} aria-hidden="true" />
          פירוק פלטות
        </button>
      </div>
    </div>
  );
});
