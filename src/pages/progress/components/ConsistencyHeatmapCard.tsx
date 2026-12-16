// ============================================================================
// ConsistencyHeatmapCard — 16w (mobile) / 24w (desktop) RTL training heatmap
// ============================================================================

import { CalendarDays, ChevronLeft, ChevronRight, Trophy } from 'lucide-react';
import type React from 'react';
import { memo, useCallback, useId, useMemo, useRef, useState } from 'react';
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

  const { dayLookup, selectableDates } = useMemo(() => {
    const map = new Map<string, HeatmapDay>();
    const dates: string[] = [];
    for (const week of heatmap.weeks) {
      for (const day of week.days) {
        map.set(day.date, day);
        if (!day.isFuture) {
          dates.push(day.date);
        }
      }
    }
    return { dayLookup: map, selectableDates: dates };
  }, [heatmap.weeks]);

  const [pickedDate, setPickedDate] = useState<string | null>(null);
  const selectedDate =
    pickedDate !== null && dayLookup.has(pickedDate) ? pickedDate : heatmap.defaultSelectedDate;
  const selectedDay = dayLookup.get(selectedDate) ?? null;
  const selectedIndex = useMemo(
    () => selectableDates.indexOf(selectedDate),
    [selectableDates, selectedDate]
  );

  const radioGroupName = useId();
  const gridRef = useRef<HTMLDivElement>(null);

  const selectByIndex = useCallback(
    (nextIndex: number, moveFocus: boolean) => {
      const clamped = Math.max(0, Math.min(selectableDates.length - 1, nextIndex));
      const nextDate = selectableDates[clamped];
      if (!nextDate) return;
      setPickedDate(nextDate);
      if (moveFocus) {
        const target = gridRef.current?.querySelector<HTMLInputElement>(
          `input[data-date="${nextDate}"]`
        );
        target?.focus();
      }
    },
    [selectableDates]
  );

  const handleCellKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLInputElement>, date: string) => {
      const idx = selectableDates.indexOf(date);
      if (idx < 0) return;
      let delta: number | null = null;
      // Grid flows RTL: inline-start (right) is older, inline-end (left) is newer.
      switch (e.key) {
        case 'ArrowLeft':
          delta = 7;
          break;
        case 'ArrowRight':
          delta = -7;
          break;
        case 'ArrowDown':
          delta = 1;
          break;
        case 'ArrowUp':
          delta = -1;
          break;
        case 'Home':
          e.preventDefault();
          selectByIndex(0, true);
          return;
        case 'End':
          e.preventDefault();
          selectByIndex(selectableDates.length - 1, true);
          return;
        default:
          return;
      }
      e.preventDefault();
      selectByIndex(idx + delta, true);
    },
    [selectableDates, selectByIndex]
  );

  const canStepPrev = selectedIndex > 0;
  const canStepNext = selectedIndex >= 0 && selectedIndex < selectableDates.length - 1;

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
            <fieldset className="pg-fieldset-reset flex-1 min-w-0">
              <legend className="sr-only">{spokenSummary}</legend>
              <div ref={gridRef} className="pg-hm-columns" data-cols={heatmap.weeksCount}>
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
                        <label
                          key={day.date}
                          className="pg-hm-cell"
                          data-intensity={day.intensity}
                          data-selected={isSelected ? 'true' : undefined}
                          data-today={day.isToday ? 'true' : undefined}
                          data-pr={day.hasPR ? 'true' : undefined}
                        >
                          <input
                            type="radio"
                            name={radioGroupName}
                            value={day.date}
                            checked={isSelected}
                            aria-label={buildCellAriaLabel(day)}
                            data-date={day.date}
                            onChange={() => setPickedDate(day.date)}
                            onFocus={() => setPickedDate(day.date)}
                            onKeyDown={(e) => handleCellKeyDown(e, day.date)}
                            className="sr-only"
                          />
                          {day.hasPR && <span className="pg-hm-pr-dot" aria-hidden="true" />}
                        </label>
                      );
                    })}
                  </div>
                ))}
              </div>
            </fieldset>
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

        {/* Interactive day detail pill + 44x44px touch-friendly day steppers */}
        {selectedDay && (
          <div className="pg-hm-detail-bar">
            <button
              type="button"
              onClick={() => selectByIndex(selectedIndex - 1, false)}
              disabled={!canStepPrev}
              aria-label="יום קודם במפת ההתמדה"
              className="pg-hm-step-btn focus-ring active:scale-[0.96] motion-reduce:active:scale-100"
            >
              <ChevronRight size={16} aria-hidden="true" className="ltr:rotate-180" />
            </button>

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
                    {selectedDay.prCount > 1 ? (
                      <>
                        <span dir="ltr" className="kinetic-number">
                          {selectedDay.prCount}
                        </span>{' '}
                        שיאים
                      </>
                    ) : (
                      'שיא אישי'
                    )}
                  </span>
                )}
              </div>
            </output>

            <button
              type="button"
              onClick={() => selectByIndex(selectedIndex + 1, false)}
              disabled={!canStepNext}
              aria-label="יום הבא במפת ההתמדה"
              className="pg-hm-step-btn focus-ring active:scale-[0.96] motion-reduce:active:scale-100"
            >
              <ChevronLeft size={16} aria-hidden="true" className="ltr:rotate-180" />
            </button>
          </div>
        )}
      </section>
    </SectionCard>
  );
});

export default ConsistencyHeatmapCard;
