// Pre-start screens (PreWorkoutScreen + planning table + empty-start overlays)
// extracted from ActiveWorkoutNew so the live workout shell stays lean.
import React from 'react';
import type { ActiveExercise, Exercise, WorkoutSettings } from '../../../types';
import OverlayLoader from '../components/ui/OverlayLoader';
import PreWorkoutScreen from '../states/PreWorkoutScreen';

const ExerciseSelector = React.lazy(() => import('../ExerciseSelector'));
const QuickExerciseForm = React.lazy(() => import('../QuickExerciseForm'));
const WorkoutPlanScreen = React.lazy(() => import('../states/WorkoutPlanScreen'));

export interface WorkoutPreStartFlags {
  planningMode: boolean;
  showGhostValues: boolean;
  hasCoachProgram: boolean;
  isStartingCoachProgram: boolean;
  hasProgram: boolean;
  isStartingProgram: boolean;
  showExerciseSelector: boolean;
  showQuickForm: boolean;
}

interface WorkoutPreStartViewProps {
  flags: WorkoutPreStartFlags;
  planDraft: ActiveExercise[];
  workoutSettings: Partial<WorkoutSettings>;
  onStartPlan: (exercises: ActiveExercise[]) => void;
  onCancelPlan: () => void;
  onChangeDefaultRestTime: (seconds: number) => void;
  coachProgramTitle: string | null;
  onStartCoachProgram: () => void;
  programTitle: string | null;
  programSubtitle: string | null;
  onStartProgram: () => void;
  onStartWorkout: () => void;
  onCancelPreWorkout: () => void;
  onSelectTemplate: (templateId: string) => void;
  onAddExercise: (ex: Exercise) => void;
  onAddExercises: (exs: Exercise[]) => void;
  onCloseSelector: () => void;
  onOpenQuickForm: () => void;
  onCloseQuickForm: () => void;
  onPlanRequested: (exercises: ActiveExercise[]) => void;
}

const WorkoutPreStartView: React.FC<WorkoutPreStartViewProps> = ({
  flags,
  planDraft,
  workoutSettings,
  onStartPlan,
  onCancelPlan,
  onChangeDefaultRestTime,
  coachProgramTitle,
  onStartCoachProgram,
  programTitle,
  programSubtitle,
  onStartProgram,
  onStartWorkout,
  onCancelPreWorkout,
  onSelectTemplate,
  onAddExercise,
  onAddExercises,
  onCloseSelector,
  onOpenQuickForm,
  onCloseQuickForm,
  onPlanRequested,
}) => {
  if (flags.planningMode) {
    return (
      <React.Suspense fallback={<OverlayLoader />}>
        <WorkoutPlanScreen
          initialExercises={planDraft}
          defaultSets={workoutSettings.defaultSets ?? 3}
          weightIncrement={workoutSettings.weightIncrementAmount ?? 2.5}
          goal={workoutSettings.defaultWorkoutGoal}
          oledMode={!!workoutSettings.oledMode}
          showGhostValues={flags.showGhostValues}
          onStart={onStartPlan}
          onCancel={onCancelPlan}
        />
      </React.Suspense>
    );
  }

  return (
    <>
      <PreWorkoutScreen
        oledMode={!!workoutSettings.oledMode}
        defaultRestTime={workoutSettings.defaultRestTime ?? 90}
        onChangeDefaultRestTime={onChangeDefaultRestTime}
        coachProgramTitle={coachProgramTitle}
        hasCoachProgram={flags.hasCoachProgram}
        isStartingCoachProgram={flags.isStartingCoachProgram}
        onStartCoachProgram={onStartCoachProgram}
        hasProgram={flags.hasProgram}
        programTitle={programTitle}
        programSubtitle={programSubtitle}
        isStartingProgram={flags.isStartingProgram}
        onStartProgram={onStartProgram}
        onStartWorkout={onStartWorkout}
        onCancel={onCancelPreWorkout}
        onSelectTemplate={onSelectTemplate}
      />

      {(flags.showExerciseSelector || flags.showQuickForm) && (
        <React.Suspense fallback={null}>
          {flags.showExerciseSelector && (
            <ExerciseSelector
              isOpen={true}
              onSelect={onAddExercise}
              onSelectMany={onAddExercises}
              onClose={onCloseSelector}
              onCreateNew={onOpenQuickForm}
              goal={workoutSettings.defaultWorkoutGoal}
              onPlanRequested={onPlanRequested}
            />
          )}

          {flags.showQuickForm && (
            <QuickExerciseForm onAdd={onAddExercise} onClose={onCloseQuickForm} />
          )}
        </React.Suspense>
      )}
    </>
  );
};

export default React.memo(WorkoutPreStartView);
