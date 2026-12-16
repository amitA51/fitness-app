// WorkoutFlowOverlays — session-flow overlays for the active workout.
// Structured into cohesive config slices instead of stacking flat boolean flags.

import React from 'react';
import type { Exercise, WorkoutGoal } from '../../../types';
import OverlayLoader from '../components/ui/OverlayLoader';
import OverlayErrorBoundary from '../core/OverlayErrorBoundary';
import type { SupersetGroup } from '../core/workoutTypes';

const ConfirmExitOverlay = React.lazy(() => import('../overlays/ConfirmExitOverlay'));
const ExerciseSelector = React.lazy(() => import('../ExerciseSelector'));
const QuickExerciseForm = React.lazy(() => import('../QuickExerciseForm'));
const WorkoutGoalSelector = React.lazy(() => import('../WorkoutGoalSelector'));
const WarmupCooldownFlow = React.lazy(() => import('../WarmupCooldownFlow'));
const ExerciseReorder = React.lazy(() => import('../ExerciseReorder'));
const ExerciseTutorial = React.lazy(() => import('../ExerciseTutorial'));

export interface FinishConfirmOverlayConfig {
  open: boolean;
  intent: 'finish' | 'cancel';
  workoutStats: {
    completedSets: number;
    totalVolume: number;
    duration: string;
    pendingSets?: number;
  };
  onConfirm: () => void;
  onCancel: () => void;
  onCooldown: () => void;
  saving: boolean;
  saveError: string | null;
  shortSessionAsk?: boolean;
  onResolveShortSession?: (record: boolean) => void;
}

export interface DrawerOverlayConfig {
  open: boolean;
  exercises: Exercise[];
  currentExerciseIndex: number;
  onReorder: (newOrder: Exercise[]) => void;
  onSelectExercise: (idx: number) => void;
  onRemoveExercise: (idx: number) => void;
  onEditSet: (
    exerciseIndex: number,
    setIndex: number,
    updates: { weight?: number; reps?: number }
  ) => void;
  onDeleteSet: (exerciseIndex: number, setIndex: number) => void;
  onClose: () => void;
  supersetGroups?: SupersetGroup[];
  onCreateSupersetGroup?: (exerciseIds: string[]) => void;
}

export interface PickerOverlaysConfig {
  selectorOpen: boolean;
  quickFormOpen: boolean;
  onAddExercise: (ex: Exercise) => void;
  onAddExercises?: (exercises: Exercise[]) => void;
  onCloseSelector: () => void;
  onOpenQuickForm: () => void;
  onCloseQuickForm: () => void;
  defaultWorkoutGoal?: WorkoutGoal;
}

export interface FlowModalsConfig {
  goalOpen: boolean;
  warmupOpen: boolean;
  cooldownOpen: boolean;
  onGoalSelect: (goal: WorkoutGoal) => void;
  onCloseGoal: () => void;
  onWarmupComplete: () => void;
  onWarmupSkip: () => void;
  onCooldownComplete: () => void;
  onCooldownSkip: () => void;
}

export interface TutorialOverlayConfig {
  open: boolean;
  exercise: string | null;
  customNotes?: string;
  primaryMuscle?: string;
  secondaryMuscles?: string[];
  mechanic?: string;
  force?: string;
  level?: string;
  equipment?: string;
  instructions?: string;
  note?: string;
  onSaveNote?: (note: string) => void;
  onClose: () => void;
}

export interface WorkoutFlowOverlaysProps {
  finishConfirm: FinishConfirmOverlayConfig;
  drawer: DrawerOverlayConfig;
  pickers: PickerOverlaysConfig;
  flowModals: FlowModalsConfig;
  tutorial: TutorialOverlayConfig;
}

const WorkoutFlowOverlays: React.FC<WorkoutFlowOverlaysProps> = ({
  finishConfirm,
  drawer,
  pickers,
  flowModals,
  tutorial,
}) => {
  const anyFlowOpen =
    finishConfirm.open ||
    finishConfirm.saving ||
    drawer.open ||
    pickers.selectorOpen ||
    pickers.quickFormOpen ||
    flowModals.goalOpen ||
    flowModals.warmupOpen ||
    flowModals.cooldownOpen ||
    (tutorial.open && Boolean(tutorial.exercise));

  if (!anyFlowOpen) return null;

  return (
    <>
      {finishConfirm.open && (
        <React.Suspense fallback={null}>
          <ConfirmExitOverlay
            isOpen={finishConfirm.open}
            intent={finishConfirm.intent}
            workoutStats={finishConfirm.workoutStats}
            onConfirm={finishConfirm.onConfirm}
            onCancel={finishConfirm.onCancel}
            onCooldown={finishConfirm.onCooldown}
            isSaving={finishConfirm.saving}
            saveError={finishConfirm.saveError}
            shortSessionAsk={finishConfirm.shortSessionAsk ?? false}
            onProceedWithSave={finishConfirm.onResolveShortSession}
          />
        </React.Suspense>
      )}

      {drawer.open && (
        <React.Suspense fallback={null}>
          <ExerciseReorder
            exercises={drawer.exercises}
            currentIndex={drawer.currentExerciseIndex}
            onReorder={drawer.onReorder}
            onSelectExercise={drawer.onSelectExercise}
            onDeleteExercise={drawer.onRemoveExercise}
            onEditSet={drawer.onEditSet}
            onDeleteSet={drawer.onDeleteSet}
            supersetGroups={drawer.supersetGroups}
            onCreateSupersetGroup={drawer.onCreateSupersetGroup}
            onClose={drawer.onClose}
          />
        </React.Suspense>
      )}

      {pickers.selectorOpen && (
        <React.Suspense fallback={null}>
          <ExerciseSelector
            isOpen={true}
            onSelect={pickers.onAddExercise}
            onSelectMany={pickers.onAddExercises}
            onClose={pickers.onCloseSelector}
            onCreateNew={pickers.onOpenQuickForm}
            goal={pickers.defaultWorkoutGoal}
          />
        </React.Suspense>
      )}

      {pickers.quickFormOpen && (
        <React.Suspense fallback={null}>
          <QuickExerciseForm onAdd={pickers.onAddExercise} onClose={pickers.onCloseQuickForm} />
        </React.Suspense>
      )}

      {flowModals.goalOpen && (
        <React.Suspense fallback={null}>
          <WorkoutGoalSelector
            onSelect={flowModals.onGoalSelect}
            onClose={flowModals.onCloseGoal}
          />
        </React.Suspense>
      )}

      {flowModals.warmupOpen && (
        <React.Suspense fallback={null}>
          <WarmupCooldownFlow
            type="warmup"
            onComplete={flowModals.onWarmupComplete}
            onSkip={flowModals.onWarmupSkip}
          />
        </React.Suspense>
      )}

      {flowModals.cooldownOpen && (
        <React.Suspense fallback={null}>
          <WarmupCooldownFlow
            type="cooldown"
            onComplete={flowModals.onCooldownComplete}
            onSkip={flowModals.onCooldownSkip}
          />
        </React.Suspense>
      )}

      {tutorial.open && tutorial.exercise && (
        <OverlayErrorBoundary fallbackLabel="המדריך לא נפתח" onDismiss={tutorial.onClose}>
          <React.Suspense fallback={null}>
            <ExerciseTutorial
              isOpen={true}
              exerciseName={tutorial.exercise}
              customNotes={tutorial.customNotes}
              primaryMuscle={tutorial.primaryMuscle}
              secondaryMuscles={tutorial.secondaryMuscles}
              mechanic={tutorial.mechanic}
              force={tutorial.force}
              level={tutorial.level}
              equipment={tutorial.equipment}
              instructions={tutorial.instructions}
              note={tutorial.note}
              onSaveNote={tutorial.onSaveNote}
              onClose={tutorial.onClose}
            />
          </React.Suspense>
        </OverlayErrorBoundary>
      )}

      {finishConfirm.saving && <OverlayLoader />}
    </>
  );
};

export default React.memo(WorkoutFlowOverlays);
