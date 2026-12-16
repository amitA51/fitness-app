// ============================================================================
// TodaysWorkoutCard — trainee Dashboard card for the coach-scheduled day
// Fresh Steel / Obsidian design system
//
// Both managed and standalone implementations live in lazy chunks so self-guided
// trainees (not linked to a coach) never load the coach schedule UI on Home.
// ============================================================================

import { Suspense, lazy } from 'react';
import type { CoachPlan } from './useCoachPlan';

const LazyManagedTodaysWorkoutCard = lazy(() =>
  import('./todaysWorkout/ManagedTodaysWorkoutCard').then((mod) => ({
    default: mod.ManagedTodaysWorkoutCard,
  }))
);

const LazyStandaloneTodaysWorkoutCard = lazy(() =>
  import('./todaysWorkout/StandaloneTodaysWorkoutCard').then((mod) => ({
    default: mod.StandaloneTodaysWorkoutCard,
  }))
);

export interface TodaysWorkoutCardProps {
  /**
   * Optional coach plan already loaded by the parent Dashboard via `useCoachPlan`.
   * When provided, today's scheduled rows are derived directly from `coachPlan`
   * with zero duplicate queries and zero mount skeleton CLS for self-guided users.
   * Omitted when mounted standalone (e.g. unit tests), falling back to a self-fetch.
   */
  coachPlan?: CoachPlan;
  /**
   * Reports whether a coach has actually scheduled something for today when
   * mounted standalone (parent Dashboard derives this directly from `coachPlan`).
   */
  onHasScheduleChange?: (hasSchedule: boolean) => void;
  /**
   * Called after the trainee skips today's coach workout or undoes that skip.
   */
  onScheduleChanged?: () => void;
}

export function TodaysWorkoutCard({
  coachPlan,
  onHasScheduleChange,
  onScheduleChanged,
}: TodaysWorkoutCardProps = {}) {
  if (coachPlan !== undefined) {
    if (!coachPlan.coached) return null;
    return (
      <Suspense fallback={null}>
        <LazyManagedTodaysWorkoutCard coachPlan={coachPlan} onScheduleChanged={onScheduleChanged} />
      </Suspense>
    );
  }
  return (
    <Suspense fallback={null}>
      <LazyStandaloneTodaysWorkoutCard
        onHasScheduleChange={onHasScheduleChange}
        onScheduleChanged={onScheduleChanged}
      />
    </Suspense>
  );
}

export default TodaysWorkoutCard;
