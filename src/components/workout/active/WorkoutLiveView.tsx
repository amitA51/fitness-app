// Live workout studio layout extracted from ActiveWorkoutNew so ActiveWorkoutNew
// stays a focused shell coordinating pre-start, live studio & post-workout summary.
import React, { useEffect, useMemo } from 'react';
import { useIsDesktop } from '../../../hooks/useMediaQuery';
import { useMountWhileOpen } from '../../../hooks/useMountWhileOpen';
import type { Exercise, WorkoutSettings } from '../../../types';
import { cn } from '../../../utils/styles';
import ExerciseDisplay from '../components/ExerciseDisplay';
import ProgressBar from '../components/ProgressBar';
import WorkoutAriaLive from '../components/WorkoutAriaLive';
import { useWorkoutDerived, useWorkoutDispatch, useWorkoutState } from '../core/WorkoutContext';
import type { useExerciseSuggestions } from '../hooks/useExerciseSuggestions';
import type { useWorkoutSave } from '../hooks/useWorkoutSave';
import WorkoutBottomBar from './WorkoutBottomBar';
import WorkoutHeaderSection from './WorkoutHeaderSection';
import type { WorkoutOverlaysProps } from './WorkoutOverlays';
import type { useWorkoutHandlers } from './useWorkoutHandlers';
import { useWorkoutLiveActions } from './useWorkoutLiveActions';
import type { useWorkoutPreStart } from './useWorkoutPreStart';

const loadInlineRestTimer = () => import('../components/InlineRestTimer');
const loadWorkoutOverlays = () => import('./WorkoutOverlays');
const loadNumpadOverlay = () => import('../overlays/NumpadOverlay');

const DesktopExerciseRail = React.lazy(() => import('../components/DesktopExerciseRail'));
const DraftConflictDialog = React.lazy(() => import('../components/DraftConflictDialog'));
const InlineRestTimer = React.lazy(loadInlineRestTimer);
const PRCelebrationBanner = React.lazy(() => import('../components/PRCelebrationBanner'));
const SupersetPicker = React.lazy(() => import('../components/SupersetPicker'));
const WorkoutOverlays = React.lazy(loadWorkoutOverlays);

const DESKTOP_RAIL_FALLBACK = (
  <aside
    aria-hidden="true"
    className="hidden lg:flex shrink-0 w-[304px] xl:w-[344px] min-h-0"
    style={{
      background: 'var(--fs-surface)',
      borderInlineEnd: '1px solid var(--color-border)',
    }}
  />
);

function scheduleIdleChunkWarmup(): () => void {
  const warm = () => {
    void loadWorkoutOverlays();
    void loadNumpadOverlay();
    void loadInlineRestTimer();
  };
  const win =
    typeof window !== 'undefined'
      ? (window as Window & {
          requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
          cancelIdleCallback?: (id: number) => void;
        })
      : null;
  if (win?.requestIdleCallback && win.cancelIdleCallback) {
    const handle = win.requestIdleCallback(warm, { timeout: 2500 });
    return () => win.cancelIdleCallback?.(handle);
  }
  const timer = setTimeout(warm, 1200);
  return () => clearTimeout(timer);
}

interface BuildOverlayPropsInput {
  state: ReturnType<typeof useWorkoutState>;
  derived: ReturnType<typeof useWorkoutDerived>;
  currentExercise: Exercise;
  workoutSettings: Partial<WorkoutSettings>;
  handlers: ReturnType<typeof useWorkoutHandlers>;
  telemetry: ReturnType<typeof useWorkoutLiveActions>['telemetry'];
  supersetConfirm: ReturnType<typeof useWorkoutLiveActions>['superset']['confirmSuperset'];
  preStartCloseSelector: WorkoutLiveViewProps['preStart']['handleCloseSelectorSpendingIntent'];
  finishFlow: WorkoutLiveViewProps['finishFlow'];
  onOpenPlateCalcFromNumpad: () => void;
  onApplyPlateWeight: (weight: number) => void;
}

function buildWorkoutOverlayProps({
  state,
  derived,
  currentExercise,
  workoutSettings,
  handlers,
  telemetry,
  supersetConfirm,
  preStartCloseSelector,
  finishFlow,
  onOpenPlateCalcFromNumpad,
  onApplyPlateWeight,
}: BuildOverlayPropsInput): WorkoutOverlaysProps {
  return {
    input: {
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
      onOpenPlateCalcFromNumpad,
      showPlateCalc: state.showPlateCalc,
      onClosePlateCalc: handlers.handleClosePlateCalc,
      currentSetWeight: telemetry.plateCalcInitialWeight,
      onApplyPlateWeight,
    },
    settings: {
      showSettings: state.showSettings,
      workoutSettings,
      onCloseSettings: handlers.handleCloseSettings,
      onUpdateSetting: handlers.handleUpdateSetting,
    },
    flow: {
      finishConfirm: {
        open: finishFlow.showFinishConfirm,
        intent: finishFlow.finishIntent,
        workoutStats: telemetry.workoutStats,
        onConfirm: finishFlow.handleConfirmFinish,
        onCancel: handlers.handleCancelFinish,
        onCooldown: handlers.handleCooldownFromFinish,
        saving: finishFlow.isSaving,
        saveError: finishFlow.saveError,
        shortSessionAsk: finishFlow.shortSessionAsk,
        onResolveShortSession: finishFlow.resolveShortSession,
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
        onCreateSupersetGroup: supersetConfirm,
      },
      pickers: {
        selectorOpen: state.showExerciseSelector,
        quickFormOpen: state.showQuickForm,
        onAddExercise: handlers.handleAddExercise,
        onAddExercises: handlers.handleAddExercises,
        onCloseSelector: preStartCloseSelector,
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
        customNotes: (currentExercise.programExtras?.coachingNote ??
          currentExercise.programExtras?.notes) as string | undefined,
        primaryMuscle:
          currentExercise.primaryMuscle ??
          currentExercise.targetMuscle ??
          currentExercise.muscleGroup,
        secondaryMuscles: currentExercise.secondaryMuscles,
        mechanic: currentExercise.mechanic,
        force: currentExercise.force,
        level: currentExercise.level,
        equipment: telemetry.currentEquipment,
        instructions: currentExercise.tutorialText ?? currentExercise.instructions,
        note: derived.currentSet?.notes,
        onSaveNote: handlers.handleUpdateNotes,
        onClose: handlers.handleCloseTutorial,
      },
    },
  };
}

export interface WorkoutLiveViewProps {
  currentExercise: Exercise;
  workoutSettings: Partial<WorkoutSettings>;
  displayFlags: {
    showGhostValues: boolean;
    showVolumePreview: boolean;
  };
  handlers: ReturnType<typeof useWorkoutHandlers>;
  personalExerciseLibrary: ReturnType<typeof useExerciseSuggestions>['personalExerciseLibrary'];
  nameSuggestions: ReturnType<typeof useExerciseSuggestions>['nameSuggestions'];
  preStart: Pick<
    ReturnType<typeof useWorkoutPreStart>,
    | 'hasLiveSession'
    | 'showDraftConflict'
    | 'handleResumeDraft'
    | 'handleStartNewFromTemplate'
    | 'handleCloseSelectorSpendingIntent'
  >;
  finishFlow: {
    showFinishConfirm: boolean;
    finishIntent: 'finish' | 'cancel';
    isSaving: boolean;
    saveError: string | null;
    shortSessionAsk: ReturnType<typeof useWorkoutSave>['shortSessionAsk'];
    resolveShortSession: ReturnType<typeof useWorkoutSave>['resolveShortSession'];
    handleConfirmFinish: ReturnType<typeof useWorkoutSave>['handleConfirmFinish'];
  };
}

const WorkoutLiveView: React.FC<WorkoutLiveViewProps> = ({
  currentExercise,
  workoutSettings,
  displayFlags,
  handlers,
  personalExerciseLibrary,
  nameSuggestions,
  preStart,
  finishFlow,
}) => {
  const state = useWorkoutState();
  const dispatch = useWorkoutDispatch();
  const derived = useWorkoutDerived();
  const isDesktop = useIsDesktop();

  const enableQuickWeightButtons = workoutSettings.enableQuickWeightButtons ?? true;
  const enableQuickRepsButtons = workoutSettings.enableQuickRepsButtons ?? true;
  const prCelebrationEnabled = (workoutSettings.prCelebrationIntensity ?? 'full') !== 'off';

  const {
    telemetry,
    superset,
    swipe,
    handleDismissPRCelebration,
    handleLogInterval,
    handleGuardedCompleteSet,
    handleStartNextSet,
    handleSetRestTime,
    handleStartManualRestTimer,
    handleApplyPlateWeight,
    handleOpenPlateCalcFromNumpad,
    handleRateLastCompletedSet,
    handleSwapExercise,
    handleDeleteCurrentExerciseSet,
    handlePrependWarmupSets,
  } = useWorkoutLiveActions({
    state,
    dispatch,
    derived,
    isDesktop,
    workoutSettings,
    showGhostValues: displayFlags.showGhostValues,
    hasLiveSession: preStart.hasLiveSession,
    showFinishConfirm: finishFlow.showFinishConfirm,
    handlers,
    personalExerciseLibrary,
  });

  // Pre-warm the highest-frequency live-session chunks on browser idle after initial paint
  // so first numpad tap and first rest-timer open feel instantaneous without bloating initial JS.
  useEffect(() => {
    if (import.meta.env.MODE === 'test') return;
    return scheduleIdleChunkWarmup();
  }, []);

  const prBannerMounted = useMountWhileOpen(
    prCelebrationEnabled && Boolean(state.showPRCelebration)
  );
  const draftConflictMounted = useMountWhileOpen(preStart.showDraftConflict);
  const supersetPickerMounted = useMountWhileOpen(superset.supersetPickerOpen);

  const hasAnyOverlayOpen =
    state.numpad.isOpen ||
    state.showPlateCalc ||
    state.showSettings ||
    finishFlow.showFinishConfirm ||
    finishFlow.isSaving ||
    state.isDrawerOpen ||
    state.showExerciseSelector ||
    state.showQuickForm ||
    state.showGoalSelector ||
    state.showWarmup ||
    state.showCooldown ||
    (state.showTutorial && Boolean(state.tutorialExercise));

  const overlayProps = useMemo<WorkoutOverlaysProps | null>(() => {
    if (!hasAnyOverlayOpen) return null;
    return buildWorkoutOverlayProps({
      state,
      derived,
      currentExercise,
      workoutSettings,
      handlers,
      telemetry,
      supersetConfirm: superset.confirmSuperset,
      preStartCloseSelector: preStart.handleCloseSelectorSpendingIntent,
      finishFlow,
      onOpenPlateCalcFromNumpad: handleOpenPlateCalcFromNumpad,
      onApplyPlateWeight: handleApplyPlateWeight,
    });
  }, [
    hasAnyOverlayOpen,
    state,
    derived,
    currentExercise,
    workoutSettings,
    handlers,
    telemetry,
    superset.confirmSuperset,
    preStart.handleCloseSelectorSpendingIntent,
    finishFlow,
    handleOpenPlateCalcFromNumpad,
    handleApplyPlateWeight,
  ]);

  const restTimerNode = state.restTimer.active ? (
    <React.Suspense fallback={null}>
      <InlineRestTimer
        active={state.restTimer.active}
        endTime={state.restTimer.endTime}
        totalTime={state.restTimer.totalTime}
        onSkip={handlers.handleSkipRest}
        onAddTime={handlers.handleAddRestTime}
        onSetRestTime={handleSetRestTime}
        onStartNextSet={handleStartNextSet}
        nextSetHint={telemetry.nextSetHint}
        nextSetWeight={telemetry.nextSetTargets?.weight}
        nextSetReps={telemetry.nextSetTargets?.reps}
        supersetNextExerciseName={telemetry.supersetNextExerciseName}
        lastCompletedSetRpe={telemetry.lastCompletedWorkingSet?.rpe ?? null}
        onRateLastSet={telemetry.lastCompletedWorkingSet ? handleRateLastCompletedSet : undefined}
        isPaused={state.isPaused}
        totalVolume={derived.totalVolume}
        completedWorkingSets={telemetry.completedWorkingSets}
        totalWorkingSets={telemetry.totalWorkingSets}
      />
    </React.Suspense>
  ) : null;

  return (
    <div
      className={cn(
        'relative flex flex-col h-screen h-[100dvh] font-sans transition-colors duration-500'
      )}
      style={{ background: 'var(--fs-bg)', color: 'var(--fs-ink)' }}
    >
      <ProgressBar progress={derived.progressPercent} />
      <WorkoutAriaLive />

      {prBannerMounted && (
        <React.Suspense fallback={null}>
          <PRCelebrationBanner
            pr={prCelebrationEnabled ? state.showPRCelebration : null}
            onDismiss={handleDismissPRCelebration}
          />
        </React.Suspense>
      )}

      {draftConflictMounted && (
        <React.Suspense fallback={null}>
          <DraftConflictDialog
            isOpen={preStart.showDraftConflict}
            onResume={preStart.handleResumeDraft}
            onStartNew={preStart.handleStartNewFromTemplate}
          />
        </React.Suspense>
      )}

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
          isSaving={finishFlow.isSaving}
          restTimerActive={state.restTimer.active}
          onStartRestTimer={handleStartManualRestTimer}
          showVolumePreview={displayFlags.showVolumePreview}
          totalVolume={derived.totalVolume}
          completedWorkingSets={telemetry.completedWorkingSets}
          totalWorkingSets={telemetry.totalWorkingSets}
          currentExerciseVolume={telemetry.currentExerciseVolume}
          restTimerSlot={isDesktop ? null : restTimerNode}
        />

        <div
          className="flex-1 min-h-0 flex items-stretch w-full max-w-[1360px] mx-auto"
          onPointerDown={isDesktop ? undefined : swipe.handleSwipePointerDown}
          onPointerMove={isDesktop ? undefined : swipe.handleSwipePointerMove}
          onPointerUp={isDesktop ? undefined : swipe.handleSwipePointerEnd}
          onPointerCancel={isDesktop ? undefined : swipe.handleSwipePointerEnd}
          style={{ touchAction: 'pan-y', overscrollBehavior: 'contain', overflow: 'hidden' }}
        >
          {isDesktop && (
            <React.Suspense fallback={DESKTOP_RAIL_FALLBACK}>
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
            </React.Suspense>
          )}
          <div className="flex-1 min-w-0 min-h-0 flex flex-col overflow-hidden">
            {isDesktop ? restTimerNode : null}
            <ExerciseDisplay
              exercise={currentExercise}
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
              showGhostValues={displayFlags.showGhostValues}
              showVolumePreview={displayFlags.showVolumePreview}
              enableQuickWeightButtons={enableQuickWeightButtons}
              enableQuickRepsButtons={enableQuickRepsButtons}
              weightIncrement={workoutSettings.weightIncrementAmount ?? 2.5}
              supersetGroups={state.supersetGroups}
              onCreateSuperset={superset.openSupersetPicker}
              onRemoveSuperset={superset.handleRemoveSuperset}
              onToggleTechnique={handlers.handleToggleTechnique}
              onAddWarmupRamp={handlers.handleAddWarmupRamp}
              onPrependWarmupSets={handlePrependWarmupSets}
              onOpenPlateCalc={handlers.handleOpenPlateCalc}
              onSwapExercise={handleSwapExercise}
              onOpenAICoach={handlers.handleOpenTutorial}
              equipment={telemetry.currentEquipment}
              onLogInterval={handleLogInterval}
              onDeleteSet={handleDeleteCurrentExerciseSet}
            />
          </div>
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
        />
      </div>

      {overlayProps && (
        <React.Suspense fallback={null}>
          <WorkoutOverlays
            input={overlayProps.input}
            settings={overlayProps.settings}
            flow={overlayProps.flow}
          />
        </React.Suspense>
      )}

      {supersetPickerMounted && (
        <React.Suspense fallback={null}>
          <SupersetPicker
            isOpen={superset.supersetPickerOpen}
            exercises={state.exercises}
            anchorExerciseId={superset.supersetAnchorId}
            existingGroups={state.supersetGroups}
            onConfirm={superset.confirmSuperset}
            onClose={superset.closeSupersetPicker}
          />
        </React.Suspense>
      )}
    </div>
  );
};

export default React.memo(WorkoutLiveView);
