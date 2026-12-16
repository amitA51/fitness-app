import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Exercise } from '../../../../types';
import WorkoutBottomBar, { SET_COMMIT_COOLDOWN_MS } from '../WorkoutBottomBar';

const triggerHaptic = vi.fn();
vi.mock('../../../../utils/haptics', () => ({
  triggerHaptic: (...args: unknown[]) => triggerHaptic(...args),
}));

vi.mock('../../../../hooks/useMediaQuery', () => ({
  useIsDesktop: () => false,
}));

const makeExercises = (completedCount = 0): Exercise[] => [
  {
    id: 'ex-1',
    name: 'לחיצת חזה',
    sets: [
      {
        id: 's1',
        setNumber: 1,
        weight: 60,
        reps: 8,
        rpe: null,
        isWarmup: false,
        notes: '',
        isCompleted: completedCount >= 1,
        completedAt: completedCount >= 1 ? '2026-05-01T10:00:00Z' : null,
      },
      {
        id: 's2',
        setNumber: 2,
        weight: 60,
        reps: 8,
        rpe: null,
        isWarmup: false,
        notes: '',
        isCompleted: completedCount >= 2,
        completedAt: completedCount >= 2 ? '2026-05-01T10:02:00Z' : null,
      },
    ],
  },
];

describe('WorkoutBottomBar', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    triggerHaptic.mockClear();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('prevents accidental double-tap from double-logging a set and unlocks after cooldown', () => {
    const onCompleteSet = vi.fn();
    render(
      <WorkoutBottomBar
        exercises={makeExercises(0)}
        currentExerciseIndex={0}
        onChangeExercise={vi.fn()}
        onOpenDrawer={vi.fn()}
        onAddExercise={vi.fn()}
        onCompleteSet={onCompleteSet}
      />
    );

    const completeBtn = screen.getByRole('button', { name: /סיום סט/ });

    // Rapid double-tap
    fireEvent.click(completeBtn);
    fireEvent.click(completeBtn);

    expect(onCompleteSet).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('set-commit-confirmed')).toHaveTextContent('הסט נרשם');

    // Still locked before cooldown elapses
    act(() => {
      vi.advanceTimersByTime(SET_COMMIT_COOLDOWN_MS - 50);
    });
    expect(screen.getByTestId('set-commit-confirmed')).toBeDisabled();

    // Unlocks after cooldown
    act(() => {
      vi.advanceTimersByTime(100);
    });
    const unlockedBtn = screen.getByRole('button', { name: /סיום סט/ });
    fireEvent.click(unlockedBtn);
    expect(onCompleteSet).toHaveBeenCalledTimes(2);
  });

  it('omits a duplicate mobile pause button, clarifies the exercise counter, and does not fire duplicate haptics on set complete or finish', () => {
    const onCompleteSet = vi.fn();
    const onFinishWorkout = vi.fn();

    const { rerender } = render(
      <WorkoutBottomBar
        exercises={makeExercises(0)}
        currentExerciseIndex={0}
        onChangeExercise={vi.fn()}
        onOpenDrawer={vi.fn()}
        onAddExercise={vi.fn()}
        onCompleteSet={onCompleteSet}
        onFinishWorkout={onFinishWorkout}
      />
    );

    // Pause lives once in the top WorkoutHeader — never duplicated in the mobile bottom bar.
    expect(screen.queryByRole('button', { name: 'השהיית אימון' })).not.toBeInTheDocument();
    expect(screen.getByText(/תרגיל/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /סיום סט/ }));
    expect(onCompleteSet).toHaveBeenCalledTimes(1);
    expect(triggerHaptic).not.toHaveBeenCalled();

    act(() => {
      vi.advanceTimersByTime(SET_COMMIT_COOLDOWN_MS + 50);
    });

    // All sets completed -> finish button
    rerender(
      <WorkoutBottomBar
        exercises={makeExercises(2)}
        currentExerciseIndex={0}
        onChangeExercise={vi.fn()}
        onOpenDrawer={vi.fn()}
        onAddExercise={vi.fn()}
        onCompleteSet={onCompleteSet}
        onFinishWorkout={onFinishWorkout}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: /סיום ושמירת האימון/ }));
    expect(onFinishWorkout).toHaveBeenCalledTimes(1);
    expect(triggerHaptic).not.toHaveBeenCalled();
  });
});
