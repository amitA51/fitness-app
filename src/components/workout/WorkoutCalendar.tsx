// WorkoutCalendar - Fresh Steel / Obsidian
// Dark masthead · surface body · Bricolage display + IBM Plex Mono labels.

import { m } from 'framer-motion';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import type React from 'react';
import { memo, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import type { WorkoutSession } from '../../types';
import { HEBREW_MONTHS, todayStr } from '../../utils/dateUtils';

interface WorkoutCalendarProps {
  sessions: WorkoutSession[];
}

interface CalendarDay {
  key: string;
  day: number;
  date: string;
  isCurrentMonth: boolean;
}

const HEBREW_DAYS = ['א', 'ב', 'ג', 'ד', 'ה', 'ו', 'ש'] as const;

function buildSessionLookup(sessions: WorkoutSession[]) {
  const counts: Record<string, number> = {};
  const earliest: Record<string, { id: string; startTime: string }> = {};

  for (const session of sessions) {
    const date = session.date;
    if (!date) continue;
    counts[date] = (counts[date] || 0) + 1;
    const startTime = session.startTime || '';
    const existing = earliest[date];
    if (!existing || startTime.localeCompare(existing.startTime) < 0) {
      earliest[date] = { id: session.id, startTime };
    }
  }

  const firstSessionIdByDay: Record<string, string> = {};
  for (const [date, entry] of Object.entries(earliest)) {
    firstSessionIdByDay[date] = entry.id;
  }

  const maxWorkouts = Math.max(1, ...Object.values(counts));
  return { workoutCountByDay: counts, firstSessionIdByDay, maxWorkouts };
}

function buildCalendarWeeks(year: number, month: number): CalendarDay[][] {
  const firstDay = new Date(year, month, 1);
  const lastDay = new Date(year, month + 1, 0);
  const startPadding = firstDay.getDay();
  const days: CalendarDay[] = [];

  const prevMonthLastDay = new Date(year, month, 0).getDate();
  for (let i = startPadding - 1; i >= 0; i--) {
    const d = prevMonthLastDay - i;
    days.push({
      key: `prev-${year}-${month}-${d}`,
      day: d,
      date: '',
      isCurrentMonth: false,
    });
  }

  for (let d = 1; d <= lastDay.getDate(); d++) {
    const dateStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    days.push({
      key: dateStr,
      day: d,
      date: dateStr,
      isCurrentMonth: true,
    });
  }

  const remaining = 42 - days.length;
  for (let i = 1; i <= remaining; i++) {
    days.push({
      key: `next-${year}-${month}-${i}`,
      day: i,
      date: '',
      isCurrentMonth: false,
    });
  }

  const weeks: CalendarDay[][] = [];
  for (let i = 0; i < days.length; i += 7) {
    weeks.push(days.slice(i, i + 7));
  }
  return weeks;
}

function intensityBackground(count: number, maxWorkouts: number): string {
  if (count === 0) return 'var(--fs-surface-2)';
  const intensity = Math.min(count / maxWorkouts, 1);
  return intensity >= 0.75
    ? 'var(--fs-accent)'
    : 'color-mix(in srgb, var(--fs-accent) 48%, var(--fs-surface))';
}

const navBtnClass =
  'size-11 rounded-full bg-transparent flex items-center justify-center cursor-pointer text-[var(--fs-ink)] focus-ring hover:bg-[var(--fs-surface-2)] active:scale-95 transition-[background-color,transform] duration-150';

/**
 * WorkoutCalendar - Fresh Steel / Obsidian calendar heatmap
 */
const WorkoutCalendar: React.FC<WorkoutCalendarProps> = ({ sessions }) => {
  const [currentDate, setCurrentDate] = useState(() => new Date());
  const navigate = useNavigate();

  const year = currentDate.getFullYear();
  const month = currentDate.getMonth();

  const { workoutCountByDay, firstSessionIdByDay, maxWorkouts } = useMemo(
    () => buildSessionLookup(sessions),
    [sessions]
  );

  const weeks = useMemo(() => buildCalendarWeeks(year, month), [year, month]);

  const goToPrevMonth = () => setCurrentDate(new Date(year, month - 1, 1));
  const goToNextMonth = () => setCurrentDate(new Date(year, month + 1, 1));

  // Local date (not a UTC ISO slice) so the "today" highlight matches how
  // sessions store their `date` (todayStr).
  const today = todayStr();
  const currentMonthStr = `${year}-${String(month + 1).padStart(2, '0')}`;
  const monthlyWorkoutDays = Object.keys(workoutCountByDay).filter((date) =>
    date.startsWith(currentMonthStr)
  ).length;

  return (
    <m.div
      initial={false}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.16, ease: [0.23, 1, 0.32, 1] }}
      className="magnetic-card glass-surface scrim-noise fs-accent-rail px-3 py-4 sm:p-5"
      style={{
        border: '1px solid var(--color-border)',
        borderRadius: 'var(--radius-card)',
      }}
    >
      {/* Header with navigation */}
      <div className="flex items-center justify-between gap-2 mb-4">
        <div className="flex items-center gap-2 shrink-0">
          <span
            aria-hidden="true"
            className="block size-2.5 rounded-sm shrink-0"
            style={{ background: 'var(--fs-accent)' }}
          />
          <h3
            className="font-semibold text-sm tracking-[-0.01em] whitespace-nowrap"
            style={{ fontFamily: 'var(--font-display)', color: 'var(--fs-heading)' }}
          >
            לוח אימונים
          </h3>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <button
            type="button"
            onClick={goToPrevMonth}
            className={navBtnClass}
            style={{ border: '1px solid var(--color-border)' }}
            aria-label="חודש קודם"
          >
            {/* RTL: previous month points inline-start (right). */}
            <ChevronRight size={18} strokeWidth={2.2} aria-hidden="true" />
          </button>

          <span
            className="font-semibold text-[15px] tracking-[-0.01em] min-w-[104px] sm:min-w-[132px] text-center whitespace-nowrap"
            style={{ fontFamily: 'var(--font-display)', color: 'var(--fs-heading)' }}
          >
            {HEBREW_MONTHS[month]} {year}
          </span>

          <button
            type="button"
            onClick={goToNextMonth}
            aria-label="החודש הבא"
            className={navBtnClass}
            style={{ border: '1px solid var(--color-border)' }}
          >
            {/* RTL: next month points inline-end (left). */}
            <ChevronLeft size={18} strokeWidth={2.2} aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Calendar grid */}
      <table
        className="w-full border-separate"
        style={{
          tableLayout: 'fixed',
          borderSpacing: '2px',
          width: 'calc(100% + 4px)',
          marginInline: -2,
          marginBlock: -2,
        }}
        aria-label={`לוח אימונים — ${HEBREW_MONTHS[month]} ${year}`}
      >
        <thead>
          <tr>
            {HEBREW_DAYS.map((day) => (
              <th
                key={day}
                scope="col"
                className="text-center text-xs font-semibold tracking-[-0.01em] pt-1 pb-2"
                style={{ fontFamily: 'var(--font-body)', color: 'var(--fs-muted)' }}
              >
                {day}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {weeks.map((week) => (
            <tr key={week[0]?.key ?? 'week'}>
              {week.map((dayData) => {
                const count = dayData.date ? workoutCountByDay[dayData.date] || 0 : 0;
                const intensity = count > 0 ? Math.min(count / maxWorkouts, 1) : 0;
                const onAccentFill = count > 0 && intensity >= 0.75;
                const isToday = dayData.date === today;
                const sessionId =
                  dayData.date && count > 0 ? firstSessionIdByDay[dayData.date] : undefined;
                const cellLabel = dayData.date
                  ? `${dayData.day} ${HEBREW_MONTHS[month]} ${year}${count > 0 ? `, ${count} אימונים` : ''}`
                  : undefined;

                const cellStyle: React.CSSProperties = {
                  border: isToday ? '2px solid var(--fs-accent)' : '2px solid var(--fs-surface-2)',
                  backgroundColor: intensityBackground(count, maxWorkouts),
                };

                const numberColor = onAccentFill
                  ? 'var(--color-ink-on-accent)'
                  : count > 0
                    ? 'var(--fs-ink)'
                    : 'var(--fs-muted)';

                const content = (
                  <>
                    <span
                      className="text-xs tracking-[0.02em]"
                      style={{
                        fontFamily: 'var(--font-mono)',
                        fontWeight: count > 0 ? 700 : 400,
                        color: numberColor,
                      }}
                    >
                      {dayData.day}
                    </span>
                    {count > 0 && (
                      <span
                        aria-hidden="true"
                        className="absolute bottom-0.5 size-1.5 rounded-full"
                        style={{
                          background: onAccentFill ? 'var(--color-ink-on-accent)' : 'var(--fs-ink)',
                        }}
                      />
                    )}
                  </>
                );

                return (
                  <td
                    key={dayData.key}
                    aria-label={cellLabel}
                    aria-current={isToday ? 'date' : undefined}
                    className="p-0 align-middle"
                  >
                    {sessionId ? (
                      <button
                        type="button"
                        onClick={() => navigate(`/detail/${sessionId}`)}
                        aria-label={cellLabel}
                        className="relative w-full aspect-square min-h-11 flex items-center justify-center rounded-md cursor-pointer focus-ring transition-colors duration-150"
                        style={{
                          ...cellStyle,
                          opacity: dayData.isCurrentMonth ? 1 : 0.3,
                        }}
                      >
                        {content}
                      </button>
                    ) : (
                      <div
                        className="relative w-full aspect-square min-h-11 flex items-center justify-center rounded-md transition-colors duration-150"
                        style={{
                          ...cellStyle,
                          opacity: dayData.isCurrentMonth ? 1 : 0.3,
                        }}
                      >
                        {content}
                      </div>
                    )}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>

      {/* Legend */}
      <div
        className="mt-4 flex items-center justify-center gap-3 text-xs tracking-[-0.01em]"
        style={{ fontFamily: 'var(--font-body)', color: 'var(--fs-muted)' }}
      >
        <span>פחות</span>
        <div className="flex gap-1" aria-hidden="true">
          <div
            className="size-4 rounded-sm"
            style={{ background: 'var(--fs-surface-2)', border: '1px solid var(--color-border)' }}
          />
          <div
            className="size-4 rounded-sm"
            style={{
              background: 'color-mix(in srgb, var(--fs-accent) 48%, var(--fs-surface))',
              border: '1px solid var(--color-border)',
            }}
          />
          <div
            className="size-4 rounded-sm"
            style={{ background: 'var(--fs-accent)', border: '1px solid var(--color-border)' }}
          />
        </div>
        <span>יותר</span>
      </div>

      {/* Monthly stats */}
      <div
        className="mt-4 pt-3 flex items-center justify-between"
        style={{ borderTop: '1px solid var(--color-border)' }}
      >
        <span
          className="text-xs tracking-[-0.01em]"
          style={{ fontFamily: 'var(--font-body)', color: 'var(--fs-muted)' }}
        >
          אימונים החודש
        </span>
        <span
          className="font-semibold text-sm tracking-[-0.01em]"
          style={{ fontFamily: 'var(--font-display)', color: 'var(--fs-heading)' }}
        >
          {monthlyWorkoutDays} ימים
        </span>
      </div>
    </m.div>
  );
};

export default memo(WorkoutCalendar);
