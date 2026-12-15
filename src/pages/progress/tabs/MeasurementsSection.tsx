// ============================================================================
// MeasurementsSection — measurements sub-area of the Body tab (was
// MeasurementsTab). The former duplicate "update" affordance (a header chip
// AND a bottom button, both calling onAdd) is collapsed to a single bottom
// action, parallel to WeightSection.
// ============================================================================

import { Plus, Ruler } from 'lucide-react';
import { memo, useMemo } from 'react';
import type { BodyMeasurement } from '../../../services/bodyStatsService';
import { SectionCard } from '../components/SectionCard';

const MEASUREMENT_LABELS: Record<string, string> = {
  chest: 'חזה',
  waist: 'מותניים',
  hips: 'אגן',
  arms: 'זרועות',
  thighs: 'ירכיים',
  neck: 'צוואר',
};

export const MeasurementsSection = memo(function MeasurementsSection({
  latestMeasurement,
  measurements,
  onAdd,
}: {
  latestMeasurement: BodyMeasurement | null;
  measurements: BodyMeasurement[];
  onAdd: () => void;
}) {
  const prev = useMemo(() => {
    if (measurements.length <= 1) return null;
    const sorted = [...measurements].sort(
      (a, b) => new Date(a.date).getTime() - new Date(b.date).getTime()
    );
    return sorted[sorted.length - 2] ?? null;
  }, [measurements]);

  return (
    <div className="space-y-4">
      <SectionCard style={{ padding: 20 }}>
        <h2
          style={{
            fontFamily: 'var(--font-body)',
            fontSize: 12,
            fontWeight: 700,
            color: 'var(--fs-muted)',
            margin: '0 0 16px',
          }}
        >
          עדכון אחרון · מידות
        </h2>

        {latestMeasurement ? (
          <div className="grid grid-cols-2 gap-2.5 lg:gap-3">
            {Object.entries(MEASUREMENT_LABELS).map(([key, label]) => {
              const curr = latestMeasurement[key as keyof BodyMeasurement] as number | undefined;
              const prevVal = prev?.[key as keyof BodyMeasurement] as number | undefined;
              const diff = curr && prevVal ? +(curr - prevVal).toFixed(1) : null;
              return (
                <div
                  key={key}
                  className="flex flex-col justify-between gap-2 rounded-xl px-3.5 py-3"
                  style={{
                    background: 'var(--fs-surface-2)',
                    border: '1px solid var(--color-border)',
                  }}
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <span
                      style={{
                        fontFamily: 'var(--font-hebrew)',
                        fontSize: 13.5,
                        fontWeight: 700,
                        color: 'var(--fs-ink)',
                      }}
                    >
                      {label}
                    </span>
                    {diff !== null && diff !== 0 && (
                      <span
                        dir="ltr"
                        className="kinetic-number"
                        style={{
                          fontFamily: 'var(--font-mono)',
                          fontSize: 10.5,
                          fontWeight: 700,
                          color: 'var(--fs-muted)',
                          background: 'var(--fs-surface)',
                          border: '1px solid var(--color-border)',
                          padding: '2px 7px',
                          borderRadius: 'var(--radius-full)',
                        }}
                      >
                        {diff > 0 ? '+' : '−'}
                        {Math.abs(diff)}
                      </span>
                    )}
                  </div>
                  <div className="flex items-baseline gap-1.5">
                    <span
                      dir="ltr"
                      className="kinetic-number"
                      style={{
                        fontFamily: 'var(--font-display)',
                        fontWeight: 700,
                        fontSize: 24,
                        lineHeight: 1,
                        color: curr ? 'var(--fs-ink)' : 'var(--fs-muted)',
                      }}
                    >
                      {curr ? `${curr}` : '—'}
                    </span>
                    {curr && (
                      <span
                        style={{
                          fontFamily: 'var(--font-body)',
                          fontSize: 11.5,
                          fontWeight: 600,
                          color: 'var(--fs-muted)',
                        }}
                      >
                        ס״מ
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="flex flex-col items-center py-10 text-center">
            <Ruler
              size={36}
              style={{ color: 'var(--fs-muted)' }}
              className="mb-3"
              aria-hidden="true"
            />
            <p
              className="mb-5"
              style={{ fontFamily: 'var(--font-hebrew)', fontSize: 16, color: 'var(--fs-ink)' }}
            >
              עדיין לא תועדו מידות
            </p>
            <button
              type="button"
              onClick={onAdd}
              className="btn-primary focus-ring active:scale-[0.98] motion-reduce:active:scale-100"
              style={{ minHeight: 48 }}
            >
              הוספת מידות ראשונות
            </button>
          </div>
        )}
      </SectionCard>

      {/* Single add action (parallel to WeightSection) */}
      {latestMeasurement && (
        <button
          type="button"
          onClick={onAdd}
          className="btn-primary focus-ring w-full flex items-center justify-center gap-2 active:scale-[0.98] motion-reduce:active:scale-100"
          style={{ minHeight: 48 }}
        >
          <Plus size={16} aria-hidden="true" />
          הוספת מדידה
        </button>
      )}
    </div>
  );
});

export default MeasurementsSection;
