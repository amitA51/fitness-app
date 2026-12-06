import { m } from 'framer-motion';
import { TrendingUp } from 'lucide-react';
import { memo, useMemo } from 'react';
import { useReducedMotion } from '../../../hooks/useReducedMotion';
import { parseLocalDate } from '../../../services/analytics/shared';
import type { DailyNutritionSummary } from '../../../services/nutritionService';

interface NutritionTrendChartProps {
  summary: DailyNutritionSummary[];
  /** Calorie goal, used to scale bar heights and draw the dashed target line. */
  calorieGoal: number;
}

const BAR_AREA_HEIGHT = 112;

/**
 * 7-day calories trend with a dashed calorieGoal line and 7-day average
 * calories + protein readout.
 */
export const NutritionTrendChart = memo(function NutritionTrendChart({
  summary,
  calorieGoal,
}: NutritionTrendChartProps) {
  const reduced = useReducedMotion();

  const maxCal = useMemo(() => {
    const peak = summary.reduce((best, d) => Math.max(best, d.macros.calories), 0);
    return Math.max(peak, calorieGoal, 1);
  }, [summary, calorieGoal]);

  const { avgCal, avgProtein } = useMemo(() => {
    const logged = summary.filter((d) => d.mealCount > 0);
    if (logged.length === 0) return { avgCal: 0, avgProtein: 0 };
    return {
      avgCal: Math.round(logged.reduce((s, d) => s + d.macros.calories, 0) / logged.length),
      avgProtein: Math.round(logged.reduce((s, d) => s + d.macros.protein, 0) / logged.length),
    };
  }, [summary]);

  if (summary.length === 0) return null;

  const goalLineBottomPct =
    calorieGoal > 0 ? Math.min(100, Math.max(0, (calorieGoal / maxCal) * 100)) : 0;

  return (
    <div className="px-5 mt-6">
      <div
        style={{
          border: '1px solid var(--color-border)',
          background: 'var(--fs-surface)',
          borderRadius: 'var(--radius-card)',
          boxShadow: 'var(--shadow-card)',
          padding: '18px 16px',
        }}
      >
        <div className="flex items-center justify-between gap-2 flex-wrap mb-4">
          <h3 className="section-title flex items-center gap-2" style={{ margin: 0 }}>
            <TrendingUp size={14} aria-hidden="true" />
            מגמת קלוריות · 7 ימים
          </h3>
          <span
            style={{
              fontFamily: 'var(--font-body)',
              fontSize: 12,
              color: 'var(--fs-muted)',
              fontVariantNumeric: 'tabular-nums',
            }}
          >
            ממוצע{' '}
            <strong dir="ltr" className="kinetic-number" style={{ color: 'var(--fs-ink)' }}>
              {avgCal}
            </strong>{' '}
            קק״ל ·{' '}
            <strong dir="ltr" className="kinetic-number" style={{ color: 'var(--fs-accent-text)' }}>
              {avgProtein}
            </strong>{' '}
            ג׳ חלבון
          </span>
        </div>

        {/* Chart bars with dashed horizontal calorieGoal target line */}
        <div
          role="img"
          aria-label={`מגמת צריכת קלוריות ל-7 ימים, יעד ${calorieGoal} קק״ל`}
          style={{ position: 'relative' }}
        >
          <div className="flex items-center gap-2 mb-1">
            {summary.map((day) => (
              <span
                key={`val-${day.date}`}
                dir="ltr"
                className="flex-1 text-center kinetic-number"
                style={{
                  fontFamily: 'var(--font-mono)',
                  fontSize: '9px',
                  color: 'var(--fs-muted)',
                  minHeight: 12,
                }}
              >
                {day.macros.calories > 0 ? Math.round(day.macros.calories) : ''}
              </span>
            ))}
          </div>

          <div style={{ position: 'relative', height: BAR_AREA_HEIGHT }}>
            {calorieGoal > 0 && (
              <div
                aria-hidden="true"
                style={{
                  position: 'absolute',
                  insetInline: 0,
                  bottom: `${goalLineBottomPct}%`,
                  borderTop: '2px dashed var(--fs-muted)',
                  opacity: 0.6,
                  pointerEvents: 'none',
                  zIndex: 1,
                }}
              />
            )}

            <div className="h-full flex items-end gap-2">
              {summary.map((day, i) => {
                const heightPct =
                  day.macros.calories > 0 ? Math.max(5, (day.macros.calories / maxCal) * 100) : 3;
                const isLast = i === summary.length - 1;
                const overGoal = calorieGoal > 0 && day.macros.calories > calorieGoal;
                return (
                  <div key={day.date} className="flex-1 h-full flex items-end">
                    <m.div
                      className="w-full"
                      style={{
                        backgroundColor: overGoal
                          ? 'var(--fs-warn)'
                          : isLast
                            ? 'var(--fs-accent)'
                            : 'var(--fs-surface-2)',
                        border: isLast ? '1px solid var(--fs-edge)' : 'none',
                        borderRadius: '6px 6px 2px 2px',
                        minHeight: 4,
                        height: `${heightPct}%`,
                        transformOrigin: 'bottom center',
                      }}
                      initial={reduced ? false : { scaleY: 0 }}
                      animate={{ scaleY: 1 }}
                      transition={
                        reduced
                          ? { duration: 0 }
                          : { delay: i * 0.05, duration: 0.4, ease: 'easeOut' }
                      }
                    />
                  </div>
                );
              })}
            </div>
          </div>

          <div className="flex items-center gap-2 mt-1.5">
            {summary.map((day) => (
              <span
                key={`lbl-${day.date}`}
                className="flex-1 text-center kinetic-number"
                dir="ltr"
                style={{
                  fontFamily: 'var(--font-mono)',
                  fontSize: '10px',
                  color: 'var(--fs-muted)',
                }}
              >
                {parseLocalDate(day.date).toLocaleDateString('he-IL', { day: 'numeric' })}
              </span>
            ))}
          </div>
        </div>

        <div className="flex items-center justify-center gap-3 mt-3">
          <span
            style={{
              fontFamily: 'var(--font-body)',
              color: 'var(--fs-muted)',
              fontSize: '11px',
              fontWeight: 600,
            }}
          >
            קו מקווקו: יעד{' '}
            <span dir="ltr" className="kinetic-number">
              {calorieGoal}
            </span>{' '}
            קק״ל · חריגה מסומנת
          </span>
        </div>
      </div>
    </div>
  );
});
