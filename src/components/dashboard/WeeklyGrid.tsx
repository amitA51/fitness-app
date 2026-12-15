import { ChevronLeft, ChevronRight } from 'lucide-react';
import type React from 'react';
import { memo, useCallback, useMemo, useRef } from 'react';
import { useIsRTL } from '../../hooks/useIsRTL';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import type { WorkoutSession } from '../../types';
import { DAYS, HEBREW_DAYS, getWeekEnd, getWeekStart, toLocalDateStr } from '../../utils/dateUtils';
import { addRestDay, getRestDays, removeRestDay, useRestDaysVersion } from '../../utils/restDays';
import { showToast } from '../ui/GlobalToast';
import './dashboard.css';

const HE_SHORT_MONTH_FMT = new Intl.DateTimeFormat('he-IL', { month: 'short' });

interface WeeklyGridProps {
  sessions: WorkoutSession[];
  weekOffset: number;
  onPrevWeek: () => void;
  onNextWeek: () => void;
  /**
   * Day cells only — no week navigation row, no rest-day hint. The home week
   * hero embeds the current week this way; older weeks live in the history.
   */
  compact?: boolean;
}

export const WeeklyGrid = memo(function WeeklyGrid({
  sessions,
  weekOffset,
  onPrevWeek,
  onNextWeek,
  compact = false,
}: WeeklyGridProps) {
  const isRTL = useIsRTL();
  const reduced = useReducedMotion();
  const stripRef = useRef<HTMLDivElement>(null);

  const handleStripPointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (reduced) return;
      const el = stripRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0) return;
      const pctX = Math.min(100, Math.max(0, ((e.clientX - rect.left) / rect.width) * 100));
      el.style.setProperty('--helio-x', `${pctX.toFixed(1)}%`);
      el.style.setProperty('--helio-active', '1');
    },
    [reduced]
  );

  const handleStripPointerLeave = useCallback(() => {
    const el = stripRef.current;
    if (!el) return;
    el.style.setProperty('--helio-active', '0');
  }, []);

  // Temporal direction -> visual arrow. "Back/past" points toward the reading
  // origin (right in RTL, left in LTR); "next/future" points the other way.
  const PrevIcon = isRTL ? ChevronRight : ChevronLeft;
  const NextIcon = isRTL ? ChevronLeft : ChevronRight;

  const restDaysVersion = useRestDaysVersion();

  const { days, weekLabel, isCurrentWeek } = useMemo(() => {
    const restDaySet = restDaysVersion >= 0 ? getRestDays() : new Set<string>();
    const now = new Date();
    const currentWeekStart = getWeekStart(now);
    const targetWeekStart = new Date(currentWeekStart);
    targetWeekStart.setDate(targetWeekStart.getDate() + weekOffset * 7);

    const weekEnd = getWeekEnd(targetWeekStart);
    const todayKey = toLocalDateStr(now);
    const done = new Set<string>();
    for (const s of sessions) {
      if (s.status !== 'completed') continue;
      if (s.date && /^\d{4}-\d{2}-\d{2}$/.test(s.date)) {
        done.add(s.date);
      } else {
        const parsed = new Date(s.startTime);
        if (!Number.isNaN(parsed.getTime())) done.add(toLocalDateStr(parsed));
      }
    }

    const daysArray = Array.from({ length: 7 }, (_, i) => {
      const d = new Date(targetWeekStart);
      d.setDate(d.getDate() + i);
      const dateStr = toLocalDateStr(d);
      return {
        letter: DAYS[d.getDay()],
        dayName: HEBREW_DAYS[d.getDay()],
        active: done.has(dateStr),
        isToday: dateStr === todayKey,
        rest: restDaySet.has(dateStr),
        dateKey: dateStr,
        date: d,
      };
    });

    let label: string;
    if (weekOffset === 0) {
      label = 'השבוע';
    } else if (weekOffset === -1) {
      label = 'שבוע שעבר';
    } else if (weekOffset === 1) {
      label = 'שבוע הבא';
    } else {
      const startDay = targetWeekStart.getDate();
      const endDay = weekEnd.getDate();
      const startMonth = HE_SHORT_MONTH_FMT.format(targetWeekStart);
      const endMonth = HE_SHORT_MONTH_FMT.format(weekEnd);
      label =
        startMonth === endMonth
          ? `${startDay} - ${endDay} ${startMonth}`
          : `${startDay} ${startMonth} - ${endDay} ${endMonth}`;
    }

    return {
      days: daysArray,
      weekLabel: label,
      isCurrentWeek: weekOffset === 0,
    };
  }, [sessions, weekOffset, restDaysVersion]);

  const isPerfectWeek = days.every((d) => d.active);

  return (
    <div>
      {/* Week navigation */}
      {!compact && (
        <div className="db-week-nav">
          <button
            type="button"
            onClick={onPrevWeek}
            className="db-week-nav-btn focus-ring transition-ui active:scale-[0.96] motion-reduce:active:scale-100"
            aria-label="שבוע קודם"
          >
            <PrevIcon size={18} aria-hidden="true" />
          </button>

          <div className="flex items-center gap-2">
            <span className="db-week-nav-label">{weekLabel}</span>
            {isCurrentWeek && <span className="db-week-today-badge">היום</span>}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onNextWeek}
              disabled={weekOffset >= 0}
              className="db-week-nav-btn focus-ring transition-ui active:scale-[0.96] motion-reduce:active:scale-100"
              aria-label="שבוע הבא"
            >
              <NextIcon size={18} aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      {/* Day grid with Helio-inspired gliding pointer light trail */}
      <div
        ref={stripRef}
        onPointerMove={handleStripPointerMove}
        onPointerLeave={handleStripPointerLeave}
        onPointerUp={handleStripPointerLeave}
        onPointerCancel={handleStripPointerLeave}
        className="helio-week-strip db-week-grid"
      >
        <span className="helio-week-trail" aria-hidden="true" />
        {days.map((day) => {
          const classes = ['day-cell', 'db-week-cell', 'focus-ring', 'transition-ui'];
          if (day.active) classes.push('done');
          if (isPerfectWeek && day.active) classes.push('perfect-week');
          if (day.isToday) classes.push('today');
          if (day.rest && !day.active) classes.push('rest');

          // State is conveyed visually by color only — voice it for screen
          // readers: "יום ראשון, אימון הושלם" / "יום מנוחה" / "ללא אימון".
          const ariaLabel = [
            `יום ${day.dayName}`,
            ...(day.isToday ? ['היום'] : []),
            day.active ? 'אימון הושלם' : day.rest ? 'יום מנוחה, הרצף נשמר' : 'ללא אימון',
          ].join(', ');

          const toggleRest = (): void => {
            if (day.active) return;
            if (day.rest) {
              removeRestDay(day.dateKey);
              showToast(`הוסר סימון יום המנוחה (יום ${day.dayName})`, {
                variant: 'info',
                duration: 2400,
              });
            } else {
              addRestDay(day.dateKey);
              showToast(`יום ${day.dayName} סומן כיום מנוחה, הרצף נשמר`, {
                variant: 'info',
                duration: 2400,
              });
            }
          };

          const actionHint = day.active
            ? ''
            : day.rest
              ? '. הקישו לביטול סימון יום מנוחה'
              : '. הקישו לסימון יום מנוחה';

          const dotClass = day.active
            ? isPerfectWeek
              ? 'db-week-today-dot db-week-today-dot--perfect'
              : 'db-week-today-dot db-week-today-dot--done'
            : 'db-week-today-dot';

          return (
            <button
              key={day.dateKey}
              type="button"
              onClick={toggleRest}
              aria-label={`${ariaLabel}${actionHint}`}
              className={classes.join(' ')}
              style={
                // Fill and ink for every state live in `.day-cell*` — one source
                // of truth. The only thing left inline is the today ring on an
                // ALREADY-TRAINED cell, redrawn in the fill's own ink.
                day.active && day.isToday
                  ? { boxShadow: 'inset 0 0 0 1.5px var(--nav-pill-text)' }
                  : undefined
              }
            >
              <span className="db-week-cell-inner">
                <span>{day.letter}</span>
                {day.isToday ? (
                  <span aria-hidden="true" className={dotClass} />
                ) : day.rest && !day.active ? (
                  <span aria-hidden="true" className="db-week-rest-dot" />
                ) : null}
              </span>
            </button>
          );
        })}
      </div>

      {/* Discovery hint — rest-day affordance is invisible until needed. */}
      {!compact && (
        <p className="db-week-hint">
          יום מנוחה מתוכנן שומר על הרצף. הקישו על יום פנוי בשבוע כדי לסמן אותו.
        </p>
      )}
    </div>
  );
});
