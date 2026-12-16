import { memo, useMemo } from 'react';
import type { ScheduledWorkout } from '../../../services/coach/scheduleService';
import { ScheduledWorkoutRow, TodaysWorkoutShell } from '../ScheduledWorkoutRow';
import { TodaysWorkoutStatusStrip } from './TodaysWorkoutStatusStrip';
import { summarizeTodaysWorkouts } from './todaysWorkoutUtils';

export interface TodaysWorkoutListProps {
  items: readonly ScheduledWorkout[];
  busyId: string | null;
  startError: { id: string; message: string } | null;
  onStart: (item: ScheduledWorkout) => void;
  onSkip: (item: ScheduledWorkout) => void;
  onUndoSkip: (item: ScheduledWorkout) => void;
}

export const TodaysWorkoutList = memo(function TodaysWorkoutList({
  items,
  busyId,
  startError,
  onStart,
  onSkip,
  onUndoSkip,
}: TodaysWorkoutListProps) {
  const summary = useMemo(() => summarizeTodaysWorkouts(items), [items]);

  if (items.length === 0) return null;

  return (
    <TodaysWorkoutShell>
      <TodaysWorkoutStatusStrip summary={summary} />
      {items.map((item) => (
        <ScheduledWorkoutRow
          key={item.id}
          item={item}
          onStart={onStart}
          onSkip={onSkip}
          onUndoSkip={onUndoSkip}
          isBusy={busyId === item.id}
          startError={startError?.id === item.id ? startError.message : null}
        />
      ))}
    </TodaysWorkoutShell>
  );
});
