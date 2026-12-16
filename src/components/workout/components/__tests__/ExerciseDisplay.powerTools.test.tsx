import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { LazyMotion, domAnimation } from 'framer-motion';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Exercise, WorkoutSet } from '../../../../types';
import ExerciseDisplay from '../ExerciseDisplay';

const previousState = vi.hoisted(() => ({
  sets: undefined as WorkoutSet[] | undefined,
}));

vi.mock('../../hooks/usePreviousSetData', () => ({
  usePreviousSetData: () => ({
    previousSet: previousState.sets?.[0],
    previousSets: previousState.sets,
    showGhostWeight: false,
    showGhostReps: false,
    isLoading: false,
  }),
}));

vi.mock('../../hooks/useProgressionSuggestion', () => ({
  useProgressionSuggestion: () => null,
}));

vi.mock('../../../../hooks/useHapticFeedback', () => {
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

vi.mock('../../../../hooks/useReducedMotion', () => ({
  useReducedMotion: () => false,
  useMotionConfigMode: () => 'user',
}));

const mkSet = (overrides: Partial<WorkoutSet> = {}): WorkoutSet => ({
  id: 'set-1',
  setNumber: 1,
  reps: 8,
  weight: 100,
  rpe: null,
  isWarmup: false,
  isCompleted: false,
  notes: '',
  completedAt: null,
  ...overrides,
});

describe('ExerciseDisplay · Warm-Up Generator, RPE Load Calculator & Beat-Last-Time pill', () => {
  beforeEach(() => {
    previousState.sets = [
      mkSet({ id: 'p1', weight: 100, reps: 8, completedAt: '2026-12-01T10:00:00Z' }),
      mkSet({ id: 'p2', weight: 100, reps: 8, completedAt: '2026-12-01T10:02:00Z' }),
    ];
  });

  it('renders the Beat Last Time overload pill in ExerciseHeaderCard and applies target in 1 tap', () => {
    const onUpdateSet = vi.fn();
    const activeSet = mkSet({ weight: 0, reps: 0 });
    const exercise: Exercise = {
      id: 'ex-bench',
      name: 'לחיצת חזה במוט | Bench Press',
      equipment: 'barbell',
      sets: [activeSet],
    };

    render(
      <LazyMotion features={domAnimation}>
        <ExerciseDisplay
          exercise={exercise}
          displaySetIndex={0}
          currentSet={activeSet}
          prInfo=""
          onUpdateSet={onUpdateSet}
          onCompleteSet={vi.fn()}
          onOpenNumpad={vi.fn()}
          onPrependWarmupSets={vi.fn()}
        />
      </LazyMotion>
    );

    const pill = screen.getByTestId('overload-target-pill');
    expect(pill).toHaveAttribute('data-strategy', 'weight');
    expect(pill).toHaveTextContent('יעד היום:');
    expect(pill).toHaveTextContent('102.5');
    expect(pill).toHaveTextContent('ק״ג');
    expect(pill).toHaveTextContent('8');

    fireEvent.click(pill);
    expect(onUpdateSet).toHaveBeenCalledWith('weight', 102.5);
    expect(onUpdateSet).toHaveBeenCalledWith('reps', 8);
  });

  it('opens WarmupSetsSheet from WorkoutToolsSheet and prepends warmup sets on 1-tap CTA', async () => {
    const onPrependWarmupSets = vi.fn();
    const activeSet = mkSet({ weight: 100, reps: 5 });
    const exercise: Exercise = {
      id: 'ex-squat',
      name: 'סקוואט במוט | Back Squat',
      equipment: 'barbell',
      sets: [activeSet],
    };

    render(
      <LazyMotion features={domAnimation}>
        <ExerciseDisplay
          exercise={exercise}
          displaySetIndex={0}
          currentSet={activeSet}
          prInfo=""
          onUpdateSet={vi.fn()}
          onCompleteSet={vi.fn()}
          onOpenNumpad={vi.fn()}
          onPrependWarmupSets={onPrependWarmupSets}
        />
      </LazyMotion>
    );

    fireEvent.click(screen.getByRole('button', { name: 'כלים נוספים לתרגיל' }));
    const warmupTool = await screen.findByRole('button', { name: /מחשבון סטי חימום/ });
    fireEvent.click(warmupTool);

    const applyCta = await screen.findByTestId('apply-warmup-sets-cta');
    fireEvent.click(applyCta);

    await waitFor(() => {
      expect(onPrependWarmupSets).toHaveBeenCalledWith([
        { weight: 20, reps: 10 },
        { weight: 50, reps: 6 },
        { weight: 70, reps: 4 },
        { weight: 85, reps: 2 },
      ]);
    });
  });

  it('opens RpeLoadSheet from WorkoutToolsSheet and applies computed weight to active set', async () => {
    const onUpdateSet = vi.fn();
    const activeSet = mkSet({ weight: 100, reps: 5, rpe: 8 });
    const exercise: Exercise = {
      id: 'ex-deadlift',
      name: 'דדליפט | Deadlift',
      equipment: 'barbell',
      sets: [activeSet],
    };

    render(
      <LazyMotion features={domAnimation}>
        <ExerciseDisplay
          exercise={exercise}
          displaySetIndex={0}
          currentSet={activeSet}
          prInfo=""
          onUpdateSet={onUpdateSet}
          onCompleteSet={vi.fn()}
          onOpenNumpad={vi.fn()}
          onPrependWarmupSets={vi.fn()}
        />
      </LazyMotion>
    );

    fireEvent.click(screen.getByRole('button', { name: 'כלים נוספים לתרגיל' }));
    const rpeTool = await screen.findByRole('button', { name: /מחשבון עומס לפי RPE \/ RIR/ });
    fireEvent.click(rpeTool);

    const applyCta = await screen.findByTestId('rpe-apply-weight-cta');
    fireEvent.click(applyCta);

    await waitFor(() => {
      expect(onUpdateSet).toHaveBeenCalledWith('weight', 100);
    });
  });
});
