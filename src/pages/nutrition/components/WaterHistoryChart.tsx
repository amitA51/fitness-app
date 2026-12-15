import { m } from 'framer-motion';
import { Droplets } from 'lucide-react';
import { memo } from 'react';
import { useReducedMotion } from '../../../hooks/useReducedMotion';
import { parseLocalDate } from '../../../services/analytics/shared';
import { getGlassSize, getWaterGoal } from '../../../services/waterService';
import '../nutrition.css';

interface WaterHistoryChartProps {
  waterHistory: { date: string; total: number }[];
}

export const WaterHistoryChart = memo(function WaterHistoryChart({
  waterHistory,
}: WaterHistoryChartProps) {
  const reduced = useReducedMotion();

  if (waterHistory.length === 0) return null;

  const goalMl = getWaterGoal();
  const glassMl = getGlassSize();

  return (
    <div className="px-5 mt-6">
      <div className="nut-chart-card">
        <div className="flex items-center justify-between mb-4">
          <h3 className="section-title flex items-center gap-2" style={{ margin: 0 }}>
            <Droplets size={14} aria-hidden="true" />
            היסטוריית מים · 7 ימים
          </h3>
        </div>

        <figure className="nut-chart-figure" aria-label="היסטוריית שתייה, 7 ימים">
          <div className="h-28 flex items-end gap-2">
            {waterHistory.map((entry, i) => {
              const heightPct = Math.min(
                100,
                Math.max(4, (entry.total / Math.max(1, goalMl)) * 100)
              );
              const isLast = i === waterHistory.length - 1;
              return (
                <div
                  key={entry.date}
                  className="flex-1 h-full flex flex-col items-center justify-end gap-1.5"
                >
                  <span
                    dir="ltr"
                    className="kinetic-number nut-chart-tick"
                    style={{ minHeight: 16 }}
                  >
                    {entry.total > 0 ? `${Math.round(entry.total / Math.max(1, glassMl))}` : ''}
                  </span>
                  <m.div
                    className="w-full"
                    style={{
                      backgroundColor: isLast ? 'var(--fs-accent)' : 'var(--fs-surface-2)',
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
                        : { delay: i * 0.06, duration: 0.45, ease: 'easeOut' }
                    }
                  />
                  <span dir="ltr" className="kinetic-number nut-chart-tick">
                    {parseLocalDate(entry.date).toLocaleDateString('he-IL', { day: 'numeric' })}
                  </span>
                </div>
              );
            })}
          </div>
          <figcaption className="flex items-center justify-center gap-4 mt-3">
            <span className="nut-chart-caption">
              כוסות ·{' '}
              <span dir="ltr" className="kinetic-number">
                {glassMl}
              </span>{' '}
              מ״ל · יעד{' '}
              <span dir="ltr" className="kinetic-number">
                {goalMl}
              </span>{' '}
              מ״ל
            </span>
          </figcaption>
        </figure>
      </div>
    </div>
  );
});
