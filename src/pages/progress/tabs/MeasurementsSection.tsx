// ============================================================================
// MeasurementsSection — measurements sub-area of the Body tab.
// ============================================================================

import { Plus, Ruler } from 'lucide-react';
import { memo, useMemo } from 'react';
import type { BodyMeasurement } from '../../../services/bodyStatsService';
import { SectionCard } from '../components/SectionCard';
import '../progress.css';

const MEASUREMENT_LABELS: Record<string, string> = {
  chest: 'חזה',
  waist: 'מותניים',
  hips: 'אגן',
  arms: 'זרועות',
  thighs: 'ירכיים',
  neck: 'צוואר',
};

/** Find the second-newest measurement in O(n) without sorting/mutating the array. */
function findPreviousMeasurement(measurements: readonly BodyMeasurement[]): BodyMeasurement | null {
  if (measurements.length <= 1) return null;
  let newest: BodyMeasurement | null = null;
  let newestTime = Number.NEGATIVE_INFINITY;
  let second: BodyMeasurement | null = null;
  let secondTime = Number.NEGATIVE_INFINITY;

  for (const item of measurements) {
    const t = new Date(item.date).getTime();
    const safeT = Number.isNaN(t) ? Number.NEGATIVE_INFINITY : t;
    if (safeT >= newestTime) {
      second = newest;
      secondTime = newestTime;
      newest = item;
      newestTime = safeT;
    } else if (safeT >= secondTime) {
      second = item;
      secondTime = safeT;
    }
  }
  return second;
}

export const MeasurementsSection = memo(function MeasurementsSection({
  latestMeasurement,
  measurements,
  onAdd,
}: {
  latestMeasurement: BodyMeasurement | null;
  measurements: BodyMeasurement[];
  onAdd: () => void;
}) {
  const prev = useMemo(() => findPreviousMeasurement(measurements), [measurements]);

  return (
    <div className="flex flex-col gap-4">
      <SectionCard style={{ padding: 20 }}>
        <h2 className="pg-kicker mb-4">עדכון אחרון · מידות</h2>

        {latestMeasurement ? (
          <div className="grid grid-cols-2 gap-2.5 lg:gap-3">
            {Object.entries(MEASUREMENT_LABELS).map(([key, label]) => {
              const curr = latestMeasurement[key as keyof BodyMeasurement] as number | undefined;
              const prevVal = prev?.[key as keyof BodyMeasurement] as number | undefined;
              const diff = curr && prevVal ? +(curr - prevVal).toFixed(1) : null;
              return (
                <div
                  key={key}
                  className="flex flex-col justify-between gap-2 rounded-xl px-3.5 py-3 bg-[var(--fs-surface-2)] border border-[var(--color-border)]"
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="text-[13.5px] font-bold text-[var(--fs-ink)]">{label}</span>
                    {diff !== null && diff !== 0 && (
                      <span dir="ltr" className="kinetic-number pg-meas-diff-pill">
                        {diff > 0 ? '+' : '−'}
                        {Math.abs(diff)}
                      </span>
                    )}
                  </div>
                  <div className="flex items-baseline gap-1.5">
                    <span
                      dir="ltr"
                      className="kinetic-number text-2xl font-bold leading-none"
                      style={{
                        fontFamily: 'var(--font-display)',
                        color: curr ? 'var(--fs-ink)' : 'var(--fs-muted)',
                      }}
                    >
                      {curr ? `${curr}` : '-'}
                    </span>
                    {curr && (
                      <span className="text-xs font-semibold text-[var(--fs-muted)]">ס״מ</span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="flex flex-col items-center py-10 text-center">
            <Ruler size={36} className="text-[var(--fs-muted)] mb-3" aria-hidden="true" />
            <p className="mb-5 text-base text-[var(--fs-ink)]">עדיין לא תועדו מידות</p>
            <button
              type="button"
              onClick={onAdd}
              className="btn-primary focus-ring min-h-[48px] active:scale-[0.98] motion-reduce:active:scale-100"
            >
              הוספת מידות ראשונות
            </button>
          </div>
        )}
      </SectionCard>

      {latestMeasurement && (
        <button
          type="button"
          onClick={onAdd}
          className="btn-primary focus-ring w-full min-h-[48px] flex items-center justify-center gap-2 active:scale-[0.98] motion-reduce:active:scale-100"
        >
          <Plus size={16} aria-hidden="true" />
          הוספת מדידה
        </button>
      )}
    </div>
  );
});

export default MeasurementsSection;
