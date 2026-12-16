import { describe, expect, it } from 'vitest';
import type { WorkoutSet } from '../../../../types';
import {
  RPE_PERCENTAGE_MATRIX,
  buildAdjacentRirTable,
  calculateTargetLoad,
  deriveSeedE1RM,
  estimateE1RMFromRpe,
  getRpePercentage,
  rirToRpe,
  roundLoadToIncrement,
  rpeToRir,
} from '../rpeCalculator';

const mkSet = (overrides: Partial<WorkoutSet> = {}): WorkoutSet => ({
  id: 's1',
  setNumber: 1,
  weight: 100,
  reps: 5,
  rpe: null,
  isWarmup: false,
  isCompleted: false,
  notes: '',
  completedAt: null,
  ...overrides,
});

describe('rpeCalculator — Mike Tuchscherer RPE x Reps matrix', () => {
  it('matches official RTS percentage anchor points across RPE 6-10 and 1-12 reps', () => {
    expect(getRpePercentage(1, 10)).toBe(100);
    expect(getRpePercentage(1, 9)).toBe(95.5);
    expect(getRpePercentage(1, 8)).toBe(92.2);
    expect(getRpePercentage(5, 10)).toBe(86.3);
    expect(getRpePercentage(5, 8)).toBe(81.1);
    expect(getRpePercentage(8, 8)).toBe(73.9);
    expect(getRpePercentage(10, 7)).toBe(65.3);
    expect(getRpePercentage(12, 6)).toBe(57.4);
  });

  it('maintains strict monotonic decrease as reps increase or RPE decreases', () => {
    const rpes = [10, 9.5, 9, 8.5, 8, 7.5, 7, 6.5, 6];
    for (const rpe of rpes) {
      const row = RPE_PERCENTAGE_MATRIX[rpe]!;
      expect(row).toHaveLength(12);
      for (let i = 1; i < row.length; i++) {
        expect(row[i - 1]!).toBeGreaterThan(row[i]!);
      }
    }
    for (let reps = 1; reps <= 12; reps++) {
      for (let i = 1; i < rpes.length; i++) {
        expect(getRpePercentage(reps, rpes[i - 1]!)).toBeGreaterThan(
          getRpePercentage(reps, rpes[i]!)
        );
      }
    }
  });

  it('interpolates continuously for intermediate RPE and fractional reps', () => {
    // Midpoint between RPE 8.0 (81.1) and RPE 8.5 (82.4) at 5 reps = 81.75
    expect(getRpePercentage(5, 8.25)).toBe(81.75);
    // Midpoint between 4 reps (83.7) and 5 reps (81.1) at RPE 8 = 82.4
    expect(getRpePercentage(4.5, 8)).toBe(82.4);
    // Clamps out-of-range inputs safely
    expect(getRpePercentage(20, 4)).toBe(57.4);
    expect(getRpePercentage(0, 12)).toBe(100);
  });

  it('converts cleanly between RPE and RIR with safe clamping', () => {
    expect(rpeToRir(10)).toBe(0);
    expect(rpeToRir(8)).toBe(2);
    expect(rpeToRir(6)).toBe(4);
    expect(rpeToRir(3)).toBe(4);
    expect(rpeToRir(11)).toBe(0);

    expect(rirToRpe(0)).toBe(10);
    expect(rirToRpe(2)).toBe(8);
    expect(rirToRpe(4)).toBe(6);
    expect(rirToRpe(7)).toBe(6);
    expect(rirToRpe(-1)).toBe(10);
  });

  it('estimates e1RM from a reference set factoring in RIR', () => {
    // 100 kg x 5 @ RIR 2 (RPE 8 = 81.1%) -> 123.3 kg
    expect(estimateE1RMFromRpe(100, 5, 2)).toBe(123.3);
    // 100 kg x 1 @ RIR 0 (RPE 10 = 100%) -> 100 kg
    expect(estimateE1RMFromRpe(100, 1, 0)).toBe(100);
    expect(estimateE1RMFromRpe(0, 5, 2)).toBe(0);
    expect(estimateE1RMFromRpe(100, 0, 2)).toBe(0);
  });

  it('computes recommended target load with equipment-aware rounding', () => {
    const barbell = calculateTargetLoad({
      e1rmKg: 130,
      targetReps: 5,
      targetRir: 2,
      roundingStepKg: 2.5,
    });
    // 130 * 0.811 = 105.43 -> 105 kg
    expect(barbell.percentage).toBe(81.1);
    expect(barbell.targetRpe).toBe(8);
    expect(barbell.recommendedWeightKg).toBe(105);

    const dumbbell = calculateTargetLoad({
      e1rmKg: 40,
      targetReps: 8,
      targetRir: 1,
      roundingStepKg: 2,
    });
    // 40 * 0.762 = 30.48 -> 30 kg
    expect(dumbbell.recommendedWeightKg).toBe(30);
    expect(roundLoadToIncrement(31.2, 2)).toBe(32);
  });

  it('builds a 5-row adjacent RIR comparison table ordered RIR 0..4 with descending loads', () => {
    const rows = buildAdjacentRirTable(120, 6, 2, 2.5);
    expect(rows).toHaveLength(5);
    expect(rows.map((r) => r.rir)).toEqual([0, 1, 2, 3, 4]);
    expect(rows.find((r) => r.isSelected)?.rir).toBe(2);
    for (let i = 1; i < rows.length; i++) {
      expect(rows[i - 1]!.weightKg).toBeGreaterThanOrEqual(rows[i]!.weightKg);
    }
  });

  it('auto-seeds e1RM from current working sets, then previous sets, then clean default', () => {
    const fromCurrent = deriveSeedE1RM(
      [
        mkSet({ id: 'w1', weight: 60, reps: 6, isWarmup: true }),
        mkSet({ id: 's1', weight: 100, reps: 5, rpe: 8 }),
      ],
      [mkSet({ id: 'p1', weight: 90, reps: 5 })]
    );
    expect(fromCurrent.source).toBe('current');
    expect(fromCurrent.e1rmKg).toBe(123.3);
    expect(fromCurrent.referenceRir).toBe(2);

    const fromPrev = deriveSeedE1RM(
      [mkSet({ weight: 0, reps: 0 })],
      [mkSet({ id: 'p1', weight: 80, reps: 8, rpe: 9 })]
    );
    expect(fromPrev.source).toBe('previous');
    expect(fromPrev.referenceWeight).toBe(80);
    expect(fromPrev.referenceRir).toBe(1);

    const fallback = deriveSeedE1RM([], null);
    expect(fallback.source).toBe('default');
    expect(fallback.e1rmKg).toBe(100);
  });
});
