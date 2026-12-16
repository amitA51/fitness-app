import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { Exercise, WorkoutSet } from '../../../types';
import type {
  ProgressionSuggestion,
  ProgressionSuggestionInput,
} from '../hooks/useProgressionSuggestion';
import ExerciseDisplay from './ExerciseDisplay';

const hook = vi.hoisted(() => ({
  input: null as ProgressionSuggestionInput | null,
  value: null as ProgressionSuggestion | null,
}));

vi.mock('../hooks/usePreviousSetData', () => ({
  usePreviousSetData: () => ({
    previousSet: undefined,
    showGhostWeight: false,
    showGhostReps: false,
    isLoading: false,
  }),
}));

vi.mock('../hooks/useProgressionSuggestion', () => ({
  useProgressionSuggestion: (input: ProgressionSuggestionInput) => {
    hook.input = input;
    return hook.value;
  },
}));

vi.mock('../../../hooks/useHapticFeedback', () => {
  const haptics = {
    tap: vi.fn(),
    selection: vi.fn(),
    success: vi.fn(),
    warning: vi.fn(),
    error: vi.fn(),
    impact: vi.fn(),
  };
  return { default: () => haptics, useHapticFeedback: () => haptics };
});

const mkSet = (overrides: Partial<WorkoutSet> = {}): WorkoutSet => ({
  id: 'set-1',
  setNumber: 1,
  reps: 8,
  weight: 0,
  rpe: null,
  isWarmup: false,
  isCompleted: false,
  notes: '',
  completedAt: null,
  ...overrides,
});

const renderDisplay = (exercise: Exercise, currentSet: WorkoutSet) =>
  render(
    <ExerciseDisplay
      exercise={exercise}
      displaySetIndex={0}
      currentSet={currentSet}
      prInfo=""
      onUpdateSet={vi.fn()}
      onCompleteSet={vi.fn()}
      onOpenNumpad={vi.fn()}
    />
  );

describe('ExerciseDisplay · weight from the coach', () => {
  beforeEach(() => {
    hook.input = null;
    hook.value = null;
  });

  it('marks the set as coach-prescribed only when programExtras are present', () => {
    const set = mkSet({ weight: 80 });
    renderDisplay(
      {
        id: 'ex',
        name: 'לחיצת חזה',
        targetWeight: 80,
        programExtras: { coachingNote: 'שליטה בירידה' },
        sets: [set],
      },
      set
    );
    expect(screen.getByTestId('coach-weight-mark')).toHaveTextContent('משקל מהמאמן');
  });

  it('labels personal template target weights as template target rather than coach weight', () => {
    const set = mkSet({ weight: 80 });
    renderDisplay({ id: 'ex', name: 'לחיצת חזה', targetWeight: 80, sets: [set] }, set);
    const badge = screen.getByTestId('coach-weight-mark');
    expect(badge).toHaveTextContent('יעד מהתבנית');
    expect(badge).not.toHaveTextContent('משקל מהמאמן');
  });

  it('drops the mark once the trainee changes the number', () => {
    const set = mkSet({ weight: 85 });
    renderDisplay({ id: 'ex', name: 'לחיצת חזה', targetWeight: 80, sets: [set] }, set);
    expect(screen.queryByTestId('coach-weight-mark')).not.toBeInTheDocument();
  });

  it('shows no mark on a warm-up set', () => {
    const warm = mkSet({ isWarmup: true, weight: 80 });
    renderDisplay(
      { id: 'ex', name: 'לחיצת חזה', targetWeight: 80, sets: [warm, mkSet({ id: 's2' })] },
      warm
    );
    expect(screen.queryByTestId('coach-weight-mark')).not.toBeInTheDocument();
  });

  it('shows no mark for a weight that did not come from a prescription', () => {
    const set = mkSet({ weight: 80 });
    renderDisplay({ id: 'ex', name: 'לחיצת חזה', sets: [set] }, set);
    expect(screen.queryByTestId('coach-weight-mark')).not.toBeInTheDocument();
  });

  it('hands the coach’s weight to the progression hook so its chip yields', () => {
    const set = mkSet({ weight: 80 });
    renderDisplay({ id: 'ex', name: 'לחיצת חזה', targetWeight: 80, sets: [set] }, set);
    expect(hook.input?.prescribedWeight).toBe(80);
  });
});
