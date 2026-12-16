import { useCallback, useEffect, useReducer, useRef } from 'react';
import { COACH_LINK_STATE_EVENT } from '../../../services/coach/coachLinkEvents';
import { getCoachLinkState } from '../../../services/coach/coachLinkState';
import { subscribeToUserTable } from '../../../services/coach/realtime';
import { getTodaysScheduledWorkouts } from '../../../services/coach/scheduleService';
import { getCurrentUser } from '../../../services/supabaseAuth';
import { logger } from '../../../utils/logger';
import { TodaysWorkoutList } from './TodaysWorkoutList';
import { INITIAL_STANDALONE_LOAD_STATE, standaloneLoadReducer } from './todaysWorkoutUtils';
import { useTodaysWorkoutActions } from './useTodaysWorkoutActions';

export interface StandaloneTodaysWorkoutCardProps {
  onHasScheduleChange?: ((hasSchedule: boolean) => void) | undefined;
  onScheduleChanged?: (() => void) | undefined;
}

export function StandaloneTodaysWorkoutCard({
  onHasScheduleChange,
  onScheduleChanged,
}: StandaloneTodaysWorkoutCardProps) {
  const [state, dispatch] = useReducer(standaloneLoadReducer, INITIAL_STANDALONE_LOAD_STATE);
  const mountedRef = useRef(true);
  const onHasScheduleChangeRef = useRef(onHasScheduleChange);
  onHasScheduleChangeRef.current = onHasScheduleChange;

  const load = useCallback(async () => {
    if (!mountedRef.current) return;
    try {
      const rows = await getTodaysScheduledWorkouts();
      if (mountedRef.current) {
        dispatch({ type: 'loaded', items: rows });
        onHasScheduleChangeRef.current?.(rows.length > 0);
      }
    } catch (e) {
      if (mountedRef.current) {
        dispatch({ type: 'failed' });
        onHasScheduleChangeRef.current?.(false);
        logger.db.warn('TodaysWorkoutCard load failed (non-fatal)', e);
      }
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    let unsubscribe: (() => void) | undefined;
    let initialised = false;

    const syncChannel = async () => {
      try {
        const [uid, link] = await Promise.all([getCurrentUser(), getCoachLinkState()]);
        if (mountedRef.current && link !== null) {
          const wanted = Boolean(uid) && link.coachIds.length > 0;
          if (wanted && uid && !unsubscribe) {
            unsubscribe = subscribeToUserTable('workout_schedule', uid.id, () => void load());
          } else if (!wanted && unsubscribe) {
            unsubscribe();
            unsubscribe = undefined;
          }
        }
      } catch {
        /* live updates unavailable — loaded data still renders */
      }
    };

    void (async () => {
      try {
        const user = await getCurrentUser();
        if (mountedRef.current) {
          if (!user) {
            dispatch({ type: 'no-user' });
            onHasScheduleChangeRef.current?.(false);
            return;
          }
          dispatch({ type: 'user', userId: user.id });
          await load();
        }
      } catch (e) {
        if (mountedRef.current) {
          dispatch({ type: 'failed' });
          onHasScheduleChangeRef.current?.(false);
          logger.db.warn('TodaysWorkoutCard init failed (non-fatal)', e);
        }
        return;
      }
      if (mountedRef.current) {
        initialised = true;
        await syncChannel();
      }
    })();

    const onLinkStateChange = () => {
      if (!initialised || !mountedRef.current) return;
      void load();
      void syncChannel();
    };
    window.addEventListener(COACH_LINK_STATE_EVENT, onLinkStateChange);

    return () => {
      mountedRef.current = false;
      window.removeEventListener(COACH_LINK_STATE_EVENT, onLinkStateChange);
      unsubscribe?.();
    };
  }, [load]);

  const handleAfterStatusChange = useCallback(async () => {
    await load();
  }, [load]);

  const { busyId, startError, handleStart, handleSkip, handleUndoSkip } = useTodaysWorkoutActions({
    onAfterStatusChange: handleAfterStatusChange,
    onScheduleChanged,
  });

  if (!state.userId || state.failed || state.loading || state.items.length === 0) return null;

  return (
    <TodaysWorkoutList
      items={state.items}
      busyId={busyId}
      startError={startError}
      onStart={handleStart}
      onSkip={handleSkip}
      onUndoSkip={handleUndoSkip}
    />
  );
}
