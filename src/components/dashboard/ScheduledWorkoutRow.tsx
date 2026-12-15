import { Check, Play, RotateCcw } from 'lucide-react';
import { memo, useCallback } from 'react';
import type { ScheduledWorkout } from '../../services/coach/scheduleService';
import { Button } from '../ui/Button';
import { DASHBOARD_SURFACE_CARD } from './surfaceStyles';

export const START_ERROR_TEXT = 'לא הצלחנו לטעון את האימון. בדקו את החיבור ונסו שוב.';
export const SKIP_ERROR_TEXT = 'הדילוג לא נשמר. בדקו את החיבור ונסו שוב.';
export const SKIPPED_TEXT = 'דילגתם על האימון';
export const UNDO_LABEL = 'ביטול';
export const UNDO_WINDOW_MS = 6000;
export const UNDO_ERROR_TEXT = 'ביטול הדילוג לא נשמר. בדקו את החיבור ונסו שוב.';

const PLAY_ICON = <Play size={14} fill="currentColor" aria-hidden="true" />;
const UNDO_ICON = <RotateCcw size={14} aria-hidden="true" />;

export function TodaysWorkoutShell({ children }: { children: React.ReactNode }) {
  return (
    <section
      className={`${DASHBOARD_SURFACE_CARD} db-today-card`}
      aria-labelledby="todays-workout-title"
    >
      <h2 id="todays-workout-title" className="db-today-title">
        האימון של היום
      </h2>
      <div className="grid gap-2.5">{children}</div>
    </section>
  );
}

interface ScheduledWorkoutRowProps {
  item: ScheduledWorkout;
  onStart: (item: ScheduledWorkout) => void;
  onSkip: (item: ScheduledWorkout) => void;
  onUndoSkip: (item: ScheduledWorkout) => void;
  isBusy: boolean;
  /** Inline error for this row's last start attempt, if it failed. */
  startError: string | null;
}

export const ScheduledWorkoutRow = memo(function ScheduledWorkoutRow({
  item,
  onStart,
  onSkip,
  onUndoSkip,
  isBusy,
  startError,
}: ScheduledWorkoutRowProps) {
  const isDone = item.status === 'done';
  const isSkipped = item.status === 'skipped';
  const title = item.title?.trim() || 'אימון';

  const handleStartRow = useCallback(() => onStart(item), [onStart, item]);
  const handleSkipRow = useCallback(() => onSkip(item), [onSkip, item]);
  const handleUndoRow = useCallback(() => onUndoSkip(item), [onUndoSkip, item]);

  return (
    <div>
      <div className="db-today-row">
        <div className="flex-1 min-w-0" style={{ opacity: isSkipped ? 0.65 : 1 }}>
          <div className="truncate db-today-row-name">
            <bdi>{title}</bdi>
          </div>
          {(isDone || isSkipped) && (
            <div className="db-today-row-status">{isDone ? 'בוצע' : 'דולג'}</div>
          )}
        </div>

        {isDone ? (
          <span aria-label="האימון בוצע" className="db-today-done-badge">
            <Check size={18} aria-hidden="true" />
          </span>
        ) : isSkipped ? (
          <Button
            variant="ghost"
            size="sm"
            className="whitespace-nowrap"
            icon={UNDO_ICON}
            isLoading={isBusy}
            onClick={handleUndoRow}
            aria-label={`ביטול דילוג על ${title}`}
          >
            ביטול דילוג
          </Button>
        ) : (
          <div className="flex gap-2 shrink-0">
            <Button
              variant="ghost"
              size="sm"
              className="whitespace-nowrap"
              onClick={handleSkipRow}
              disabled={isBusy}
              aria-label={`דלגו על ${title}`}
            >
              דלגו
            </Button>
            <Button
              variant="primary"
              size="sm"
              className="whitespace-nowrap"
              icon={PLAY_ICON}
              isLoading={isBusy}
              onClick={handleStartRow}
              aria-label={`התחילו את ${title}`}
            >
              התחילו
            </Button>
          </div>
        )}
      </div>
      {startError && !isBusy && (
        <div role="alert" className="db-today-error-row">
          <p className="db-today-error-text">{startError}</p>
          <Button variant="ghost" size="sm" onClick={handleStartRow}>
            נסו שוב
          </Button>
        </div>
      )}
    </div>
  );
});
