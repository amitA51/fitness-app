import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { render, screen, within } from '@testing-library/react';
import { LazyMotion, domAnimation } from 'framer-motion';
import { describe, expect, it } from 'vitest';
import type { WorkoutExercise, WorkoutSet } from '../../../types';
import { ExerciseCard } from '../ExerciseCard';
import { deriveBestExerciseE1RM, formatRpeValue } from '../helpers';

function makeSet(overrides: Partial<WorkoutSet> = {}): WorkoutSet {
  return {
    id: 'set-1',
    setNumber: 1,
    reps: 8,
    weight: 80,
    rpe: null,
    isWarmup: false,
    isCompleted: true,
    notes: '',
    completedAt: '2026-12-15T08:10:00.000Z',
    ...overrides,
  };
}

function makeExercise(
  sets: WorkoutSet[],
  overrides: Partial<WorkoutExercise> = {}
): WorkoutExercise {
  return {
    id: 'ex-bench',
    exerciseId: 'bench-press',
    exerciseName: 'לחיצת חזה | Bench Press',
    name: 'לחיצת חזה | Bench Press',
    targetMuscle: 'Chest',
    muscleGroup: 'Chest',
    restSeconds: 120,
    notes: '',
    isCompleted: true,
    order: 0,
    sets,
    ...overrides,
  };
}

function renderExerciseCard(exercise: WorkoutExercise) {
  return render(
    <LazyMotion features={domAnimation}>
      <ExerciseCard exercise={exercise} index={0} reduceMotion />
    </LazyMotion>
  );
}

describe('deriveBestExerciseE1RM & formatRpeValue', () => {
  it('computes canonical Epley e1RM and excludes warmups, >15 reps, zero weight, and skipped sets', () => {
    const sets: WorkoutSet[] = [
      // Warmup with heavy weight must be excluded
      makeSet({ id: 'w1', setNumber: 1, weight: 140, reps: 5, isWarmup: true }),
      // High-rep set (> 15) must be excluded
      makeSet({ id: 'hi-rep', setNumber: 2, weight: 70, reps: 20 }),
      // Bodyweight / zero-weight set must be excluded
      makeSet({ id: 'bw', setNumber: 3, weight: 0, reps: 12 }),
      // Skipped & incomplete sets must be excluded
      makeSet({ id: 'skip', setNumber: 4, weight: 150, reps: 5, skipped: true }),
      makeSet({
        id: 'inc',
        setNumber: 5,
        weight: 160,
        reps: 5,
        isCompleted: false,
        completedAt: null,
      }),
      // Valid working sets: 80x10 => 106.7, 96x5 => 112.0
      makeSet({ id: 's1', setNumber: 6, weight: 80, reps: 10 }),
      makeSet({ id: 's2', setNumber: 7, weight: 96, reps: 5 }),
    ];

    expect(deriveBestExerciseE1RM(sets)).toBe(112);
    expect(deriveBestExerciseE1RM([makeSet({ weight: 100, reps: 1 })])).toBe(100);
    expect(deriveBestExerciseE1RM([makeSet({ weight: 50, reps: 16 })])).toBeNull();
    expect(deriveBestExerciseE1RM([makeSet({ weight: 0, reps: 10 })])).toBeNull();
  });

  it('formats integer and half-step RPE cleanly', () => {
    expect(formatRpeValue(8)).toBe('8');
    expect(formatRpeValue(8.5)).toBe('8.5');
    expect(formatRpeValue(9.0)).toBe('9');
  });
});

describe('ExerciseCard — e1RM, RPE pills, and warmup chips', () => {
  it('renders e1RM pill alongside Best Set, RPE pills on sets, and warmup chip on warmup rows', () => {
    const exercise = makeExercise([
      makeSet({
        id: 'w1',
        setNumber: 1,
        weight: 40,
        reps: 10,
        rpe: null,
        isWarmup: true,
      }),
      makeSet({
        id: 's1',
        setNumber: 2,
        weight: 96,
        reps: 5,
        rpe: 8.5,
        isWarmup: false,
      }),
      makeSet({
        id: 's2',
        setNumber: 3,
        weight: 90,
        reps: 8,
        rpe: 9,
        isWarmup: false,
      }),
    ]);

    const { container } = renderExerciseCard(exercise);

    // Best set highlight + canonical e1RM pill (90x8 = 114 > 96x5 = 112)
    const bestSetBanner = container.querySelector('.wd-best-set') as HTMLElement;
    expect(bestSetBanner).not.toBeNull();
    expect(within(bestSetBanner).getByText('הסט הטוב ביותר:')).toBeInTheDocument();

    const e1rmPill = container.querySelector('.wd-e1rm-pill') as HTMLElement;
    expect(e1rmPill).not.toBeNull();
    expect(e1rmPill).toHaveTextContent('e1RM משוער: 114 ק״ג');
    const e1rmNum = e1rmPill.querySelector('.kinetic-number[dir="ltr"]');
    expect(e1rmNum).toHaveTextContent('114');

    // Warmup set has a distinct "חימום" chip and warmup row styling
    const warmupChip = screen.getByText('חימום');
    expect(warmupChip).toHaveClass('wd-warmup-chip');
    expect(warmupChip.closest('.wd-sets-row')).toHaveClass('wd-sets-row--warmup');

    // Individual sets with rpe > 0 display compact LTR kinetic-number RPE pills
    const rpe85 = screen.getByText('RPE 8.5');
    expect(rpe85).toHaveAttribute('dir', 'ltr');
    expect(rpe85).toHaveClass('kinetic-number', 'wd-rpe-pill');

    const rpe9 = screen.getByText('RPE 9');
    expect(rpe9).toHaveAttribute('dir', 'ltr');
    expect(rpe9).toHaveClass('kinetic-number', 'wd-rpe-pill');
  });

  it('omits e1RM pill when reps > 15 and omits RPE column when no completed set has RPE > 0', () => {
    const exercise = makeExercise([
      makeSet({ id: 's1', setNumber: 1, weight: 40, reps: 20, rpe: null }),
      makeSet({ id: 's2', setNumber: 2, weight: 40, reps: 18, rpe: 0 }),
    ]);

    const { container } = renderExerciseCard(exercise);

    expect(container.querySelector('.wd-best-set')).not.toBeNull();
    expect(container.querySelector('.wd-e1rm-pill')).toBeNull();
    expect(container.querySelector('.wd-rpe-pill')).toBeNull();
    expect(container.querySelector('.wd-sets-head--with-rpe')).toBeNull();
    expect(screen.queryByText('חימום')).not.toBeInTheDocument();
  });
});

describe('workoutDetail.css & workout-micro.css motion contract', () => {
  it('uses GPU-only var(--ease-out) transitions with zero transition: all', () => {
    const wdCss = readFileSync(join(__dirname, '..', 'workoutDetail.css'), 'utf8');
    const microCss = readFileSync(
      join(__dirname, '..', '..', '..', 'components', 'workout', 'components', 'workout-micro.css'),
      'utf8'
    );

    expect(wdCss).not.toMatch(/transition\s*:\s*all\b/i);
    expect(microCss).not.toMatch(/transition\s*:\s*all\b/i);
    expect(wdCss).toContain('var(--ease-out)');
    expect(wdCss).toContain('@media (hover: hover) and (pointer: fine)');
  });
});
