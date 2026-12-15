// ============================================================================
// SPARKOS FITNESS — Strength Math & Standards (pure, unit-testable)
// ============================================================================
// Single source of truth for:
//   - Estimated 1RM (Epley <= 10 reps, smooth Epley+Brzycki blend 11–15, capped at 15)
//   - Training zones & %1RM rep-max table (100% down to 65%)
//   - Realistic bodyweight-ratio strength standards for Squat / Bench / Deadlift
//   - Big Three combined total, bodyweight multiplier, and overall tier

export type BigThreeLift = 'squat' | 'bench' | 'deadlift';

export type StandardGender = 'male' | 'female' | 'other';

export type StrengthTier = 'beginner' | 'novice' | 'intermediate' | 'advanced' | 'elite';

export type TrainingZoneId = 'max_strength' | 'strength_hypertrophy' | 'hypertrophy' | 'endurance';

/** Upper rep bound for reliable 1RM estimation (higher reps are capped here). */
export const MAX_ESTIMATE_REPS = 15;

export const STRENGTH_TIER_ORDER: readonly StrengthTier[] = [
  'beginner',
  'novice',
  'intermediate',
  'advanced',
  'elite',
] as const;

export const STRENGTH_TIER_LABELS: Record<StrengthTier, string> = {
  beginner: 'מתחילים',
  novice: 'בסיסי',
  intermediate: 'מתקדם',
  advanced: 'גבוה',
  elite: 'עלית',
};

export const BIG_THREE_LABELS: Record<BigThreeLift, string> = {
  squat: 'סקוואט',
  bench: 'לחיצת חזה',
  deadlift: 'דדליפט',
};

export interface TrainingZoneMeta {
  id: TrainingZoneId;
  label: string;
  repRangeLabel: string;
  goalLabel: string;
}

export const TRAINING_ZONES: Record<TrainingZoneId, TrainingZoneMeta> = {
  max_strength: {
    id: 'max_strength',
    label: 'כוח מרבי',
    repRangeLabel: '1–3 חזרות',
    goalLabel: 'גיוס יחידות מוטוריות ושיאי כוח',
  },
  strength_hypertrophy: {
    id: 'strength_hypertrophy',
    label: 'כוח והיפרטרופיה',
    repRangeLabel: '4–6 חזרות',
    goalLabel: 'בניית כוח עם נפח איכותי',
  },
  hypertrophy: {
    id: 'hypertrophy',
    label: 'היפרטרופיה',
    repRangeLabel: '8–10 חזרות',
    goalLabel: 'עלייה במסת שריר ועומס מכני',
  },
  endurance: {
    id: 'endurance',
    label: 'סיבולת שריר',
    repRangeLabel: '12–15 חזרות',
    goalLabel: 'סבולת מקומית, טכניקה ושליטה',
  },
};

export interface RepMaxRow {
  reps: number;
  label: string;
  percentage: number;
  weightKg: number;
  zone: TrainingZoneId;
  zoneLabel: string;
  repRange: string;
}

export interface RepMaxTableOptions {
  /** Rounding increment in kg (default: 0.5). Commonly 0.5 or 2.5. */
  stepKg?: number;
}

export interface LiftStandardResult {
  lift: BigThreeLift;
  tier: StrengthTier;
  tierLabel: string;
  /** 0 (beginner) through 4 (elite). */
  tierIndex: number;
  /** Lift 1RM divided by bodyweight, rounded to 2 decimals. */
  ratio: number;
  /** Next tier key, or null when already at elite. */
  nextTier: StrengthTier | null;
  /** Hebrew label for next tier, or null when already at elite. */
  nextTierLabel: string | null;
  /** Target 1RM in kg to enter the next tier (rounded up to 0.5 kg), or null at elite. */
  nextTierTargetKg: number | null;
  /** Additional kg needed to reach the next tier (0 at elite). */
  kgToNextTier: number;
  /** Progress 0..100 within the current tier span (100 at elite). */
  progressPct: number;
}

export interface BigThreeSummaryInput {
  squat?: number | null;
  bench?: number | null;
  deadlift?: number | null;
  bodyWeightKg?: number | null;
  gender?: StandardGender | null;
}

export interface BigThreeSummary {
  /** Sum of all positive logged lifts (kg, rounded to 1 decimal). */
  totalKg: number;
  /** Number of lifts with valid positive data (0..3). */
  loggedCount: number;
  /** True when all three lifts have valid data. */
  isComplete: boolean;
  /** Total kg divided by bodyweight (rounded to 2 decimals), or null if bodyweight unavailable. */
  bodyweightRatio: number | null;
  /** Overall strength tier across logged lifts, or null if bodyweight unavailable or no lifts. */
  overallTier: StrengthTier | null;
  /** Hebrew label for overallTier, or null when overallTier is null. */
  overallTierLabel: string | null;
  /** Individual lift standards when bodyweight is available, else null per lift. */
  lifts: Record<BigThreeLift, LiftStandardResult | null>;
}

// Ordered thresholds [novice, intermediate, advanced, elite] as multiples of bodyweight.
// Calibrated from ExRx / Symmetric Strength / StrengthLevel realistic recreational-to-competitive norms.
type TierThresholds = readonly [number, number, number, number];

const LIFT_THRESHOLDS: Record<StandardGender, Record<BigThreeLift, TierThresholds>> = {
  male: {
    squat: [1.0, 1.5, 2.0, 2.5],
    bench: [0.75, 1.1, 1.5, 1.85],
    deadlift: [1.25, 1.75, 2.25, 2.8],
  },
  female: {
    squat: [0.7, 1.1, 1.5, 1.9],
    bench: [0.45, 0.7, 1.0, 1.3],
    deadlift: [0.9, 1.3, 1.75, 2.2],
  },
  // Gender-neutral midpoint between male and female standards.
  other: {
    squat: [0.85, 1.3, 1.75, 2.2],
    bench: [0.6, 0.9, 1.25, 1.575],
    deadlift: [1.075, 1.525, 2.0, 2.5],
  },
};

const REP_MAX_TEMPLATE: ReadonlyArray<{
  reps: number;
  percentage: number;
  zone: TrainingZoneId;
  repRange: string;
}> = [
  { reps: 1, percentage: 100, zone: 'max_strength', repRange: '1' },
  { reps: 2, percentage: 95, zone: 'max_strength', repRange: '2' },
  { reps: 3, percentage: 93, zone: 'max_strength', repRange: '3' },
  { reps: 5, percentage: 87, zone: 'strength_hypertrophy', repRange: '4–5' },
  { reps: 6, percentage: 85, zone: 'strength_hypertrophy', repRange: '6' },
  { reps: 8, percentage: 80, zone: 'hypertrophy', repRange: '8' },
  { reps: 10, percentage: 75, zone: 'hypertrophy', repRange: '10' },
  { reps: 12, percentage: 70, zone: 'endurance', repRange: '12' },
  { reps: 15, percentage: 65, zone: 'endurance', repRange: '15' },
];

const isPositiveFinite = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value > 0;

const roundToOneDecimal = (value: number): number => Math.round(value * 10) / 10;

const roundToTwoDecimals = (value: number): number => Math.round(value * 100) / 100;

const roundToStep = (value: number, stepKg: number): number => {
  const safeStep = isPositiveFinite(stepKg) ? stepKg : 0.5;
  return roundToTwoDecimals(Math.round(value / safeStep) * safeStep);
};

const ceilToHalfKg = (value: number): number => Math.ceil(value * 2) / 2;

const resolveGender = (gender?: StandardGender | null): StandardGender =>
  gender === 'male' || gender === 'female' || gender === 'other' ? gender : 'other';

/**
 * Estimate 1-rep max (kg) from a working set.
 * - Returns `0` for non-positive, NaN, infinite, or `< 1` rep inputs.
 * - Returns exact weight for 1 rep.
 * - Uses Epley for 2–10 reps (aligned with `workoutMath.oneRepMax`).
 * - Blends Epley + Brzycki smoothly for 11–15 reps (C0 continuous at 10 reps where both equal 4/3).
 * - Caps reps cleanly at `MAX_ESTIMATE_REPS` (15) to avoid high-rep formula divergence.
 */
export function estimateOneRepMax(weightKg: number, reps: number): number {
  if (!isPositiveFinite(weightKg) || !isPositiveFinite(reps)) {
    return 0;
  }

  const wholeReps = Math.floor(reps);
  if (wholeReps < 1) {
    return 0;
  }
  if (wholeReps === 1) {
    return roundToOneDecimal(weightKg);
  }

  const cappedReps = Math.min(wholeReps, MAX_ESTIMATE_REPS);
  const epley = weightKg * (1 + cappedReps / 30);

  if (cappedReps <= 10) {
    return roundToOneDecimal(epley);
  }

  const brzycki = weightKg * (36 / (37 - cappedReps));
  const blended = (epley + brzycki) / 2;
  return roundToOneDecimal(blended);
}

/**
 * Build a structured %1RM rep-max table (100% down to 65%) with Hebrew training zones.
 * Weights are rounded to the nearest `stepKg` (default `0.5 kg`, supports `2.5 kg`).
 */
export function buildRepMaxTable(oneRmKg: number, options: RepMaxTableOptions = {}): RepMaxRow[] {
  if (!isPositiveFinite(oneRmKg)) {
    return [];
  }

  const stepKg = isPositiveFinite(options.stepKg) ? options.stepKg : 0.5;

  return REP_MAX_TEMPLATE.map((entry) => ({
    reps: entry.reps,
    label: `${entry.reps}RM`,
    percentage: entry.percentage,
    weightKg: roundToStep((oneRmKg * entry.percentage) / 100, stepKg),
    zone: entry.zone,
    zoneLabel: TRAINING_ZONES[entry.zone].label,
    repRange: entry.repRange,
  }));
}

function classifyByThresholds(
  rawRatio: number,
  thresholds: TierThresholds
): {
  tier: StrengthTier;
  tierIndex: number;
  lowerRatio: number;
  upperRatio: number | null;
  nextTier: StrengthTier | null;
} {
  const [novice, intermediate, advanced, elite] = thresholds;

  if (rawRatio >= elite) {
    return { tier: 'elite', tierIndex: 4, lowerRatio: elite, upperRatio: null, nextTier: null };
  }
  if (rawRatio >= advanced) {
    return {
      tier: 'advanced',
      tierIndex: 3,
      lowerRatio: advanced,
      upperRatio: elite,
      nextTier: 'elite',
    };
  }
  if (rawRatio >= intermediate) {
    return {
      tier: 'intermediate',
      tierIndex: 2,
      lowerRatio: intermediate,
      upperRatio: advanced,
      nextTier: 'advanced',
    };
  }
  if (rawRatio >= novice) {
    return {
      tier: 'novice',
      tierIndex: 1,
      lowerRatio: novice,
      upperRatio: intermediate,
      nextTier: 'intermediate',
    };
  }
  return {
    tier: 'beginner',
    tierIndex: 0,
    lowerRatio: 0,
    upperRatio: novice,
    nextTier: 'novice',
  };
}

/**
 * Evaluate a single Big Three lift against bodyweight-ratio strength standards.
 * Returns `null` when either `oneRmKg` or `bodyWeightKg` is missing/non-positive.
 */
export function getLiftStandard(
  lift: BigThreeLift,
  oneRmKg: number,
  bodyWeightKg: number,
  gender?: StandardGender | null
): LiftStandardResult | null {
  if (!isPositiveFinite(oneRmKg) || !isPositiveFinite(bodyWeightKg)) {
    return null;
  }

  const thresholds = LIFT_THRESHOLDS[resolveGender(gender)][lift];
  const rawRatio = oneRmKg / bodyWeightKg;
  const { tier, tierIndex, lowerRatio, upperRatio, nextTier } = classifyByThresholds(
    rawRatio,
    thresholds
  );

  let nextTierTargetKg: number | null = null;
  let kgToNextTier = 0;
  let progressPct = 100;

  if (upperRatio !== null && nextTier !== null) {
    const rawTargetKg = upperRatio * bodyWeightKg;
    // Ceiling to 0.5 kg guarantees the displayed target actually crosses the tier boundary.
    nextTierTargetKg = ceilToHalfKg(rawTargetKg);
    kgToNextTier = Math.max(0.5, roundToOneDecimal(nextTierTargetKg - oneRmKg));
    const span = upperRatio - lowerRatio;
    const rawProgress = span > 0 ? ((rawRatio - lowerRatio) / span) * 100 : 0;
    progressPct = Math.max(0, Math.min(100, Math.round(rawProgress)));
  }

  return {
    lift,
    tier,
    tierLabel: STRENGTH_TIER_LABELS[tier],
    tierIndex,
    ratio: roundToTwoDecimals(rawRatio),
    nextTier,
    nextTierLabel: nextTier ? STRENGTH_TIER_LABELS[nextTier] : null,
    nextTierTargetKg,
    kgToNextTier,
    progressPct,
  };
}

/**
 * Compute combined Big Three total (kg), bodyweight ratio, overall tier, and per-lift standards.
 * Gracefully handles partial lifts (1 or 2 logged) and missing bodyweight.
 */
export function computeBigThreeSummary(input: BigThreeSummaryInput): BigThreeSummary {
  const gender = resolveGender(input.gender);
  const bw = isPositiveFinite(input.bodyWeightKg) ? input.bodyWeightKg : null;

  const liftValues: Record<BigThreeLift, number | null> = {
    squat: isPositiveFinite(input.squat) ? input.squat : null,
    bench: isPositiveFinite(input.bench) ? input.bench : null,
    deadlift: isPositiveFinite(input.deadlift) ? input.deadlift : null,
  };

  const activeLifts = (['squat', 'bench', 'deadlift'] as const).filter(
    (lift) => liftValues[lift] !== null
  );

  const totalKg = roundToOneDecimal(
    activeLifts.reduce((sum, lift) => sum + (liftValues[lift] ?? 0), 0)
  );
  const loggedCount = activeLifts.length;
  const isComplete = loggedCount === 3;

  const lifts: Record<BigThreeLift, LiftStandardResult | null> = {
    squat:
      liftValues.squat !== null && bw !== null
        ? getLiftStandard('squat', liftValues.squat, bw, gender)
        : null,
    bench:
      liftValues.bench !== null && bw !== null
        ? getLiftStandard('bench', liftValues.bench, bw, gender)
        : null,
    deadlift:
      liftValues.deadlift !== null && bw !== null
        ? getLiftStandard('deadlift', liftValues.deadlift, bw, gender)
        : null,
  };

  if (bw === null || loggedCount === 0 || totalKg <= 0) {
    return {
      totalKg,
      loggedCount,
      isComplete,
      bodyweightRatio: null,
      overallTier: null,
      overallTierLabel: null,
      lifts,
    };
  }

  // Sum the bodyweight thresholds of whichever lifts are logged so partial
  // totals (e.g. squat + bench) still grade honestly without deadlift bias.
  const summedThresholds: [number, number, number, number] = [0, 0, 0, 0];
  for (const lift of activeLifts) {
    const t = LIFT_THRESHOLDS[gender][lift];
    summedThresholds[0] += t[0];
    summedThresholds[1] += t[1];
    summedThresholds[2] += t[2];
    summedThresholds[3] += t[3];
  }

  const rawTotalRatio = totalKg / bw;
  const { tier: overallTier } = classifyByThresholds(rawTotalRatio, summedThresholds);

  return {
    totalKg,
    loggedCount,
    isComplete,
    bodyweightRatio: roundToTwoDecimals(rawTotalRatio),
    overallTier,
    overallTierLabel: STRENGTH_TIER_LABELS[overallTier],
    lifts,
  };
}
