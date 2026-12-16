// ============================================================================
// WeeklyRhythmCard — "am I keeping the rhythm?" over the last 8 weeks.
// ============================================================================

import { memo, useMemo } from 'react';
import { useHighContrast } from '../../../components/charts/useHighContrast';
import type { WorkoutSession } from '../../../types';
import { completeTrainingWeeks, sessionsPerWeekSeries } from '../../../utils/trainingWeek';
import { ChartSummary, ChartSummaryNumber } from './ChartSummary';
import { SectionCard } from './SectionCard';

/** Weeks the card charts. */
const WEEKS = 8;
/** Complete weeks of history required before the card renders at all. */
const MIN_COMPLETE_WEEKS = 2;
/** Plot height in px — tall enough to read a difference, short enough to scan. */
const PLOT_H = 72;
/** Vertical headroom above the plot reserved for per-bar numeric counts (12px + gap). */
const LABEL_SPACE = 20;

/** Hebrew week-count with the dual form Israelis actually say. */
function weeksLabel(n: number): string {
  if (n === 1) return 'שבוע';
  if (n === 2) return 'שבועיים';
  return `${n} שבועות`;
}

export const WeeklyRhythmCard = memo(function WeeklyRhythmCard({
  sessions,
  target,
}: {
  /** Already filtered to completed sessions by the page. */
  sessions: WorkoutSession[];
  /** Sessions/week the weeks are judged against, or null when unknown. */
  target: number | null;
}) {
  const highContrast = useHighContrast();
  const series = useMemo(() => sessionsPerWeekSeries(sessions, WEEKS), [sessions]);
  const complete = useMemo(() => completeTrainingWeeks(sessions), [sessions]);

  if (complete < MIN_COMPLETE_WEEKS || series.length < MIN_COMPLETE_WEEKS) return null;

  const finished = series.filter((w) => !w.isCurrent);
  const max = Math.max(...series.map((w) => w.count), target ?? 0, 1);
  const onTarget = target ? finished.filter((w) => w.count >= target).length : 0;
  const counts = finished.map((w) => w.count);
  const low = Math.min(...counts);
  const high = Math.max(...counts);

  const spoken = target
    ? `${onTarget} מתוך ${finished.length} השבועות האחרונים ביעד ${target} אימונים בשבוע`
    : `בין ${low} ל־${high} אימונים בשבוע ${finished.length > 2 ? 'ב־' : 'ב'}${weeksLabel(finished.length)} האחרונים`;

  return (
    <SectionCard>
      {target ? (
        <ChartSummary kicker={`קצב שבועי · ${weeksLabel(finished.length)}`}>
          <ChartSummaryNumber
            value={onTarget}
            zone={onTarget >= Math.ceil(finished.length / 2) ? 'good' : 'attention'}
          />{' '}
          מתוך {finished.length} השבועות האחרונים ביעד.
        </ChartSummary>
      ) : (
        <ChartSummary kicker={`קצב שבועי · ${weeksLabel(finished.length)}`}>
          {low === high ? (
            <>
              <ChartSummaryNumber value={low} /> אימונים בשבוע, בקצב אחיד.
            </>
          ) : (
            <>
              בין <ChartSummaryNumber value={low} /> ל־
              <ChartSummaryNumber value={high} /> אימונים בשבוע.
            </>
          )}
        </ChartSummary>
      )}

      {/* Semantic figure plot: LTR so oldest week sits at the reading start of the chart. */}
      <figure
        dir="ltr"
        aria-label={spoken}
        className="relative flex items-end gap-1.5 mt-3 mb-0 mx-0"
        style={{ height: PLOT_H + LABEL_SPACE }}
      >
        <figcaption className="sr-only">{spoken}</figcaption>
        {target !== null && (
          <div
            aria-hidden="true"
            className="absolute inset-x-0 border-t border-dashed"
            style={{
              bottom: `${(target / max) * PLOT_H}px`,
              borderColor: 'color-mix(in srgb, var(--fs-accent) 55%, transparent)',
            }}
          />
        )}
        {series.map((w) => {
          const hit = target !== null && w.count >= target;
          const height = Math.max(3, Math.round((w.count / max) * PLOT_H));
          const countColor = w.isCurrent
            ? 'var(--fs-accent-text)'
            : hit
              ? 'var(--fs-ink)'
              : 'var(--fs-muted)';
          return (
            <div
              key={w.weekStart}
              aria-hidden="true"
              className="flex-1 flex flex-col items-center justify-end gap-1 min-w-0"
            >
              <span
                dir="ltr"
                className="relative z-10 kinetic-number text-xs font-semibold leading-none px-0.5 rounded bg-[var(--fs-surface)]"
                style={{ color: countColor }}
              >
                {w.count}
              </span>
              <div
                className="w-full rounded-t-md rounded-b-[2px]"
                style={{
                  height,
                  background: w.isCurrent
                    ? highContrast
                      ? 'transparent'
                      : 'color-mix(in srgb, var(--fs-accent) 28%, transparent)'
                    : hit
                      ? 'var(--fs-accent)'
                      : 'var(--fs-surface-2)',
                  border: w.isCurrent
                    ? '1.5px dashed var(--fs-accent)'
                    : highContrast
                      ? '1px solid var(--color-border)'
                      : 'none',
                }}
              />
            </div>
          );
        })}
      </figure>

      {/* Axis ends only — eight date labels would be noise at 390px. */}
      <div
        dir="ltr"
        aria-hidden="true"
        className="flex justify-between mt-2 text-xs font-medium text-[var(--fs-muted)]"
      >
        <span dir="rtl">לפני {weeksLabel(series.length)}</span>
        <span dir="rtl">השבוע</span>
      </div>
    </SectionCard>
  );
});

export default WeeklyRhythmCard;
