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

const HEBREW_DAYS = ['א', 'ב', 'ג', 'ד', 'ה', 'ו', 'ש'];

/**
 * WorkoutCalendar - Fresh Steel / Obsidian calendar heatmap
 */
const WorkoutCalendar: React.FC<WorkoutCalendarProps> = ({ sessions }) => {
  const [currentDate, setCurrentDate] = useState(new Date());

  const year = currentDate.getFullYear();
  const month = currentDate.getMonth();

  const workoutCountByDay = useMemo(() => {
    const counts: Record<string, number> = {};
    sessions.forEach((session) => {
      const date = session.date;
      counts[date] = (counts[date] || 0) + 1;
    });
    return counts;
  }, [sessions]);

  // First-session-by-date lookup for click-through navigation
  const firstSessionIdByDay = useMemo(() => {
    const map: Record<string, string> = {};
    // Sort by startTime so "first" is the earliest one of the day
    const sorted = [...sessions].sort((a, b) =>
      (a.startTime || '').localeCompare(b.startTime || '')
    );
    for (const s of sorted) {
      if (s.date && !map[s.date]) map[s.date] = s.id;
    }
    return map;
  }, [sessions]);

  const navigate = useNavigate();

  const maxWorkouts = useMemo(() => {
    return Math.max(1, ...Object.values(workoutCountByDay));
  }, [workoutCountByDay]);

  const calendarDays = useMemo(() => {
    const firstDay = new Date(year, month, 1);
    const lastDay = new Date(year, month + 1, 0);
    const startPadding = firstDay.getDay();

    const days: Array<{ day: number; date: string; isCurrentMonth: boolean }> = [];

    const prevMonthLastDay = new Date(year, month, 0).getDate();
    for (let i = startPadding - 1; i >= 0; i--) {
      days.push({
        day: prevMonthLastDay - i,
        date: '',
        isCurrentMonth: false,
      });
    }

    for (let d = 1; d <= lastDay.getDate(); d++) {
      const dateStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      days.push({
        day: d,
        date: dateStr,
        isCurrentMonth: true,
      });
    }

    const remaining = 42 - days.length;
    for (let i = 1; i <= remaining; i++) {
      days.push({
        day: i,
        date: '',
        isCurrentMonth: false,
      });
    }

    return days;
  }, [year, month]);

  const goToPrevMonth = () => {
    setCurrentDate(new Date(year, month - 1, 1));
  };

  const goToNextMonth = () => {
    setCurrentDate(new Date(year, month + 1, 1));
  };

  // Intensity colors — graduated brand mint accent (lime --fs-signal is reserved for PRs only).
  const getIntensityStyle = (count: number): React.CSSProperties => {
    if (count === 0) {
      return { backgroundColor: 'var(--fs-surface-2)' };
    }

    const intensity = Math.min(count / maxWorkouts, 1);

    return {
      backgroundColor:
        intensity >= 0.75
          ? 'var(--fs-accent)'
          : 'color-mix(in srgb, var(--fs-accent) 48%, var(--fs-surface))',
    };
  };

  // Local date (not a UTC ISO slice) so the "today" highlight matches how
  // sessions store their `date` (todayStr) — otherwise it is off-by-one for
  // users ahead of UTC (e.g. Israel) around midnight.
  const today = todayStr();
  const currentMonthStr = `${year}-${String(month + 1).padStart(2, '0')}`;

  // Monthly workout count
  const monthlyWorkoutDays = Object.entries(workoutCountByDay).filter(([date]) =>
    date.startsWith(currentMonthStr)
  ).length;

  return (
    <m.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: 0.35 }}
      className="magnetic-card glass-surface scrim-noise fs-accent-rail"
      style={{
        border: '1px solid var(--fs-surface-2)',
        borderRadius: 'var(--radius-card)',
        padding: 20,
      }}
    >
      {/* Header with navigation */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          marginBottom: 16,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span
            style={{
              width: 10,
              height: 10,
              background: 'var(--fs-accent)',
              display: 'block',
            }}
          />
          <h3
            style={{
              fontFamily: 'var(--font-display)',
              fontWeight: 600,
              fontSize: 14,
              letterSpacing: '-0.01em',
              color: 'var(--fs-heading)',
            }}
          >
            לוח אימונים
          </h3>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <button
            type="button"
            onClick={goToPrevMonth}
            className="focus-ring hover:bg-[var(--fs-surface-2)] active:scale-95 transition-colors transition-transform"
            style={{
              width: 44,
              height: 44,
              borderRadius: 'var(--radius-full)',
              background: 'transparent',
              border: '1px solid var(--color-border-strong)',
              color: 'var(--fs-ink)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
            }}
            aria-label="חודש קודם"
          >
            {/* RTL: previous month points inline-start (right). */}
            <ChevronRight size={18} strokeWidth={2.2} aria-hidden="true" />
          </button>

          <span
            style={{
              fontFamily: 'var(--font-display)',
              fontWeight: 600,
              fontSize: 15,
              color: 'var(--fs-heading)',
              letterSpacing: '-0.01em',
              minWidth: 132,
              textAlign: 'center',
            }}
          >
            {HEBREW_MONTHS[month]} {year}
          </span>

          <button
            type="button"
            onClick={goToNextMonth}
            aria-label="החודש הבא"
            className="focus-ring hover:bg-[var(--fs-surface-2)] active:scale-95 transition-colors transition-transform"
            style={{
              width: 44,
              height: 44,
              borderRadius: 'var(--radius-full)',
              background: 'transparent',
              border: '1px solid var(--color-border-strong)',
              color: 'var(--fs-ink)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
            }}
          >
            {/* RTL: next month points inline-end (left). */}
            <ChevronLeft size={18} strokeWidth={2.2} aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Day headers */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(7, 1fr)',
          gap: 4,
          marginBottom: 8,
        }}
      >
        {HEBREW_DAYS.map((day) => (
          <div
            key={day}
            style={{
              textAlign: 'center',
              fontFamily: 'var(--font-body)',
              fontSize: 11,
              fontWeight: 600,
              color: 'var(--fs-muted)',
              letterSpacing: '-0.01em',
              padding: '4px 0',
            }}
          >
            {day}
          </div>
        ))}
      </div>

      {/* Calendar grid */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(7, 1fr)',
          gap: 4,
        }}
      >
        {calendarDays.map((dayData, index) => {
          const count = dayData.date ? workoutCountByDay[dayData.date] || 0 : 0;
          const intensity = count > 0 ? Math.min(count / maxWorkouts, 1) : 0;
          const onAccentFill = count > 0 && intensity >= 0.75;
          const isToday = dayData.date === today;
          const isCurrentMonth = dayData.isCurrentMonth;

          const sessionId =
            dayData.date && count > 0 ? firstSessionIdByDay[dayData.date] : undefined;
          const navigable = !!sessionId;

          return (
            <div
              // biome-ignore lint/suspicious/noArrayIndexKey: fixed 42-cell month grid, padding cells have no date, never reordered
              key={index}
              role="gridcell"
              tabIndex={navigable ? 0 : -1}
              aria-label={
                dayData.date
                  ? `${dayData.day} ${HEBREW_MONTHS[month]} ${year}${count > 0 ? `, ${count} אימונים` : ''}`
                  : undefined
              }
              aria-current={isToday ? 'date' : undefined}
              onClick={() => {
                if (sessionId) navigate(`/detail/${sessionId}`);
              }}
              onKeyDown={(e) => {
                if (sessionId && (e.key === 'Enter' || e.key === ' ')) {
                  e.preventDefault();
                  navigate(`/detail/${sessionId}`);
                }
              }}
              style={{
                aspectRatio: '1',
                minHeight: 32,
                position: 'relative',
                opacity: isCurrentMonth ? 1 : 0.3,
                cursor: navigable ? 'pointer' : 'default',
                border: isToday ? '2px solid var(--fs-accent)' : '2px solid var(--fs-surface-2)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                transition: 'background 150ms ease',
                ...getIntensityStyle(count),
              }}
            >
              <span
                style={{
                  fontFamily: 'var(--font-mono)',
                  fontSize: 11,
                  fontWeight: count > 0 ? 700 : 400,
                  color: onAccentFill
                    ? 'var(--color-ink-on-accent)'
                    : count > 0
                      ? 'var(--fs-ink)'
                      : 'var(--fs-muted)',
                  letterSpacing: '0.02em',
                }}
              >
                {dayData.day}
              </span>

              {/* Workout indicator */}
              {count > 0 && (
                <div
                  aria-hidden="true"
                  style={{
                    position: 'absolute',
                    bottom: 2,
                    width: 6,
                    height: 6,
                    background: onAccentFill ? 'var(--color-ink-on-accent)' : 'var(--fs-ink)',
                  }}
                />
              )}
            </div>
          );
        })}
      </div>

      {/* Legend */}
      <div
        style={{
          marginTop: 16,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 12,
          fontFamily: 'var(--font-body)',
          fontSize: 11,
          color: 'var(--fs-muted)',
          letterSpacing: '-0.01em',
        }}
      >
        <span>פחות</span>
        <div style={{ display: 'flex', gap: 4 }}>
          <div
            style={{
              width: 16,
              height: 16,
              background: 'var(--fs-surface-2)',
              border: '1px solid var(--fs-edge)',
            }}
          />
          <div
            style={{
              width: 16,
              height: 16,
              background: 'color-mix(in srgb, var(--fs-accent) 48%, var(--fs-surface))',
              border: '1px solid var(--fs-edge)',
            }}
          />
          <div
            style={{
              width: 16,
              height: 16,
              background: 'var(--fs-accent)',
              border: '1px solid var(--fs-edge)',
            }}
          />
        </div>
        <span>יותר</span>
      </div>

      {/* Monthly stats */}
      <div
        style={{
          marginTop: 16,
          paddingTop: 12,
          borderTop: '2px solid var(--fs-edge)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
        }}
      >
        <span
          style={{
            fontFamily: 'var(--font-body)',
            fontSize: 12,
            color: 'var(--fs-muted)',
            letterSpacing: '-0.01em',
          }}
        >
          אימונים החודש
        </span>
        <span
          style={{
            fontFamily: 'var(--font-display)',
            fontWeight: 600,
            fontSize: 14,
            color: 'var(--fs-heading)',
            letterSpacing: '-0.01em',
          }}
        >
          {monthlyWorkoutDays} ימים
        </span>
      </div>
    </m.div>
  );
};

export default memo(WorkoutCalendar);
