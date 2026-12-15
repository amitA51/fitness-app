import React, { useCallback, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { showToast } from '../../../components/ui/GlobalToast';
import { createWorkoutTemplate } from '../../../services/dataService';
import type { WorkoutExercise, WorkoutSession, WorkoutSet } from '../../../types';
import { logger } from '../../../utils/logger';
import { splitExerciseName } from '../core/exerciseDisplayName';

// Lazy loaded
const WorkoutSummary = React.lazy(() => import('../WorkoutSummary'));

interface WorkoutSummaryViewProps {
  completedSession: WorkoutSession;
  onExit: () => void;
}

const clearActiveWorkoutDraft = (): void => {
  try {
    localStorage.removeItem('active_workout_v3_state');
  } catch {
    // Ignore restricted storage environments
  }
};

/**
 * Derive representative working-set reps from a completed exercise: takes the
 * median of positive logged reps (falling back to the first positive value, or
 * 0 for cardio/timed/unlogged sets). Never fabricates a hardcoded 10.
 */
function deriveWorkingTargetReps(workingSets: readonly WorkoutSet[]): number {
  const positiveReps = workingSets
    .flatMap((s) =>
      typeof s.reps === 'number' && Number.isFinite(s.reps) && s.reps > 0 ? [s.reps] : []
    )
    .sort((a, b) => a - b);
  if (positiveReps.length === 0) return 0;
  const mid = Math.floor(positiveReps.length / 2);
  return positiveReps[mid] ?? positiveReps[0] ?? 0;
}

// Maps the completed session into a createWorkoutTemplate payload. Shared by the
// "save as template" and "חזרו על האימון" (do it again) actions so the two can
// never drift. Excludes warmup/skipped sets when deriving targetSets and
// targetReps so saved templates faithfully reflect the working prescription.
const buildTemplatePayload = (
  completedSession: WorkoutSession,
  isFavorite: boolean
): Parameters<typeof createWorkoutTemplate>[0] => {
  const firstExerciseName = completedSession.exercises?.[0]?.name;
  const templateTitle = firstExerciseName
    ? splitExerciseName(firstExerciseName).primary
    : 'אימון שמור';

  return {
    name: templateTitle,
    description: '',
    exercises: (completedSession.exercises || []).map((ex: WorkoutExercise, idx: number) => {
      const allSets = ex.sets ?? [];
      const completedWorking = allSets.filter(
        (s) => !s.isWarmup && !s.skipped && (Boolean(s.completedAt) || s.isCompleted)
      );
      const workingSets =
        completedWorking.length > 0
          ? completedWorking
          : allSets.filter((s) => !s.isWarmup && !s.skipped);
      const targetSets = Math.max(1, workingSets.length);
      const targetReps = deriveWorkingTargetReps(workingSets);

      return {
        id: ex.id || `ex_${idx}`,
        exerciseId: ex.exerciseId || ex.id || `exercise_${idx}`,
        exerciseName: ex.exerciseName || ex.name || 'תרגיל',
        targetMuscle: ex.muscleGroup || ex.targetMuscle || 'Other',
        targetSets,
        targetReps,
        targetWeight: null,
        restSeconds: ex.targetRestTime || ex.restSeconds || 90,
        order: idx,
        notes: ex.notes ?? '',
        name: ex.name,
        muscleGroup: ex.muscleGroup,
        targetRestTime: ex.targetRestTime,
        ...(ex.tempo ? { tempo: ex.tempo } : {}),
        ...(ex.programExtras ? { programExtras: ex.programExtras } : {}),
        sets: workingSets.map((s) => ({
          reps: s.reps,
          weight: s.weight,
        })),
      };
    }),
    muscleGroups: Array.from(
      new Set(
        (completedSession.exercises || []).flatMap((e: WorkoutExercise) =>
          e.muscleGroup ? [e.muscleGroup] : []
        )
      )
    ),
    isBuiltin: false,
    updatedAt: new Date().toISOString(),
    lastUsed: null,
    timesUsed: 0,
    isFavorite,
  };
};

const WorkoutSummaryView: React.FC<WorkoutSummaryViewProps> = ({ completedSession, onExit }) => {
  const navigate = useNavigate();
  const [templateSaved, setTemplateSaved] = useState(false);
  const savingRef = useRef(false);

  const handleSaveAsTemplate = useCallback(async (): Promise<void> => {
    if (savingRef.current || templateSaved) return;
    savingRef.current = true;
    try {
      await createWorkoutTemplate(buildTemplatePayload(completedSession, false));
      setTemplateSaved(true);
      showToast('התבנית נשמרה', 'success');
    } catch (err) {
      logger.workout?.error?.('Failed to save workout as template', err);
      showToast('שמירת התבנית נכשלה. בדקו את החיבור ונסו שוב.', { variant: 'error' });
    } finally {
      savingRef.current = false;
    }
  }, [completedSession, templateSaved]);

  const handleRepeatWorkout = useCallback(() => {
    createWorkoutTemplate(buildTemplatePayload(completedSession, true)).catch((err) => {
      logger.workout?.warn?.('Repeat-workout template seed failed; session continues', err);
    });
  }, [completedSession]);

  const handleCloseSummary = useCallback(() => {
    clearActiveWorkoutDraft();
    onExit();
  }, [onExit]);

  const handleViewProgress = useCallback(() => {
    clearActiveWorkoutDraft();
    navigate('/progress', { state: { tab: 'workouts' } });
  }, [navigate]);

  return (
    <React.Suspense
      fallback={
        <div
          className="fixed inset-0 z-overlay flex items-center justify-center"
          style={{ background: 'var(--fs-bg)' }}
        >
          <div className="text-[15px] font-medium tracking-[-0.01em] text-[var(--fs-muted)] [font-family:var(--font-body)]">
            טוען סיכום…
          </div>
        </div>
      }
    >
      <WorkoutSummary
        isOpen={true}
        session={completedSession}
        onClose={handleCloseSummary}
        onViewProgress={handleViewProgress}
        onSaveAsTemplate={templateSaved ? undefined : handleSaveAsTemplate}
        onRepeatWorkout={handleRepeatWorkout}
      />
    </React.Suspense>
  );
};

export default React.memo(WorkoutSummaryView);
