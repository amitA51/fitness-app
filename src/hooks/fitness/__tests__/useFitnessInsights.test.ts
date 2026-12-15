import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { WorkoutSession } from '../../../types';

const mocks = vi.hoisted(() => ({
  getWorkoutSessions: vi.fn<[limit?: number], Promise<WorkoutSession[]>>(),
  workoutSavedCallbacks: new Set<() => void>(),
}));

vi.mock('../../../services/dataService', () => ({
  getWorkoutSessions: (limit?: number) => mocks.getWorkoutSessions(limit),
}));
vi.mock('../../../services/dataEvents', () => ({
  onWorkoutSaved: (cb: () => void) => {
    mocks.workoutSavedCallbacks.add(cb);
    return () => {
      mocks.workoutSavedCallbacks.delete(cb);
    };
  },
}));

import { useFitnessInsights } from '../useFitnessInsights';

const makeSession = (id: string, exerciseName: string, weight: number): WorkoutSession => {
  const now = new Date().toISOString();
  const date = now.slice(0, 10);
  return {
    id,
    date,
    startTime: now,
    endTime: now,
    duration: 1800,
    status: 'completed',
    templateId: null,
    notes: '',
    rating: null,
    totalVolume: weight * 5,
    caloriesBurned: null,
    createdAt: now,
    updatedAt: now,
    exercises: [
      {
        id: `ex-${id}`,
        exerciseId: exerciseName.toLowerCase(),
        exerciseName,
        targetMuscle: 'Chest',
        muscleGroup: 'Chest',
        notes: '',
        restSeconds: 90,
        isCompleted: true,
        order: 0,
        sets: [
          {
            id: `set-${id}`,
            setNumber: 1,
            weight,
            reps: 5,
            rpe: null,
            isWarmup: false,
            isCompleted: true,
            notes: '',
            completedAt: now,
          },
        ],
      },
    ],
  };
};

describe('useFitnessInsights', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.workoutSavedCallbacks.clear();
  });

  it('derives default selected exercise without cascading effects when external sessions are provided', () => {
    const sessions = [makeSession('s1', 'Bench Press', 80), makeSession('s2', 'Back Squat', 100)];
    let renderCount = 0;

    const { result } = renderHook(() => {
      renderCount++;
      return useFitnessInsights(sessions);
    });

    expect(renderCount).toBe(1);
    expect(result.current.loading).toBe(false);
    expect(mocks.getWorkoutSessions).not.toHaveBeenCalled();
    expect(result.current.exerciseNames).toEqual(['Back Squat', 'Bench Press']);
    expect(result.current.selectedExerciseDelta).not.toBeNull();
  });

  it('discards stale out-of-order async responses when refreshing', async () => {
    let resolveFirst: (sessions: WorkoutSession[]) => void = () => {};
    let resolveSecond: (sessions: WorkoutSession[]) => void = () => {};

    mocks.getWorkoutSessions
      .mockImplementationOnce(
        () =>
          new Promise<WorkoutSession[]>((resolve) => {
            resolveFirst = resolve;
          })
      )
      .mockImplementationOnce(
        () =>
          new Promise<WorkoutSession[]>((resolve) => {
            resolveSecond = resolve;
          })
      );

    const { result } = renderHook(() => useFitnessInsights());
    expect(result.current.loading).toBe(true);

    // Trigger a second load before the first resolves.
    act(() => {
      window.dispatchEvent(new Event('WORKOUT_COMPLETED'));
    });

    await act(async () => {
      resolveSecond([makeSession('newer', 'Deadlift', 140)]);
    });
    expect(result.current.exerciseNames).toEqual(['Deadlift']);
    expect(result.current.loading).toBe(false);

    // Stale first response arrives later — must be ignored.
    await act(async () => {
      resolveFirst([makeSession('stale', 'Bench Press', 60)]);
    });
    expect(result.current.exerciseNames).toEqual(['Deadlift']);
  });
});
