import { render, screen } from '@testing-library/react';
import { LazyMotion, domAnimation } from 'framer-motion';
import { describe, expect, it, vi } from 'vitest';
import type { Exercise, WorkoutSet } from '../../../../types';
import { MobileExerciseBody, type MobileExerciseBodyProps } from '../display/MobileExerciseBody';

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

const makeSet = (overrides: Partial<WorkoutSet> = {}): WorkoutSet => ({
  id: 'set-1',
  setNumber: 1,
  reps: 8,
  weight: 80,
  rpe: null,
  isWarmup: false,
  isCompleted: false,
  notes: '',
  completedAt: null,
  ...overrides,
});

const baseExercise: Exercise = {
  id: 'ex-bench',
  name: 'לחיצת חזה במוט | Bench Press',
  equipment: 'barbell',
  sets: [makeSet()],
};

function makeProps(overrides: Partial<MobileExerciseBodyProps> = {}): MobileExerciseBodyProps {
  const currentSet = overrides.currentSet ?? makeSet();
  const previousSet = overrides.previousSet;
  return {
    exercise: baseExercise,
    displaySetIndex: 0,
    currentSet,
    previousSet,
    showGhostWeight: false,
    showGhostReps: false,
    cardioActivity: null,
    timedHold: false,
    loadOptional: false,
    showLoadCard: true,
    resolvedEquipment: 'barbell',
    weightIncrement: 2.5,
    enableQuickWeightButtons: true,
    enableQuickRepsButtons: true,
    activeIsWarmup: false,
    isExerciseComplete: false,
    workingCompleted: 0,
    workingTotal: 3,
    hasNextExercise: true,
    hasPreviousValue: Boolean(previousSet),
    canCopyPreviousBoth: false,
    showSuggestion: false,
    suggestion: null,
    suggestionApplied: false,
    suggestionAppliedAll: false,
    remainingWorkingSetsCount: 3,
    effectiveWorkingWeight: currentSet.weight || 80,
    showFormCheckChip: false,
    showWarmupChip: false,
    showAlternativesChip: false,
    showInlineAddSet: false,
    showAiChip: false,
    hasAnyTools: false,
    showUndoChip: false,
    onTapWeight: vi.fn(),
    onTapReps: vi.fn(),
    onIncrementWeight: vi.fn(),
    onDecrementWeight: vi.fn(),
    onIncrementReps: vi.fn(),
    onDecrementReps: vi.fn(),
    onCommitGhostWeight: vi.fn(),
    onCommitGhostReps: vi.fn(),
    onCopyPreviousBoth: vi.fn(),
    onOpenLoadCard: vi.fn(),
    onApplySuggestion: vi.fn(),
    onApplySuggestionAll: vi.fn(),
    onOpenFormCheck: vi.fn(),
    onOpenAlternatives: vi.fn(),
    onOpenToolsSheet: vi.fn(),
    onLightHaptic: vi.fn(),
    onMediumHaptic: vi.fn(),
    ...overrides,
  };
}

function renderMobileBody(overrides: Partial<MobileExerciseBodyProps> = {}) {
  return render(
    <LazyMotion features={domAnimation}>
      <MobileExerciseBody {...makeProps(overrides)} />
    </LazyMotion>
  );
}

describe('MobileExerciseBody · gym-floor live progression pill & SetInputCard craft', () => {
  const prev = makeSet({ id: 'prev-1', weight: 80, reps: 8 });

  it('renders a weight-beat progression pill with LTR kinetic-number when weight increases at >= previous reps', () => {
    const { rerender } = renderMobileBody({
      currentSet: makeSet({ weight: 82.5, reps: 8 }),
      previousSet: prev,
    });

    const pill = screen.getByTestId('live-progression-pill');
    expect(pill).toHaveAttribute('data-progression-kind', 'weight');
    expect(pill).toHaveTextContent('+2.5');
    expect(pill).toHaveTextContent('ק״ג מהפעם הקודמת');

    const deltaNum = screen.getByText('+2.5');
    expect(deltaNum).toHaveAttribute('dir', 'ltr');
    expect(deltaNum.className).toContain('kinetic-number');

    // Weight + reps both higher still prioritizes weight beat cleanly
    rerender(
      <LazyMotion features={domAnimation}>
        <MobileExerciseBody
          {...makeProps({ currentSet: makeSet({ weight: 85, reps: 10 }), previousSet: prev })}
        />
      </LazyMotion>
    );
    expect(screen.getByTestId('live-progression-pill')).toHaveAttribute(
      'data-progression-kind',
      'weight'
    );
    expect(screen.getByTestId('live-progression-pill')).toHaveTextContent('+5');
  });

  it('renders a reps-beat progression pill with singular and plural Hebrew grammar', () => {
    const { rerender } = renderMobileBody({
      currentSet: makeSet({ weight: 80, reps: 9 }),
      previousSet: prev,
    });

    const singleRepPill = screen.getByTestId('live-progression-pill');
    expect(singleRepPill).toHaveAttribute('data-progression-kind', 'reps');
    expect(singleRepPill).toHaveTextContent('+1');
    expect(singleRepPill).toHaveTextContent('חזרה מהפעם הקודמת');
    expect(screen.getByText('+1')).toHaveAttribute('dir', 'ltr');

    rerender(
      <LazyMotion features={domAnimation}>
        <MobileExerciseBody
          {...makeProps({ currentSet: makeSet({ weight: 80, reps: 11 }), previousSet: prev })}
        />
      </LazyMotion>
    );

    const multiRepPill = screen.getByTestId('live-progression-pill');
    expect(multiRepPill).toHaveAttribute('data-progression-kind', 'reps');
    expect(multiRepPill).toHaveTextContent('+3');
    expect(multiRepPill).toHaveTextContent('חזרות מהפעם הקודמת');
  });

  it('renders a volume-beat progression pill when total set volume strictly exceeds previous set', () => {
    // 72 * 10 = 720 vs 80 * 8 = 640 (+12.5% -> +13%)
    const { rerender } = renderMobileBody({
      currentSet: makeSet({ weight: 72, reps: 10 }),
      previousSet: prev,
    });

    const volPill = screen.getByTestId('live-progression-pill');
    expect(volPill).toHaveAttribute('data-progression-kind', 'volume');
    expect(volPill).toHaveTextContent('+13%');
    expect(volPill).toHaveTextContent('נפח מהסט הקודם');
    expect(screen.getByText('+13%')).toHaveAttribute('dir', 'ltr');

    // Heavier load with fewer reps whose volume still exceeds previous: 95 * 7 = 665 > 640 (+4%)
    rerender(
      <LazyMotion features={domAnimation}>
        <MobileExerciseBody
          {...makeProps({ currentSet: makeSet({ weight: 95, reps: 7 }), previousSet: prev })}
        />
      </LazyMotion>
    );

    const heavyVolPill = screen.getByTestId('live-progression-pill');
    expect(heavyVolPill).toHaveAttribute('data-progression-kind', 'volume');
    expect(heavyVolPill).toHaveTextContent('+4%');
    expect(heavyVolPill).toHaveTextContent('נפח מהסט הקודם');
  });

  it('excludes warmup sets via either activeIsWarmup or set.isWarmup', () => {
    const { container, rerender } = renderMobileBody({
      currentSet: makeSet({ weight: 90, reps: 10, isWarmup: false }),
      previousSet: prev,
      activeIsWarmup: true,
    });

    expect(screen.queryByTestId('live-progression-pill')).toBeNull();
    expect(container.querySelector('.workout-live-progression-slot')).toBeNull();

    rerender(
      <LazyMotion features={domAnimation}>
        <MobileExerciseBody
          {...makeProps({
            currentSet: makeSet({ weight: 90, reps: 10, isWarmup: true }),
            previousSet: prev,
            activeIsWarmup: false,
          })}
        />
      </LazyMotion>
    );

    expect(screen.queryByTestId('live-progression-pill')).toBeNull();
    expect(container.querySelector('.workout-live-progression-slot')).toBeNull();
  });

  it('hides the pill while keeping the zero-CLS slot when equal, lower, or incomplete', () => {
    const { container, rerender } = renderMobileBody({
      currentSet: makeSet({ weight: 80, reps: 8 }),
      previousSet: prev,
    });

    // Equal
    expect(screen.queryByTestId('live-progression-pill')).toBeNull();
    expect(container.querySelector('.workout-live-progression-slot')).not.toBeNull();

    // Lower weight
    rerender(
      <LazyMotion features={domAnimation}>
        <MobileExerciseBody
          {...makeProps({ currentSet: makeSet({ weight: 77.5, reps: 8 }), previousSet: prev })}
        />
      </LazyMotion>
    );
    expect(screen.queryByTestId('live-progression-pill')).toBeNull();

    // Heavier weight but lower volume (90 * 7 = 630 < 640)
    rerender(
      <LazyMotion features={domAnimation}>
        <MobileExerciseBody
          {...makeProps({ currentSet: makeSet({ weight: 90, reps: 7 }), previousSet: prev })}
        />
      </LazyMotion>
    );
    expect(screen.queryByTestId('live-progression-pill')).toBeNull();

    // Current reps not yet entered
    rerender(
      <LazyMotion features={domAnimation}>
        <MobileExerciseBody
          {...makeProps({ currentSet: makeSet({ weight: 85, reps: 0 }), previousSet: prev })}
        />
      </LazyMotion>
    );
    expect(screen.queryByTestId('live-progression-pill')).toBeNull();

    // Invalid previous set (weight === 0)
    rerender(
      <LazyMotion features={domAnimation}>
        <MobileExerciseBody
          {...makeProps({
            currentSet: makeSet({ weight: 85, reps: 10 }),
            previousSet: makeSet({ weight: 0, reps: 8 }),
          })}
        />
      </LazyMotion>
    );
    expect(screen.queryByTestId('live-progression-pill')).toBeNull();
    expect(container.querySelector('.workout-live-progression-slot')).toBeNull();
  });

  it('applies tightened tactile press feedback and watch-dial optical tracking on SetInputCard', () => {
    renderMobileBody({
      currentSet: makeSet({ weight: 82.5, reps: 8 }),
      previousSet: prev,
    });

    const weightBtn = screen.getByRole('button', { name: /משקל: 82.5 ק״ג/ });
    expect(weightBtn.className).toContain('duration-100');
    expect(weightBtn.className).toContain('active:scale-[0.95]');

    const displayNum = weightBtn.querySelector('.kinetic-number') as HTMLElement | null;
    expect(displayNum).not.toBeNull();
    expect(displayNum?.className).toContain('workout-set-value-display');
    expect(displayNum?.style.letterSpacing).toBe('-0.03em');
  });
});
