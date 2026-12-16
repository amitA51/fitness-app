// Official Mike Tuchscherer (RTS) RPE x Reps percentage matrix & Target Load Calculator.
// Supports RPE 6.0-10.0 (RIR 0-4) across 1-12 reps with exact bilinear interpolation,
// e1RM estimation from any reference set (weight x reps @ RIR), and equipment-aware rounding.

import type { WorkoutSet } from '../../../types';

export const RPE_MIN = 6;
export const RPE_MAX = 10;
export const RIR_MIN = 0;
export const RIR_MAX = 4;
export const RPE_REPS_MIN = 1;
export const RPE_REPS_MAX = 12;

export const RIR_OPTIONS = [0, 1, 2, 3, 4] as const;
export const REP_OPTIONS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] as const;

export interface RirMeta {
  rir: number;
  rpe: number;
  shortCue: string;
}

export const RIR_META: readonly RirMeta[] = [
  { rir: 0, rpe: 10, shortCue: 'כשל' },
  { rir: 1, rpe: 9, shortCue: '1 במאגר' },
  { rir: 2, rpe: 8, shortCue: '2 במאגר' },
  { rir: 3, rpe: 7, shortCue: '3 במאגר' },
  { rir: 4, rpe: 6, shortCue: '4 במאגר' },
] as const;

/**
 * Official Mike Tuchscherer / Reactive Training Systems RPE percentage chart.
 * Indexed by RPE step (6.0 to 10.0 in 0.5 increments), each array holds
 * % of 1RM for reps 1..12 (index = reps - 1).
 */
export const RPE_PERCENTAGE_MATRIX: Readonly<Record<number, readonly number[]>> = {
  10: [100.0, 95.5, 92.2, 89.2, 86.3, 83.7, 81.1, 78.6, 76.2, 73.9, 70.7, 68.0],
  9.5: [97.8, 93.9, 90.7, 87.8, 85.0, 82.4, 79.9, 77.4, 75.1, 72.3, 69.4, 66.7],
  9: [95.5, 92.2, 89.2, 86.3, 83.7, 81.1, 78.6, 76.2, 73.9, 70.7, 68.0, 65.3],
  8.5: [93.9, 90.7, 87.8, 85.0, 82.4, 79.9, 77.4, 75.1, 72.3, 69.4, 66.7, 64.0],
  8: [92.2, 89.2, 86.3, 83.7, 81.1, 78.6, 76.2, 73.9, 70.7, 68.0, 65.3, 62.6],
  7.5: [90.7, 87.8, 85.0, 82.4, 79.9, 77.4, 75.1, 72.3, 69.4, 66.7, 64.0, 61.3],
  7: [89.2, 86.3, 83.7, 81.1, 78.6, 76.2, 73.9, 70.7, 68.0, 65.3, 62.6, 59.9],
  6.5: [87.8, 85.0, 82.4, 79.9, 77.4, 75.1, 72.3, 69.4, 66.7, 64.0, 61.3, 58.6],
  6: [86.3, 83.7, 81.1, 78.6, 76.2, 73.9, 70.7, 68.0, 65.3, 62.6, 59.9, 57.4],
};

export interface RpeTargetLoadInput {
  e1rmKg: number;
  targetReps: number;
  targetRir: number;
  roundingStepKg?: number | undefined;
}

export interface RpeTargetLoadResult {
  e1rmKg: number;
  targetReps: number;
  targetRir: number;
  targetRpe: number;
  percentage: number;
  rawWeightKg: number;
  recommendedWeightKg: number;
  roundingStepKg: number;
}

export interface RpeComparisonRow {
  rir: number;
  rpe: number;
  shortCue: string;
  percentage: number;
  weightKg: number;
  isSelected: boolean;
}

export interface SeedE1RMResult {
  e1rmKg: number;
  referenceWeight: number;
  referenceReps: number;
  referenceRir: number;
  source: 'current' | 'previous' | 'default';
}

const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));

const roundOne = (value: number): number => Math.round(value * 10) / 10;
const roundTwo = (value: number): number => Math.round(value * 100) / 100;

/** Convert RPE (6-10) to RIR (0-4). */
export function rpeToRir(rpe: number): number {
  if (!Number.isFinite(rpe)) return 0;
  return roundOne(clamp(10 - rpe, RIR_MIN, RIR_MAX));
}

/** Convert RIR (0-4) to RPE (6-10). */
export function rirToRpe(rir: number): number {
  if (!Number.isFinite(rir)) return 10;
  return roundOne(clamp(10 - rir, RPE_MIN, RPE_MAX));
}

/** Round load to the nearest gym increment (e.g. 2.5 kg barbell, 2 kg dumbbell, 1 kg fine). */
export function roundLoadToIncrement(weightKg: number, stepKg = 2.5): number {
  if (!Number.isFinite(weightKg) || weightKg <= 0) return 0;
  const safeStep = Number.isFinite(stepKg) && stepKg > 0 ? stepKg : 2.5;
  return roundTwo(Math.round(weightKg / safeStep) * safeStep);
}

function getRowPercentage(rpeStep: number, reps: number): number {
  const row = RPE_PERCENTAGE_MATRIX[rpeStep] ?? RPE_PERCENTAGE_MATRIX[8]!;
  const clampedReps = clamp(reps, RPE_REPS_MIN, RPE_REPS_MAX);
  const lowIdx = Math.floor(clampedReps) - 1;
  const highIdx = Math.ceil(clampedReps) - 1;
  const lowVal = row[lowIdx] ?? row[0]!;
  if (lowIdx === highIdx) return lowVal;
  const highVal = row[highIdx] ?? lowVal;
  const frac = clampedReps - Math.floor(clampedReps);
  return lowVal + (highVal - lowVal) * frac;
}

/**
 * Look up % of 1RM from the Mike Tuchscherer RPE x Reps matrix with exact
 * bilinear interpolation for any continuous RPE in [6.0, 10.0] and reps in [1, 12].
 */
export function getRpePercentage(reps: number, rpe: number): number {
  if (!Number.isFinite(reps) || !Number.isFinite(rpe)) return 0;
  const clampedRpe = clamp(rpe, RPE_MIN, RPE_MAX);
  const clampedReps = clamp(reps, RPE_REPS_MIN, RPE_REPS_MAX);

  // Snap to bracketing 0.5 RPE steps
  const lowerStep = Math.floor(clampedRpe * 2) / 2;
  const upperStep = Math.ceil(clampedRpe * 2) / 2;

  const lowPct = getRowPercentage(lowerStep, clampedReps);
  if (Math.abs(upperStep - lowerStep) < 1e-9) {
    return roundTwo(lowPct);
  }

  const highPct = getRowPercentage(upperStep, clampedReps);
  const t = (clampedRpe - lowerStep) / (upperStep - lowerStep);
  return roundTwo(lowPct + (highPct - lowPct) * t);
}

/**
 * Estimate 1RM (kg) from a reference set performed at a given RIR (0..4).
 */
export function estimateE1RMFromRpe(weightKg: number, reps: number, rir = 0): number {
  if (!Number.isFinite(weightKg) || weightKg <= 0 || !Number.isFinite(reps) || reps < 1) {
    return 0;
  }
  const rpe = rirToRpe(rir);
  const pct = getRpePercentage(clamp(reps, RPE_REPS_MIN, RPE_REPS_MAX), rpe);
  if (pct <= 0) return 0;
  return roundOne(weightKg / (pct / 100));
}

/**
 * Compute recommended working weight from e1RM, target reps (1-12), and target RIR (0-4).
 */
export function calculateTargetLoad(input: RpeTargetLoadInput): RpeTargetLoadResult {
  const safeE1rm = Number.isFinite(input.e1rmKg) && input.e1rmKg > 0 ? roundOne(input.e1rmKg) : 0;
  const targetReps = Math.round(clamp(input.targetReps, RPE_REPS_MIN, RPE_REPS_MAX));
  const targetRir = roundOne(clamp(input.targetRir, RIR_MIN, RIR_MAX));
  const targetRpe = rirToRpe(targetRir);
  const roundingStepKg =
    typeof input.roundingStepKg === 'number' &&
    Number.isFinite(input.roundingStepKg) &&
    input.roundingStepKg > 0
      ? input.roundingStepKg
      : 2.5;

  const percentage = getRpePercentage(targetReps, targetRpe);
  const rawWeightKg = safeE1rm > 0 ? roundTwo((safeE1rm * percentage) / 100) : 0;
  const recommendedWeightKg =
    rawWeightKg > 0 ? roundLoadToIncrement(rawWeightKg, roundingStepKg) : 0;

  return {
    e1rmKg: safeE1rm,
    targetReps,
    targetRir,
    targetRpe,
    percentage,
    rawWeightKg,
    recommendedWeightKg,
    roundingStepKg,
  };
}

/**
 * Build the quick-compare table across RIR 0..4 for the chosen target reps.
 */
export function buildAdjacentRirTable(
  e1rmKg: number,
  targetReps: number,
  selectedRir: number,
  roundingStepKg = 2.5
): RpeComparisonRow[] {
  const safeReps = Math.round(clamp(targetReps, RPE_REPS_MIN, RPE_REPS_MAX));
  const safeSelected = roundOne(clamp(selectedRir, RIR_MIN, RIR_MAX));

  return RIR_META.map((meta) => {
    const calc = calculateTargetLoad({
      e1rmKg,
      targetReps: safeReps,
      targetRir: meta.rir,
      roundingStepKg,
    });
    return {
      rir: meta.rir,
      rpe: meta.rpe,
      shortCue: meta.shortCue,
      percentage: calc.percentage,
      weightKg: calc.recommendedWeightKg,
      isSelected: Math.abs(meta.rir - safeSelected) < 0.01,
    };
  });
}

function findBestE1RMInSets(
  sets: readonly WorkoutSet[] | null | undefined
): { e1rmKg: number; weight: number; reps: number; rir: number } | null {
  if (!sets || sets.length === 0) return null;
  let best: { e1rmKg: number; weight: number; reps: number; rir: number } | null = null;

  for (const s of sets) {
    if (!s || s.isWarmup || s.skipped) continue;
    const w = s.weight ?? 0;
    const r = s.reps ?? 0;
    if (!Number.isFinite(w) || w <= 0 || !Number.isFinite(r) || r < 1) continue;
    const rir = typeof s.rpe === 'number' && Number.isFinite(s.rpe) ? rpeToRir(s.rpe) : 0;
    const cappedReps = Math.min(RPE_REPS_MAX, Math.round(r));
    const est = estimateE1RMFromRpe(w, cappedReps, rir);
    if (est > 0 && (!best || est > best.e1rmKg)) {
      best = { e1rmKg: est, weight: w, reps: cappedReps, rir };
    }
  }
  return best;
}

/**
 * Auto-seed e1RM from the active exercise's best working set, falling back to
 * the previous session's best working set, or a clean 100 kg starter default.
 */
export function deriveSeedE1RM(
  currentSets?: readonly WorkoutSet[] | null,
  previousSets?: readonly WorkoutSet[] | null
): SeedE1RMResult {
  const fromCurrent = findBestE1RMInSets(currentSets);
  if (fromCurrent) {
    return {
      e1rmKg: fromCurrent.e1rmKg,
      referenceWeight: fromCurrent.weight,
      referenceReps: fromCurrent.reps,
      referenceRir: fromCurrent.rir,
      source: 'current',
    };
  }

  const fromPrevious = findBestE1RMInSets(previousSets);
  if (fromPrevious) {
    return {
      e1rmKg: fromPrevious.e1rmKg,
      referenceWeight: fromPrevious.weight,
      referenceReps: fromPrevious.reps,
      referenceRir: fromPrevious.rir,
      source: 'previous',
    };
  }

  return {
    e1rmKg: 100,
    referenceWeight: 80,
    referenceReps: 5,
    referenceRir: 2,
    source: 'default',
  };
}
