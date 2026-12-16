import { CalendarCheck2, CheckCircle2 } from 'lucide-react';
import { memo } from 'react';
import type { TodaysWorkoutSummary } from './todaysWorkoutUtils';

export interface TodaysWorkoutStatusStripProps {
  summary: TodaysWorkoutSummary;
}

export const TodaysWorkoutStatusStrip = memo(function TodaysWorkoutStatusStrip({
  summary,
}: TodaysWorkoutStatusStripProps) {
  const { total, doneCount, plannedCount, allDone, ratio } = summary;
  const showProgressBar = total > 1;

  return (
    <div className="flex flex-col gap-2 mb-0.5">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <span
          className="inline-flex items-center gap-1.5 text-xs font-semibold"
          style={{
            fontFamily: 'var(--font-body)',
            color: allDone ? 'var(--fs-accent-text)' : 'var(--fs-muted)',
          }}
        >
          {allDone ? (
            <CheckCircle2 size={14} aria-hidden="true" />
          ) : (
            <CalendarCheck2 size={14} aria-hidden="true" />
          )}
          <span>{allDone ? 'כל האימונים להיום הושלמו' : 'מתוכנן מהמאמן להיום'}</span>
        </span>

        {showProgressBar ? (
          <span
            className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold whitespace-nowrap"
            style={{
              background: allDone
                ? 'color-mix(in srgb, var(--fs-accent) 16%, var(--fs-surface-2))'
                : 'var(--fs-surface-2)',
              border: allDone
                ? '1px solid color-mix(in srgb, var(--fs-accent) 34%, var(--color-border))'
                : '1px solid var(--color-border)',
              color: allDone ? 'var(--fs-accent-text)' : 'var(--fs-ink)',
              fontFamily: 'var(--font-body)',
            }}
          >
            <span dir="ltr" className="kinetic-number">
              {doneCount}/{total}
            </span>
            <span>הושלמו</span>
          </span>
        ) : (
          plannedCount > 0 && (
            <span
              className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold whitespace-nowrap"
              style={{
                background: 'color-mix(in srgb, var(--fs-accent) 12%, var(--fs-surface-2))',
                border: '1px solid color-mix(in srgb, var(--fs-accent) 28%, var(--color-border))',
                color: 'var(--fs-accent-text)',
                fontFamily: 'var(--font-body)',
              }}
            >
              <span
                aria-hidden="true"
                className="size-1.5 rounded-full shrink-0"
                style={{ background: 'var(--fs-accent)' }}
              />
              <span>מוכן להתחלה</span>
            </span>
          )
        )}
      </div>

      {showProgressBar && (
        <div
          aria-hidden="true"
          className="h-1.5 w-full rounded-full overflow-hidden"
          style={{ background: 'var(--fs-surface-2)' }}
        >
          <div
            className="h-full w-full rounded-full motion-reduce:transition-none"
            style={{
              background: 'var(--fs-accent)',
              transform: `scaleX(${ratio})`,
              transformOrigin: 'var(--progress-fill-origin-inline-start)',
              transition: 'transform 220ms var(--ease-out)',
            }}
          />
        </div>
      )}
    </div>
  );
});
