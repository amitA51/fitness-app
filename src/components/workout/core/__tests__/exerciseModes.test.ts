import { describe, expect, it } from 'vitest';
import type { WorkoutSet } from '../../../../types';
import {
  circuitProgress,
  formatHold,
  holdOrBodyweightLine,
  isBodyweightExercise,
  isTimedHoldExercise,
  isTimedSet,
} from '../exerciseModes';

const set = (over: Partial<WorkoutSet>): WorkoutSet => ({
  id: Math.random().toString(36),
  setNumber: 1,
  reps: 0,
  weight: 0,
  rpe: null,
  isWarmup: false,
  isCompleted: true,
  notes: '',
  completedAt: '2026-10-28T10:00:00.000Z',
  ...over,
});

describe('exerciseModes', () => {
  it('recognises holds from the catalog fields, not only isTimed', () => {
    expect(isTimedHoldExercise({ force: 'static', tempo: 'isometric' })).toBe(true); // Plank
    expect(isTimedHoldExercise({ force: 'static', tempo: 'hold' })).toBe(true); // Wall Sit
    expect(isTimedHoldExercise({ isTimed: true })).toBe(true);
    // A static movement counted in reps stays a reps exercise.
    expect(isTimedHoldExercise({ force: 'static', tempo: 'slow' })).toBe(false); // Dead Bug
    expect(isTimedHoldExercise({ force: 'push', tempo: 'hold' })).toBe(false);
    expect(isTimedHoldExercise(undefined)).toBe(false);
  });

  it('recognises bodyweight equipment', () => {
    expect(isBodyweightExercise({ equipment: 'bodyweight' })).toBe(true);
    expect(isBodyweightExercise({ equipment: 'barbell' })).toBe(false);
    expect(isBodyweightExercise({})).toBe(false);
  });

  it('a timed set has seconds and no reps or distance', () => {
    expect(isTimedSet(set({ duration: 45 }))).toBe(true);
    expect(isTimedSet(set({ duration: 45, reps: 10 }))).toBe(false);
    expect(isTimedSet(set({ duration: 600, distanceKm: 2 }))).toBe(false);
    expect(formatHold(90)).toBe('1:30');
    expect(formatHold(5)).toBe('0:05');
  });

  it('summarises a hold, a loaded hold and bodyweight reps', () => {
    expect(holdOrBodyweightLine([set({ duration: 45 }), set({ duration: 60 })])).toBe('1:00');
    expect(holdOrBodyweightLine([set({ duration: 40, weight: 10 })])).toBe('0:40 · +10 ק״ג');
    expect(holdOrBodyweightLine([set({ reps: 12 }), set({ reps: 15 })])).toBe('15 חזרות');
    expect(holdOrBodyweightLine([set({ reps: 1 })])).toBe('חזרה אחת');
    // A loaded lift is the caller's weight × reps line, not ours.
    expect(holdOrBodyweightLine([set({ reps: 8, weight: 60 })])).toBeNull();
    // Warmups, skipped and unfinished sets do not count.
    expect(
      holdOrBodyweightLine([
        set({ duration: 90, isWarmup: true }),
        set({ duration: 80, skipped: true }),
        set({ duration: 70, completedAt: null }),
      ])
    ).toBeNull();
  });

  it('reports the circuit round from the current exercise’s open set', () => {
    const open = { completedAt: null };
    const done = { completedAt: 'x' };
    const group = { id: 'g', exercises: ['a', 'b', 'c'] };
    const exercises = [
      { id: 'a', sets: [done, done, open] },
      { id: 'b', sets: [done, open, open] },
      { id: 'c', sets: [done, open, open] },
    ];
    expect(circuitProgress(group, exercises, 'a')).toEqual({
      round: 3,
      totalRounds: 3,
      position: 1,
      size: 3,
    });
    expect(circuitProgress(group, exercises, 'b')).toMatchObject({ round: 2, position: 2 });
    // Every set done: holds on the last round.
    expect(circuitProgress(group, [{ id: 'a', sets: [done, done] }], 'a')).toMatchObject({
      round: 2,
      totalRounds: 2,
    });
    expect(circuitProgress(undefined, exercises, 'a')).toBeNull();
    expect(circuitProgress(group, exercises, 'z')).toBeNull();
  });
});
