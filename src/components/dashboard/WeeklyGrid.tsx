import { ChevronLeft, ChevronRight } from 'lucide-react';
import type React from 'react';
import { memo, useCallback, useMemo, useRef } from 'react';
import { useIsRTL } from '../../hooks/useIsRTL';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import type { WorkoutSession } from '../../types';
import { DAYS, HEBREW_DAYS, getWeekEnd, getWeekStart, toLocalDateStr } from '../../utils/dateUtils';
import { addRestDay, isRestDay, removeRestDay, useRestDaysVersion } from '../../utils/restDays';
import { showToast } from '../ui/GlobalToast';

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
  // Temporal direction → visual arrow. "Back/past" points toward the reading
  // origin (right in RTL, left in LTR); "next/future" points the other way.
  const PrevIcon = isRTL ? ChevronRight : ChevronLeft;
  const NextIcon = isRTL ? ChevronLeft : ChevronRight;

  const restDaysVersion = useRestDaysVersion(); // re-render when the ledger changes

  // biome-ignore lint/correctness/useExhaustiveDependencies: restDaysVersion deliberately forces recompute — isRestDay() reads external ledger state inside the memo
  const { days, weekLabel, isCurrentWeek } = useMemo(() => {
    const now = new Date();
    const currentWeekStart = getWeekStart(now);
    const targetWeekStart = new Date(currentWeekStart);
    targetWeekStart.setDate(targetWeekStart.getDate() + weekOffset * 7);

    const weekEnd = getWeekEnd(targetWeekStart);
    const todayKey = toLocalDateStr(now);
    const done = new Set(
      sessions
        .filter((s) => s.status === 'completed')
        .map((s) => {
          if (s.date && /^\d{4}-\d{2}-\d{2}$/.test(s.date)) return s.date;
          const parsed = new Date(s.startTime);
          return Number.isNaN(parsed.getTime()) ? '' : toLocalDateStr(parsed);
        })
        .filter(Boolean)
    );

    const daysArray = Array.from({ length: 7 }, (_, i) => {
      const d = new Date(targetWeekStart);
      d.setDate(d.getDate() + i);
      const dateStr = toLocalDateStr(d);
      return {
        letter: DAYS[d.getDay()],
        dayName: HEBREW_DAYS[d.getDay()],
        active: done.has(dateStr),
        isToday: dateStr === todayKey,
        rest: isRestDay(dateStr),
        dateKey: dateStr,
        date: d,
      };
    });

    let weekLabel: string;
    if (weekOffset === 0) {
      weekLabel = 'השבוע';
    } else if (weekOffset === -1) {
      weekLabel = 'שבוע שעבר';
    } else if (weekOffset === 1) {
      weekLabel = 'שבוע הבא';
    } else {
      const startDay = targetWeekStart.getDate();
      const endDay = weekEnd.getDate();
      const startMonth = targetWeekStart.toLocaleDateString('he-IL', { month: 'short' });
      const endMonth = weekEnd.toLocaleDateString('he-IL', { month: 'short' });
      weekLabel =
        startMonth === endMonth
          ? `${startDay} - ${endDay} ${startMonth}`
          : `${startDay} ${startMonth} - ${endDay} ${endMonth}`;
    }

    return {
      days: daysArray,
      weekLabel,
      isCurrentWeek: weekOffset === 0,
    };
    // restDaysVersion: isRestDay() reads the ledger during memo construction.
  }, [sessions, weekOffset, restDaysVersion]);

  return (
    <div>
      {/* Week navigation */}
      {!compact && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            marginBottom: 14,
          }}
        >
          <button
            type="button"
            onClick={onPrevWeek}
            className="focus-ring transition-ui active:scale-[0.96] motion-reduce:active:scale-100"
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              width: 44,
              height: 44,
              borderRadius: 14,
              border: '1px solid var(--color-border)',
              background: 'var(--fs-surface)',
              cursor: 'pointer',
              color: 'var(--fs-ink)',
            }}
            aria-label="שבוע קודם"
          >
            <PrevIcon size={18} aria-hidden="true" />
          </button>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span
              style={{
                fontFamily: 'var(--font-display)',
                fontWeight: 600,
                fontSize: 15,
                color: 'var(--fs-ink)',
              }}
            >
              {weekLabel}
            </span>
            {isCurrentWeek && (
              <span
                style={{
                  fontFamily: 'var(--font-body)',
                  fontSize: 11,
                  background: 'var(--fs-accent)',
                  color: 'var(--color-ink-on-accent)',
                  padding: '2px 8px',
                  fontWeight: 700,
                  borderRadius: 'var(--radius-full)',
                  lineHeight: 1.3,
                }}
              >
                היום
              </span>
            )}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <button
              type="button"
              onClick={onNextWeek}
              disabled={weekOffset >= 0}
              className="focus-ring transition-ui active:scale-[0.96] motion-reduce:active:scale-100"
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                width: 44,
                height: 44,
                borderRadius: 14,
                border: '1px solid var(--color-border)',
                background: 'var(--fs-surface)',
                cursor: weekOffset >= 0 ? 'not-allowed' : 'pointer',
                color: 'var(--fs-ink)',
                opacity: weekOffset >= 0 ? 0.35 : 1,
              }}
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
        className="helio-week-strip"
        style={{
          display: 'grid',
          // minmax(0, 1fr): the .day-cell min-height (48px) + aspect-ratio gives
          // each column a 48px min-content width, which overflows narrow screens
          // and clips the last day. Allow columns to shrink below min-content.
          gridTemplateColumns: 'repeat(7, minmax(0, 1fr))',
          gap: 3,
          padding: 2,
        }}
      >
        <span className="helio-week-trail" aria-hidden="true" />
        {days.map((day) => {
          const isPerfectWeek = days.every((d) => d.active);
          const classes = ['day-cell', 'focus-ring', 'transition-ui'];
          if (day.active) classes.push('done');
          if (isPerfectWeek && day.active) classes.push('perfect-week');
          if (day.isToday) classes.push('today');
          if (day.rest && !day.active) classes.push('rest');

          // State is conveyed visually by color only — voice it for screen
          // readers: "יום ראשון — אימון הושלם" / "יום מנוחה" / "ללא אימון".
          const ariaLabel = [
            `יום ${day.dayName}`,
            ...(day.isToday ? ['היום'] : []),
            day.active ? 'אימון הושלם' : day.rest ? 'יום מנוחה — הרצף נשמר' : 'ללא אימון',
          ].join(' — ');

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
              showToast(`יום ${day.dayName} סומן כיום מנוחה — הרצף נשמר`, {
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

          return (
            <button
              key={day.dateKey}
              type="button"
              onClick={toggleRest}
              aria-label={`${ariaLabel}${actionHint}`}
              className={classes.join(' ')}
              style={{
                // width: 100% pins the cell to its track so aspect-ratio derives
                // height from width (not the 48px min-height transferred back as
                // width, which overflowed the row on narrow screens).
                width: '100%',
                aspectRatio: '1 / 1',
                fontSize: day.isToday ? 15 : 14,
                fontWeight: day.isToday || day.active ? 700 : 600,
                // Fill and ink for every state live in `.day-cell*` — one source
                // of truth. The only thing left inline is the today ring on an
                // ALREADY-TRAINED cell: `.day-cell.today` draws its ring in
                // --fs-accent, which IS the dark trained fill (1.00:1 — the ring
                // disappears). On a filled cell the ring is redrawn in the fill's
                // own ink instead: 15.12:1 light / 10.98:1 dark.
                ...(day.active && day.isToday
                  ? { boxShadow: 'inset 0 0 0 1.5px var(--nav-pill-text)' }
                  : {}),
              }}
            >
              <span
                style={{
                  display: 'inline-flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 2,
                  lineHeight: 1,
                }}
              >
                <span>{day.letter}</span>
                {day.isToday ? (
                  <span
                    aria-hidden="true"
                    style={{
                      width: 4,
                      height: 4,
                      borderRadius: 9999,
                      background: day.active
                        ? isPerfectWeek
                          ? 'var(--color-ink-on-accent)'
                          : 'var(--nav-pill-text)'
                        : 'var(--fs-accent)',
                    }}
                  />
                ) : day.rest && !day.active ? (
                  <span
                    aria-hidden="true"
                    style={{
                      width: 4,
                      height: 4,
                      borderRadius: 9999,
                      border: '1.5px solid currentColor',
                    }}
                  />
                ) : null}
              </span>
            </button>
          );
        })}
      </div>

      {/* Discovery hint — rest-day affordance is invisible until needed. */}
      {!compact && (
        <p
          style={{
            margin: '10px 2px 0',
            color: 'var(--fs-muted)',
            fontFamily: 'var(--font-body)',
            fontSize: 12,
            lineHeight: 1.5,
          }}
        >
          יום מנוחה מתוכנן שומר על הרצף — הקישו על יום פנוי בשבוע כדי לסמן אותו.
        </p>
      )}
    </div>
  );
});
