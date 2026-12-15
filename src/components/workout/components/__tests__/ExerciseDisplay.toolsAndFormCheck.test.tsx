import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Exercise, WorkoutSet } from '../../../../types';
import ExerciseDisplay from '../ExerciseDisplay';

const previousState = vi.hoisted(() => ({
  set: undefined as WorkoutSet | undefined,
}));

const oneRmSpy = vi.hoisted(() => vi.fn());
const formCheckSpy = vi.hoisted(() => vi.fn());

vi.mock('../../hooks/usePreviousSetData', () => ({
  usePreviousSetData: () => ({
    previousSet: previousState.set,
    previousSets: previousState.set ? [previousState.set] : undefined,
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

vi.mock('../../../strength/OneRepMaxCalculatorSheet', () => {
  const MockOneRmSheet = (props: {
    isOpen: boolean;
    onClose: () => void;
    initialWeight?: number;
    initialReps?: number;
    exerciseName?: string;
  }) => {
    oneRmSpy(props);
    if (!props.isOpen) return null;
    return (
      <div
        data-testid="mock-1rm-sheet"
        data-weight={String(props.initialWeight ?? '')}
        data-reps={String(props.initialReps ?? '')}
        data-exercise={props.exerciseName ?? ''}
      >
        <button type="button" onClick={props.onClose}>
          סגירה
        </button>
      </div>
    );
  };
  return { default: MockOneRmSheet, OneRepMaxCalculatorSheet: MockOneRmSheet };
});

vi.mock('../../../formCheck/FormCheckOverlay', () => {
  const MockFormCheck = (props: {
    isOpen: boolean;
    onClose: () => void;
    exerciseName: string;
    kind: string | null;
  }) => {
    formCheckSpy(props);
    if (!props.isOpen) return null;
    return (
      <div data-testid="mock-form-check" data-exercise={props.exerciseName} data-kind={props.kind}>
        <button type="button" onClick={props.onClose}>
          סגירה
        </button>
      </div>
    );
  };
  return { default: MockFormCheck, FormCheckOverlay: MockFormCheck };
});

const mkSet = (overrides: Partial<WorkoutSet> = {}): WorkoutSet => ({
  id: 'set-1',
  setNumber: 1,
  reps: 5,
  weight: 100,
  rpe: null,
  isWarmup: false,
  isCompleted: false,
  notes: '',
  completedAt: null,
  ...overrides,
});

function renderExercise(exercise: Exercise, currentSet: WorkoutSet) {
  return render(
    <ExerciseDisplay
      exercise={exercise}
      displaySetIndex={0}
      currentSet={currentSet}
      prInfo=""
      onUpdateSet={vi.fn()}
      onCompleteSet={vi.fn()}
      onOpenNumpad={vi.fn()}
      onLogInterval={vi.fn()}
    />
  );
}

describe('ExerciseDisplay · 1RM calculator tool & Form Check chip', () => {
  beforeEach(() => {
    previousState.set = undefined;
    oneRmSpy.mockClear();
    formCheckSpy.mockClear();
  });

  it('opens OneRepMaxCalculatorSheet from WorkoutToolsSheet prefilled with current set values', async () => {
    const set = mkSet({ weight: 100, reps: 5 });
    renderExercise({ id: 'ex-squat', name: 'סקוואט', sets: [set] }, set);

    // Sheet is not mounted until opened
    expect(screen.queryByTestId('mock-1rm-sheet')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'כלים נוספים לתרגיל' }));

    const toolRow = await screen.findByRole('button', { name: /מחשבון 1RM וטווחי אימון/ });
    expect(toolRow).toHaveTextContent('הערכת שיא אישי ואחוזי עומס לסט');

    fireEvent.click(toolRow);

    const sheet = await screen.findByTestId('mock-1rm-sheet');
    expect(sheet).toHaveAttribute('data-weight', '100');
    expect(sheet).toHaveAttribute('data-reps', '5');
    expect(sheet).toHaveAttribute('data-exercise', 'סקוואט');
  });

  it('falls back to previousSet weight and reps when current set is 0', async () => {
    previousState.set = mkSet({ id: 'prev-1', weight: 82.5, reps: 8, completedAt: '2026-10-01' });
    const set = mkSet({ weight: 0, reps: 0 });
    renderExercise({ id: 'ex-bench', name: 'לחיצת חזה', sets: [set] }, set);

    fireEvent.click(screen.getByRole('button', { name: 'כלים נוספים לתרגיל' }));
    const toolRow = await screen.findByRole('button', { name: /מחשבון 1RM וטווחי אימון/ });
    fireEvent.click(toolRow);

    const sheet = await screen.findByTestId('mock-1rm-sheet');
    expect(sheet).toHaveAttribute('data-weight', '82.5');
    expect(sheet).toHaveAttribute('data-reps', '8');
  });

  it('does not expose the 1RM tool for cardio or timed-hold exercises', async () => {
    const cardioSet = mkSet({ weight: 0, reps: 0 });
    const { unmount } = renderExercise(
      {
        id: 'ex-run',
        name: 'ריצה על מסילה | Treadmill Run',
        muscleGroup: 'Cardio',
        trackingType: 'cardio',
        sets: [cardioSet],
      },
      cardioSet
    );

    fireEvent.click(screen.getByRole('button', { name: 'כלים נוספים לתרגיל' }));
    await screen.findByRole('button', { name: /טיימר אינטרוולים/ });
    expect(screen.queryByRole('button', { name: /מחשבון 1RM וטווחי אימון/ })).toBeNull();
    unmount();

    const holdSet = mkSet({ weight: 0, reps: 0, duration: 45 });
    renderExercise(
      { id: 'ex-plank', name: 'פלאנק | Plank', isTimed: true, sets: [holdSet] },
      holdSet
    );

    fireEvent.click(screen.getByRole('button', { name: 'כלים נוספים לתרגיל' }));
    await screen.findByRole('button', { name: /טיימר אינטרוולים/ });
    expect(screen.queryByRole('button', { name: /מחשבון 1RM וטווחי אימון/ })).toBeNull();
  });

  it('renders an inviting, accessible 44px Form Check chip and opens FormCheckOverlay on click', async () => {
    const set = mkSet({ weight: 80, reps: 8 });
    renderExercise({ id: 'ex-squat', name: 'סקוואט', sets: [set] }, set);

    const chip = screen.getByRole('button', {
      name: /בדיקת תנועה במצלמה — ספירת חזרות והערות על הטכניקה/,
    });
    expect(chip).toHaveTextContent('בדיקת תנועה');
    expect(chip.style.minHeight).toBe('44px');
    expect(chip.className).toContain('liquid-glass-pill--accent');
    expect(chip.className).toContain('active:scale-[0.98]');
    expect(chip.className).toContain('motion-reduce:active:scale-100');

    fireEvent.click(chip);

    await waitFor(() => {
      expect(screen.getByTestId('mock-form-check')).toBeInTheDocument();
    });
    expect(screen.getByTestId('mock-form-check')).toHaveAttribute('data-exercise', 'סקוואט');
  });
});
