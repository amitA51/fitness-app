// ============================================================================
// startWeight — a first working weight for an exercise the trainee has never
// logged, so a beginner sees "start around 12.5 kg each" instead of a blank.
// ----------------------------------------------------------------------------
// Ported from IronM (github.com/thetahealth/ironm, Apache-2.0,
// ironm_agent/start_weight.py + start_weight.yaml):
//   kg = one-rep standard(lift, sex, bodyweight, level) × age factor × 0.6
//        × exercise ratio
// then floored to what the implement can actually load (2.5 kg on a bar with
// a 20 kg minimum, 2 / 2.5 kg dumbbell steps, real kettlebell sizes). Rounding
// down on purpose: a first set too light costs one set; too heavy can hurt.
// No suggestion without sex and bodyweight, or for machines and cables (their
// stacks differ gym to gym) — the trainee then simply finds the weight.
// The exercise list is ours (our catalog's English names).
// ============================================================================

import type { AthleteProfile, ExperienceLevel } from './intelligence/profile';

type Lift = 'squat' | 'bench' | 'deadlift' | 'press';
type Implement = 'barbell' | 'dumbbell' | 'kettlebell';
type Row = readonly [bodyweight: number, novice: number, intermediate: number, advanced: number];

/** Strength standards (1RM, kg) by bodyweight — IronM's table. */
const STANDARDS: Readonly<Record<Lift, { male: readonly Row[]; female: readonly Row[] }>> = {
  squat: {
    male: [
      [52, 35, 65, 80],
      [56, 37.5, 70, 87.5],
      [60, 40, 77.5, 92.5],
      [67, 45, 85, 105],
      [75, 50, 92.5, 112.5],
      [82, 55, 100, 122.5],
      [90, 57.5, 105, 130],
      [100, 60, 110, 135],
      [110, 62.5, 115, 140],
      [125, 65, 117.5, 145],
      [145, 67.5, 122.5, 147.5],
    ],
    female: [
      [44, 20, 37.5, 45],
      [48, 22.5, 40, 47.5],
      [52, 25, 45, 52.5],
      [56, 25, 47.5, 55],
      [60, 27.5, 50, 60],
      [67, 30, 55, 62.5],
      [75, 32.5, 57.5, 67.5],
      [82, 35, 62.5, 75],
      [90, 37.5, 67.5, 80],
    ],
  },
  bench: {
    male: [
      [52, 37.5, 50, 60],
      [56, 40, 52.5, 62.5],
      [60, 45, 57.5, 70],
      [67, 50, 65, 77.5],
      [75, 55, 70, 85],
      [82, 60, 75, 90],
      [90, 62.5, 80, 97.5],
      [100, 62.5, 82.5, 102.5],
      [110, 65, 85, 105],
      [125, 67.5, 87.5, 107.5],
      [145, 70, 90, 112.5],
    ],
    female: [
      [44, 22.5, 30, 35],
      [48, 25, 32.5, 37.5],
      [52, 27.5, 35, 37.5],
      [56, 30, 37.5, 40],
      [60, 32.5, 40, 42.5],
      [67, 35, 40, 47.5],
      [75, 37.5, 42.5, 52.5],
      [82, 37.5, 50, 55],
      [90, 40, 52.5, 60],
    ],
  },
  deadlift: {
    male: [
      [52, 42.5, 82.5, 92.5],
      [56, 47.5, 87.5, 100],
      [60, 50, 95, 110],
      [67, 57.5, 107.5, 122.5],
      [75, 62.5, 115, 135],
      [82, 67.5, 125, 142.5],
      [90, 70, 132.5, 152.5],
      [100, 75, 137.5, 160],
      [110, 77.5, 145, 165],
      [125, 80, 147.5, 170],
      [145, 82.5, 152.5, 172.5],
    ],
    female: [
      [44, 25, 47.5, 50],
      [48, 27.5, 52.5, 60],
      [52, 30, 55, 62.5],
      [56, 32.5, 60, 67.5],
      [60, 35, 62.5, 72.5],
      [67, 37.5, 67.5, 80],
      [75, 40, 72.5, 85],
      [82, 42.5, 80, 92.5],
      [90, 45, 87.5, 97.5],
    ],
  },
  press: {
    male: [
      [52, 22.5, 32.5, 40],
      [56, 25, 35, 45],
      [60, 27.5, 37.5, 47.5],
      [67, 30, 42.5, 55],
      [75, 32.5, 45, 57.5],
      [82, 35, 50, 62.5],
      [90, 37.5, 52.5, 65],
      [100, 40, 55, 70],
      [110, 42.5, 57.5, 72.5],
      [125, 42.5, 60, 75],
      [145, 45, 60, 75],
    ],
    female: [
      [44, 15, 17.5, 22.5],
      [48, 15, 20, 25],
      [52, 17.5, 22.5, 27.5],
      [56, 17.5, 22.5, 27.5],
      [60, 17.5, 25, 30],
      [67, 20, 27.5, 32.5],
      [75, 22.5, 30, 35],
      [82, 22.5, 32.5, 37.5],
      [90, 25, 35, 40],
    ],
  },
};

/** A first working set is ~60% of the estimated 1RM. */
const WORKING = 0.6;
const AGE_FACTORS: readonly (readonly [from: number, factor: number])[] = [
  [70, 0.5],
  [60, 0.55],
  [50, 0.75],
  [40, 0.85],
];
const LEVEL_COLUMN: Readonly<Record<ExperienceLevel, 1 | 2 | 3>> = {
  beginner: 1,
  intermediate: 2,
  advanced: 3,
};
const BAR_KG = 20;
/** Ratio from which a barbell move counts as a main lift (squat, bench, deadlift, press variants). */
const MAIN_LIFT_RATIO = 0.6;
const KETTLEBELLS = [4, 6, 8, 10, 12, 14, 16, 20, 24, 28, 32] as const;

interface MoveSpec {
  readonly implement: Implement;
  readonly lift: Lift;
  readonly ratio: number;
  /** One dumbbell/kettlebell held in both hands (goblet squat, swing). */
  readonly single?: boolean;
}

/** Our catalog's exercises (English half of the name) → IronM ratios. */
const MOVES: Readonly<Record<string, MoveSpec>> = {
  'Back Squat': { implement: 'barbell', lift: 'squat', ratio: 1 },
  'Box Squat': { implement: 'barbell', lift: 'squat', ratio: 0.9 },
  'Front Squat': { implement: 'barbell', lift: 'squat', ratio: 0.8 },
  'Good Mornings': { implement: 'barbell', lift: 'squat', ratio: 0.35 },
  Deadlift: { implement: 'barbell', lift: 'deadlift', ratio: 1 },
  'Trap Bar Deadlift': { implement: 'barbell', lift: 'deadlift', ratio: 1 },
  'Rack Pulls': { implement: 'barbell', lift: 'deadlift', ratio: 1 },
  'Romanian Deadlift (RDL)': { implement: 'barbell', lift: 'deadlift', ratio: 0.6 },
  'Dumbbell Romanian Deadlift': { implement: 'dumbbell', lift: 'deadlift', ratio: 0.3 },
  'Bench Press': { implement: 'barbell', lift: 'bench', ratio: 1 },
  'Incline Barbell Press': { implement: 'barbell', lift: 'bench', ratio: 0.8 },
  'Decline Bench Press': { implement: 'barbell', lift: 'bench', ratio: 0.9 },
  'Close Grip Bench Press': { implement: 'barbell', lift: 'bench', ratio: 0.8 },
  'Overhead Press': { implement: 'barbell', lift: 'press', ratio: 1 },
  'Barbell Row': { implement: 'barbell', lift: 'bench', ratio: 0.7 },
  'Pendlay Row': { implement: 'barbell', lift: 'bench', ratio: 0.7 },
  'Barbell Curl': { implement: 'barbell', lift: 'bench', ratio: 0.4 },
  'EZ-Bar Curl': { implement: 'barbell', lift: 'bench', ratio: 0.35 },
  'Reverse Curl': { implement: 'barbell', lift: 'bench', ratio: 0.3 },
  Skullcrusher: { implement: 'barbell', lift: 'bench', ratio: 0.3 },
  'Barbell Shrug': { implement: 'barbell', lift: 'deadlift', ratio: 0.6 },
  'Barbell Glute Bridge': { implement: 'barbell', lift: 'deadlift', ratio: 1 },
  'Dumbbell Press': { implement: 'dumbbell', lift: 'bench', ratio: 0.4 },
  'Incline Dumbbell Press': { implement: 'dumbbell', lift: 'bench', ratio: 0.35 },
  'Dumbbell Floor Press': { implement: 'dumbbell', lift: 'bench', ratio: 0.4 },
  'Dumbbell Fly': { implement: 'dumbbell', lift: 'bench', ratio: 0.15 },
  'Incline Dumbbell Fly': { implement: 'dumbbell', lift: 'bench', ratio: 0.15 },
  'Dumbbell Pullover': { implement: 'dumbbell', lift: 'bench', ratio: 0.25, single: true },
  'Single Arm Dumbbell Row': { implement: 'dumbbell', lift: 'bench', ratio: 0.4, single: true },
  'Chest-Supported Row': { implement: 'dumbbell', lift: 'bench', ratio: 0.3 },
  'Dumbbell Shrug': { implement: 'dumbbell', lift: 'deadlift', ratio: 0.3 },
  'Dumbbell Shoulder Press': { implement: 'dumbbell', lift: 'press', ratio: 0.4 },
  'Arnold Press': { implement: 'dumbbell', lift: 'press', ratio: 0.35 },
  'Dumbbell Lateral Raise': { implement: 'dumbbell', lift: 'press', ratio: 0.15 },
  'Seated Lateral Raise': { implement: 'dumbbell', lift: 'press', ratio: 0.15 },
  'Front Raise': { implement: 'dumbbell', lift: 'press', ratio: 0.15 },
  'Bent Over Rear Delt Raise': { implement: 'dumbbell', lift: 'press', ratio: 0.12 },
  'Upright Row': { implement: 'dumbbell', lift: 'press', ratio: 0.25 },
  'Hammer Curls': { implement: 'dumbbell', lift: 'bench', ratio: 0.2 },
  'Concentration Curl': { implement: 'dumbbell', lift: 'bench', ratio: 0.15, single: true },
  'Incline Dumbbell Curl': { implement: 'dumbbell', lift: 'bench', ratio: 0.15 },
  'Zottman Curl': { implement: 'dumbbell', lift: 'bench', ratio: 0.15 },
  'Spider Curl': { implement: 'dumbbell', lift: 'bench', ratio: 0.15 },
  'Overhead Tricep Extension': { implement: 'dumbbell', lift: 'bench', ratio: 0.25, single: true },
  'Tricep Kickback': { implement: 'dumbbell', lift: 'bench', ratio: 0.1 },
  'Goblet Squat': { implement: 'dumbbell', lift: 'squat', ratio: 0.4, single: true },
  'Kettlebell Goblet Squat': { implement: 'kettlebell', lift: 'squat', ratio: 0.4, single: true },
  'Walking Lunges': { implement: 'dumbbell', lift: 'squat', ratio: 0.2 },
  'Single Leg RDL': { implement: 'dumbbell', lift: 'deadlift', ratio: 0.15 },
  'Dumbbell Hip Thrust': { implement: 'dumbbell', lift: 'deadlift', ratio: 0.5, single: true },
  'Dumbbell Side Bend': { implement: 'dumbbell', lift: 'deadlift', ratio: 0.25, single: true },
  'Kettlebell Deadlift': { implement: 'kettlebell', lift: 'deadlift', ratio: 0.45, single: true },
  'Kettlebell Swing': { implement: 'kettlebell', lift: 'deadlift', ratio: 0.4, single: true },
};

/** The catalog exercises that get a starting-weight suggestion. */
export const START_WEIGHT_EXERCISES: readonly string[] = Object.keys(MOVES);

function englishOf(name: string): string {
  const idx = name.lastIndexOf('|');
  return (idx >= 0 ? name.slice(idx + 1) : name).trim();
}

/** 1RM standard at this bodyweight, linearly between rows, clamped at the ends. */
export function oneRepStandard(
  lift: Lift,
  sex: 'male' | 'female',
  bodyweightKg: number,
  column: 1 | 2 | 3
): number {
  const rows = STANDARDS[lift][sex];
  const first = rows[0];
  const last = rows[rows.length - 1];
  if (!first || !last) return 0;
  if (bodyweightKg <= first[0]) return first[column];
  if (bodyweightKg >= last[0]) return last[column];
  for (let i = 1; i < rows.length; i++) {
    const hi = rows[i];
    const lo = rows[i - 1];
    if (!hi || !lo || bodyweightKg > hi[0]) continue;
    const f = (bodyweightKg - lo[0]) / (hi[0] - lo[0]);
    return lo[column] + f * (hi[column] - lo[column]);
  }
  return last[column];
}

function ageFactor(age: number | null): number {
  if (age == null) return 1;
  for (const [from, factor] of AGE_FACTORS) if (age >= from) return factor;
  return 1;
}

/** Round DOWN to a weight the implement can load; null when below its lightest. */
export function floorToImplement(kg: number, implement: Implement): number | null {
  if (implement === 'barbell') {
    const v = Math.floor(kg / 2.5 + 1e-9) * 2.5;
    return v >= BAR_KG ? v : null;
  }
  if (implement === 'kettlebell') {
    for (let i = KETTLEBELLS.length - 1; i >= 0; i--) {
      const k = KETTLEBELLS[i]!;
      if (k <= kg + 1e-9) return k;
    }
    return null;
  }
  const v = kg < 10 ? Math.floor(kg / 2 + 1e-9) * 2 : Math.floor(kg / 2.5 + 1e-9) * 2.5;
  return v >= 2 ? v : null;
}

export interface StartWeight {
  /** kg to put in the set (per dumbbell when `perHand`). */
  readonly kg: number;
  readonly perHand: boolean;
  /** "12.5 ק״ג לכל יד" */
  readonly label: string;
  /** One line on how to use it. */
  readonly hint: string;
}

const SUGGEST_HINT = 'הערכה לפי משקל גוף וניסיון — אם קל או כבד, משנים ורושמים את מה שעשית בפועל';
const BAR_HINT = 'מוט ריק — קודם לתרגל את התנועה';

/**
 * A first working weight for this exercise, or null when we can't say
 * responsibly (unknown sex/bodyweight, under 18, machines, unlisted moves).
 */
export function suggestStartWeight(
  exerciseName: string,
  profile: AthleteProfile
): StartWeight | null {
  const move = MOVES[englishOf(exerciseName)];
  if (!move) return null;
  const sex = profile.gender === 'male' || profile.gender === 'female' ? profile.gender : null;
  const bw = profile.weightKg;
  if (!sex || bw == null || !(bw > 0)) return null;
  if (profile.age != null && profile.age < 18) return null;
  const column = LEVEL_COLUMN[profile.experienceLevel ?? 'beginner'];
  const raw =
    oneRepStandard(move.lift, sex, bw, column) * ageFactor(profile.age) * WORKING * move.ratio;
  const kg = floorToImplement(raw, move.implement);
  const perHand = move.implement !== 'barbell' && !move.single;
  if (kg == null) {
    // The empty bar is a sensible first set only on the big barbell lifts. For
    // curls or skull crushers an EZ bar is far lighter than 20 kg: say nothing.
    return move.implement === 'barbell' && move.ratio >= MAIN_LIFT_RATIO
      ? { kg: BAR_KG, perHand: false, label: `${BAR_KG} ק״ג`, hint: BAR_HINT }
      : null;
  }
  const label = `${kg} ק״ג${perHand ? ' לכל יד' : ''}`;
  return { kg, perHand, label, hint: SUGGEST_HINT };
}
