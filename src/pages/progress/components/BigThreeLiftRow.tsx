import { Calculator } from 'lucide-react';
import { memo } from 'react';
import type { LiftStandardResult } from '../../../utils/strengthStandards';
import { zoneColor } from '../../../utils/zoneColor';
import '../progress.css';
import { STRENGTH_STATUS_LABEL } from '../progressMetrics';
import {
  type BigThreeEntry,
  formatKg,
  formatRatio,
  tierBarFill,
  tierTextColor,
  zoneTextColor,
} from './bigThreeHelpers';

interface BigThreeLiftRowProps {
  entry: BigThreeEntry;
  standard: LiftStandardResult | null;
  highContrast: boolean;
  reduced: boolean;
  onSelect: (exerciseName: string) => void;
  onOpenCalculator: (entry: BigThreeEntry) => void;
}

export const BigThreeLiftRow = memo(function BigThreeLiftRow({
  entry: e,
  standard,
  highContrast,
  reduced,
  onSelect,
  onOpenCalculator,
}: BigThreeLiftRowProps) {
  return (
    <div
      className="p-3 border border-[var(--color-border)] bg-[var(--fs-surface-2)]"
      style={{ borderRadius: 'var(--radius-lg)' }}
    >
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => onSelect(e.name)}
          aria-label={`${e.short}. אחד חזרה מרבי משוער ${e.currentE1RM} קילוגרם. פתיחת פירוט`}
          className="pg-big3-row-btn focus-ring active:scale-[0.99] motion-reduce:active:scale-100"
        >
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-sm font-bold text-[var(--fs-ink)] whitespace-nowrap">
                {e.short}
              </span>
              {e.isNew ? (
                <span
                  className="pg-status-pill"
                  style={{
                    color: zoneTextColor(e.statusZone),
                    background: highContrast
                      ? 'var(--fs-surface)'
                      : `color-mix(in srgb, ${zoneColor(e.statusZone)} 14%, var(--fs-surface))`,
                    border: highContrast ? '1px solid var(--color-border)' : undefined,
                  }}
                >
                  {STRENGTH_STATUS_LABEL.new}
                </span>
              ) : e.delta !== 0 ? (
                <span
                  className="text-xs font-bold whitespace-nowrap"
                  style={{ color: zoneTextColor(e.delta > 0 ? 'good' : 'attention') }}
                >
                  <span dir="ltr" className="kinetic-number">
                    {e.delta > 0 ? '+' : '−'}
                    {Math.abs(e.delta)}
                  </span>{' '}
                  ק״ג
                </span>
              ) : null}
            </div>

            {e.latestTopWeight > 0 && e.latestTopReps > 0 && (
              <div
                className="kinetic-number text-xs text-[var(--fs-muted)] mt-0.5"
                dir="ltr"
                style={{ fontFamily: 'var(--font-mono)' }}
              >
                {formatKg(e.latestTopWeight)} × {e.latestTopReps}
              </div>
            )}
          </div>

          <div className="inline-flex items-baseline gap-1 shrink-0 ms-auto">
            <span
              className="kinetic-number text-[26px] font-bold leading-none text-[var(--fs-ink)]"
              dir="ltr"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              {e.currentE1RM}
            </span>
            <span className="text-xs font-semibold text-[var(--fs-muted)]">ק״ג</span>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onOpenCalculator(e)}
          aria-label={`מחשבון 1RM עבור ${e.short}`}
          className="pg-big3-calc-btn focus-ring inline-flex items-center justify-center shrink-0 active:scale-[0.95] motion-reduce:active:scale-100"
        >
          <Calculator size={16} aria-hidden="true" />
        </button>
      </div>

      {standard && (
        <div className="mt-2.5">
          <div className="flex items-baseline justify-between gap-2 mb-1.5">
            <div className="inline-flex items-baseline gap-2">
              <span className="text-xs font-bold" style={{ color: tierTextColor(standard.tier) }}>
                {standard.tierLabel}
              </span>
              <span
                className="kinetic-number text-xs font-semibold text-[var(--fs-muted)]"
                dir="ltr"
                style={{ fontFamily: 'var(--font-mono)' }}
              >
                {formatRatio(standard.ratio)}× BW
              </span>
            </div>

            <span className="text-xs font-semibold text-[var(--fs-muted)]">
              {standard.nextTierLabel ? (
                <>
                  עוד{' '}
                  <span className="kinetic-number font-bold text-[var(--fs-ink)]" dir="ltr">
                    {formatKg(standard.kgToNextTier)}
                  </span>{' '}
                  ק״ג · {standard.nextTierLabel}
                </>
              ) : (
                'רמת שיא'
              )}
            </span>
          </div>

          <div
            data-testid="lift-tier-bar"
            data-tier={standard.tier}
            data-progress={standard.progressPct}
            aria-hidden="true"
            className="h-1.5 w-full rounded-full overflow-hidden"
            style={{ background: 'color-mix(in srgb, var(--fs-ink) 12%, transparent)' }}
          >
            <div
              className="w-full h-full rounded-full"
              style={{
                transform: `scaleX(${Math.max(standard.progressPct, 4) / 100})`,
                transformOrigin: 'var(--progress-fill-origin-inline-start)',
                background: tierBarFill(standard.tier),
                transition: reduced ? 'none' : 'transform 260ms var(--ease-out)',
              }}
            />
          </div>
        </div>
      )}
    </div>
  );
});
