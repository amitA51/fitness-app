// ActiveWorkout - Main workout component composing provider, pre-start, live studio & overlays
import type React from 'react';
import { Suspense, lazy, useCallback, useMemo, useRef, useState } from 'react';
import type { PersonalItem, WorkoutSettings } from '../../types';
import type { WorkoutPreStartFlags } from './active/WorkoutPreStartView';
import { useWorkoutEffects } from './active/useWorkoutEffects';
import { useWorkoutHandlers } from './active/useWorkoutHandlers';
import { useWorkoutPreStart } from './active/useWorkoutPreStart';
import { useWorkoutDerived, useWorkoutDispatch, useWorkoutState } from './core/WorkoutContext';
import { WorkoutProvider } from './core/WorkoutProvider';
import { useExerciseSuggestions } from './hooks/useExerciseSuggestions';
import { useWorkoutSave } from './hooks/useWorkoutSave';
import {
  useAccessibilitySettings,
  useDisplaySettings,
  useWorkoutSettings,
} from './hooks/useWorkoutSettings';

const WorkoutLiveView = lazy(() => import('./active/WorkoutLiveView'));
const WorkoutPreStartView = lazy(() => import('./active/WorkoutPreStartView'));
const WorkoutSummaryView = lazy(() => import('./active/WorkoutSummaryView'));

const WORKOUT_VIEW_FALLBACK = (
  <div
    className="fixed inset-0 z-overlay"
    style={{ background: 'var(--fs-bg)' }}
    aria-busy="true"
  />
);

interface ActiveWorkoutProps {
  item: PersonalItem;
  onUpdate: (id: string, updates: Partial<PersonalItem>) => void;
  onExit: () => void;
}

export const WorkoutContent: React.FC<{
  item: PersonalItem;
  onUpdate: (id: string, updates: Partial<PersonalItem>) => void;
  onExit: () => void;
  initialTemplateId?: string;
}> = ({ item, onExit, initialTemplateId }) => {
  const state = useWorkoutState();
  const dispatch = useWorkoutDispatch();
  const derived = useWorkoutDerived();

  const [showFinishConfirm, setShowFinishConfirm] = useState(false);
  const [finishIntent, setFinishIntent] = useState<'finish' | 'cancel'>('finish');
  const pendingTimeouts = useRef<ReturnType<typeof setTimeout>[]>([]);

  const workoutSettings: Partial<WorkoutSettings> = useMemo(
    () => state.appSettings?.workoutSettings || {},
    [state.appSettings?.workoutSettings]
  );

  const {
    showSummary,
    completedSession,
    isSaving,
    saveError,
    setSaveError,
    shortSessionAsk,
    resolveShortSession,
    handleConfirmFinish,
  } = useWorkoutSave({
    state,
    dispatch,
    workoutSettings,
    finishIntent,
    setShowFinishConfirm,
    item,
    onExit,
    templateId: initialTemplateId,
  });

  const handleRequestBackCancel = useCallback(() => {
    setFinishIntent('cancel');
    setShowFinishConfirm(true);
  }, []);

  const preStart = useWorkoutPreStart({
    dispatch,
    exercisesLength: state.exercises.length,
    hasCurrentExercise: Boolean(derived.currentExercise),
    initialTemplateId,
    showSummary,
    onRequestCancelConfirm: handleRequestBackCancel,
  });

  const { nameSuggestions, personalExerciseLibrary } = useExerciseSuggestions();
  const { announceSetComplete } = useWorkoutSettings();
  const displaySettings = useDisplaySettings();
  const showGhostValues = displaySettings.showGhostValues;
  const showVolumePreview = displaySettings.showVolumePreview;
  useAccessibilitySettings();

  useWorkoutEffects({
    dispatch,
    exercises: state.exercises,
    currentExerciseIndex: state.currentExerciseIndex,
    workoutSettings,
    showGoalSelector: state.showGoalSelector,
    showWarmup: state.showWarmup,
    showCooldown: state.showCooldown,
    showExerciseSelector: state.showExerciseSelector,
    showQuickForm: state.showQuickForm,
    initialTemplateId,
    preWorkoutScreenShown: preStart.preWorkoutScreenShown,
    completedSetsCount: derived.completedSetsCount,
    currentExercise: derived.currentExercise,
    announceSetComplete,
    pendingTimeouts,
  });

  const currentExerciseName = derived.currentExercise?.name || '';
  const handlers = useWorkoutHandlers({
    currentExerciseIndex: state.currentExerciseIndex,
    exercisesLength: state.exercises.length,
    exercises: state.exercises,
    personalExerciseLibrary,
    workoutSettings,
    currentExerciseName,
    setFinishIntent,
    setShowFinishConfirm,
    setSaveError,
    pendingTimeouts,
  });

  const handleChangeDefaultRestTime = useCallback(
    (seconds: number) => handlers.handleUpdateSetting('defaultRestTime', seconds),
    [handlers.handleUpdateSetting]
  );

  const handleStartEmptyWorkout = useCallback(() => {
    dispatch({ type: 'SET_MODAL_STATE', payload: { modal: 'goal', isOpen: false } });
    dispatch({ type: 'SET_MODAL_STATE', payload: { modal: 'warmup', isOpen: false } });
    preStart.setPreWorkoutScreenShown(true);
    dispatch({ type: 'OPEN_SELECTOR' });
  }, [dispatch, preStart.setPreWorkoutScreenShown]);

  const handleCancelPreWorkout = useCallback(() => {
    preStart.setPreWorkoutScreenShown(false);
    dispatch({ type: 'CLOSE_SELECTOR' });
    dispatch({ type: 'CLOSE_QUICK_FORM' });
    dispatch({ type: 'TOGGLE_SETTINGS', payload: false });
    setShowFinishConfirm(false);
    onExit();
  }, [dispatch, onExit, preStart.setPreWorkoutScreenShown]);

  const preStartFlags = useMemo<WorkoutPreStartFlags>(
    () => ({
      planningMode: preStart.planningMode,
      showGhostValues,
      hasCoachProgram: !!preStart.coachProgram,
      isStartingCoachProgram: preStart.startingCoachProgram,
      hasProgram: !!preStart.programDay,
      isStartingProgram: preStart.startingProgram,
      showExerciseSelector: state.showExerciseSelector,
      showQuickForm: state.showQuickForm,
    }),
    [
      preStart.planningMode,
      showGhostValues,
      preStart.coachProgram,
      preStart.startingCoachProgram,
      preStart.programDay,
      preStart.startingProgram,
      state.showExerciseSelector,
      state.showQuickForm,
    ]
  );

  const displayFlags = useMemo(
    () => ({ showGhostValues, showVolumePreview }),
    [showGhostValues, showVolumePreview]
  );

  const livePreStart = useMemo(
    () => ({
      hasLiveSession: preStart.hasLiveSession,
      showDraftConflict: preStart.showDraftConflict,
      handleResumeDraft: preStart.handleResumeDraft,
      handleStartNewFromTemplate: preStart.handleStartNewFromTemplate,
      handleCloseSelectorSpendingIntent: preStart.handleCloseSelectorSpendingIntent,
    }),
    [
      preStart.hasLiveSession,
      preStart.showDraftConflict,
      preStart.handleResumeDraft,
      preStart.handleStartNewFromTemplate,
      preStart.handleCloseSelectorSpendingIntent,
    ]
  );

  const finishFlow = useMemo(
    () => ({
      showFinishConfirm,
      finishIntent,
      isSaving,
      saveError,
      shortSessionAsk,
      resolveShortSession,
      handleConfirmFinish,
    }),
    [
      showFinishConfirm,
      finishIntent,
      isSaving,
      saveError,
      shortSessionAsk,
      resolveShortSession,
      handleConfirmFinish,
    ]
  );

  if (showSummary && completedSession) {
    return (
      <Suspense fallback={WORKOUT_VIEW_FALLBACK}>
        <WorkoutSummaryView completedSession={completedSession} onExit={onExit} />
      </Suspense>
    );
  }

  if (preStart.planningMode || !derived.currentExercise || !derived.currentExercise.name?.trim()) {
    return (
      <Suspense fallback={WORKOUT_VIEW_FALLBACK}>
        <WorkoutPreStartView
          flags={preStartFlags}
          planDraft={preStart.planDraft}
          workoutSettings={workoutSettings}
          onStartPlan={preStart.handleStartPlan}
          onCancelPlan={preStart.handleCancelPlan}
          onChangeDefaultRestTime={handleChangeDefaultRestTime}
          coachProgramTitle={preStart.coachProgram?.title ?? null}
          onStartCoachProgram={preStart.handleStartCoachProgram}
          programTitle={preStart.programDay?.title ?? null}
          programSubtitle={preStart.programDay?.subtitle ?? null}
          onStartProgram={preStart.handleStartProgram}
          onStartWorkout={handleStartEmptyWorkout}
          onCancelPreWorkout={handleCancelPreWorkout}
          onSelectTemplate={preStart.handleSelectTemplate}
          onAddExercise={handlers.handleAddExercise}
          onAddExercises={handlers.handleAddExercises}
          onCloseSelector={preStart.handleCloseSelectorSpendingIntent}
          onOpenQuickForm={handlers.handleOpenQuickForm}
          onCloseQuickForm={handlers.handleCloseQuickForm}
          onPlanRequested={preStart.handlePlanRequested}
        />
      </Suspense>
    );
  }

  return (
    <Suspense fallback={WORKOUT_VIEW_FALLBACK}>
      <WorkoutLiveView
        currentExercise={derived.currentExercise}
        workoutSettings={workoutSettings}
        displayFlags={displayFlags}
        handlers={handlers}
        personalExerciseLibrary={personalExerciseLibrary}
        nameSuggestions={nameSuggestions}
        preStart={livePreStart}
        finishFlow={finishFlow}
      />
    </Suspense>
  );
};

const ActiveWorkout: React.FC<ActiveWorkoutProps> = ({ item, onUpdate, onExit }) => (
  <WorkoutProvider
    item={item}
    onUpdate={onUpdate as (id: string, updates: Record<string, unknown>) => void}
    onExit={onExit}
  >
    <WorkoutContent item={item} onUpdate={onUpdate} onExit={onExit} />
  </WorkoutProvider>
);

export default ActiveWorkout;
