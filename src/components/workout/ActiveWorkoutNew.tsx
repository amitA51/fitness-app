// ActiveWorkout - Main workout component composing provider, pre-start, live studio & overlays
import type React from 'react';
import { useCallback, useMemo, useRef, useState } from 'react';
import { useIsDesktop } from '../../hooks/useMediaQuery';
import type { PersonalItem, WorkoutSettings } from '../../types';
import { cn } from '../../utils/styles';
import { showToast } from '../ui/GlobalToast';

import WorkoutBottomBar from './active/WorkoutBottomBar';
import WorkoutHeaderSection from './active/WorkoutHeaderSection';
import WorkoutOverlays from './active/WorkoutOverlays';
import WorkoutPreStartView from './active/WorkoutPreStartView';
import WorkoutSummaryView from './active/WorkoutSummaryView';
import { useWorkoutEffects } from './active/useWorkoutEffects';
import { useWorkoutHandlers } from './active/useWorkoutHandlers';
import { useWorkoutKeyboardShortcuts } from './active/useWorkoutKeyboardShortcuts';
import { useWorkoutLiveTelemetry } from './active/useWorkoutLiveTelemetry';
import { useWorkoutPreStart } from './active/useWorkoutPreStart';
import DesktopExerciseRail from './components/DesktopExerciseRail';
import DraftConflictDialog from './components/DraftConflictDialog';
import ExerciseDisplay from './components/ExerciseDisplay';
import PRCelebrationBanner from './components/PRCelebrationBanner';
import ProgressBar from './components/ProgressBar';
import SupersetPicker from './components/SupersetPicker';
import WorkoutAriaLive from './components/WorkoutAriaLive';
import { useWorkoutDerived, useWorkoutDispatch, useWorkoutState } from './core/WorkoutContext';
import { WorkoutProvider } from './core/WorkoutProvider';
import { type IntervalResult, intervalResultEntry } from './core/intervalTimer';
import type { SwapLibraryMeta } from './core/workoutTypes';
import { useExerciseSuggestions } from './hooks/useExerciseSuggestions';
import { usePersonalRecords } from './hooks/usePersonalRecords';
import { usePreviousData } from './hooks/usePreviousData';
import { getWorkingSetIndex } from './hooks/usePreviousSetData';
import { useSupersetMode } from './hooks/useSupersetMode';
import { useSwipeNavigation } from './hooks/useSwipeNavigation';
import { useWorkoutSave } from './hooks/useWorkoutSave';
import {
  useAccessibilitySettings,
  useDisplaySettings,
  useWorkoutSettings,
} from './hooks/useWorkoutSettings';

interface ActiveWorkoutProps {
  item: PersonalItem;
  onUpdate: (id: string, updates: Partial<PersonalItem>) => void;
  onExit: () => void;
}

const COMPLETE_SET_COOLDOWN_MS = 650;

export const WorkoutContent: React.FC<{
  item: PersonalItem;
  onUpdate: (id: string, updates: Partial<PersonalItem>) => void;
  onExit: () => void;
  initialTemplateId?: string;
}> = ({ item, onExit, initialTemplateId }) => {
  const state = useWorkoutState();
  const dispatch = useWorkoutDispatch();
  const derived = useWorkoutDerived();
  const isDesktop = useIsDesktop();

  const [showFinishConfirm, setShowFinishConfirm] = useState(false);
  const [finishIntent, setFinishIntent] = useState<'finish' | 'cancel'>('finish');
  const pendingTimeouts = useRef<ReturnType<typeof setTimeout>[]>([]);

  const workoutSettings: Partial<WorkoutSettings> = useMemo(
    () => state.appSettings?.workoutSettings || {},
    [state.appSettings?.workoutSettings]
  );

  const enableQuickWeightButtons = workoutSettings.enableQuickWeightButtons ?? true;
  const enableQuickRepsButtons = workoutSettings.enableQuickRepsButtons ?? true;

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

  const handleDismissPRCelebration = useCallback(
    () => dispatch({ type: 'HIDE_PR_CELEBRATION' }),
    [dispatch]
  );

  const {
    supersetPickerOpen,
    supersetAnchorId,
    openSupersetPicker,
    closeSupersetPicker,
    confirmSuperset,
    handleRemoveSuperset,
  } = useSupersetMode({
    dispatch,
    defaultRestTime: workoutSettings.defaultRestTime,
  });

  const { previousSets: currentPreviousSets } = usePreviousData(derived.currentExercise?.name);
  const { nameSuggestions, personalExerciseLibrary } = useExerciseSuggestions();
  const { getPRForExercise } = usePersonalRecords(state.exercises, state.currentExerciseIndex);

  const handleLogInterval = useCallback(
    (result: IntervalResult) => {
      dispatch({ type: 'LOG_INTERVAL_RESULT', payload: intervalResultEntry(result) });
      showToast('הטיימר נשמר באימון', { variant: 'success' });
    },
    [dispatch]
  );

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

  const telemetry = useWorkoutLiveTelemetry({
    state,
    derived,
    showFinishConfirm,
    showGhostValues,
    currentPreviousSets,
    personalExerciseLibrary,
    getPRForExercise,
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

  const lastCompleteSetAtRef = useRef(0);
  const handleGuardedCompleteSet = useCallback(() => {
    const now = Date.now();
    if (now - lastCompleteSetAtRef.current < COMPLETE_SET_COOLDOWN_MS) return;
    lastCompleteSetAtRef.current = now;

    const curEx = derived.currentExercise;
    const curSet = derived.currentSet;
    if (
      showGhostValues &&
      curEx &&
      curSet &&
      !curSet.isWarmup &&
      curEx.trackingType !== 'cardio' &&
      !curEx.isTimed &&
      currentPreviousSets &&
      currentPreviousSets.length > 0
    ) {
      const workingIdx = getWorkingSetIndex(curEx.sets ?? [], derived.activeSetIndex);
      const prevMatch =
        workingIdx >= 0
          ? (currentPreviousSets[workingIdx] ?? currentPreviousSets[currentPreviousSets.length - 1])
          : undefined;
      if (prevMatch) {
        if ((curSet.weight ?? 0) === 0 && (prevMatch.weight ?? 0) > 0) {
          dispatch({ type: 'UPDATE_SET', payload: { field: 'weight', value: prevMatch.weight } });
        }
        if ((curSet.reps ?? 0) === 0 && (prevMatch.reps ?? 0) > 0) {
          dispatch({ type: 'UPDATE_SET', payload: { field: 'reps', value: prevMatch.reps } });
        }
      }
    }

    handlers.handleCompleteSet();
  }, [
    handlers.handleCompleteSet,
    showGhostValues,
    derived.currentExercise,
    derived.currentSet,
    derived.activeSetIndex,
    currentPreviousSets,
    dispatch,
  ]);

  const handleChangeDefaultRestTime = useCallback(
    (seconds: number) => handlers.handleUpdateSetting('defaultRestTime', seconds),
    [handlers.handleUpdateSetting]
  );

  const handleStartNextSet = useCallback(() => {
    handlers.handleSkipRest();
    handlers.handleOpenNumpad('weight');
  }, [handlers.handleSkipRest, handlers.handleOpenNumpad]);

  const handleSetRestTime = useCallback(
    (seconds: number) => dispatch({ type: 'SET_REST_TIME', payload: seconds }),
    [dispatch]
  );

  const handleStartManualRestTimer = useCallback(() => {
    const restSec =
      derived.currentExercise?.targetRestTime || workoutSettings.defaultRestTime || 90;
    dispatch({ type: 'SET_REST_TIME', payload: Math.max(15, restSec) });
  }, [dispatch, derived.currentExercise?.targetRestTime, workoutSettings.defaultRestTime]);

  const handleApplyPlateWeight = useCallback(
    (weight: number) => {
      handlers.handleUpdateSet('weight', weight);
      handlers.handleClosePlateCalc();
    },
    [handlers.handleUpdateSet, handlers.handleClosePlateCalc]
  );

  const handleOpenPlateCalcFromNumpad = useCallback(() => {
    handlers.handleCloseNumpad();
    handlers.handleOpenPlateCalc();
  }, [handlers.handleCloseNumpad, handlers.handleOpenPlateCalc]);

  const handleRateLastCompletedSet = useCallback(
    (rpe: number | null) => {
      if (!telemetry.lastCompletedWorkingSet) return;
      handlers.handleEditSetInList(
        telemetry.lastCompletedWorkingSet.exerciseIndex,
        telemetry.lastCompletedWorkingSet.setIndex,
        { rpe }
      );
    },
    [telemetry.lastCompletedWorkingSet, handlers.handleEditSetInList]
  );

  const handleSwapExercise = useCallback(
    (exerciseId: string, newName: string, libraryMeta?: SwapLibraryMeta) => {
      dispatch({ type: 'SWAP_EXERCISE', payload: { exerciseId, newName, libraryMeta } });
    },
    [dispatch]
  );

  const { handleSwipePointerDown, handleSwipePointerMove, handleSwipePointerEnd } =
    useSwipeNavigation({
      currentExerciseIndex: state.currentExerciseIndex,
      exercisesLength: state.exercises.length,
      onChangeExercise: handlers.handleChangeExercise,
    });

  const hasBlockingWorkoutOverlay =
    state.numpad.isOpen ||
    state.showExerciseSelector ||
    state.showQuickForm ||
    state.showSettings ||
    state.showPlateCalc ||
    state.showTutorial ||
    state.isDrawerOpen ||
    showFinishConfirm ||
    supersetPickerOpen;

  useWorkoutKeyboardShortcuts({
    enabled: isDesktop && preStart.hasLiveSession && !hasBlockingWorkoutOverlay,
    currentExerciseIndex: state.currentExerciseIndex,
    exercisesLength: state.exercises.length,
    onCompleteSet: handleGuardedCompleteSet,
    onChangeExercise: handlers.handleChangeExercise,
    onOpenSelector: handlers.handleOpenSelector,
  });

  const handleDeleteCurrentExerciseSet = useCallback(
    (setIndex: number) => handlers.handleDeleteSet(state.currentExerciseIndex, setIndex),
    [handlers.handleDeleteSet, state.currentExerciseIndex]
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

  if (showSummary && completedSession) {
    return <WorkoutSummaryView completedSession={completedSession} onExit={onExit} />;
  }

  if (preStart.planningMode || !derived.currentExercise || !derived.currentExercise.name?.trim()) {
    return (
      <WorkoutPreStartView
        planningMode={preStart.planningMode}
        planDraft={preStart.planDraft}
        workoutSettings={workoutSettings}
        showGhostValues={showGhostValues}
        onStartPlan={preStart.handleStartPlan}
        onCancelPlan={preStart.handleCancelPlan}
        onChangeDefaultRestTime={handleChangeDefaultRestTime}
        coachProgramTitle={preStart.coachProgram?.title ?? null}
        hasCoachProgram={!!preStart.coachProgram}
        isStartingCoachProgram={preStart.startingCoachProgram}
        onStartCoachProgram={preStart.handleStartCoachProgram}
        hasProgram={!!preStart.programDay}
        programTitle={preStart.programDay?.title ?? null}
        programSubtitle={preStart.programDay?.subtitle ?? null}
        isStartingProgram={preStart.startingProgram}
        onStartProgram={preStart.handleStartProgram}
        onStartWorkout={handleStartEmptyWorkout}
        onCancelPreWorkout={handleCancelPreWorkout}
        onSelectTemplate={preStart.handleSelectTemplate}
        showExerciseSelector={state.showExerciseSelector}
        showQuickForm={state.showQuickForm}
        onAddExercise={handlers.handleAddExercise}
        onAddExercises={handlers.handleAddExercises}
        onCloseSelector={preStart.handleCloseSelectorSpendingIntent}
        onOpenQuickForm={handlers.handleOpenQuickForm}
        onCloseQuickForm={handlers.handleCloseQuickForm}
        onPlanRequested={preStart.handlePlanRequested}
      />
    );
  }

  return (
    <div
      className={cn(
        'relative flex flex-col h-screen h-[100dvh] font-sans transition-colors duration-500'
      )}
      style={{ background: 'var(--fs-bg)', color: 'var(--fs-ink)' }}
    >
      <ProgressBar progress={derived.progressPercent} />
      <WorkoutAriaLive />

      {(workoutSettings.prCelebrationIntensity ?? 'full') !== 'off' && (
        <PRCelebrationBanner pr={state.showPRCelebration} onDismiss={handleDismissPRCelebration} />
      )}

      <DraftConflictDialog
        isOpen={preStart.showDraftConflict}
        onResume={preStart.handleResumeDraft}
        onStartNew={preStart.handleStartNewFromTemplate}
      />

      <div className="relative z-10 flex flex-col flex-1 min-h-0 overflow-hidden">
        <WorkoutHeaderSection
          startTimestamp={state.startTimestamp}
          totalPausedTime={state.totalPausedTime}
          isPaused={state.isPaused}
          onFinish={handlers.handleFinishRequest}
          onDiscard={handlers.handleDiscardRequest}
          onOpenSettings={handlers.handleOpenSettings}
          onOpenTutorial={handlers.handleOpenTutorial}
          onTogglePause={handlers.handleTogglePause}
          isSaving={isSaving}
          restTimerActive={state.restTimer.active}
          restTimerEndTime={state.restTimer.endTime}
          restTimerTotalTime={state.restTimer.totalTime}
          onSkipRest={handlers.handleSkipRest}
          onAddRestTime={handlers.handleAddRestTime}
          onSetRestTime={handleSetRestTime}
          onStartRestTimer={handleStartManualRestTimer}
          onStartNextSet={handleStartNextSet}
          nextSetHint={telemetry.nextSetHint}
          nextSetWeight={telemetry.nextSetTargets?.weight}
          nextSetReps={telemetry.nextSetTargets?.reps}
          supersetNextExerciseName={telemetry.supersetNextExerciseName}
          lastCompletedSetRpe={telemetry.lastCompletedWorkingSet?.rpe ?? null}
          onRateLastSet={telemetry.lastCompletedWorkingSet ? handleRateLastCompletedSet : undefined}
          showVolumePreview={showVolumePreview}
          totalVolume={derived.totalVolume}
          completedWorkingSets={telemetry.completedWorkingSets}
          totalWorkingSets={telemetry.totalWorkingSets}
          currentExerciseVolume={telemetry.currentExerciseVolume}
        />

        <div
          className="flex-1 min-h-0 flex items-stretch w-full max-w-[1360px] mx-auto"
          onPointerDown={isDesktop ? undefined : handleSwipePointerDown}
          onPointerMove={isDesktop ? undefined : handleSwipePointerMove}
          onPointerUp={isDesktop ? undefined : handleSwipePointerEnd}
          onPointerCancel={isDesktop ? undefined : handleSwipePointerEnd}
          style={{ touchAction: 'pan-y', overscrollBehavior: 'contain', overflow: 'hidden' }}
        >
          <DesktopExerciseRail
            exercises={state.exercises}
            currentExerciseIndex={state.currentExerciseIndex}
            totalVolume={derived.totalVolume}
            completedSetsCount={derived.completedSetsCount}
            totalSetsCount={telemetry.totalSetsInWorkout}
            supersetGroups={state.supersetGroups}
            onSelectExercise={handlers.handleChangeExercise}
            onAddExercise={handlers.handleOpenSelector}
            onReorderExercises={handlers.handleReorderExercises}
            onRemoveExercise={handlers.handleRemoveExercise}
          />
          <ExerciseDisplay
            exercise={derived.currentExercise}
            displaySetIndex={derived.activeSetIndex}
            currentSet={derived.currentSet}
            prInfo={telemetry.prInfo}
            onUpdateSet={handlers.handleUpdateSet}
            onCompleteSet={handleGuardedCompleteSet}
            onAddSet={handlers.handleAddSet}
            onNextExercise={handlers.handleNextExercise}
            hasNextExercise={state.currentExerciseIndex < state.exercises.length - 1}
            onOpenNumpad={handlers.handleOpenNumpad}
            onRenameExercise={handlers.handleRenameExercise}
            onEditSet={handlers.handleEditSet}
            nameSuggestions={nameSuggestions}
            onUpdateRPE={handlers.handleUpdateRPE}
            onUpdateRpeTag={handlers.handleUpdateRpeTag}
            onUndo={handlers.handleUndoSet}
            onSkipSet={handlers.handleSkipSet}
            onUpdateSetSegments={handlers.handleUpdateSetSegments}
            showGhostValues={showGhostValues}
            showVolumePreview={showVolumePreview}
            enableQuickWeightButtons={enableQuickWeightButtons}
            enableQuickRepsButtons={enableQuickRepsButtons}
            weightIncrement={workoutSettings.weightIncrementAmount ?? 2.5}
            supersetGroups={state.supersetGroups}
            onCreateSuperset={openSupersetPicker}
            onRemoveSuperset={handleRemoveSuperset}
            onToggleTechnique={handlers.handleToggleTechnique}
            onAddWarmupRamp={handlers.handleAddWarmupRamp}
            onOpenPlateCalc={handlers.handleOpenPlateCalc}
            onSwapExercise={handleSwapExercise}
            onOpenAICoach={handlers.handleOpenTutorial}
            equipment={telemetry.currentEquipment}
            onLogInterval={handleLogInterval}
            onDeleteSet={handleDeleteCurrentExerciseSet}
          />
        </div>

        <WorkoutBottomBar
          exercises={state.exercises}
          currentExerciseIndex={state.currentExerciseIndex}
          onChangeExercise={handlers.handleChangeExercise}
          onOpenDrawer={handlers.handleOpenDrawer}
          onAddExercise={handlers.handleOpenSelector}
          onCompleteSet={handleGuardedCompleteSet}
          onFinishWorkout={handlers.handleFinishRequest}
          supersetGroups={state.supersetGroups}
          isPaused={state.isPaused}
          onTogglePause={handlers.handleTogglePause}
        />
      </div>

      <WorkoutOverlays
        input={{
          numpad: state.numpad,
          onNumpadInput: handlers.handleNumpadInput,
          onNumpadSetValue: handlers.handleNumpadSetValue,
          onNumpadDelete: handlers.handleNumpadDelete,
          onNumpadSubmit: handlers.handleNumpadSubmit,
          onNumpadSubmitAdvance: handlers.handleNumpadSubmitAdvance,
          onNumpadClear: handlers.handleNumpadClear,
          onCloseNumpad: handlers.handleCloseNumpad,
          exerciseName: telemetry.numpadContext.exerciseName,
          previousValue: telemetry.numpadContext.previousValue,
          lastWorkoutValue: telemetry.numpadContext.lastWorkoutValue,
          currentValue: telemetry.numpadContext.currentValue,
          recentValues: telemetry.numpadContext.recentValues,
          equipment: telemetry.currentEquipment,
          onOpenPlateCalcFromNumpad: handleOpenPlateCalcFromNumpad,
          showPlateCalc: state.showPlateCalc,
          onClosePlateCalc: handlers.handleClosePlateCalc,
          currentSetWeight: telemetry.plateCalcInitialWeight,
          onApplyPlateWeight: handleApplyPlateWeight,
        }}
        settings={{
          showSettings: state.showSettings,
          workoutSettings,
          onCloseSettings: handlers.handleCloseSettings,
          onUpdateSetting: handlers.handleUpdateSetting,
        }}
        flow={{
          finishConfirm: {
            open: showFinishConfirm,
            intent: finishIntent,
            workoutStats: telemetry.workoutStats,
            onConfirm: handleConfirmFinish,
            onCancel: handlers.handleCancelFinish,
            onCooldown: handlers.handleCooldownFromFinish,
            saving: isSaving,
            saveError,
            shortSessionAsk,
            onResolveShortSession: resolveShortSession,
          },
          drawer: {
            open: state.isDrawerOpen,
            exercises: state.exercises,
            currentExerciseIndex: state.currentExerciseIndex,
            onReorder: handlers.handleReorderExercises,
            onSelectExercise: handlers.handleSelectExerciseFromList,
            onRemoveExercise: handlers.handleRemoveExercise,
            onEditSet: handlers.handleEditSetInList,
            onDeleteSet: handlers.handleDeleteSet,
            onClose: handlers.handleCloseDrawer,
            supersetGroups: state.supersetGroups,
            onCreateSupersetGroup: confirmSuperset,
          },
          pickers: {
            selectorOpen: state.showExerciseSelector,
            quickFormOpen: state.showQuickForm,
            onAddExercise: handlers.handleAddExercise,
            onAddExercises: handlers.handleAddExercises,
            onCloseSelector: preStart.handleCloseSelectorSpendingIntent,
            onOpenQuickForm: handlers.handleOpenQuickForm,
            onCloseQuickForm: handlers.handleCloseQuickForm,
            defaultWorkoutGoal: workoutSettings.defaultWorkoutGoal,
          },
          flowModals: {
            goalOpen: state.showGoalSelector,
            warmupOpen: state.showWarmup,
            cooldownOpen: state.showCooldown,
            onGoalSelect: handlers.handleGoalSelect,
            onCloseGoal: handlers.handleCloseGoalSelector,
            onWarmupComplete: handlers.handleWarmupComplete,
            onWarmupSkip: handlers.handleWarmupSkip,
            onCooldownComplete: handlers.handleCooldownComplete,
            onCooldownSkip: handlers.handleCooldownSkip,
          },
          tutorial: {
            open: state.showTutorial,
            exercise: state.tutorialExercise,
            customNotes: (derived.currentExercise?.programExtras?.coachingNote ??
              derived.currentExercise?.programExtras?.notes) as string | undefined,
            primaryMuscle:
              derived.currentExercise?.primaryMuscle ??
              derived.currentExercise?.targetMuscle ??
              derived.currentExercise?.muscleGroup,
            secondaryMuscles: derived.currentExercise?.secondaryMuscles,
            mechanic: derived.currentExercise?.mechanic,
            force: derived.currentExercise?.force,
            level: derived.currentExercise?.level,
            equipment: telemetry.currentEquipment,
            instructions:
              derived.currentExercise?.tutorialText ?? derived.currentExercise?.instructions,
            note: derived.currentSet?.notes,
            onSaveNote: handlers.handleUpdateNotes,
            onClose: handlers.handleCloseTutorial,
          },
        }}
      />

      {supersetPickerOpen && (
        <SupersetPicker
          isOpen={supersetPickerOpen}
          exercises={state.exercises}
          anchorExerciseId={supersetAnchorId}
          existingGroups={state.supersetGroups}
          onConfirm={confirmSuperset}
          onClose={closeSupersetPicker}
        />
      )}
    </div>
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
