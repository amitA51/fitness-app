import React, { useCallback, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { showToast } from '../../../components/ui/GlobalToast';
import { createWorkoutTemplate } from '../../../services/dataService';
import type { WorkoutExercise, WorkoutSession, WorkoutSet } from '../../../types';
import { logger } from '../../../utils/logger';

// Lazy loaded
const WorkoutSummary = React.lazy(() => import('../WorkoutSummary'));

interface WorkoutSummaryViewProps {
  completedSession: WorkoutSession;
  onExit: () => void;
}

/**
 * Derive representative working-set reps from a completed exercise: takes the
 * median of positive logged reps (falling back to the first positive value, or
 * 0 for cardio/timed/unlogged sets). Never fabricates a hardcoded 10.
 */
function deriveWorkingTargetReps(workingSets: readonly WorkoutSet[]): number {
  const positiveReps = workingSets
    .map((s) => s.reps)
    .filter((r): r is number => typeof r === 'number' && Number.isFinite(r) && r > 0)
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
): Parameters<typeof createWorkoutTemplate>[0] => ({
  name: completedSession.exercises?.[0]?.name || 'אימון שמור',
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
      (completedSession.exercises || [])
        .map((e: WorkoutExercise) => e.muscleGroup)
        .filter(Boolean) as string[]
    )
  ),
  isBuiltin: false,
  updatedAt: new Date().toISOString(),
  lastUsed: null,
  timesUsed: 0,
  isFavorite,
});

const WorkoutSummaryView: React.FC<WorkoutSummaryViewProps> = ({ completedSession, onExit }) => {
  const navigate = useNavigate();
  // Once a template was saved, the action is hidden — repeat taps were
  // silently creating duplicate templates.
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

  // "חזרו על האימון" — pre-seed the next session as a FAVORITE template
  // (best-effort, fire and forget) so it surfaces in the PreWorkoutScreen
  // "התבניות שלך" row. WorkoutSummary.handleRepeat already runs onClose() right
  // after this, and onClose clears the active-workout draft + calls onExit — so
  // we must NOT exit here (that would double-fire).
  const handleRepeatWorkout = useCallback(() => {
    createWorkoutTemplate(buildTemplatePayload(completedSession, true)).catch((err) => {
      logger.workout?.warn?.('Repeat-workout template seed failed; session continues', err);
    });
  }, [completedSession]);

  return (
    <React.Suspense
      fallback={
        <div
          className="fixed inset-0 z-overlay flex items-center justify-center"
          style={{ background: 'var(--fs-bg)' }}
        >
          <div
            style={{
              color: 'var(--fs-muted)',
              fontFamily: 'var(--font-body)',
              fontSize: 15,
              fontWeight: 500,
              letterSpacing: '-0.01em',
            }}
          >
            טוען סיכום…
          </div>
        </div>
      }
    >
      <WorkoutSummary
        isOpen={true}
        session={completedSession}
        onClose={() => {
          localStorage.removeItem('active_workout_v3_state');
          onExit();
        }}
        onViewProgress={() => {
          // Same draft cleanup as onClose, but land on the trend the session
          // just moved (Progress → Workouts) instead of going home, closing the
          // workout → progress loop at its teachable moment.
          localStorage.removeItem('active_workout_v3_state');
          navigate('/progress', { state: { tab: 'workouts' } });
        }}
        onSaveAsTemplate={templateSaved ? undefined : handleSaveAsTemplate}
        onRepeatWorkout={handleRepeatWorkout}
      />
    </React.Suspense>
  );
};

export default React.memo(WorkoutSummaryView);
