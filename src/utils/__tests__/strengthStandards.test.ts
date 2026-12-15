import { describe, expect, it } from 'vitest';
import {
  MAX_ESTIMATE_REPS,
  STRENGTH_TIER_LABELS,
  buildRepMaxTable,
  computeBigThreeSummary,
  estimateOneRepMax,
  getLiftStandard,
} from '../strengthStandards';

describe('estimateOneRepMax', () => {
  it('returns 0 for invalid, non-positive, or sub-1 rep inputs', () => {
    expect(estimateOneRepMax(0, 5)).toBe(0);
    expect(estimateOneRepMax(-60, 5)).toBe(0);
    expect(estimateOneRepMax(100, 0)).toBe(0);
    expect(estimateOneRepMax(100, -3)).toBe(0);
    expect(estimateOneRepMax(100, 0.5)).toBe(0);
    expect(estimateOneRepMax(Number.NaN, 5)).toBe(0);
    expect(estimateOneRepMax(100, Number.POSITIVE_INFINITY)).toBe(0);
  });

  it('returns exact weight for a 1-rep max', () => {
    expect(estimateOneRepMax(120, 1)).toBe(120);
    expect(estimateOneRepMax(82.5, 1)).toBe(82.5);
  });

  it('uses Epley for 2–10 reps (matching workoutMath)', () => {
    // 100 * (1 + 5/30) = 116.666... -> 116.7
    expect(estimateOneRepMax(100, 5)).toBe(116.7);
    // 100 * (1 + 10/30) = 133.333... -> 133.3
    expect(estimateOneRepMax(100, 10)).toBe(133.3);
    // 80 * (1 + 8/30) = 101.333... -> 101.3
    expect(estimateOneRepMax(80, 8)).toBe(101.3);
  });

  it('uses smooth Epley+Brzycki blend for 11–15 reps and increases monotonically', () => {
    const r10 = estimateOneRepMax(100, 10);
    const r11 = estimateOneRepMax(100, 11);
    const r12 = estimateOneRepMax(100, 12);
    const r15 = estimateOneRepMax(100, 15);

    // At 12 reps: Epley = 140, Brzycki = 36/25*100 = 144 -> blend = 142.0
    expect(r12).toBe(142);
    // At 15 reps: Epley = 150, Brzycki = 36/22*100 = 163.636... -> blend = 156.8
    expect(r15).toBe(156.8);

    expect(r11).toBeGreaterThan(r10);
    expect(r12).toBeGreaterThan(r11);
    expect(r15).toBeGreaterThan(r12);
  });

  it('caps reps cleanly at MAX_ESTIMATE_REPS (15)', () => {
    const atCap = estimateOneRepMax(100, MAX_ESTIMATE_REPS);
    expect(estimateOneRepMax(100, 20)).toBe(atCap);
    expect(estimateOneRepMax(100, 35)).toBe(atCap);
    expect(estimateOneRepMax(100, 100)).toBe(atCap);
  });

  it('floors fractional rep inputs safely', () => {
    expect(estimateOneRepMax(100, 5.9)).toBe(estimateOneRepMax(100, 5));
  });
});

describe('buildRepMaxTable', () => {
  it('returns an empty array for non-positive or invalid 1RM', () => {
    expect(buildRepMaxTable(0)).toEqual([]);
    expect(buildRepMaxTable(-100)).toEqual([]);
    expect(buildRepMaxTable(Number.NaN)).toEqual([]);
  });

  it('returns rows from 1RM (100%) down to 15RM (65%) with Hebrew training zones', () => {
    const rows = buildRepMaxTable(100);
    expect(rows.map((r) => `${r.reps}RM:${r.percentage}%`)).toEqual([
      '1RM:100%',
      '2RM:95%',
      '3RM:93%',
      '5RM:87%',
      '6RM:85%',
      '8RM:80%',
      '10RM:75%',
      '12RM:70%',
      '15RM:65%',
    ]);

    expect(rows.find((r) => r.reps === 1)?.zoneLabel).toBe('כוח מרבי');
    expect(rows.find((r) => r.reps === 3)?.zoneLabel).toBe('כוח מרבי');
    expect(rows.find((r) => r.reps === 5)?.zoneLabel).toBe('כוח והיפרטרופיה');
    expect(rows.find((r) => r.reps === 6)?.zoneLabel).toBe('כוח והיפרטרופיה');
    expect(rows.find((r) => r.reps === 8)?.zoneLabel).toBe('היפרטרופיה');
    expect(rows.find((r) => r.reps === 10)?.zoneLabel).toBe('היפרטרופיה');
    expect(rows.find((r) => r.reps === 12)?.zoneLabel).toBe('סיבולת שריר');
    expect(rows.find((r) => r.reps === 15)?.zoneLabel).toBe('סיבולת שריר');
  });

  it('rounds to nearest 0.5 kg by default and supports 2.5 kg increments', () => {
    // 113 * 0.87 = 98.31 -> 98.5 (0.5 kg) or 97.5 (2.5 kg)
    const halfStep = buildRepMaxTable(113);
    const barStep = buildRepMaxTable(113, { stepKg: 2.5 });

    expect(halfStep.find((r) => r.reps === 5)?.weightKg).toBe(98.5);
    expect(barStep.find((r) => r.reps === 5)?.weightKg).toBe(97.5);

    for (const row of barStep) {
      expect(row.weightKg % 2.5).toBe(0);
    }
  });
});

describe('getLiftStandard', () => {
  it('returns null when oneRmKg or bodyWeightKg is invalid', () => {
    expect(getLiftStandard('squat', 0, 80, 'male')).toBeNull();
    expect(getLiftStandard('squat', 100, 0, 'male')).toBeNull();
    expect(getLiftStandard('bench', -80, 75, 'female')).toBeNull();
    expect(getLiftStandard('deadlift', 140, Number.NaN)).toBeNull();
  });

  it('classifies all 5 male squat tiers accurately with progress and next target', () => {
    const bw = 80; // male squat thresholds: 80 / 120 / 160 / 200

    const beginner = getLiftStandard('squat', 60, bw, 'male');
    expect(beginner?.tier).toBe('beginner');
    expect(beginner?.tierLabel).toBe(STRENGTH_TIER_LABELS.beginner);
    expect(beginner?.ratio).toBe(0.75);
    expect(beginner?.nextTier).toBe('novice');
    expect(beginner?.nextTierTargetKg).toBe(80);
    expect(beginner?.kgToNextTier).toBe(20);
    expect(beginner?.progressPct).toBe(75);

    const novice = getLiftStandard('squat', 100, bw, 'male');
    expect(novice?.tier).toBe('novice');
    expect(novice?.nextTier).toBe('intermediate');
    expect(novice?.nextTierTargetKg).toBe(120);
    expect(novice?.kgToNextTier).toBe(20);
    expect(novice?.progressPct).toBe(50);

    const intermediate = getLiftStandard('squat', 140, bw, 'male');
    expect(intermediate?.tier).toBe('intermediate');
    expect(intermediate?.nextTier).toBe('advanced');
    expect(intermediate?.nextTierTargetKg).toBe(160);
    expect(intermediate?.progressPct).toBe(50);

    const advanced = getLiftStandard('squat', 180, bw, 'male');
    expect(advanced?.tier).toBe('advanced');
    expect(advanced?.nextTier).toBe('elite');
    expect(advanced?.nextTierTargetKg).toBe(200);
    expect(advanced?.progressPct).toBe(50);

    const elite = getLiftStandard('squat', 210, bw, 'male');
    expect(elite?.tier).toBe('elite');
    expect(elite?.tierLabel).toBe('עלית');
    expect(elite?.nextTier).toBeNull();
    expect(elite?.nextTierLabel).toBeNull();
    expect(elite?.nextTierTargetKg).toBeNull();
    expect(elite?.kgToNextTier).toBe(0);
    expect(elite?.progressPct).toBe(100);
  });

  it('applies female and gender-neutral standards appropriately', () => {
    // 60 kg lifter with 60 kg bench (1.0x BW):
    // female: advanced (threshold 1.0x), male: novice (between 0.75x and 1.1x), other: intermediate (0.9x..1.25x)
    expect(getLiftStandard('bench', 60, 60, 'female')?.tier).toBe('advanced');
    expect(getLiftStandard('bench', 60, 60, 'male')?.tier).toBe('novice');
    expect(getLiftStandard('bench', 60, 60, 'other')?.tier).toBe('intermediate');
    expect(getLiftStandard('bench', 60, 60)?.tier).toBe('intermediate');
  });

  it('always computes a strictly positive kgToNextTier when below elite', () => {
    const res = getLiftStandard('deadlift', 179.9, 80, 'male');
    expect(res?.tier).toBe('intermediate');
    expect(res?.nextTier).toBe('advanced');
    expect(res?.kgToNextTier).toBeGreaterThan(0);
  });
});

describe('computeBigThreeSummary', () => {
  it('computes total, bodyweight ratio, overall tier, and per-lift standards for all three lifts', () => {
    // 80 kg male: squat 140 (1.75x) + bench 100 (1.25x) + deadlift 160 (2.0x) = 400 kg = 5.0x BW
    // Male combined thresholds: novice 3.0x (240), intermediate 4.35x (348), advanced 5.75x (460), elite 7.15x (572)
    const summary = computeBigThreeSummary({
      squat: 140,
      bench: 100,
      deadlift: 160,
      bodyWeightKg: 80,
      gender: 'male',
    });

    expect(summary.totalKg).toBe(400);
    expect(summary.loggedCount).toBe(3);
    expect(summary.isComplete).toBe(true);
    expect(summary.bodyweightRatio).toBe(5);
    expect(summary.overallTier).toBe('intermediate');
    expect(summary.overallTierLabel).toBe('מתקדם');
    expect(summary.lifts.squat?.tier).toBe('intermediate');
    expect(summary.lifts.bench?.tier).toBe('intermediate');
    expect(summary.lifts.deadlift?.tier).toBe('intermediate');
  });

  it('handles missing bodyweight gracefully without crashing or inventing ratios', () => {
    const summary = computeBigThreeSummary({
      squat: 120,
      bench: 85,
      deadlift: 150,
      bodyWeightKg: null,
    });

    expect(summary.totalKg).toBe(355);
    expect(summary.loggedCount).toBe(3);
    expect(summary.isComplete).toBe(true);
    expect(summary.bodyweightRatio).toBeNull();
    expect(summary.overallTier).toBeNull();
    expect(summary.overallTierLabel).toBeNull();
    expect(summary.lifts.squat).toBeNull();
    expect(summary.lifts.bench).toBeNull();
    expect(summary.lifts.deadlift).toBeNull();
  });

  it('grades partial (2-lift) totals honestly against only the logged lifts thresholds', () => {
    // 80 kg male with squat 160 (advanced 2.0x) + bench 120 (advanced 1.5x) = 280 kg (3.5x)
    // Summed advanced threshold for squat+bench = 3.5x -> overallTier should be 'advanced'!
    const summary = computeBigThreeSummary({
      squat: 160,
      bench: 120,
      deadlift: null,
      bodyWeightKg: 80,
      gender: 'male',
    });

    expect(summary.totalKg).toBe(280);
    expect(summary.loggedCount).toBe(2);
    expect(summary.isComplete).toBe(false);
    expect(summary.bodyweightRatio).toBe(3.5);
    expect(summary.overallTier).toBe('advanced');
    expect(summary.lifts.deadlift).toBeNull();
  });

  it('returns empty zeros/nulls when no lifts are logged', () => {
    const summary = computeBigThreeSummary({ bodyWeightKg: 80, gender: 'male' });
    expect(summary.totalKg).toBe(0);
    expect(summary.loggedCount).toBe(0);
    expect(summary.isComplete).toBe(false);
    expect(summary.bodyweightRatio).toBeNull();
    expect(summary.overallTier).toBeNull();
  });
});
