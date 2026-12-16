import { useCallback, useEffect, useMemo, useReducer, useRef } from 'react';
import { subscribeToUserTable } from '../../../services/coach/realtime';
import type { ScheduledWorkout } from '../../../services/coach/scheduleService';
import { getCurrentUser } from '../../../services/supabaseAuth';
import { toLocalDateStr } from '../../../utils/dateUtils';
import type { CoachPlan } from '../useCoachPlan';
import { TodaysWorkoutList } from './TodaysWorkoutList';
import {
  EMPTY_OVERRIDES,
  INITIAL_MANAGED_OVERRIDE_STATE,
  type RowStatus,
  managedOverrideReducer,
} from './todaysWorkoutUtils';
import { useTodaysWorkoutActions } from './useTodaysWorkoutActions';

export interface ManagedTodaysWorkoutCardProps {
  coachPlan: CoachPlan;
  onScheduleChanged?: (() => void) | undefined;
}

export function ManagedTodaysWorkoutCard({
  coachPlan,
  onScheduleChanged,
}: ManagedTodaysWorkoutCardProps) {
  const [overrideState, dispatchOverride] = useReducer(
    managedOverrideReducer,
    INITIAL_MANAGED_OVERRIDE_STATE
  );
  const mountedRef = useRef(true);

  const activeOverrides =
    overrideState.overrideRowsRef === coachPlan.rows ? overrideState.overrides : EMPTY_OVERRIDES;

  const items = useMemo(() => {
    if (!coachPlan.coached) return [];
    const today = toLocalDateStr(new Date());
    const result: ScheduledWorkout[] = [];
    for (const r of coachPlan.rows) {
      if (r.scheduledDate !== today) continue;
      const nextStatus = activeOverrides[r.id];
      result.push(nextStatus ? { ...r, status: nextStatus } : r);
    }
    return result;
  }, [coachPlan.coached, coachPlan.rows, activeOverrides]);

  useEffect(() => {
    mountedRef.current = true;
    if (!coachPlan.coached) {
      return () => {
        mountedRef.current = false;
      };
    }
    let unsubscribe: (() => void) | undefined;
    void (async () => {
      try {
        const user = await getCurrentUser();
        if (mountedRef.current && user) {
          unsubscribe = subscribeToUserTable('workout_schedule', user.id, () => {
            onScheduleChanged?.();
          });
        }
      } catch {
        /* live updates unavailable — loaded data still renders */
      }
    })();

    return () => {
      mountedRef.current = false;
      unsubscribe?.();
    };
  }, [coachPlan.coached, onScheduleChanged]);

  const handleAfterStatusChange = useCallback(
    (item: ScheduledWorkout, nextStatus: RowStatus) => {
      if (mountedRef.current) {
        dispatchOverride({ rowsRef: coachPlan.rows, id: item.id, status: nextStatus });
      }
    },
    [coachPlan.rows]
  );

  const { busyId, startError, handleStart, handleSkip, handleUndoSkip } = useTodaysWorkoutActions({
    onAfterStatusChange: handleAfterStatusChange,
    onScheduleChanged,
  });

  if (items.length === 0) return null;

  return (
    <TodaysWorkoutList
      items={items}
      busyId={busyId}
      startError={startError}
      onStart={handleStart}
      onSkip={handleSkip}
      onUndoSkip={handleUndoSkip}
    />
  );
}
