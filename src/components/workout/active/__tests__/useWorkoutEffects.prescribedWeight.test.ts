import { renderHook, waitFor } from '@testing-library/react';
import { type Mock, beforeEach, describe, expect, it, vi } from 'vitest';

import { countSessionPRs } from '../../../../services/prService';
import { buildWorkoutSession } from '../../../../services/workoutSessionBuilder';
import type { Exercise, WorkoutGoal } from '../../../../types';
import { completedSetsVolume, computeSessionStats } from '../../../../utils/workoutMath';
import { resolveActiveSet } from '../../core/setHelpers';
import type { WorkoutAction } from '../../core/workoutTypes';
import {
  prescribedSetWeight,
  prescribedTargetWeight,
  useWorkoutEffects,
} from '../useWorkoutEffects';

// The template lookup is the async boundary the loader crosses.
const getWorkoutTemplate = vi.fn();
vi.mock('../../../../services/dataService', () => ({
  getWorkoutTemplate: (...args: unknown[]) => getWorkoutTemplate(...args),
}));
vi.mock('../../../../utils/haptics', () => ({ triggerHaptic: vi.fn() }));
vi.mock('../../../ui/GlobalToast', () => ({ showToast: vi.fn() }));

const makeOptions = (dispatch: React.Dispatch<WorkoutAction>) => ({
  dispatch,
  exercises: [] as Exercise[],
  currentExerciseIndex: 0,
  workoutSettings: {
    warmupPreference: 'never' as const,
    defaultWorkoutGoal: 'strength' as WorkoutGoal,
  },
  showGoalSelector: false,
  showWarmup: false,
  showCooldown: false,
  showExerciseSelector: false,
  showQuickForm: false,
  initialTemplateId: 'tpl-1',
  preWorkoutScreenShown: false,
  completedSetsCount: 0,
  currentExercise: null,
  keepScreenAwake: () => undefined,
  announceSetComplete: vi.fn(),
  pendingTimeouts: { current: [] },
});

const loadTemplate = async (template: unknown): Promise<Exercise[]> => {
  getWorkoutTemplate.mockResolvedValue(template);
  const dispatch = vi.fn() as Mock;
  renderHook(() => useWorkoutEffects(makeOptions(dispatch)));
  await waitFor(() => {
    expect(dispatch.mock.calls.some(([a]) => a.type === 'ADD_EXERCISES')).toBe(true);
  });
  const add = dispatch.mock.calls.find(([a]) => a.type === 'ADD_EXERCISES');
  return (add?.[0] as { payload: Exercise[] }).payload;
};

/** Exactly what ProgramBuilder.buildTemplate writes for "לחיצת חזה 3 × 8, 80 ק״ג". */
const coachBench = {
  name: 'לחיצת חזה',
  exerciseName: 'לחיצת חזה',
  targetSets: 3,
  targetReps: 8,
  targetWeight: 80,
  sets: [
    { reps: 8, weight: 80 },
    { reps: 8, weight: 80 },
    { reps: 8, weight: 80 },
  ],
};

describe('prescribedSetWeight — which number a working set opens with', () => {
  it('takes the set’s own stored weight first', () => {
    expect(prescribedSetWeight({ targetWeight: 80, sets: [{ reps: 5, weight: 85 }] }, 0)).toBe(85);
  });

  it('falls back to the exercise targetWeight when the set has none', () => {
    expect(prescribedSetWeight({ targetWeight: 80, sets: [{ reps: 5, weight: 0 }] }, 0)).toBe(80);
    expect(prescribedSetWeight({ targetWeight: 80, sets: undefined }, 2)).toBe(80);
  });

  it('is 0 (the trainee decides) without a usable prescription', () => {
    expect(prescribedSetWeight({ targetWeight: null, sets: [{ reps: 8, weight: 0 }] }, 0)).toBe(0);
    expect(prescribedSetWeight({ targetWeight: -5, sets: undefined }, 0)).toBe(0);
    expect(prescribedSetWeight({ targetWeight: Number.NaN, sets: undefined }, 0)).toBe(0);
  });

  it('marks only an explicit targetWeight as the coach’s prescription', () => {
    expect(prescribedTargetWeight({ targetWeight: 80 })).toBe(80);
    expect(prescribedTargetWeight({ targetWeight: null })).toBeUndefined();
    expect(prescribedTargetWeight({ targetWeight: 0 })).toBeUndefined();
  });
});

describe('useWorkoutEffects — a coach-prescribed weight opens pre-filled', () => {
  beforeEach(() => {
    getWorkoutTemplate.mockReset();
  });

  it('pre-fills every working set with the coach’s weight and carries the prescription', async () => {
    const loaded = await loadTemplate({ id: 'tpl-1', exercises: [coachBench] });
    const sets = loaded[0]?.sets ?? [];
    expect(sets.map((s) => s.weight)).toEqual([80, 80, 80]);
    expect(sets.map((s) => s.reps)).toEqual([8, 8, 8]);
    expect(loaded[0]?.targetWeight).toBe(80);
  });

  it('uses targetWeight when the template stored no per-set weight', async () => {
    const loaded = await loadTemplate({
      id: 'tpl-1',
      exercises: [{ name: 'סקוואט', targetSets: 2, targetReps: 5, targetWeight: 100 }],
    });
    expect((loaded[0]?.sets ?? []).map((s) => s.weight)).toEqual([100, 100]);
  });

  it('keeps warm-up sets at 0 and pre-fills only the working sets', async () => {
    const loaded = await loadTemplate({
      id: 'tpl-1',
      exercises: [{ ...coachBench, programExtras: { warmupSets: 2 } }],
    });
    const sets = loaded[0]?.sets ?? [];
    expect(sets.map((s) => [!!s.isWarmup, s.weight])).toEqual([
      [true, 0],
      [true, 0],
      [false, 80],
      [false, 80],
      [false, 80],
    ]);
  });

  it('never puts a load on a cardio row', async () => {
    const loaded = await loadTemplate({
      id: 'tpl-1',
      exercises: [
        {
          name: 'ריצה על מסילה | Treadmill Run',
          targetSets: 1,
          targetWeight: 50,
          sets: [{ reps: 0, weight: 50 }],
        },
      ],
    });
    expect(loaded[0]?.sets?.[0]?.weight).toBe(0);
    expect(loaded[0]?.targetWeight).toBeUndefined();
  });

  it('leaves an existing program without weights exactly as before (0 kg, no mark)', async () => {
    const loaded = await loadTemplate({
      id: 'tpl-1',
      exercises: [
        {
          name: 'לחיצת חזה',
          targetSets: 3,
          targetReps: 10,
          targetWeight: null,
          sets: [
            { reps: 10, weight: 0 },
            { reps: 10, weight: 0 },
            { reps: 10, weight: 0 },
          ],
        },
      ],
    });
    expect((loaded[0]?.sets ?? []).map((s) => s.weight)).toEqual([0, 0, 0]);
    expect(loaded[0]?.targetWeight).toBeUndefined();
  });
});

describe('a pre-filled set is a PLAN until the trainee completes it', () => {
  beforeEach(() => {
    getWorkoutTemplate.mockReset();
  });

  it('counts as nothing: not completed, no volume, no PR, no finish-dialog totals, not saved', async () => {
    const loaded = await loadTemplate({ id: 'tpl-1', exercises: [coachBench] });
    const sets = loaded.flatMap((ex) => ex.sets ?? []);
    expect(sets.every((s) => s.weight === 80)).toBe(true);

    // Not completed: both flags the app reads, and the runner opens ON set 1.
    for (const s of sets) {
      expect(s.completedAt).toBeNull();
      expect(s.isCompleted).toBe(false);
    }
    expect(resolveActiveSet(sets).activeSetIndex).toBe(0);

    // Volume: the shared completed-sets sum.
    expect(completedSetsVolume(sets)).toBe(0);

    // Finish-dialog / summary numbers (computeSessionStats, as WorkoutSummary calls it).
    const stats = computeSessionStats({ exercises: loaded }, { excludeWarmup: true });
    expect(stats.completedSets).toBe(0);
    expect(stats.totalVolume).toBe(0);
    expect(stats.exerciseCount).toBe(0);

    // Saved session: nothing completed means nothing to save, so no volume and
    // no set ever reaches the PR check.
    expect(
      buildWorkoutSession({ exercises: loaded, startTimestamp: 0, totalPausedTime: 0, itemId: 'w' })
    ).toBeNull();

    // PR: against an EMPTY history every completed 80 × 8 would be a record;
    // untouched plan sets still are not.
    const asSession = loaded.map((ex, i) => ({
      id: ex.id,
      exerciseId: ex.id,
      exerciseName: ex.name ?? '',
      targetMuscle: '',
      sets: ex.sets ?? [],
      notes: '',
      restSeconds: 90,
      isCompleted: false,
      order: i,
      name: ex.name,
    }));
    expect(countSessionPRs(asSession, new Map()).count).toBe(0);
  });

  it('counts exactly the set the trainee completed, at the weight it was completed with', async () => {
    const loaded = await loadTemplate({ id: 'tpl-1', exercises: [coachBench] });
    const ex = loaded[0];
    const first = ex?.sets?.[0];
    if (!ex || !first) throw new Error('template did not load');
    // What COMPLETE_SET stamps on the active set.
    first.completedAt = '2026-10-29T10:00:00.000Z';
    first.isCompleted = true;

    expect(completedSetsVolume(ex.sets ?? [])).toBe(80 * 8);
    const stats = computeSessionStats({ exercises: loaded }, { excludeWarmup: true });
    expect(stats.completedSets).toBe(1);
    expect(stats.totalVolume).toBe(640);

    const built = buildWorkoutSession({
      exercises: loaded,
      startTimestamp: 0,
      totalPausedTime: 0,
      itemId: 'w',
      now: 60_000,
    });
    expect(built?.session.totalVolume).toBe(640);
    // Only the completed set is saved; the two planned sets are dropped.
    expect(built?.session.exercises[0]?.sets).toHaveLength(1);
    expect(countSessionPRs(built?.session.exercises ?? [], new Map()).count).toBe(1);
  });
});
