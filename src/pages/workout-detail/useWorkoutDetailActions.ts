/**
 * useWorkoutDetailActions — manages Repeat Workout, Save as Template,
 * Rich PNG Share Card, and Clipboard Summary Copy via useReducer.
 */

import { useCallback, useEffect, useReducer, useRef } from 'react';
import type { NavigateFunction } from 'react-router-dom';
import { showToast } from '../../components/ui/GlobalToast';
import { createWorkoutTemplate } from '../../services/dataService';
import { STORES, dbPut } from '../../services/indexedDBCore';
import type { WorkoutSession, WorkoutTemplate } from '../../types';
import { triggerHapticEffect } from '../../utils/haptics';
import { logger } from '../../utils/logger';
import { type WorkoutShareStats, shareOrDownloadWorkoutCard } from '../../utils/workoutShareCard';
import {
  REPEAT_WORKOUT_TEMPLATE_ID,
  buildShareText,
  buildTemplatePayloadFromSession,
} from './helpers';

interface ActionState {
  isSharingCard: boolean;
  isRepeating: boolean;
  isSavingTemplate: boolean;
  savedForSessionId: string | null;
  copiedForSessionId: string | null;
}

type ActionEvent =
  | { type: 'SHARE_START' }
  | { type: 'SHARE_END' }
  | { type: 'REPEAT_START' }
  | { type: 'REPEAT_END' }
  | { type: 'SAVE_START' }
  | { type: 'SAVE_SUCCESS'; sessionId: string }
  | { type: 'SAVE_END' }
  | { type: 'COPIED'; sessionId: string | null };

const INITIAL_ACTION_STATE: ActionState = {
  isSharingCard: false,
  isRepeating: false,
  isSavingTemplate: false,
  savedForSessionId: null,
  copiedForSessionId: null,
};

function actionReducer(state: ActionState, event: ActionEvent): ActionState {
  switch (event.type) {
    case 'SHARE_START':
      return { ...state, isSharingCard: true };
    case 'SHARE_END':
      return { ...state, isSharingCard: false };
    case 'REPEAT_START':
      return { ...state, isRepeating: true };
    case 'REPEAT_END':
      return { ...state, isRepeating: false };
    case 'SAVE_START':
      return { ...state, isSavingTemplate: true };
    case 'SAVE_SUCCESS':
      return { ...state, savedForSessionId: event.sessionId, isSavingTemplate: false };
    case 'SAVE_END':
      return { ...state, isSavingTemplate: false };
    case 'COPIED':
      return { ...state, copiedForSessionId: event.sessionId };
  }
}

interface UseWorkoutDetailActionsParams {
  session: WorkoutSession | null;
  workoutTitle: string;
  shareStats: WorkoutShareStats | null;
  navigate: NavigateFunction;
}

export function useWorkoutDetailActions({
  session,
  workoutTitle,
  shareStats,
  navigate,
}: UseWorkoutDetailActionsParams) {
  const [state, dispatch] = useReducer(actionReducer, INITIAL_ACTION_STATE);
  const copyTimerRef = useRef<number | null>(null);

  const templateSaved = Boolean(session && state.savedForSessionId === session.id);
  const copiedSummary = Boolean(session && state.copiedForSessionId === session.id);

  useEffect(
    () => () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    },
    []
  );

  const copySummary = useCallback(async () => {
    if (!session) return;
    const text = buildShareText(session);
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        triggerHapticEffect('success');
        showToast('סיכום האימון הועתק ללוח', 'success');
        dispatch({ type: 'COPIED', sessionId: session.id });
        if (copyTimerRef.current !== null) {
          window.clearTimeout(copyTimerRef.current);
        }
        copyTimerRef.current = window.setTimeout(() => {
          dispatch({ type: 'COPIED', sessionId: null });
        }, 2500);
        return;
      }
      showToast('לא ניתן להעתיק ללוח במכשיר זה', { variant: 'error' });
    } catch (err: unknown) {
      logger.workout.error('Error copying workout summary', err);
      showToast('העתקת הסיכום נכשלה. נסו שוב.', { variant: 'error' });
    }
  }, [session]);

  const shareCard = useCallback(async () => {
    if (!session || !shareStats || state.isSharingCard) return;
    dispatch({ type: 'SHARE_START' });
    try {
      const result = await shareOrDownloadWorkoutCard(shareStats);
      if (result === 'shared') {
        triggerHapticEffect('success');
        showToast('כרטיס האימון שותף בהצלחה', 'success');
        return;
      }
      if (result === 'downloaded') {
        triggerHapticEffect('success');
        showToast('כרטיס האימון נשמר כתמונה', 'success');
        return;
      }
      if (result === 'cancelled') return;

      await copySummary();
    } catch (err: unknown) {
      logger.workout.error('Error sharing workout card', err);
      await copySummary();
    } finally {
      dispatch({ type: 'SHARE_END' });
    }
  }, [session, shareStats, state.isSharingCard, copySummary]);

  const repeatWorkout = useCallback(async () => {
    if (!session || session.exercises.length === 0 || state.isRepeating) return;
    dispatch({ type: 'REPEAT_START' });
    try {
      const now = new Date().toISOString();
      const scratchTemplate: WorkoutTemplate = {
        ...buildTemplatePayloadFromSession(session, workoutTitle),
        id: REPEAT_WORKOUT_TEMPLATE_ID,
        createdAt: now,
        updatedAt: now,
        isProgramHidden: true,
      };
      await dbPut(STORES.WORKOUT_TEMPLATES, scratchTemplate);
      triggerHapticEffect('success');
      navigate(`/workout/${REPEAT_WORKOUT_TEMPLATE_ID}`);
    } catch (err: unknown) {
      logger.workout.error('Error starting repeated workout', err);
      showToast('לא הצלחנו לפתוח את האימון. נסו שוב.', { variant: 'error' });
    } finally {
      dispatch({ type: 'REPEAT_END' });
    }
  }, [session, workoutTitle, state.isRepeating, navigate]);

  const saveAsTemplate = useCallback(async () => {
    if (!session || session.exercises.length === 0 || state.isSavingTemplate || templateSaved) {
      return;
    }
    dispatch({ type: 'SAVE_START' });
    try {
      const payload = buildTemplatePayloadFromSession(session, workoutTitle);
      await createWorkoutTemplate(payload);
      dispatch({ type: 'SAVE_SUCCESS', sessionId: session.id });
      triggerHapticEffect('success');
      showToast('התבנית נשמרה בספריית התבניות', {
        variant: 'success',
        action: {
          label: 'לתבניות',
          onClick: () => navigate('/templates'),
        },
      });
    } catch (err: unknown) {
      logger.workout.error('Error saving workout as template', err);
      showToast('שמירת התבנית נכשלה. בדקו את החיבור ונסו שוב.', { variant: 'error' });
      dispatch({ type: 'SAVE_END' });
    }
  }, [session, workoutTitle, state.isSavingTemplate, templateSaved, navigate]);

  return {
    isSharingCard: state.isSharingCard,
    isRepeating: state.isRepeating,
    isSavingTemplate: state.isSavingTemplate,
    templateSaved,
    copiedSummary,
    copySummary,
    shareCard,
    repeatWorkout,
    saveAsTemplate,
  };
}
