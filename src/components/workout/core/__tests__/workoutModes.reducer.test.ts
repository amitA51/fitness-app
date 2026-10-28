import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AppSettings, Exercise, WorkoutSet } from '../../../../types';
import { workoutReducer } from '../workoutReducer';
import type { WorkoutAction, WorkoutState } from '../workoutTypes';
import { createInitialState } from '../workoutTypes';

const settings = {
  workoutSettings: {
    defaultRestTime: 60,
    autoStartRest: true,
    hapticsEnabled: false,
    smartRestEnabled: false,
    autoAdvanceExercise: false,
    autoAddSets: false,
  },
} as unknown as AppSettings;

const mkSet = (over: Partial<WorkoutSet> = {}): WorkoutSet => ({
  id: `s-${Math.random().toString(36).slice(2)}`,
  setNumber: 1,
  reps: 0,
  weight: 0,
  rpe: null,
  isWarmup: false,
  isCompleted: false,
  notes: '',
  completedAt: null,
  ...over,
});

const plank = (over: Partial<Exercise> = {}): Exercise => ({
  id: 'plank',
  name: 'פלאנק | Plank',
  force: 'static',
  tempo: 'isometric',
  equipment: 'bodyweight',
  sets: [mkSet({ setNumber: 1 }), mkSet({ setNumber: 2 })],
  ...over,
});

const apply = (state: WorkoutState, action: WorkoutAction): WorkoutState => {
  const draft = structuredClone(state);
  workoutReducer(draft, action);
  return draft;
};

describe('workout modes — reducer', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-10-28T12:00:00Z'));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  describe('timed hold (plank) without an isTimed flag', () => {
    it('logs seconds via EDIT_SPECIFIC_SET and carries them to the next set', () => {
      let state = createInitialState([plank()], 0, settings);
      state = apply(state, {
        type: 'EDIT_SPECIFIC_SET',
        payload: { exerciseIndex: 0, setIndex: 0, updates: { duration: 45, reps: 0 } },
      });
      state = apply(state, { type: 'COMPLETE_SET' });
      const sets = state.exercises[0]!.sets!;
      expect(sets[0]).toMatchObject({ duration: 45, reps: 0, isCompleted: true });
      expect(sets[1]!.duration).toBe(45);
      expect(sets[1]!.completedAt).toBeNull();
    });

    it('ADD_SET on a hold seeds a timed set (duration, no reps)', () => {
      const ex = plank({ sets: [mkSet({ duration: 60 })] });
      const state = apply(createInitialState([ex], 0, settings), { type: 'ADD_SET' });
      expect(state.exercises[0]!.sets![1]).toMatchObject({ duration: 60, reps: 0 });
    });

    it('a reps exercise does not grow a duration', () => {
      const pushUp: Exercise = {
        id: 'pu',
        name: 'Push-up',
        equipment: 'bodyweight',
        sets: [mkSet({ reps: 15 }), mkSet()],
      };
      const state = apply(createInitialState([pushUp], 0, settings), { type: 'COMPLETE_SET' });
      expect(state.exercises[0]!.sets![1]).toMatchObject({ reps: 15 });
      expect(state.exercises[0]!.sets![1]!.duration).toBeUndefined();
    });
  });

  describe('LOG_INTERVAL_RESULT', () => {
    const bench: Exercise = { id: 'bench', name: 'Bench', sets: [mkSet({ reps: 8, weight: 60 })] };

    it('appends one finished HIIT effort and keeps the runner on the current lift', () => {
      const state = apply(createInitialState([bench], 0, settings), {
        type: 'LOG_INTERVAL_RESULT',
        payload: { name: 'טבטה 8 × 20/10', durationSec: 230, note: '8 סבבים' },
      });
      expect(state.exercises).toHaveLength(2);
      expect(state.currentExerciseIndex).toBe(0);
      const logged = state.exercises[1]!;
      expect(logged).toMatchObject({
        name: 'טבטה 8 × 20/10',
        trackingType: 'cardio',
        cardioActivity: 'hiit',
        targetRestTime: 0,
      });
      expect(logged.sets).toHaveLength(1);
      expect(logged.sets![0]).toMatchObject({
        duration: 230,
        reps: 0,
        weight: 0,
        notes: '8 סבבים',
        isCompleted: true,
        completedAt: '2026-10-28T12:00:00.000Z',
      });
      // No rest timer, no change to the lift's sets.
      expect(state.restTimer.active).toBe(false);
      expect(state.exercises[0]!.sets![0]!.isCompleted).toBe(false);
    });

    it('ignores an empty block (nothing worked)', () => {
      const before = createInitialState([bench], 0, settings);
      const state = apply(before, {
        type: 'LOG_INTERVAL_RESULT',
        payload: { name: 'AMRAP 12 דק׳', durationSec: 0, note: 'סבב אחד' },
      });
      expect(state.exercises).toHaveLength(1);
    });

    it('two results get distinct ids', () => {
      let state = createInitialState([bench], 0, settings);
      const action: WorkoutAction = {
        type: 'LOG_INTERVAL_RESULT',
        payload: { name: 'EMOM 10 דק׳', durationSec: 600, note: '10 סבבים' },
      };
      state = apply(state, action);
      state = apply(state, action);
      expect(state.exercises[1]!.id).not.toBe(state.exercises[2]!.id);
    });
  });
});
