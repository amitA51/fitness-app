import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { Exercise, WorkoutSet } from '../../../../types';
import { ConnectedSetTimeline } from '../ConnectedSetTimeline';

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

const mkSet = (overrides: Partial<WorkoutSet> = {}): WorkoutSet => ({
  id: 'set-1',
  setNumber: 1,
  weight: 0,
  reps: 0,
  rpe: null,
  isWarmup: false,
  isCompleted: false,
  notes: '',
  completedAt: null,
  ...overrides,
});

describe('ConnectedSetTimeline', () => {
  it('commits previous ghost set values in one tap with clear Hebrew aria-label', () => {
    const onCopyPreviousBoth = vi.fn();
    const activeSet = mkSet({ id: 's2', setNumber: 2, weight: 0, reps: 0 });
    const exercise: Exercise = {
      id: 'ex-bench',
      name: 'לחיצת חזה',
      sets: [
        mkSet({
          id: 's1',
          setNumber: 1,
          weight: 80,
          reps: 8,
          isCompleted: true,
          completedAt: '2026-05-01T10:00:00Z',
        }),
        activeSet,
        mkSet({ id: 's3', setNumber: 3, weight: 80, reps: 8 }),
      ],
    };

    render(
      <ConnectedSetTimeline
        exercise={exercise}
        activeSetIndex={1}
        currentSet={activeSet}
        previousSet={mkSet({ weight: 80, reps: 8 })}
        showGhostWeight={true}
        showGhostReps={true}
        showLoadCard={true}
        loadOptional={false}
        weightIncrement={2.5}
        enableQuickWeightButtons={true}
        enableQuickRepsButtons={true}
        onTapWeight={vi.fn()}
        onTapReps={vi.fn()}
        onIncrementWeight={vi.fn()}
        onDecrementWeight={vi.fn()}
        onIncrementReps={vi.fn()}
        onDecrementReps={vi.fn()}
        onCopyPreviousBoth={onCopyPreviousBoth}
      />
    );

    const ghostBtn = screen.getByTestId('ghost-previous-commit');
    expect(ghostBtn).toHaveAttribute('aria-label', 'מילוי הסט מהפעם הקודמת: 80 ק״ג כפול 8 חזרות');
    expect(Number.parseInt(ghostBtn.style.minHeight, 10)).toBeGreaterThanOrEqual(44);

    fireEvent.click(ghostBtn);
    expect(onCopyPreviousBoth).toHaveBeenCalledTimes(1);
  });

  it('formats bodyweight-only previous aria-label without mentioning 0 kg', () => {
    const activeSet = mkSet({ id: 's1', weight: 0, reps: 0 });
    render(
      <ConnectedSetTimeline
        exercise={{ id: 'ex-pull', name: 'מתח', sets: [activeSet] }}
        activeSetIndex={0}
        currentSet={activeSet}
        previousSet={mkSet({ weight: 0, reps: 12 })}
        showGhostWeight={false}
        showGhostReps={true}
        showLoadCard={false}
        loadOptional={true}
        weightIncrement={2.5}
        enableQuickWeightButtons={true}
        enableQuickRepsButtons={true}
        onTapWeight={vi.fn()}
        onTapReps={vi.fn()}
        onIncrementWeight={vi.fn()}
        onDecrementWeight={vi.fn()}
        onIncrementReps={vi.fn()}
        onDecrementReps={vi.fn()}
        onCopyPreviousBoth={vi.fn()}
      />
    );

    expect(screen.getByTestId('ghost-previous-commit')).toHaveAttribute(
      'aria-label',
      'מילוי הסט מהפעם הקודמת: 12 חזרות'
    );
  });

  it('keeps all stepper buttons >= 44px x 44px and isolates numbers with dir="ltr" and .kinetic-number', () => {
    const activeSet = mkSet({ id: 's1', weight: 62.5, reps: 10 });
    const { container } = render(
      <ConnectedSetTimeline
        exercise={{ id: 'ex-bench', name: 'לחיצת חזה', sets: [activeSet] }}
        activeSetIndex={0}
        currentSet={activeSet}
        showGhostWeight={false}
        showGhostReps={false}
        showLoadCard={true}
        loadOptional={false}
        weightIncrement={2.5}
        enableQuickWeightButtons={true}
        enableQuickRepsButtons={true}
        onTapWeight={vi.fn()}
        onTapReps={vi.fn()}
        onIncrementWeight={vi.fn()}
        onDecrementWeight={vi.fn()}
        onIncrementReps={vi.fn()}
        onDecrementReps={vi.fn()}
      />
    );

    const stepperButtons = container.querySelectorAll<HTMLButtonElement>('.set-stepper-btn');
    expect(stepperButtons.length).toBe(4);
    for (const btn of stepperButtons) {
      expect(Number.parseInt(btn.style.minWidth, 10)).toBeGreaterThanOrEqual(44);
      expect(Number.parseInt(btn.style.minHeight, 10)).toBeGreaterThanOrEqual(44);
    }

    const kineticNums = container.querySelectorAll('.kinetic-number');
    expect(kineticNums.length).toBeGreaterThanOrEqual(3);
    for (const el of kineticNums) {
      expect(el).toHaveAttribute('dir', 'ltr');
    }
  });

  it('animates the checkmark stroke and mint pulse when a set transitions to completed', () => {
    const s1Pending = mkSet({ id: 's1', setNumber: 1, weight: 80, reps: 8, completedAt: null });
    const s2Pending = mkSet({ id: 's2', setNumber: 2, weight: 80, reps: 8, completedAt: null });
    const baseProps = {
      showGhostWeight: false,
      showGhostReps: false,
      showLoadCard: true,
      loadOptional: false,
      weightIncrement: 2.5,
      enableQuickWeightButtons: true,
      enableQuickRepsButtons: true,
      onTapWeight: vi.fn(),
      onTapReps: vi.fn(),
      onIncrementWeight: vi.fn(),
      onDecrementWeight: vi.fn(),
      onIncrementReps: vi.fn(),
      onDecrementReps: vi.fn(),
    };

    const { container, rerender } = render(
      <ConnectedSetTimeline
        {...baseProps}
        exercise={{ id: 'ex-bench', name: 'לחיצת חזה', sets: [s1Pending, s2Pending] }}
        activeSetIndex={0}
        currentSet={s1Pending}
      />
    );

    expect(container.querySelector('.workout-check-path--draw')).toBeNull();

    const s1Done = mkSet({
      id: 's1',
      setNumber: 1,
      weight: 80,
      reps: 8,
      isCompleted: true,
      completedAt: '2026-05-01T10:00:00Z',
    });

    rerender(
      <ConnectedSetTimeline
        {...baseProps}
        exercise={{ id: 'ex-bench', name: 'לחיצת חזה', sets: [s1Done, s2Pending] }}
        activeSetIndex={1}
        currentSet={s2Pending}
      />
    );

    expect(container.querySelector('.workout-check-path--draw')).toBeInTheDocument();
    expect(container.querySelector('.workout-mint-pulse-ring')).toBeInTheDocument();
  });
});
