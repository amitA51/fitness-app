import { useEffect, useRef } from 'react';
import { showToast } from '../../../components/ui/GlobalToast';
import { getPersonalExercises, getWorkoutTemplate } from '../../../services/dataService';
import { normalizeExerciseName } from '../../../services/prService';
import type { Exercise, WorkoutSettings, WorkoutTemplateExercise } from '../../../types';
import { createWorkoutSet } from '../../../types';
import { cardioSnapshot } from '../../../utils/cardio';
import { triggerHaptic } from '../../../utils/haptics';
import { type ExerciseModeLike, isTimedHoldExercise } from '../core/exerciseModes';
import type { WorkoutAction } from '../core/workoutTypes';

/** A usable positive load in kg, else 0. Template JSON may carry null / NaN / negatives. */
const positiveKg = (value: number | null | undefined): number =>
  typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0;

/**
 * The load a template prescribes for working set `index`: that set's own
 * stored weight when positive, else the exercise-level `targetWeight`, else 0
 * (the trainee decides). Warm-up sets never take it; they stay at 0.
 *
 * Shared by both template-start paths (this runner and the exercise selector's
 * template tab) so a template opens with the same numbers either way.
 */
export function prescribedSetWeight(
  ex: Pick<WorkoutTemplateExercise, 'targetWeight' | 'sets'>,
  index: number
): number {
  return positiveKg(ex.sets?.[index]?.weight) || positiveKg(ex.targetWeight);
}

/**
 * The explicit load set for the whole exercise (`targetWeight > 0`), else
 * undefined. Only the coach's ProgramBuilder writes a positive `targetWeight`
 * (the template editor, "save as template", the built-ins and the program
 * catalogue all write null), so this is what marks a coach's prescription on
 * the live exercise: the set screen names its source and the app's own
 * progression chip steps aside for it.
 */
export function prescribedTargetWeight(
  ex: Pick<WorkoutTemplateExercise, 'targetWeight'>
): number | undefined {
  const kg = positiveKg(ex.targetWeight);
  return kg > 0 ? kg : undefined;
}

/**
 * How each library exercise is performed (hold / bodyweight), keyed by its
 * normalized name. Template exercises carry only a name, so a plank in a
 * template would otherwise open as "60 reps". Never blocks the load: any read
 * failure just means no hold detection for this template.
 */
export const loadLibraryModes = async (): Promise<Map<string, ExerciseModeLike>> => {
  const modes = new Map<string, ExerciseModeLike>();
  try {
    const library = await getPersonalExercises();
    for (const pe of library ?? []) {
      const key = normalizeExerciseName(pe.name);
      if (!key || modes.has(key)) continue;
      modes.set(key, {
        isTimed: pe.isTimed,
        force: pe.force,
        tempo: pe.tempo,
        equipment: pe.equipment,
      });
    }
  } catch {
    // Library unavailable — templates load exactly as before.
  }
  return modes;
};

/**
 * Single source of truth for materializing template exercises into live
 * workout exercises (shared by initial template launch and ExerciseSelector's
 * template picker so both honor targetSets, targetReps, warmups, equipment,
 * cardioSnapshot, timed holds, notes, and programExtras identically).
 */
export function materializeTemplateExercises(
  templateExercises: WorkoutTemplateExercise[],
  libraryModes: Map<string, ExerciseModeLike>
): Exercise[] {
  const loaded: Exercise[] = [];
  for (const ex of templateExercises) {
    const isProgram = !!ex.programExtras;
    const setCount = Math.max(1, ex.targetSets ?? ex.sets?.length ?? 1);
    const cardio = cardioSnapshot({ name: ex.name, exerciseName: ex.exerciseName });
    const libMode = libraryModes.get(normalizeExerciseName(ex.name || ex.exerciseName));
    const mode: ExerciseModeLike = {
      isTimed: libMode?.isTimed,
      force: libMode?.force,
      tempo: ex.tempo ?? libMode?.tempo,
      equipment: libMode?.equipment,
    };
    const timed = !cardio.trackingType && isTimedHoldExercise(mode);
    const defaultReps = cardio.trackingType || timed ? 0 : (ex.targetReps ?? 0);
    const holdSec = timed ? (ex.targetDurationSec ?? ex.targetReps ?? 0) : 0;
    const warmupCount = isProgram ? (ex.programExtras?.warmupSets ?? 0) : 0;
    const isCardio = !!cardio.trackingType;
    const targetWeight = isCardio ? undefined : prescribedTargetWeight(ex);
    const workingSets = Array.from({ length: setCount }, (_, i) => {
      const perSetReps = ex.sets?.[i]?.reps;
      const setReps =
        isCardio || timed
          ? 0
          : typeof perSetReps === 'number' && Number.isFinite(perSetReps) && perSetReps > 0
            ? perSetReps
            : defaultReps;
      return createWorkoutSet({
        reps: setReps,
        weight: isCardio ? 0 : prescribedSetWeight(ex, i),
        ...(timed ? { duration: holdSec } : {}),
      });
    });
    const warmupSets = Array.from({ length: warmupCount }, () =>
      createWorkoutSet({ reps: 0, weight: 0, isWarmup: true })
    );
    const exercise: Exercise = {
      id:
        typeof crypto !== 'undefined' && 'randomUUID' in crypto
          ? `ex-${crypto.randomUUID()}`
          : `ex-${Date.now()}-${Math.random().toString(16).slice(2)}`,
      name: ex.name || ex.exerciseName || 'Unknown',
      exerciseName: ex.exerciseName || ex.name,
      muscleGroup: ex.muscleGroup,
      targetMuscle: ex.targetMuscle,
      targetRestTime: ex.targetRestTime || ex.restSeconds || 90,
      notes: isProgram ? ex.notes : ex.notes || undefined,
      programExtras: ex.programExtras,
      sets: [...warmupSets, ...workingSets],
      ...cardio,
      ...(timed ? { isTimed: true } : {}),
      ...(mode.equipment ? { equipment: mode.equipment } : {}),
      ...(ex.tempo ? { tempo: ex.tempo } : {}),
      ...(ex.targetDurationSec ? { targetDurationSec: ex.targetDurationSec } : {}),
      ...(ex.targetDistanceKm ? { targetDistanceKm: ex.targetDistanceKm } : {}),
      ...(targetWeight ? { targetWeight } : {}),
    };
    loaded.push(exercise);
  }
  return loaded;
}

interface UseWorkoutEffectsOptions {
  dispatch: React.Dispatch<WorkoutAction>;
  exercises: Exercise[];
  currentExerciseIndex: number;
  workoutSettings: Partial<WorkoutSettings>;
  showGoalSelector: boolean;
  showWarmup: boolean;
  showCooldown: boolean;
  showExerciseSelector: boolean;
  showQuickForm: boolean;
  initialTemplateId?: string;
  preWorkoutScreenShown: boolean;
  setPreWorkoutScreenShown?: (v: boolean) => void;
  // Derived
  completedSetsCount: number;
  currentExercise: Exercise | null | undefined;
  // Settings — keepScreenAwake kept optional for backward-compat callers/tests;
  // Screen Wake Lock ownership is consolidated exclusively in WorkoutProvider.
  keepScreenAwake?: () => (() => void) | undefined;
  announceSetComplete: (nextExerciseName?: string) => void;
  pendingTimeouts: React.MutableRefObject<ReturnType<typeof setTimeout>[]>;
}

export function useWorkoutEffects({
  dispatch,
  exercises,
  currentExerciseIndex,
  workoutSettings,
  showGoalSelector,
  showWarmup,
  showCooldown,
  showExerciseSelector,
  showQuickForm,
  initialTemplateId,
  preWorkoutScreenShown,
  completedSetsCount,
  currentExercise,
  announceSetComplete,
  pendingTimeouts,
}: UseWorkoutEffectsOptions) {
  // Track last announced set count to avoid re-announcing on re-renders
  const lastAnnouncedSetsRef = useRef(0);

  // Cleanup pending timeouts on unmount
  useEffect(
    () => () => {
      pendingTimeouts.current.forEach(clearTimeout);
    },
    [pendingTimeouts]
  );

  // Voice announcement: set complete + next exercise name
  useEffect(() => {
    const count = completedSetsCount;
    if (count === 0 || count === lastAnnouncedSetsRef.current) return;
    lastAnnouncedSetsRef.current = count;

    if (!currentExercise) return;

    const currentSets = currentExercise.sets || [];
    const hasMoreSets = currentSets.some((s) => !s.completedAt);

    if (!hasMoreSets) {
      const nextExercise = exercises[currentExerciseIndex + 1];
      announceSetComplete(nextExercise?.name);
    } else {
      announceSetComplete();
    }
  }, [completedSetsCount, currentExercise, exercises, currentExerciseIndex, announceSetComplete]);

  // Load initial template if provided.
  // The `exercises.length` guard alone cannot hold: the load is async, so two
  // invocations of this effect (StrictMode's double-mount, a dep change while
  // the fetch is in flight) both pass the check with an empty list and both
  // dispatch — which appended the whole plan TWICE (14 exercises for a 7-move
  // day, the runner parked mid-list at the head of the second copy). This ref
  // is claimed synchronously, before any await, so only the first invocation
  // per template id ever reaches the dispatch.
  const loadedTemplateIdRef = useRef<string | null>(null);
  useEffect(() => {
    if (!initialTemplateId || exercises.length > 0) return;
    if (loadedTemplateIdRef.current === initialTemplateId) return;
    loadedTemplateIdRef.current = initialTemplateId;

    const loadTemplate = async () => {
      try {
        // Look up by id directly: program-day templates are hidden from the list
        // getter, so a list+find would miss them. The by-id getter returns them.
        const template = await getWorkoutTemplate(initialTemplateId);
        if (template?.exercises && template.exercises.length > 0) {
          triggerHaptic('success');
          const libraryModes = await loadLibraryModes();
          const loaded = materializeTemplateExercises(template.exercises, libraryModes);
          // One batched add: a per-exercise ADD_EXERCISE loop would park the
          // runner on the LAST exercise of the plan, so the workout opened at
          // the end of the list and walked backwards. ADD_EXERCISES focuses the
          // first exercise instead.
          dispatch({ type: 'ADD_EXERCISES', payload: loaded });
        }
      } catch {
        dispatch({ type: 'OPEN_SELECTOR' });
      }
    };
    loadTemplate();
  }, [initialTemplateId, exercises.length, dispatch]);

  // Workout start flow (goal → warmup) — runs ONCE, and ONLY after the workout
  // has actually started (the PreWorkoutScreen was dismissed AND at least one
  // exercise exists). Running it while still on PreWorkoutScreen turned on
  // showGoalSelector/showWarmup invisibly (those modals only render in the main
  // workout branch), which then blocked the auto-open-selector effect below.
  // Gating on `preWorkoutScreenShown && exercises.length > 0` makes the flow
  // deterministic: goal/warmup only appear over the live workout UI that hosts
  // their modals.
  const startFlowRan = useRef(false);
  useEffect(() => {
    if (startFlowRan.current) return;
    if (!preWorkoutScreenShown || exercises.length === 0) return;
    startFlowRan.current = true;

    const warmupPreference = workoutSettings.warmupPreference || 'ask';
    const hasGoal = !!workoutSettings.defaultWorkoutGoal;

    if (!hasGoal && !showGoalSelector && !showWarmup) {
      dispatch({ type: 'SET_MODAL_STATE', payload: { modal: 'goal', isOpen: true } });
      return;
    }

    if (hasGoal && warmupPreference !== 'never' && !showWarmup) {
      dispatch({ type: 'SET_MODAL_STATE', payload: { modal: 'warmup', isOpen: true } });
    }
  }, [
    preWorkoutScreenShown,
    exercises.length,
    workoutSettings,
    dispatch,
    showGoalSelector,
    showWarmup,
  ]);

  // Auto-open exercise selector after PreWorkoutScreen.
  // Only runs once the welcome screen was dismissed and there are still no
  // exercises — and never while a flow modal is open. With the start flow no
  // longer firing during PreWorkoutScreen, showGoalSelector/showWarmup stay
  // false here, so the selector reliably opens for the empty-start path.
  //
  // This is a ONE-SHOT intent, not a standing invariant, and the ref is what
  // makes the difference. Expressed as a condition ("pre-workout + empty ⇒ open")
  // the effect re-fired the instant CLOSE_SELECTOR landed — the workout is still
  // empty and the intent is still set, so Back/X/"ביטול"/backdrop each closed the
  // sheet and had it slammed straight back open (measured: 4 ms), and the welcome
  // screen behind it was unreachable.
  //
  // The intent counts as served the moment the sheet is ON SCREEN, whoever opened
  // it — both real entry points ("התחל אימון" and the ?startEmpty deep link)
  // dispatch OPEN_SELECTOR themselves and beat this effect to it, so claiming the
  // ref only when this effect dispatches would leave it unclaimed and reopen on
  // the first close. What is left is a genuine safety net: a remount that
  // sanitized showExerciseSelector back to false still gets its sheet, and a
  // dismissal stays dismissed. Re-armed when the intent itself is cleared, so the
  // next "התחל אימון" opens the picker again.
  const autoOpenedSelectorRef = useRef(false);
  useEffect(() => {
    if (!preWorkoutScreenShown) {
      autoOpenedSelectorRef.current = false;
      return;
    }
    if (showExerciseSelector || showQuickForm) {
      autoOpenedSelectorRef.current = true;
      return;
    }
    if (autoOpenedSelectorRef.current) return;
    if (exercises.length === 0 && !showGoalSelector && !showWarmup && !showCooldown) {
      autoOpenedSelectorRef.current = true;
      dispatch({ type: 'OPEN_SELECTOR' });
    }
  }, [
    preWorkoutScreenShown,
    exercises.length,
    showExerciseSelector,
    showQuickForm,
    showGoalSelector,
    showWarmup,
    showCooldown,
    dispatch,
  ]);

  // Water reminder — routed through the canonical bottom toast (replaces the
  // bespoke WaterReminderToast). The interval here is the scheduler; showToast
  // owns rendering, auto-dismiss, and the accent (cyan) hydration styling.
  useEffect(() => {
    if (!workoutSettings.waterReminderEnabled) return;

    const minutes = (workoutSettings.waterReminderInterval as number) || 15;
    const WATER_INTERVAL = minutes * 60 * 1000;
    const interval = setInterval(() => {
      showToast('תזכורת מים', {
        variant: 'water',
        position: 'bottom',
        description: 'זמן ללגום מים',
      });
    }, WATER_INTERVAL);

    return () => clearInterval(interval);
  }, [workoutSettings.waterReminderEnabled, workoutSettings.waterReminderInterval]);
}
