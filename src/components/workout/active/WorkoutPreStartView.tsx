// Pre-start screens (PreWorkoutScreen + planning table + empty-start overlays)
// extracted from ActiveWorkoutNew so the live workout shell stays lean.
import React from 'react';
import type { ActiveExercise, Exercise, WorkoutSettings } from '../../../types';
import OverlayLoader from '../components/ui/OverlayLoader';
import PreWorkoutScreen from '../states/PreWorkoutScreen';

const ExerciseSelector = React.lazy(() => import('../ExerciseSelector'));
const QuickExerciseForm = React.lazy(() => import('../QuickExerciseForm'));
const WorkoutPlanScreen = React.lazy(() => import('../states/WorkoutPlanScreen'));

interface WorkoutPreStartViewProps {
  planningMode: boolean;
  planDraft: ActiveExercise[];
  workoutSettings: Partial<WorkoutSettings>;
  showGhostValues: boolean;
  onStartPlan: (exercises: ActiveExercise[]) => void;
  onCancelPlan: () => void;
  onChangeDefaultRestTime: (seconds: number) => void;
  coachProgramTitle: string | null;
  hasCoachProgram: boolean;
  isStartingCoachProgram: boolean;
  onStartCoachProgram: () => void;
  hasProgram: boolean;
  programTitle: string | null;
  programSubtitle: string | null;
  isStartingProgram: boolean;
  onStartProgram: () => void;
  onStartWorkout: () => void;
  onCancelPreWorkout: () => void;
  onSelectTemplate: (templateId: string) => void;
  showExerciseSelector: boolean;
  showQuickForm: boolean;
  onAddExercise: (ex: Exercise) => void;
  onAddExercises: (exs: Exercise[]) => void;
  onCloseSelector: () => void;
  onOpenQuickForm: () => void;
  onCloseQuickForm: () => void;
  onPlanRequested: (exercises: ActiveExercise[]) => void;
}

const WorkoutPreStartView: React.FC<WorkoutPreStartViewProps> = ({
  planningMode,
  planDraft,
  workoutSettings,
  showGhostValues,
  onStartPlan,
  onCancelPlan,
  onChangeDefaultRestTime,
  coachProgramTitle,
  hasCoachProgram,
  isStartingCoachProgram,
  onStartCoachProgram,
  hasProgram,
  programTitle,
  programSubtitle,
  isStartingProgram,
  onStartProgram,
  onStartWorkout,
  onCancelPreWorkout,
  onSelectTemplate,
  showExerciseSelector,
  showQuickForm,
  onAddExercise,
  onAddExercises,
  onCloseSelector,
  onOpenQuickForm,
  onCloseQuickForm,
  onPlanRequested,
}) => {
  if (planningMode) {
    return (
      <React.Suspense fallback={<OverlayLoader />}>
        <WorkoutPlanScreen
          initialExercises={planDraft}
          defaultSets={workoutSettings.defaultSets ?? 3}
          weightIncrement={workoutSettings.weightIncrementAmount ?? 2.5}
          goal={workoutSettings.defaultWorkoutGoal}
          oledMode={!!workoutSettings.oledMode}
          showGhostValues={showGhostValues}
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
        hasCoachProgram={hasCoachProgram}
        isStartingCoachProgram={isStartingCoachProgram}
        onStartCoachProgram={onStartCoachProgram}
        hasProgram={hasProgram}
        programTitle={programTitle}
        programSubtitle={programSubtitle}
        isStartingProgram={isStartingProgram}
        onStartProgram={onStartProgram}
        onStartWorkout={onStartWorkout}
        onCancel={onCancelPreWorkout}
        onSelectTemplate={onSelectTemplate}
      />

      {(showExerciseSelector || showQuickForm) && (
        <React.Suspense fallback={null}>
          {showExerciseSelector && (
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

          {showQuickForm && <QuickExerciseForm onAdd={onAddExercise} onClose={onCloseQuickForm} />}
        </React.Suspense>
      )}
    </>
  );
};

export default React.memo(WorkoutPreStartView);
