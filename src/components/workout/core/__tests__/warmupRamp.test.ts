// Tests for the ADD_WARMUP_RAMP reducer handler — equipment-aware warm-up
// ramp generator: enforces the 20kg Olympic bar floor on barbell lifts, snaps
// non-barbell implements onto their loading grid, deduplicates snapped weights,
// and stays idempotent.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AppSettings, Exercise } from '../../../../types';
import { workoutReducer } from '../workoutReducer';
import { createInitialState } from '../workoutTypes';
import type { WorkoutState } from '../workoutTypes';

const mkSettings = (): AppSettings =>
  ({
    workoutSettings: {},
    unitSystem: 'metric',
  }) as unknown as AppSettings;

const mkSet = (n: number, weight: number, reps: number) => ({
  id: `set-${n}`,
  setNumber: n,
  reps,
  weight,
  rpe: null,
  isWarmup: false,
  isCompleted: false,
  notes: '',
  completedAt: null,
});

const mkExercise = (
  sets: ReturnType<typeof mkSet>[],
  overrides: Partial<Pick<Exercise, 'name' | 'equipment'>> = {}
): Exercise =>
  ({
    id: 'ex-1',
    name: 'Bench Press',
    sets,
    notes: '',
    restSeconds: 90,
    isCompleted: false,
    ...overrides,
  }) as unknown as Exercise;

const apply = (state: WorkoutState, action: Parameters<typeof workoutReducer>[1]): WorkoutState => {
  const draft = structuredClone(state);
  workoutReducer(draft, action);
  return draft;
};

describe('ADD_WARMUP_RAMP', () => {
  let baseState: WorkoutState;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-05-15T12:00:00Z'));
    baseState = createInitialState(
      [mkExercise([mkSet(1, 100, 5), mkSet(2, 100, 5)])],
      0,
      mkSettings()
    );
  });

  it('inserts an equipment-aware barbell ramp (bar / 50% / 70%) before working sets and renumbers', () => {
    const state = apply(baseState, {
      type: 'ADD_WARMUP_RAMP',
      payload: { workingWeight: 100 },
    });

    const sets = state.exercises[0]!.sets!;
    expect(sets.length).toBe(5);
    expect(sets.map((s) => s.isWarmup)).toEqual([true, true, true, false, false]);
    expect(sets.map((s) => s.weight)).toEqual([20, 50, 70, 100, 100]);
    expect(sets.map((s) => s.reps)).toEqual([10, 6, 4, 5, 5]);
    expect(sets.map((s) => s.setNumber)).toEqual([1, 2, 3, 4, 5]);
  });

  it('adds a 4-stage ramp (bar / 50% / 70% / 85%) for heavy barbell loads (>100kg)', () => {
    const heavyState = createInitialState(
      [mkExercise([mkSet(1, 140, 3)], { name: 'Back Squat', equipment: 'barbell' })],
      0,
      mkSettings()
    );
    const state = apply(heavyState, {
      type: 'ADD_WARMUP_RAMP',
      payload: { workingWeight: 140 },
    });

    const warmups = state.exercises[0]!.sets!.filter((x) => x.isWarmup);
    expect(warmups.map((x) => x.weight)).toEqual([20, 70, 97.5, 120]);
    expect(warmups.map((x) => x.reps)).toEqual([10, 6, 4, 2]);
  });

  it('snaps barbell steps to 2.5kg plates while respecting the 20kg Olympic bar floor', () => {
    const state = apply(
      (() => {
        const s = structuredClone(baseState);
        s.exercises[0]!.sets = [mkSet(1, 62.5, 8)];
        return s;
      })(),
      { type: 'ADD_WARMUP_RAMP', payload: { workingWeight: 62.5 } }
    );

    const sets = state.exercises[0]!.sets!;
    // 62.5kg barbell → bar (20), 50% (31.25 → 32.5), 70% (43.75 → 45).
    expect(sets.filter((x) => x.isWarmup).map((x) => x.weight)).toEqual([20, 32.5, 45]);
  });

  it('never generates impossible barbell warm-ups below the 20kg bar for 30kg working weight', () => {
    const lightBar = structuredClone(baseState);
    lightBar.exercises[0]!.sets = [mkSet(1, 30, 8)];

    const state = apply(lightBar, {
      type: 'ADD_WARMUP_RAMP',
      payload: { workingWeight: 30 },
    });

    const warmups = state.exercises[0]!.sets!.filter((x) => x.isWarmup);
    expect(warmups.map((x) => x.weight)).toEqual([20]);
    expect(warmups.map((x) => x.reps)).toEqual([10]);
  });

  it('does nothing for barbell loads at or below the 20kg bar floor', () => {
    for (const workingWeight of [15, 20]) {
      const light = structuredClone(baseState);
      light.exercises[0]!.sets = [mkSet(1, workingWeight, 12)];

      const state = apply(light, {
        type: 'ADD_WARMUP_RAMP',
        payload: { workingWeight },
      });
      expect(state.exercises[0]!.sets!.length).toBe(1);
    }
  });

  it('generates a 50%/75% grid-snapped ramp for dumbbell exercises and deduplicates close weights', () => {
    const dbState = createInitialState(
      [mkExercise([mkSet(1, 30, 10)], { name: 'Dumbbell Row', equipment: 'dumbbell' })],
      0,
      mkSettings()
    );
    const state = apply(dbState, {
      type: 'ADD_WARMUP_RAMP',
      payload: { workingWeight: 30 },
    });

    const warmups = state.exercises[0]!.sets!.filter((x) => x.isWarmup);
    // 30kg dumbbell (2kg grid) → 50%=15→16, 75%=22.5→22
    expect(warmups.map((x) => x.weight)).toEqual([16, 22]);
    expect(warmups.map((x) => x.reps)).toEqual([8, 4]);

    // Very light dumbbell (4kg): 50%=2, 75%=3→4 (dropped since >= workingWeight)
    const lightDbState = createInitialState(
      [mkExercise([mkSet(1, 4, 15)], { name: 'Lateral Raise', equipment: 'dumbbell' })],
      0,
      mkSettings()
    );
    const lightRes = apply(lightDbState, {
      type: 'ADD_WARMUP_RAMP',
      payload: { workingWeight: 4 },
    });
    expect(lightRes.exercises[0]!.sets!.filter((x) => x.isWarmup).map((x) => x.weight)).toEqual([
      2,
    ]);
  });

  it('uses the 2.5kg rack grid for 2.5kg-increment dumbbells and machines', () => {
    const db25State = createInitialState(
      [mkExercise([mkSet(1, 22.5, 10)], { name: 'Incline DB Press', equipment: 'dumbbell' })],
      0,
      mkSettings()
    );
    const db25Res = apply(db25State, {
      type: 'ADD_WARMUP_RAMP',
      payload: { workingWeight: 22.5 },
    });
    expect(db25Res.exercises[0]!.sets!.filter((x) => x.isWarmup).map((x) => x.weight)).toEqual([
      12.5, 17.5,
    ]);

    const machineState = createInitialState(
      [mkExercise([mkSet(1, 80, 10)], { name: 'Leg Press', equipment: 'machine' })],
      0,
      mkSettings()
    );
    const machineRes = apply(machineState, {
      type: 'ADD_WARMUP_RAMP',
      payload: { workingWeight: 80 },
    });
    const machineWarmups = machineRes.exercises[0]!.sets!.filter((x) => x.isWarmup);
    expect(machineWarmups.map((x) => x.weight)).toEqual([40, 60]);
    expect(machineWarmups.map((x) => x.reps)).toEqual([8, 4]);
  });

  it('is a no-op when the exercise already has warmups', () => {
    const withWarm = structuredClone(baseState);
    const warm = mkSet(1, 40, 8);
    (warm as { isWarmup: boolean }).isWarmup = true;
    withWarm.exercises[0]!.sets!.unshift(warm as never);

    const state = apply(withWarm, {
      type: 'ADD_WARMUP_RAMP',
      payload: { workingWeight: 100 },
    });
    expect(state.exercises[0]!.sets!.length).toBe(3);
  });
});
