// ============================================================================
// TodaysWorkoutCard — trainee Dashboard card for the coach-scheduled day
// Fresh Steel / Obsidian design system
// ============================================================================

import { ManagedTodaysWorkoutCard } from './todaysWorkout/ManagedTodaysWorkoutCard';
import { StandaloneTodaysWorkoutCard } from './todaysWorkout/StandaloneTodaysWorkoutCard';
import type { CoachPlan } from './useCoachPlan';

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
    return <ManagedTodaysWorkoutCard coachPlan={coachPlan} onScheduleChanged={onScheduleChanged} />;
  }
  return (
    <StandaloneTodaysWorkoutCard
      onHasScheduleChange={onHasScheduleChange}
      onScheduleChanged={onScheduleChanged}
    />
  );
}

export default TodaysWorkoutCard;
