import { describe, expect, it } from 'vitest';
import type { WorkoutSet } from '../../../../types';
import { heaviestWorkingWeight, looksLikeTypo } from '../useWeightTypoGuard';

const set = (weight: number, reps: number, isWarmup = false): WorkoutSet => ({
  id: `${weight}x${reps}`,
  setNumber: 1,
  weight,
  reps,
  rpe: null,
  isWarmup,
  isCompleted: true,
  notes: '',
  completedAt: '2026-12-01T10:00:00Z',
});

describe('weight typo guard', () => {
  const last = [set(40, 10, true), set(80, 8), set(80, 7)];

  it('takes the heaviest working set, ignoring warm-ups', () => {
    expect(heaviestWorkingWeight(last)).toBe(80);
    expect(heaviestWorkingWeight([set(100, 5, true)])).toBe(0);
  });

  it('flags 800 typed for 80', () => {
    expect(looksLikeTypo(800, heaviestWorkingWeight(last))).toBe(true);
  });

  it('lets the same weight and a normal step up through', () => {
    expect(looksLikeTypo(80, heaviestWorkingWeight(last))).toBe(false);
    expect(looksLikeTypo(85, heaviestWorkingWeight(last))).toBe(false);
  });

  it('does not nag about a normal dumbbell step', () => {
    expect(looksLikeTypo(12, 10)).toBe(false);
  });

  it('stays quiet with no history', () => {
    expect(looksLikeTypo(800, 0)).toBe(false);
  });
});
