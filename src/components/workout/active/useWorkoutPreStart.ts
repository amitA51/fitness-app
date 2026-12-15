// Pre-start, program-launch, planning-draft, draft-conflict & session-leave guard
// extracted from ActiveWorkoutNew to keep the active shell focused and modular.
import type React from 'react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { getProgramDayMetadata } from '../../../data/bbtProgramMetadata';
import { listMyAssignments } from '../../../services/coach/assignmentService';
import { TRAINING_DAYS, getProgress } from '../../../services/programProgressService';
import { ensurePersistentStorage } from '../../../services/storagePersistence';
import { prepareTemplateForStart } from '../../../services/supabaseSyncOrchestrator';
import type { ActiveExercise } from '../../../types';
import { logger } from '../../../utils/logger';
import { showToast } from '../../ui/GlobalToast';
import type { WorkoutAction } from '../core/workoutTypes';
import { usePreWorkoutIntent } from './usePreWorkoutIntent';

interface UseWorkoutPreStartParams {
  dispatch: React.Dispatch<WorkoutAction>;
  exercisesLength: number;
  hasCurrentExercise: boolean;
  initialTemplateId?: string;
  showSummary: boolean;
  onRequestCancelConfirm: () => void;
}

export function useWorkoutPreStart({
  dispatch,
  exercisesLength,
  hasCurrentExercise,
  initialTemplateId,
  showSummary,
  onRequestCancelConfirm,
}: UseWorkoutPreStartParams) {
  const navigate = useNavigate();
  const location = useLocation();

  const [preWorkoutScreenShown, setPreWorkoutScreenShown] = usePreWorkoutIntent();

  // Clear persisted pre-workout intent once the workout actually has exercises.
  useEffect(() => {
    if (hasCurrentExercise && preWorkoutScreenShown) {
      setPreWorkoutScreenShown(false);
    }
  }, [hasCurrentExercise, preWorkoutScreenShown, setPreWorkoutScreenShown]);

  // Empty-start deep-link (`{ startEmpty: true }`) — one-shot on arrival.
  const startEmptyHandledRef = useRef(false);
  useEffect(() => {
    if (startEmptyHandledRef.current) return;
    if (!(location.state as { startEmpty?: boolean } | null)?.startEmpty) return;
    startEmptyHandledRef.current = true;
    navigate(location.pathname, { replace: true, state: null });
    if (hasCurrentExercise) return;
    dispatch({ type: 'SET_MODAL_STATE', payload: { modal: 'goal', isOpen: false } });
    dispatch({ type: 'SET_MODAL_STATE', payload: { modal: 'warmup', isOpen: false } });
    setPreWorkoutScreenShown(true);
    dispatch({ type: 'OPEN_SELECTOR' });
  }, [
    location.state,
    location.pathname,
    navigate,
    hasCurrentExercise,
    dispatch,
    setPreWorkoutScreenShown,
  ]);

  // Coach-assigned program card (Supabase, gracefully degrades offline/guest).
  const [coachProgram, setCoachProgram] = useState<{
    id: string;
    title: string | null;
    templateId: string;
  } | null>(null);
  const [startingCoachProgram, setStartingCoachProgram] = useState(false);

  // Built-in 12-week program day (read synchronously from localStorage).
  const [programDay] = useState<{ title: string; subtitle: string } | null>(() => {
    const progress = getProgress();
    if (!progress || progress.status !== 'active') return null;
    const dayType = TRAINING_DAYS[progress.currentDayIndex] ?? 'Upper';
    const day = getProgramDayMetadata(progress.currentWeek, dayType);
    if (!day) return null;
    return {
      title: `שבוע ${progress.currentWeek} · ${day.dayHe}`,
      subtitle: `${day.exerciseCount} תרגילים · ${day.blockHe}`,
    };
  });
  const [startingProgram, setStartingProgram] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const assignments = await listMyAssignments();
        const program = assignments.find((a) => a.kind === 'program' && a.templateId);
        if (cancelled || !program || !program.templateId) return;
        setCoachProgram({ id: program.id, title: program.title, templateId: program.templateId });
      } catch (err) {
        logger.workout?.warn?.('coach program assignment load failed', err);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Draft-vs-template conflict (captured once at mount).
  const [showDraftConflict, setShowDraftConflict] = useState(
    () => !!initialTemplateId && exercisesLength > 0
  );
  const handleResumeDraft = useCallback(() => setShowDraftConflict(false), []);
  const handleStartNewFromTemplate = useCallback(() => {
    dispatch({ type: 'RESET_ACTIVE_WORKOUT' });
    setShowDraftConflict(false);
  }, [dispatch]);

  // Optional pre-workout planning table state.
  const [planningMode, setPlanningMode] = useState(false);
  const [planDraft, setPlanDraft] = useState<ActiveExercise[]>([]);

  const handlePlanRequested = useCallback(
    (exercises: ActiveExercise[]) => {
      setPlanDraft(exercises);
      setPlanningMode(true);
      dispatch({ type: 'CLOSE_SELECTOR' });
    },
    [dispatch]
  );

  const handleStartPlan = useCallback(
    (exercises: ActiveExercise[]) => {
      dispatch({ type: 'SET_EXERCISES', payload: exercises });
      dispatch({ type: 'CHANGE_EXERCISE', payload: 0 });
      setPlanningMode(false);
      setPlanDraft([]);
    },
    [dispatch]
  );

  const handleCancelPlan = useCallback(() => {
    setPlanningMode(false);
    setPlanDraft([]);
    dispatch({ type: 'OPEN_SELECTOR' });
  }, [dispatch]);

  // Spend pre-workout intent directly when the selector is dismissed with nothing picked.
  const handleCloseSelectorSpendingIntent = useCallback(() => {
    dispatch({ type: 'CLOSE_SELECTOR' });
    if (exercisesLength === 0 && !planningMode && preWorkoutScreenShown) {
      setPreWorkoutScreenShown(false);
    }
  }, [dispatch, exercisesLength, planningMode, preWorkoutScreenShown, setPreWorkoutScreenShown]);

  // Back-button & beforeunload guard while a live session is active.
  const hasLiveSession = exercisesLength > 0 && !showSummary;
  const onRequestCancelConfirmRef = useRef(onRequestCancelConfirm);
  useEffect(() => {
    onRequestCancelConfirmRef.current = onRequestCancelConfirm;
  }, [onRequestCancelConfirm]);

  useEffect(() => {
    if (!hasLiveSession) return undefined;
    window.history.pushState({ fsWorkoutGuard: true }, '');
    const onPopState = () => {
      window.history.pushState({ fsWorkoutGuard: true }, '');
      onRequestCancelConfirmRef.current();
    };
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('popstate', onPopState);
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => {
      window.removeEventListener('popstate', onPopState);
      window.removeEventListener('beforeunload', onBeforeUnload);
      if ((window.history.state as { fsWorkoutGuard?: boolean } | null)?.fsWorkoutGuard) {
        window.history.back();
      }
    };
  }, [hasLiveSession]);

  // Ask browser for durable IndexedDB storage once a live workout begins.
  const persistentStorageAskedRef = useRef(false);
  useEffect(() => {
    if (!hasLiveSession || persistentStorageAskedRef.current) return;
    persistentStorageAskedRef.current = true;
    void ensurePersistentStorage();
  }, [hasLiveSession]);

  const startCoachProgramRef = useRef<(() => Promise<void>) | null>(null);
  const handleStartCoachProgram = useCallback(async () => {
    if (!coachProgram || startingCoachProgram) return;
    const { templateId } = coachProgram;
    setStartingCoachProgram(true);
    try {
      await prepareTemplateForStart(templateId);
      navigate(`/workout/${templateId}`);
    } catch (err) {
      logger.workout?.error?.('failed to start coach program', err);
      setStartingCoachProgram(false);
      showToast('לא הצלחנו לטעון את האימון. בדקו את החיבור ונסו שוב.', {
        variant: 'error',
        duration: 8000,
        action: {
          label: 'נסו שוב',
          onClick: () => {
            void startCoachProgramRef.current?.();
          },
        },
      });
    }
  }, [coachProgram, startingCoachProgram, navigate]);

  useEffect(() => {
    startCoachProgramRef.current = handleStartCoachProgram;
  }, [handleStartCoachProgram]);

  const handleStartProgram = useCallback(async () => {
    if (!programDay || startingProgram) return;
    setStartingProgram(true);
    void ensurePersistentStorage();
    try {
      const { startProgramDay } = await import('../../../services/programCatalogService');
      const id = await startProgramDay();
      if (id) navigate(`/workout/${id}`);
      else setStartingProgram(false);
    } catch (err) {
      logger.workout?.error?.('failed to start program day', err);
      setStartingProgram(false);
    }
  }, [programDay, startingProgram, navigate]);

  const handleSelectTemplate = useCallback(
    (templateId: string) => {
      navigate(`/workout/${templateId}`);
    },
    [navigate]
  );

  return {
    preWorkoutScreenShown,
    setPreWorkoutScreenShown,
    hasLiveSession,
    coachProgram,
    startingCoachProgram,
    handleStartCoachProgram,
    programDay,
    startingProgram,
    handleStartProgram,
    handleSelectTemplate,
    showDraftConflict,
    handleResumeDraft,
    handleStartNewFromTemplate,
    planningMode,
    planDraft,
    handlePlanRequested,
    handleStartPlan,
    handleCancelPlan,
    handleCloseSelectorSpendingIntent,
  };
}
