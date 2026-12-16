import { useCallback, useEffect, useReducer, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  type ScheduledWorkout,
  markScheduleStatus,
  undoScheduleSkip,
} from '../../../services/coach/scheduleService';
import { prepareTemplateForStart } from '../../../services/supabaseSyncOrchestrator';
import { logger } from '../../../utils/logger';
import { showToast } from '../../ui/GlobalToast';
import {
  SKIPPED_TEXT,
  SKIP_ERROR_TEXT,
  START_ERROR_TEXT,
  UNDO_ERROR_TEXT,
  UNDO_LABEL,
  UNDO_WINDOW_MS,
} from '../ScheduledWorkoutRow';
import { INITIAL_ACTION_STATE, type RowStatus, actionReducer } from './todaysWorkoutUtils';

interface UseTodaysWorkoutActionsParams {
  onAfterStatusChange: (item: ScheduledWorkout, nextStatus: RowStatus) => Promise<void> | void;
  onScheduleChanged?: (() => void) | undefined;
}

/**
 * Shared start / skip / undo-skip orchestration for both Managed and Standalone
 * variants of TodaysWorkoutCard. Keeps busy/error states and undo toasts consistent.
 */
export function useTodaysWorkoutActions({
  onAfterStatusChange,
  onScheduleChanged,
}: UseTodaysWorkoutActionsParams) {
  const navigate = useNavigate();
  const [actionState, dispatch] = useReducer(actionReducer, INITIAL_ACTION_STATE);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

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
        await onAfterStatusChange(item, 'planned');
        onScheduleChanged?.();
      } catch (e) {
        logger.db.warn('Failed to undo a skipped scheduled workout', e);
        showToast(UNDO_ERROR_TEXT, 'error');
      } finally {
        if (mountedRef.current) dispatch({ type: 'busy', id: null });
      }
    },
    [onAfterStatusChange, onScheduleChanged]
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
        await onAfterStatusChange(item, 'skipped');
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
    [onAfterStatusChange, handleUndoSkip, onScheduleChanged]
  );

  return {
    busyId: actionState.busyId,
    startError: actionState.startError,
    handleStart,
    handleSkip,
    handleUndoSkip,
  };
}
