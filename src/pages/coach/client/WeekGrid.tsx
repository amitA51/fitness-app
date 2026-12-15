// ============================================================================
// WeekGrid — 7-day adherence grid for the coach's client detail screen
// Fresh Steel / Obsidian design system
// ============================================================================

import { SkeletonBox } from '../../../components/ui/SkeletonLoader';
import { NUTRITION_TRAINEE_UI_ENABLED } from '../../../constants/featureFlags';
import type { DayAdherence } from '../../../services/coach/coachAnalytics';
import { InlineEmpty, SectionError } from '../_shared';

// 0 = Sunday … 6 = Saturday
const WEEKDAY_LETTER: Record<number, string> = {
  0: 'א',
  1: 'ב',
  2: 'ג',
  3: 'ד',
  4: 'ה',
  5: 'ו',
  6: 'ש',
};

// ---- helpers ----------------------------------------------------------------

/** Local YYYY-MM-DD for `d` (no UTC conversion — keeps the day boundary local). */
function toLocalDateKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function calBarScale(day: DayAdherence): number {
  if (day.calories == null) return 0;
  if (day.targetCalories == null || day.targetCalories <= 0) return 40 / 48; // fixed height when no target
  return Math.min(day.calories / day.targetCalories, 1);
}

function calBarColor(day: DayAdherence): string {
  if (day.targetCalories == null || day.calories == null) return 'var(--nav-pill-bg)';
  return day.calories > day.targetCalories ? 'var(--fs-warn)' : 'var(--nav-pill-bg)';
}

function buildAriaLabel(days: DayAdherence[], todayKey: string, showCalories: boolean): string {
  const workoutDays = days.filter((d) => d.sessions > 0).length;
  const hasTarget = showCalories && days.some((d) => d.targetCalories != null);
  const onTargetDays = hasTarget
    ? days.filter(
        (d) => d.calories != null && d.targetCalories != null && d.calories <= d.targetCalories
      ).length
    : null;
  const scheduledTotal = days.reduce((sum, d) => sum + d.scheduled, 0);
  const completedScheduled = days.reduce((sum, d) => sum + d.completedScheduled, 0);
  let label = `גריד 7 ימים: ${workoutDays} ימי אימון`;
  if (onTargetDays !== null) label += `, עמידה ביעד קלורי ${onTargetDays} ימים`;
  if (scheduledTotal > 0)
    label += `, ${completedScheduled} מתוך ${scheduledTotal} אימונים מתוכננים בוצעו`;
  const todaySessions = days.find((d) => d.date === todayKey)?.sessions;
  if (todaySessions != null)
    label += `, היום ${todaySessions > 0 ? `${todaySessions} אימונים` : 'ללא אימון'}`;
  return label;
}

function buildSummaryLine(days: DayAdherence[], showCalories: boolean): string | null {
  const hasTarget = showCalories && days.some((d) => d.targetCalories != null);
  const scheduledTotal = days.reduce((sum, d) => sum + d.scheduled, 0);
  if (!hasTarget && scheduledTotal === 0) return null;
  const parts: string[] = [];
  const workouts = days.filter((d) => d.sessions > 0).length;
  parts.push(`${workouts} אימונים`);
  if (scheduledTotal > 0) {
    const done = days.reduce((sum, d) => sum + d.completedScheduled, 0);
    parts.push(`מתוכנן ${done}/${scheduledTotal}`);
  }
  if (hasTarget) {
    const onTarget = days.filter(
      (d) => d.calories != null && d.targetCalories != null && d.calories <= d.targetCalories
    ).length;
    parts.push(`עמידה ביעד ${onTarget}/7 ימים`);
  }
  return parts.join(' · ');
}

// ---- skeleton ---------------------------------------------------------------

function GridSkeleton() {
  return (
    <div role="status" aria-busy="true" aria-label="טוען גריד שבועי" className="flex gap-1.5">
      {Array.from({ length: 7 }).map((_, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: fixed 7 placeholder columns
        <div key={i} className="flex-1">
          <SkeletonBox height={96} width="100%" />
        </div>
      ))}
    </div>
  );
}

// ---- main component ---------------------------------------------------------

export interface WeekGridProps {
  /** Week-adherence data fetched by the parent (OverviewTab). */
  days: DayAdherence[];
  loading: boolean;
  error: string | null;
  onRetry: () => void;
}

export function WeekGrid({ days, loading, error, onRetry }: WeekGridProps) {
  if (loading) return <GridSkeleton />;
  if (error) return <SectionError onRetry={onRetry} />;
  if (days.length === 0) return <InlineEmpty>אין נתוני שבוע.</InlineEmpty>;

  // Trainees cannot log food while the nutrition screen is hidden, so the
  // calorie row would be blank forever. Same flag as the trainee side.
  const showCalories = NUTRITION_TRAINEE_UI_ENABLED;
  const summaryLine = buildSummaryLine(days, showCalories);
  const todayKey = toLocalDateKey(new Date());

  return (
    <div>
      {/* Visual grid — aria-hidden; the wrapper role="img" carries the summary */}
      <div
        role="img"
        aria-label={buildAriaLabel(days, todayKey, showCalories)}
        className="flex gap-1.5"
        style={{ direction: 'rtl' }}
      >
        {days.map((day) => {
          const hasWorkout = day.sessions > 0;
          const barScale = calBarScale(day);
          const barColor = calBarColor(day);
          const hasScheduled = day.scheduled > 0;
          const scheduledDone = hasScheduled && day.completedScheduled >= day.scheduled;
          // Anchor the current column with a NON-color cue: a bold heading-tone
          // day-letter (vs muted) over a thin accent baseline rule — perceivable
          // without relying on color alone.
          const isToday = day.date === todayKey;

          return (
            <div
              key={day.date}
              aria-hidden="true"
              className="flex-1 flex flex-col items-center gap-1"
              style={{ minWidth: 0 }}
            >
              {/* Day letter — bold heading tone over an accent baseline for today */}
              <span
                style={{
                  fontFamily: 'var(--font-body)',
                  fontSize: 11,
                  fontWeight: isToday ? 700 : 500,
                  color: isToday ? 'var(--fs-heading)' : 'var(--fs-muted)',
                  lineHeight: 1.4,
                  borderBottom: isToday ? '2px solid var(--fs-accent)' : '2px solid transparent',
                  paddingBottom: 1,
                }}
              >
                {WEEKDAY_LETTER[day.weekday] ?? '?'}
              </span>

              {/* Workout indicator square */}
              <div
                style={{
                  width: '100%',
                  aspectRatio: '1 / 1',
                  borderRadius: 'var(--radius-sm)',
                  background: hasWorkout ? 'var(--fs-accent)' : 'transparent',
                  border: hasWorkout
                    ? '1px solid var(--fs-accent)'
                    : '1px solid var(--color-border)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                {hasWorkout && day.sessions > 1 && (
                  <span
                    dir="ltr"
                    style={{
                      fontFamily: 'var(--font-mono)',
                      fontSize: 10,
                      fontWeight: 700,
                      color: 'var(--color-ink-on-accent)',
                      lineHeight: 1,
                    }}
                  >
                    {day.sessions}
                  </span>
                )}
              </div>

              {/* Scheduled indicator — a ring when planned, filled when all done.
                  Reserves a fixed-height row so the calories bars stay aligned. */}
              <div
                style={{
                  height: 8,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                {hasScheduled && (
                  <span
                    style={{
                      width: 6,
                      height: 6,
                      borderRadius: 999,
                      background: scheduledDone ? 'var(--fs-accent)' : 'transparent',
                      border: '1px solid var(--fs-accent)',
                    }}
                  />
                )}
              </div>

              {/* Calories mini-bar + label */}
              {showCalories && day.calories != null && (
                <div className="flex flex-col items-center gap-0.5" style={{ width: '100%' }}>
                  {/* Bar track */}
                  <div
                    style={{
                      width: '100%',
                      height: 48,
                      borderRadius: 'var(--radius-sm)',
                      background: 'var(--fs-surface-2)',
                      border: '1px solid var(--color-border)',
                      position: 'relative',
                      overflow: 'hidden',
                    }}
                  >
                    {/* Fill — GPU-composited scaleY instead of layout height */}
                    <div
                      style={{
                        position: 'absolute',
                        inset: 0,
                        background: barColor,
                        transformOrigin: 'bottom center',
                        transform: `scaleY(${barScale})`,
                        transition: 'transform 300ms var(--ease-out)',
                      }}
                    />
                  </div>
                  {/* kcal number */}
                  <span
                    dir="ltr"
                    style={{
                      fontFamily: 'var(--font-mono)',
                      fontSize: 9,
                      color: 'var(--fs-muted)',
                      lineHeight: 1,
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {day.calories}
                  </span>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Summary line below the grid */}
      {summaryLine && (
        <p
          style={{
            fontFamily: 'var(--font-body)',
            fontSize: 12,
            color: 'var(--fs-muted)',
            marginTop: 10,
            textAlign: 'center',
          }}
        >
          <bdi>{summaryLine}</bdi>
        </p>
      )}
    </div>
  );
}
