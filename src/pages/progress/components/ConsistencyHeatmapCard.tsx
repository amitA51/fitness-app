// ============================================================================
// ConsistencyHeatmapCard — 16w (mobile) / 24w (desktop) RTL training heatmap
// ============================================================================

import { CalendarDays, Trophy } from 'lucide-react';
import { memo, useMemo, useState } from 'react';
import { useIsDesktop } from '../../../hooks/useMediaQuery';
import {
  HEATMAP_INTENSITY_LABEL_HE,
  HEATMAP_WEEKS_DESKTOP,
  HEATMAP_WEEKS_MOBILE,
  type HeatmapDay,
  computeConsistencyHeatmap,
  formatTonnageDigits,
} from '../../../services/analytics/consistencyHeatmap';
import type { PersonalRecord, WorkoutSession } from '../../../types';
import { DAYS } from '../../../utils/dateUtils';
import { SectionCard } from './SectionCard';
import '../progress.css';

function formatStreakUnitHe(weeks: number): string {
  if (weeks === 1) return 'שבוע';
  if (weeks === 2) return 'שבועיים';
  return 'שבועות';
}

function buildCellAriaLabel(day: HeatmapDay): string {
  const intensityText = HEATMAP_INTENSITY_LABEL_HE[day.intensity];
  const parts: string[] = [day.dateLabelHe, intensityText];
  if (day.workoutCount > 0) {
    parts.push(day.workoutLabel);
    if (day.volumeKg > 0) {
      parts.push(`${formatTonnageDigits(day.volumeKg)} ק״ג`);
    } else if (day.durationMin > 0) {
      parts.push(`${day.durationMin} דק׳`);
    }
  }
  if (day.hasPR) {
    parts.push(day.prCount > 1 ? `${day.prCount} שיאים אישיים` : 'שיא אישי');
  }
  return parts.join(', ');
}

export const ConsistencyHeatmapCard = memo(function ConsistencyHeatmapCard({
  sessions,
  prs = [],
  now,
}: {
  sessions: WorkoutSession[];
  prs?: PersonalRecord[];
  now?: Date;
}) {
  const isDesktop = useIsDesktop();
  const weeksCount = isDesktop ? HEATMAP_WEEKS_DESKTOP : HEATMAP_WEEKS_MOBILE;

  const heatmap = useMemo(
    () =>
      computeConsistencyHeatmap(sessions, prs, {
        weeks: weeksCount,
        ...(now !== undefined ? { now } : {}),
      }),
    [sessions, prs, weeksCount, now]
  );

  const dayLookup = useMemo(() => {
    const map = new Map<string, HeatmapDay>();
    for (const week of heatmap.weeks) {
      for (const day of week.days) {
        map.set(day.date, day);
      }
    }
    return map;
  }, [heatmap.weeks]);

  const [pickedDate, setPickedDate] = useState<string | null>(null);
  const selectedDate =
    pickedDate !== null && dayLookup.has(pickedDate) ? pickedDate : heatmap.defaultSelectedDate;
  const selectedDay = dayLookup.get(selectedDate) ?? null;

  const spokenSummary = `מפת התמדה ל-${heatmap.weeksCount} השבועות האחרונים: ${heatmap.totalWorkouts} אימונים, רצף של ${heatmap.weeklyStreak} ${formatStreakUnitHe(heatmap.weeklyStreak)}`;

  return (
    <SectionCard>
      <section aria-labelledby="consistency-heatmap-heading" className="pg-hm-root">
        {/* Header */}
        <div className="pg-hm-header">
          <div className="pg-hm-title-group">
            <CalendarDays size={16} className="pg-hm-icon" aria-hidden="true" />
            <h3 id="consistency-heatmap-heading" className="pg-hm-heading">
              מפת התמדה
            </h3>
          </div>
          <span className="pg-hm-window-pill">
            <span dir="ltr" className="kinetic-number">
              {heatmap.weeksCount}
            </span>{' '}
            שבועות אחרונים
          </span>
        </div>

        {/* Crisp 3-KPI strip */}
        <dl className="pg-hm-kpis" aria-label="מדדי התמדה בתקופה">
          <div className="pg-hm-kpi-cell">
            <dt className="pg-hm-kpi-label">אימונים בתקופה</dt>
            <dd className="pg-hm-kpi-value">
              <span dir="ltr" className="kinetic-number">
                {heatmap.totalWorkouts}
              </span>
            </dd>
          </div>

          <div className="pg-hm-kpi-cell">
            <dt className="pg-hm-kpi-label">רצף שבועי</dt>
            <dd className="pg-hm-kpi-value">
              <span dir="ltr" className="kinetic-number">
                {heatmap.weeklyStreak}
              </span>
              <span className="pg-hm-kpi-unit"> {formatStreakUnitHe(heatmap.weeklyStreak)}</span>
            </dd>
          </div>

          <div className="pg-hm-kpi-cell">
            <dt className="pg-hm-kpi-label">השבוע החזק ביותר</dt>
            <dd className="pg-hm-kpi-value">
              {heatmap.strongestWeek ? (
                <>
                  <span dir="ltr" className="kinetic-number">
                    {heatmap.strongestWeek.workoutCount}
                  </span>
                  <span className="pg-hm-kpi-unit">
                    {' '}
                    {heatmap.strongestWeek.workoutCount === 1 ? 'אימון' : 'אימונים'}
                  </span>
                </>
              ) : (
                <span className="pg-hm-kpi-muted">טרם נרשם</span>
              )}
            </dd>
          </div>
        </dl>

        {/* Responsive RTL Heatmap Figure */}
        <figure className="pg-hm-figure" aria-label={spokenSummary}>
          <figcaption className="sr-only">{spokenSummary}</figcaption>

          <div className="pg-hm-grid-wrap" dir="rtl">
            {/* Day-of-week rail (inline-start = right in RTL) */}
            <div className="pg-hm-day-rail" aria-hidden="true">
              <span className="pg-hm-month-spacer" />
              {DAYS.map((dayLetter, idx) => (
                <span key={dayLetter} className="pg-hm-day-label">
                  {idx === 0 || idx === 2 || idx === 4 || idx === 6 ? dayLetter : ''}
                </span>
              ))}
            </div>

            {/* Week columns flowing RTL from inline-start (oldest) to inline-end (this week) */}
            <div className="pg-hm-columns" data-cols={heatmap.weeksCount}>
              {heatmap.weeks.map((week) => (
                <div key={week.weekStart} className="pg-hm-week-col">
                  <span className="pg-hm-month-label" aria-hidden="true">
                    {week.monthLabel ?? ''}
                  </span>
                  {week.days.map((day) => {
                    if (day.isFuture) {
                      return (
                        <span
                          key={day.date}
                          aria-hidden="true"
                          className="pg-hm-cell pg-hm-cell--future"
                          data-intensity="0"
                        />
                      );
                    }
                    const isSelected = day.date === selectedDate;
                    return (
                      <button
                        key={day.date}
                        type="button"
                        aria-label={buildCellAriaLabel(day)}
                        aria-pressed={isSelected}
                        onClick={() => setPickedDate(day.date)}
                        onFocus={() => setPickedDate(day.date)}
                        className="pg-hm-cell focus-ring"
                        data-intensity={day.intensity}
                        data-selected={isSelected ? 'true' : undefined}
                        data-today={day.isToday ? 'true' : undefined}
                        data-pr={day.hasPR ? 'true' : undefined}
                      >
                        {day.hasPR && <span className="pg-hm-pr-dot" aria-hidden="true" />}
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>
          </div>

          {/* Direction hint + legend */}
          <div className="pg-hm-footer-row" aria-hidden="true">
            <span className="pg-hm-axis-hint">
              לפני{' '}
              <span dir="ltr" className="kinetic-number">
                {heatmap.weeksCount}
              </span>{' '}
              שבועות
            </span>

            <div className="pg-hm-legend">
              <span className="pg-hm-legend-label">פחות</span>
              <span className="pg-hm-swatch" data-intensity="0" />
              <span className="pg-hm-swatch" data-intensity="1" />
              <span className="pg-hm-swatch" data-intensity="2" />
              <span className="pg-hm-swatch" data-intensity="3" />
              <span className="pg-hm-legend-label">יותר</span>
              {heatmap.prDays > 0 && (
                <span className="pg-hm-legend-pr">
                  <span className="pg-hm-legend-pr-dot" />
                  שיא אישי
                </span>
              )}
            </div>

            <span className="pg-hm-axis-hint">השבוע</span>
          </div>
        </figure>

        {/* Interactive day detail pill */}
        {selectedDay && (
          <output className="pg-hm-detail" aria-live="polite" aria-atomic="true">
            <div className="pg-hm-detail-main">
              <span className="pg-hm-detail-date">{selectedDay.dateLabelHe}</span>
              <span className="pg-hm-detail-sep" aria-hidden="true">
                ·
              </span>
              <span className="pg-hm-detail-workout">{selectedDay.workoutLabel}</span>
            </div>

            <div className="pg-hm-detail-meta">
              {selectedDay.workoutCount > 0 && selectedDay.volumeKg > 0 && (
                <span className="pg-hm-detail-metric">
                  <span dir="ltr" className="kinetic-number">
                    {formatTonnageDigits(selectedDay.volumeKg)}
                  </span>{' '}
                  ק״ג
                </span>
              )}
              {selectedDay.workoutCount > 0 &&
                selectedDay.volumeKg === 0 &&
                selectedDay.durationMin > 0 && (
                  <span className="pg-hm-detail-metric">
                    <span dir="ltr" className="kinetic-number">
                      {selectedDay.durationMin}
                    </span>{' '}
                    דק׳
                  </span>
                )}
              {selectedDay.hasPR && (
                <span className="pg-hm-pr-pill">
                  <Trophy size={12} aria-hidden="true" />
                  {selectedDay.prCount > 1 ? `${selectedDay.prCount} שיאים` : 'שיא אישי'}
                </span>
              )}
            </div>
          </output>
        )}
      </section>
    </SectionCard>
  );
});

export default ConsistencyHeatmapCard;
