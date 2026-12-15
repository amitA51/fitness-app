// HistoryExerciseLine — one exercise summary line inside an expanded history row.

import { memo } from 'react';
import type { WorkoutExercise } from '../../../types';
import { cardioEffortOf } from '../../../utils/cardio/session';
import { formatVolume } from '../../../utils/workoutFormatters';
import { setVolume } from '../../../utils/workoutMath';
import { CardioEffortLine } from '../../cardio/CardioEffortLine';
import { splitExerciseName } from '../core/exerciseDisplayName';
import { formatHold, isTimedSet } from '../core/exerciseModes';

interface HistoryExerciseLineProps {
  exercise: WorkoutExercise;
  withDivider: boolean;
}

export const HistoryExerciseLine = memo(function HistoryExerciseLine({
  exercise,
  withDivider,
}: HistoryExerciseLineProps) {
  const workingSets = (exercise.sets || []).filter((s) => !s.isWarmup && s.isCompleted);
  const name = splitExerciseName(exercise.exerciseName || exercise.name).primary || 'תרגיל';
  const cardio = cardioEffortOf(exercise);
  const rowBorder = withDivider ? '1px dashed var(--color-border)' : 'none';

  if (cardio) {
    return (
      <div
        className="flex items-baseline justify-between py-1.5 gap-2"
        style={{ borderBottom: rowBorder }}
      >
        <span
          className="flex-1 min-w-0 line-clamp-1 text-[13px] font-semibold"
          style={{ fontFamily: 'var(--font-hebrew)', color: 'var(--fs-ink)' }}
        >
          {name}
        </span>
        <span
          className="shrink-0 text-xs"
          style={{ fontFamily: 'var(--font-body)', color: 'var(--fs-muted)' }}
        >
          <CardioEffortLine effort={cardio} />
        </span>
      </div>
    );
  }

  if (workingSets.length === 0) {
    return (
      <div
        className="flex items-baseline justify-between py-1.5 gap-2"
        style={{ borderBottom: rowBorder }}
      >
        <span
          className="line-clamp-1 text-[13px] font-semibold"
          style={{ fontFamily: 'var(--font-hebrew)', color: 'var(--fs-ink)' }}
        >
          {name}
        </span>
      </div>
    );
  }

  const bestSet = workingSets.reduce(
    (best, set) => (setVolume(set) > setVolume(best) ? set : best),
    workingSets[0]!
  );
  const totalVol = workingSets.reduce((sum, set) => sum + setVolume(set), 0);
  const holdSets = workingSets.filter((s) => isTimedSet(s));
  const bestHold = holdSets.reduce((b, s) => Math.max(b, s.duration ?? 0), 0);

  return (
    <div
      className="flex items-baseline justify-between py-1.5 gap-2"
      style={{ borderBottom: rowBorder }}
    >
      <span
        className="flex-1 min-w-0 line-clamp-1 text-[13px] font-semibold"
        style={{ fontFamily: 'var(--font-hebrew)', color: 'var(--fs-ink)' }}
      >
        {name}
      </span>
      <span
        className="flex items-baseline gap-1.5 shrink-0 text-xs tracking-[-0.01em]"
        style={{ fontFamily: 'var(--font-body)', color: 'var(--fs-muted)' }}
      >
        {bestSet.weight > 0 && (
          <>
            <span
              dir="ltr"
              className="kinetic-number font-bold"
              style={{ color: 'var(--fs-heading)' }}
            >
              {bestSet.weight}
            </span>
            <span>ק״ג</span>
            <span style={{ color: 'var(--fs-muted)' }}>×</span>
          </>
        )}
        {bestHold > 0 ? (
          <span dir="ltr" className="kinetic-number">
            {workingSets.length} × {formatHold(bestHold)}
          </span>
        ) : (
          <span dir="ltr" className="kinetic-number">
            {workingSets.length}×{bestSet.reps}
          </span>
        )}
        {totalVol > 0 && (
          <>
            <span style={{ color: 'var(--fs-muted)' }}>·</span>
            <span>
              <span dir="ltr" className="kinetic-number">
                {formatVolume(totalVol)}
              </span>{' '}
              ק״ג
            </span>
          </>
        )}
      </span>
    </div>
  );
});
