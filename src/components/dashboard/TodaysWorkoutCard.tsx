// ============================================================================
// TodaysWorkoutCard — trainee Dashboard card for the coach-scheduled day
// Fresh Steel / Obsidian design system
// ============================================================================

import { useCallback, useEffect, useMemo, useReducer, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { COACH_LINK_STATE_EVENT } from '../../services/coach/coachLinkEvents';
import { getCoachLinkState } from '../../services/coach/messageService';
import { subscribeToUserTable } from '../../services/coach/realtime';
import {
  type ScheduledWorkout,
  getTodaysScheduledWorkouts,
  markScheduleStatus,
  undoScheduleSkip,
} from '../../services/coach/scheduleService';
import { getCurrentUser } from '../../services/supabaseAuth';
import { prepareTemplateForStart } from '../../services/supabaseSyncOrchestrator';
import { toLocalDateStr } from '../../utils/dateUtils';
import { logger } from '../../utils/logger';
import { showToast } from '../ui/GlobalToast';
import {
  SKIPPED_TEXT,
  SKIP_ERROR_TEXT,
  START_ERROR_TEXT,
  ScheduledWorkoutRow,
  TodaysWorkoutShell,
  UNDO_ERROR_TEXT,
  UNDO_LABEL,
  UNDO_WINDOW_MS,
} from './ScheduledWorkoutRow';
import type { CoachPlan } from './useCoachPlan';

type RowStatus = ScheduledWorkout['status'];

interface ManagedState {
  overrideRowsRef: readonly ScheduledWorkout[] | null;
  overrides: Record<string, RowStatus>;
  busyId: string | null;
  startError: { id: string; message: string } | null;
}

type ManagedAction =
  | { type: 'start-begin'; id: string }
  | { type: 'start-fail'; id: string; message: string }
  | { type: 'busy'; id: string | null }
  | { type: 'override'; rowsRef: readonly ScheduledWorkout[]; id: string; status: RowStatus };

const INITIAL_MANAGED_STATE: ManagedState = {
  overrideRowsRef: null,
  overrides: {},
  busyId: null,
  startError: null,
};

const EMPTY_OVERRIDES: Record<string, RowStatus> = {};

function managedReducer(state: ManagedState, action: ManagedAction): ManagedState {
  switch (action.type) {
    case 'start-begin':
      return { ...state, startError: null, busyId: action.id };
    case 'start-fail':
      return {
        ...state,
        busyId: null,
        startError: { id: action.id, message: action.message },
      };
    case 'busy':
      return { ...state, busyId: action.id };
    case 'override': {
      const base = state.overrideRowsRef === action.rowsRef ? state.overrides : {};
      return {
        ...state,
        overrideRowsRef: action.rowsRef,
        overrides: { ...base, [action.id]: action.status },
      };
    }
  }
}

function ManagedTodaysWorkoutCard({
  coachPlan,
  onScheduleChanged,
}: {
  coachPlan: CoachPlan;
  onScheduleChanged?: (() => void) | undefined;
}) {
  const navigate = useNavigate();
  const [state, dispatch] = useReducer(managedReducer, INITIAL_MANAGED_STATE);
  const mountedRef = useRef(true);

  const activeOverrides =
    state.overrideRowsRef === coachPlan.rows ? state.overrides : EMPTY_OVERRIDES;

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

  const handleStart = useCallback(
    async (item: ScheduledWorkout) => {
      const { templateId } = item;
      if (!templateId) return;
      dispatch({ type: 'start-begin', id: item.id });
      try {
        await prepareTemplateForStart(templateId);
        navigate(`/workout/${templateId}`);
      } catch (e) {
        logger.workout.warn('Failed to start scheduled workout', e);
        if (mountedRef.current) {
          dispatch({ type: 'start-fail', id: item.id, message: START_ERROR_TEXT });
        }
      }
    },
    [navigate]
  );

  const handleUndoSkip = useCallback(
    async (item: ScheduledWorkout) => {
      if (mountedRef.current) dispatch({ type: 'busy', id: item.id });
      try {
        const { error } = await undoScheduleSkip(item.id);
        if (error) {
          logger.db.warn('Failed to undo a skipped scheduled workout', error);
          showToast(UNDO_ERROR_TEXT, 'error');
          return;
        }
        if (mountedRef.current) {
          dispatch({ type: 'override', rowsRef: coachPlan.rows, id: item.id, status: 'planned' });
        }
        onScheduleChanged?.();
      } catch (e) {
        logger.db.warn('Failed to undo a skipped scheduled workout', e);
        showToast(UNDO_ERROR_TEXT, 'error');
      } finally {
        if (mountedRef.current) dispatch({ type: 'busy', id: null });
      }
    },
    [coachPlan.rows, onScheduleChanged]
  );

  const handleSkip = useCallback(
    async (item: ScheduledWorkout) => {
      dispatch({ type: 'busy', id: item.id });
      try {
        const { error } = await markScheduleStatus(item.id, 'skipped');
        if (error) {
          logger.db.warn('Failed to skip scheduled workout', error);
          showToast(SKIP_ERROR_TEXT, 'error');
          return;
        }
        if (mountedRef.current) {
          dispatch({ type: 'override', rowsRef: coachPlan.rows, id: item.id, status: 'skipped' });
        }
        onScheduleChanged?.();
        showToast(SKIPPED_TEXT, {
          variant: 'info',
          duration: UNDO_WINDOW_MS,
          action: { label: UNDO_LABEL, onClick: () => void handleUndoSkip(item) },
        });
      } catch (e) {
        logger.db.warn('Failed to skip scheduled workout', e);
        showToast(SKIP_ERROR_TEXT, 'error');
      } finally {
        if (mountedRef.current) dispatch({ type: 'busy', id: null });
      }
    },
    [coachPlan.rows, handleUndoSkip, onScheduleChanged]
  );

  if (items.length === 0) return null;

  return (
    <TodaysWorkoutShell>
      {items.map((item) => (
        <ScheduledWorkoutRow
          key={item.id}
          item={item}
          onStart={handleStart}
          onSkip={handleSkip}
          onUndoSkip={handleUndoSkip}
          isBusy={state.busyId === item.id}
          startError={state.startError?.id === item.id ? state.startError.message : null}
        />
      ))}
    </TodaysWorkoutShell>
  );
}

interface StandaloneState {
  userId: string | null;
  items: ScheduledWorkout[];
  loading: boolean;
  failed: boolean;
  busyId: string | null;
  startError: { id: string; message: string } | null;
}

type StandaloneAction =
  | { type: 'no-user' }
  | { type: 'user'; userId: string }
  | { type: 'loaded'; items: ScheduledWorkout[] }
  | { type: 'failed' }
  | { type: 'start-begin'; id: string }
  | { type: 'start-fail'; id: string; message: string }
  | { type: 'busy'; id: string | null };

const INITIAL_STANDALONE_STATE: StandaloneState = {
  userId: null,
  items: [],
  loading: true,
  failed: false,
  busyId: null,
  startError: null,
};

function standaloneReducer(state: StandaloneState, action: StandaloneAction): StandaloneState {
  switch (action.type) {
    case 'no-user':
      return { ...state, userId: null, loading: false };
    case 'user':
      return { ...state, userId: action.userId };
    case 'loaded':
      return { ...state, items: action.items, failed: false, loading: false };
    case 'failed':
      return { ...state, failed: true, loading: false };
    case 'start-begin':
      return { ...state, startError: null, busyId: action.id };
    case 'start-fail':
      return {
        ...state,
        busyId: null,
        startError: { id: action.id, message: action.message },
      };
    case 'busy':
      return { ...state, busyId: action.id };
  }
}

function StandaloneTodaysWorkoutCard({
  onHasScheduleChange,
  onScheduleChanged,
}: {
  onHasScheduleChange?: ((hasSchedule: boolean) => void) | undefined;
  onScheduleChanged?: (() => void) | undefined;
}) {
  const navigate = useNavigate();
  const [state, dispatch] = useReducer(standaloneReducer, INITIAL_STANDALONE_STATE);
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

  const handleStart = useCallback(
    async (item: ScheduledWorkout) => {
      const { templateId } = item;
      if (!templateId) return;
      dispatch({ type: 'start-begin', id: item.id });
      try {
        await prepareTemplateForStart(templateId);
        navigate(`/workout/${templateId}`);
      } catch (e) {
        logger.workout.warn('Failed to start scheduled workout', e);
        if (mountedRef.current) {
          dispatch({ type: 'start-fail', id: item.id, message: START_ERROR_TEXT });
        }
      }
    },
    [navigate]
  );

  const handleUndoSkip = useCallback(
    async (item: ScheduledWorkout) => {
      if (mountedRef.current) dispatch({ type: 'busy', id: item.id });
      try {
        const { error } = await undoScheduleSkip(item.id);
        if (error) {
          logger.db.warn('Failed to undo a skipped scheduled workout', error);
          showToast(UNDO_ERROR_TEXT, 'error');
          return;
        }
        await load();
        onScheduleChanged?.();
      } catch (e) {
        logger.db.warn('Failed to undo a skipped scheduled workout', e);
        showToast(UNDO_ERROR_TEXT, 'error');
      } finally {
        if (mountedRef.current) dispatch({ type: 'busy', id: null });
      }
    },
    [load, onScheduleChanged]
  );

  const handleSkip = useCallback(
    async (item: ScheduledWorkout) => {
      dispatch({ type: 'busy', id: item.id });
      try {
        const { error } = await markScheduleStatus(item.id, 'skipped');
        if (error) {
          logger.db.warn('Failed to skip scheduled workout', error);
          showToast(SKIP_ERROR_TEXT, 'error');
          return;
        }
        await load();
        onScheduleChanged?.();
        showToast(SKIPPED_TEXT, {
          variant: 'info',
          duration: UNDO_WINDOW_MS,
          action: { label: UNDO_LABEL, onClick: () => void handleUndoSkip(item) },
        });
      } catch (e) {
        logger.db.warn('Failed to skip scheduled workout', e);
        showToast(SKIP_ERROR_TEXT, 'error');
      } finally {
        if (mountedRef.current) dispatch({ type: 'busy', id: null });
      }
    },
    [load, handleUndoSkip, onScheduleChanged]
  );

  if (!state.userId || state.failed || state.loading || state.items.length === 0) return null;

  return (
    <TodaysWorkoutShell>
      {state.items.map((item) => (
        <ScheduledWorkoutRow
          key={item.id}
          item={item}
          onStart={handleStart}
          onSkip={handleSkip}
          onUndoSkip={handleUndoSkip}
          isBusy={state.busyId === item.id}
          startError={state.startError?.id === item.id ? state.startError.message : null}
        />
      ))}
    </TodaysWorkoutShell>
  );
}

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
