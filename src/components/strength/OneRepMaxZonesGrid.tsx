// ============================================================================
// OneRepMaxZonesGrid — %1RM training zone breakdown & rounding step toggle.
// ============================================================================

import { Disc3 } from 'lucide-react';
import { memo, useMemo } from 'react';
import { type RepMaxRow, TRAINING_ZONES } from '../../utils/strengthStandards';
import './one-rep-max.css';
import {
  ROUNDING_STEPS,
  type RoundingStep,
  ZONE_INDICATOR_COLOR,
  ZONE_ORDER,
  formatKg,
  groupRowsByZone,
} from './oneRepMaxHelpers';

interface OneRepMaxZonesGridProps {
  repMaxRows: readonly RepMaxRow[];
  stepKg: RoundingStep;
  highContrast: boolean;
  onStepChange: (step: RoundingStep) => void;
  onOpenPlates: (weightKg: number) => void;
}

export const OneRepMaxZonesGrid = memo(function OneRepMaxZonesGrid({
  repMaxRows,
  stepKg,
  highContrast,
  onStepChange,
  onOpenPlates,
}: OneRepMaxZonesGridProps) {
  const rowsByZone = useMemo(() => groupRowsByZone(repMaxRows), [repMaxRows]);

  return (
    <div className="space-y-3 pt-1">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div>
          <h3 className="orm-zones-heading">אזורי אימון וטבלת אחוזים</h3>
          <p className="orm-zones-subtitle">לחיצה על כל משקל פותחת פירוק פלטות למוט</p>
        </div>

        <fieldset
          aria-label="עיגול משקלים"
          className="inline-flex items-center gap-1 orm-rounding-group"
        >
          {ROUNDING_STEPS.map((step) => {
            const active = stepKg === step;
            const btnClass = [
              'focus-ring whitespace-nowrap active:scale-[0.97] motion-reduce:active:scale-100 orm-rounding-btn',
              active ? 'orm-rounding-btn--active' : '',
              active && highContrast ? 'orm-rounding-btn--active-hc' : '',
            ]
              .filter(Boolean)
              .join(' ');
            return (
              <button
                key={step}
                type="button"
                onClick={() => onStepChange(step)}
                aria-pressed={active}
                className={btnClass}
              >
                <span dir="ltr" className="kinetic-number">
                  {step}
                </span>{' '}
                ק״ג
              </button>
            );
          })}
        </fieldset>
      </div>

      {repMaxRows.length === 0 ? (
        <div className="orm-empty">
          <p className="orm-empty-text">
            הזינו משקל עבודה ומספר חזרות כדי לחשב את ה־1RM וטבלת האחוזים.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {ZONE_ORDER.map((zoneId) => {
            const rows = rowsByZone.get(zoneId) ?? [];
            if (rows.length === 0) return null;
            const meta = TRAINING_ZONES[zoneId];
            const gridColsClass = rows.length === 3 ? 'grid-cols-3' : 'grid-cols-2';

            return (
              <section key={zoneId} aria-label={meta.label} className="space-y-2">
                <div className="flex items-baseline justify-between gap-2 flex-wrap">
                  <div className="inline-flex items-center gap-2">
                    <span
                      aria-hidden="true"
                      className="orm-zone-dot"
                      style={{ background: ZONE_INDICATOR_COLOR[zoneId] }}
                    />
                    <span className="orm-zone-title">{meta.label}</span>
                  </div>
                  <span className="orm-zone-meta">
                    {meta.repRangeLabel} · {meta.goalLabel}
                  </span>
                </div>

                <div className={`grid ${gridColsClass} gap-2`}>
                  {rows.map((row) => {
                    const isPeak = row.percentage === 100;
                    const tileClass = [
                      'focus-ring active:scale-[0.97] motion-reduce:active:scale-100 orm-tile',
                      isPeak && !highContrast ? 'orm-tile--peak' : '',
                      highContrast ? 'orm-tile--hc' : '',
                    ]
                      .filter(Boolean)
                      .join(' ');
                    return (
                      <button
                        key={row.reps}
                        type="button"
                        onClick={() => onOpenPlates(row.weightKg)}
                        aria-label={`פירוק פלטות עבור ${row.percentage} אחוז, ${row.label} — ${formatKg(row.weightKg)} קילוגרם`}
                        className={tileClass}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span
                            className={
                              zoneId === 'endurance'
                                ? 'kinetic-number orm-tile-pct orm-tile-pct--muted'
                                : 'kinetic-number orm-tile-pct'
                            }
                            dir="ltr"
                          >
                            {row.percentage}%
                          </span>
                          <span className="kinetic-number orm-tile-rm" dir="ltr">
                            {row.label}
                          </span>
                        </div>

                        <div className="flex items-baseline justify-between gap-1">
                          <span className="inline-flex items-baseline gap-1">
                            <span className="kinetic-number orm-tile-weight" dir="ltr">
                              {formatKg(row.weightKg)}
                            </span>
                            <span className="orm-tile-unit">ק״ג</span>
                          </span>
                          <Disc3 size={13} aria-hidden="true" className="orm-tile-icon" />
                        </div>
                      </button>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
});
