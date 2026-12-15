// ============================================================================
// WeekGrid — 7-day adherence grid for the coach's client detail screen
// Fresh Steel / Obsidian design system
// ============================================================================

import { SkeletonBox } from '../../../components/ui/SkeletonLoader';
import { NUTRITION_TRAINEE_UI_ENABLED } from '../../../constants/featureFlags';
import type { DayAdherence } from '../../../services/coach/coachAnalytics';
import { InlineEmpty, SectionError } from '../_shared';

const WEEKDAY_LETTER: Record<number, string> = {
  0: 'א',
  1: 'ב',
  2: 'ג',
  3: 'ד',
  4: 'ה',
  5: 'ו',
  6: 'ש',
};

const GRID_SKELETON_KEYS = ['wg-0', 'wg-1', 'wg-2', 'wg-3', 'wg-4', 'wg-5', 'wg-6'] as const;

function toLocalDateKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function calBarScale(day: DayAdherence): number {
  if (day.calories == null) return 0;
  if (day.targetCalories == null || day.targetCalories <= 0) return 40 / 48;
  return Math.min(day.calories / day.targetCalories, 1);
}

function calBarColor(day: DayAdherence): string {
  if (day.targetCalories == null || day.calories == null) return 'var(--nav-pill-bg)';
  return day.calories > day.targetCalories ? 'var(--fs-warn)' : 'var(--nav-pill-bg)';
}

function summarizeWeek(days: DayAdherence[], todayKey: string, showCalories: boolean) {
  let workoutDays = 0;
  let hasTarget = false;
  let onTargetDays = 0;
  let scheduledTotal = 0;
  let completedScheduled = 0;
  let todaySessions: number | undefined;

  for (const d of days) {
    if (d.sessions > 0) workoutDays += 1;
    if (showCalories && d.targetCalories != null) {
      hasTarget = true;
      if (d.calories != null && d.calories <= d.targetCalories) onTargetDays += 1;
    }
    scheduledTotal += d.scheduled;
    completedScheduled += d.completedScheduled;
    if (d.date === todayKey) todaySessions = d.sessions;
  }

  let ariaLabel = `גריד 7 ימים: ${workoutDays} ימי אימון`;
  if (hasTarget) ariaLabel += `, עמידה ביעד קלורי ${onTargetDays} ימים`;
  if (scheduledTotal > 0) {
    ariaLabel += `, ${completedScheduled} מתוך ${scheduledTotal} אימונים מתוכננים בוצעו`;
  }
  if (todaySessions != null) {
    ariaLabel += `, היום ${todaySessions > 0 ? `${todaySessions} אימונים` : 'ללא אימון'}`;
  }

  let summaryLine: string | null = null;
  if (hasTarget || scheduledTotal > 0) {
    const parts = [`${workoutDays} אימונים`];
    if (scheduledTotal > 0) parts.push(`מתוכנן ${completedScheduled}/${scheduledTotal}`);
    if (hasTarget) parts.push(`עמידה ביעד ${onTargetDays}/7 ימים`);
    summaryLine = parts.join(' · ');
  }

  return { ariaLabel, summaryLine };
}

function GridSkeleton() {
  return (
    <output aria-busy="true" aria-label="טוען גריד שבועי" className="flex gap-1.5">
      {GRID_SKELETON_KEYS.map((slot) => (
        <div key={slot} className="flex-1">
          <SkeletonBox height={96} width="100%" />
        </div>
      ))}
    </output>
  );
}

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

  const showCalories = NUTRITION_TRAINEE_UI_ENABLED;
  const todayKey = toLocalDateKey(new Date());
  const { ariaLabel, summaryLine } = summarizeWeek(days, todayKey, showCalories);

  return (
    <div>
      <figure aria-label={ariaLabel} dir="rtl" className="flex gap-1.5 m-0">
        {days.map((day) => {
          const hasWorkout = day.sessions > 0;
          const barScale = calBarScale(day);
          const barColor = calBarColor(day);
          const hasScheduled = day.scheduled > 0;
          const scheduledDone = hasScheduled && day.completedScheduled >= day.scheduled;
          const isToday = day.date === todayKey;

          return (
            <div
              key={day.date}
              aria-hidden="true"
              className="flex-1 min-w-0 flex flex-col items-center gap-1"
            >
              <span
                className={`font-body text-xs leading-[1.4] pb-px border-b-2 ${
                  isToday
                    ? 'font-bold text-[var(--fs-heading)] border-[var(--fs-accent)]'
                    : 'font-medium text-[var(--fs-muted)] border-transparent'
                }`}
              >
                {WEEKDAY_LETTER[day.weekday] ?? '?'}
              </span>

              <div
                className={`w-full aspect-square rounded-[var(--radius-sm)] flex items-center justify-center border ${
                  hasWorkout
                    ? 'bg-[var(--fs-accent)] border-[var(--fs-accent)]'
                    : 'bg-transparent border-[var(--color-border)]'
                }`}
              >
                {hasWorkout && day.sessions > 1 && (
                  <span
                    dir="ltr"
                    className="font-mono text-xs font-bold text-[var(--color-ink-on-accent)] leading-none"
                  >
                    {day.sessions}
                  </span>
                )}
              </div>

              <div className="h-2 flex items-center justify-center">
                {hasScheduled && (
                  <span
                    className={`w-1.5 h-1.5 rounded-full border border-[var(--fs-accent)] ${
                      scheduledDone ? 'bg-[var(--fs-accent)]' : 'bg-transparent'
                    }`}
                  />
                )}
              </div>

              {showCalories && day.calories != null && (
                <div className="flex flex-col items-center gap-0.5 w-full">
                  <div className="w-full h-12 rounded-[var(--radius-sm)] bg-[var(--fs-surface-2)] border border-[var(--color-border)] relative overflow-hidden">
                    <div
                      className="absolute inset-0 origin-bottom transition-transform duration-300 ease-out"
                      style={{
                        background: barColor,
                        transform: `scaleY(${barScale})`,
                      }}
                    />
                  </div>
                  <span
                    dir="ltr"
                    className="font-mono text-xs text-[var(--fs-muted)] leading-none whitespace-nowrap"
                  >
                    {day.calories}
                  </span>
                </div>
              )}
            </div>
          );
        })}
      </figure>

      {summaryLine && (
        <p className="font-body text-xs text-[var(--fs-muted)] mt-2.5 mb-0 text-center">
          <bdi>{summaryLine}</bdi>
        </p>
      )}
    </div>
  );
}
