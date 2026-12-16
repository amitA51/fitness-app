import { describe, expect, it } from 'vitest';
import type { WorkoutSet } from '../../../../types';
import { computeOverloadTarget, parseOverloadRepTop } from '../overloadTarget';

const mkSet = (weight: number, reps: number, overrides: Partial<WorkoutSet> = {}): WorkoutSet => ({
  id: `s-${weight}-${reps}`,
  setNumber: 1,
  weight,
  reps,
  rpe: null,
  isWarmup: false,
  isCompleted: true,
  notes: '',
  completedAt: '2026-12-01T10:00:00Z',
  ...overrides,
});

describe('overloadTarget — Beat Last Time single-step progression', () => {
  it('recommends +2.5 kg micro-load at same reps for barbell when all sets hit >= 8 reps', () => {
    const target = computeOverloadTarget({
      previousSets: [mkSet(100, 8), mkSet(100, 8), mkSet(100, 8)],
      equipment: 'barbell',
      exerciseName: 'לחיצת חזה במוט | Bench Press',
    });

    expect(target).not.toBeNull();
    expect(target?.strategy).toBe('weight');
    expect(target?.targetWeight).toBe(102.5);
    expect(target?.targetReps).toBe(8);
    expect(target?.weightDelta).toBe(2.5);
    expect(target?.repsDelta).toBe(0);
    expect(target?.label).toBe('יעד היום: 102.5 ק״ג × 8');
  });

  it('recommends +2 kg micro-load at same reps for dumbbell when all sets hit top reps', () => {
    const target = computeOverloadTarget({
      previousSets: [mkSet(24, 10), mkSet(24, 10)],
      equipment: 'dumbbell',
      exerciseName: 'לחיצת כתפיים במשקולות יד',
    });

    expect(target).not.toBeNull();
    expect(target?.strategy).toBe('weight');
    expect(target?.targetWeight).toBe(26);
    expect(target?.targetReps).toBe(10);
    expect(target?.weightDelta).toBe(2);
    expect(target?.label).toBe('יעד היום: 26 ק״ג × 10');
  });

  it('recommends +1 rep at same weight when working sets are below rep threshold', () => {
    const target = computeOverloadTarget({
      previousSets: [mkSet(100, 6), mkSet(100, 6), mkSet(100, 5)],
      equipment: 'barbell',
    });

    expect(target).not.toBeNull();
    expect(target?.strategy).toBe('reps');
    expect(target?.targetWeight).toBe(100);
    expect(target?.targetReps).toBe(7);
    expect(target?.weightDelta).toBe(0);
    expect(target?.repsDelta).toBe(1);
    expect(target?.label).toBe('יעד היום: 100 ק״ג × 7');
  });

  it('respects prescribed repRange upper bound before suggesting micro-load', () => {
    // 10 reps is < top of "8-12" -> +1 rep progression
    const stillBuilding = computeOverloadTarget({
      previousSets: [mkSet(60, 10), mkSet(60, 10)],
      equipment: 'machine',
      repRange: '8-12',
    });
    expect(stillBuilding?.strategy).toBe('reps');
    expect(stillBuilding?.targetWeight).toBe(60);
    expect(stillBuilding?.targetReps).toBe(11);

    // 12 reps hits top of "8-12" across all sets -> +2.5 kg micro-load
    const readyToLoad = computeOverloadTarget({
      previousSets: [mkSet(60, 12), mkSet(60, 12)],
      equipment: 'machine',
      repRange: '8-12',
    });
    expect(readyToLoad?.strategy).toBe('weight');
    expect(readyToLoad?.targetWeight).toBe(62.5);
    expect(readyToLoad?.targetReps).toBe(12);
  });

  it('recommends +1 rep for unweighted bodyweight exercises', () => {
    const target = computeOverloadTarget({
      previousSets: [mkSet(0, 10), mkSet(0, 9)],
      equipment: 'bodyweight',
      exerciseName: 'מתח | Pull-Up',
    });

    expect(target).not.toBeNull();
    expect(target?.strategy).toBe('reps');
    expect(target?.targetWeight).toBeNull();
    expect(target?.targetReps).toBe(11);
    expect(target?.label).toBe('יעד היום: 11 חזרות');
  });

  it('ignores warmup and skipped sets and returns null when no valid history exists', () => {
    expect(computeOverloadTarget({ previousSets: null })).toBeNull();
    expect(computeOverloadTarget({ previousSets: [] })).toBeNull();
    expect(
      computeOverloadTarget({
        previousSets: [
          mkSet(40, 10, { isWarmup: true }),
          mkSet(100, 8, { skipped: true }),
          mkSet(0, 0, { duration: 60 }),
        ],
      })
    ).toBeNull();

    // Mixed warmup + working: only working sets count
    const mixed = computeOverloadTarget({
      previousSets: [mkSet(40, 5, { isWarmup: true }), mkSet(80, 8), mkSet(80, 8)],
      equipment: 'barbell',
    });
    expect(mixed?.strategy).toBe('weight');
    expect(mixed?.targetWeight).toBe(82.5);
  });

  it('parses upper rep range bounds safely', () => {
    expect(parseOverloadRepTop('8-12')).toBe(12);
    expect(parseOverloadRepTop('6–8')).toBe(8);
    expect(parseOverloadRepTop('10')).toBe(10);
    expect(parseOverloadRepTop('AMRAP')).toBeNull();
    expect(parseOverloadRepTop(undefined)).toBeNull();
  });
});
