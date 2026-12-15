// ============================================================================
// Weekly Muscle Group Volume Landmarks (MV / MEV / MAV / MRV)
// ============================================================================
// Pure deterministic calculation of weekly hard working sets per canonical
// muscle group, scoped to the app's canonical Sunday-based Israeli training
// week (`utils/trainingWeek.ts`), strictly excluding warmup sets, skipped sets,
// and cardio efforts (`countsTowardMuscleWork`). Supports optional 0.5-set
// fractional credit for secondary muscles and user-customizable landmarks
// persisted in localStorage (+ cloud mirror via `mirrorLocalKey`).

import { resolveMuscleKey } from '../../constants/muscleNames';
import { getBUILT_IN_EXERCISES } from '../../data/builtInExercises';
import type { WorkoutExercise, WorkoutSession } from '../../types';
import { logger } from '../../utils/logger';
import { safeJsonParse } from '../../utils/safeJson';
import { completedOnly, sessionsInWeek, weekStartAt } from '../../utils/trainingWeek';
import { mirrorLocalKey } from '../localStateMirror';
import { countsTowardMuscleWork } from './shared';

export type CanonicalMuscleGroup =
  | 'Chest'
  | 'Back'
  | 'Legs'
  | 'Shoulders'
  | 'Biceps'
  | 'Triceps'
  | 'Core';

export const CANONICAL_MUSCLE_ORDER: readonly CanonicalMuscleGroup[] = [
  'Chest',
  'Back',
  'Legs',
  'Shoulders',
  'Biceps',
  'Triceps',
  'Core',
] as const;

export interface VolumeLandmarkThresholds {
  /** Maintenance Volume (sets/week). */
  mv: number;
  /** Minimum Effective Volume (sets/week). */
  mev: number;
  /** Maximum Adaptive Volume — lower bound (sets/week). */
  mavLow: number;
  /** Maximum Adaptive Volume — upper bound (sets/week). */
  mavHigh: number;
  /** Maximum Recoverable Volume (sets/week). */
  mrv: number;
}

export interface MuscleVolumeLandmark extends VolumeLandmarkThresholds {
  muscle: CanonicalMuscleGroup;
  label: string;
}

export type VolumePeriod = 'this_week' | 'last_week' | 'avg_4w';

export type VolumeZone = 'below_mev' | 'optimal_mav' | 'approaching_mrv' | 'above_mrv';

export interface MuscleVolumeEntry {
  muscle: CanonicalMuscleGroup;
  label: string;
  /** Direct working sets (rounded to 1 decimal). */
  directSets: number;
  /** Secondary fractional sets (0 when `includeSecondary` is false, rounded to 1 decimal). */
  secondarySets: number;
  /** Total counted working sets (`directSets + secondarySets`, rounded to 1 decimal). */
  sets: number;
  zone: VolumeZone;
  landmark: MuscleVolumeLandmark;
}

export interface VolumeLandmarksSummary {
  period: VolumePeriod;
  includeSecondary: boolean;
  /** How many Sunday weeks entered the average (1 for single-week periods, 1–4 for `avg_4w`). */
  weeksAveraged: number;
  totalSets: number;
  muscles: MuscleVolumeEntry[];
  optimalCount: number;
  belowMevCount: number;
  approachingMrvCount: number;
  aboveMrvCount: number;
  /** One-line Hebrew coaching verdict summarizing the active period. */
  verdict: string;
}

export interface ComputeVolumeLandmarksOptions {
  period?: VolumePeriod;
  includeSecondary?: boolean;
  now?: Date;
  landmarks?: Partial<Record<CanonicalMuscleGroup, Partial<VolumeLandmarkThresholds>>>;
}

export const VOLUME_LANDMARKS_STORAGE_KEY = 'sparkos_volume_landmarks_v1';

/**
 * Evidence-based weekly working-set landmarks (RP / Schoenfeld / Israetel
 * guidelines) per canonical muscle group.
 */
export const DEFAULT_VOLUME_LANDMARKS: Readonly<
  Record<CanonicalMuscleGroup, MuscleVolumeLandmark>
> = {
  Chest: { muscle: 'Chest', label: 'חזה', mv: 4, mev: 8, mavLow: 12, mavHigh: 18, mrv: 22 },
  Back: { muscle: 'Back', label: 'גב', mv: 6, mev: 10, mavLow: 14, mavHigh: 20, mrv: 25 },
  Legs: { muscle: 'Legs', label: 'רגליים', mv: 6, mev: 8, mavLow: 12, mavHigh: 18, mrv: 22 },
  Shoulders: {
    muscle: 'Shoulders',
    label: 'כתפיים',
    mv: 4,
    mev: 8,
    mavLow: 14,
    mavHigh: 20,
    mrv: 26,
  },
  Biceps: {
    muscle: 'Biceps',
    label: 'יד קדמית',
    mv: 4,
    mev: 6,
    mavLow: 10,
    mavHigh: 16,
    mrv: 20,
  },
  Triceps: {
    muscle: 'Triceps',
    label: 'יד אחורית',
    mv: 4,
    mev: 6,
    mavLow: 10,
    mavHigh: 16,
    mrv: 20,
  },
  Core: { muscle: 'Core', label: 'בטן', mv: 0, mev: 4, mavLow: 8, mavHigh: 16, mrv: 20 },
};

const SECONDARY_CREDIT_FACTOR = 0.5;
const round1 = (value: number): number => Math.round(value * 10) / 10;

// ----------------------------------------------------------------------------
// Muscle canonicalization (English + Hebrew + granular secondary muscles)
// ----------------------------------------------------------------------------

const MUSCLE_SYNONYMS: Readonly<Record<string, CanonicalMuscleGroup>> = {
  // Chest
  chest: 'Chest',
  pectorals: 'Chest',
  pecs: 'Chest',
  חזה: 'Chest',
  // Back
  back: 'Back',
  lats: 'Back',
  'middle back': 'Back',
  'lower back': 'Back',
  'upper back': 'Back',
  traps: 'Back',
  rhomboids: 'Back',
  גב: 'Back',
  'גב רחב': 'Back',
  'גב עליון': 'Back',
  'גב אמצעי': 'Back',
  'גב תחתון': 'Back',
  טרפזים: 'Back',
  // Legs
  legs: 'Legs',
  quads: 'Legs',
  quadriceps: 'Legs',
  hamstrings: 'Legs',
  glutes: 'Legs',
  calves: 'Legs',
  soleus: 'Legs',
  adductors: 'Legs',
  abductors: 'Legs',
  'hip flexors': 'Legs',
  רגליים: 'Legs',
  'ארבע ראשי': 'Legs',
  'שרירי ארבע ראשי': 'Legs',
  'מיתרי הירך': 'Legs',
  'ירך אחורית': 'Legs',
  ישבן: 'Legs',
  תאומים: 'Legs',
  'מקרבי הירך': 'Legs',
  'מרחיקי הירך': 'Legs',
  // Shoulders
  shoulders: 'Shoulders',
  delts: 'Shoulders',
  deltoids: 'Shoulders',
  'front delts': 'Shoulders',
  'side delts': 'Shoulders',
  'rear delts': 'Shoulders',
  כתפיים: 'Shoulders',
  // Biceps
  biceps: 'Biceps',
  brachialis: 'Biceps',
  forearms: 'Biceps',
  'יד קדמית': 'Biceps',
  ביצפס: 'Biceps',
  'שריר הזרוע': 'Biceps',
  אמות: 'Biceps',
  // Triceps
  triceps: 'Triceps',
  'יד אחורית': 'Triceps',
  טריצפס: 'Triceps',
  // Core
  core: 'Core',
  abs: 'Core',
  abdominals: 'Core',
  obliques: 'Core',
  בטן: 'Core',
  ליבה: 'Core',
  'בטן אלכסונית': 'Core',
};

const TRICEP_NAME_PATTERNS = [
  'tricep',
  'pushdown',
  'skullcrusher',
  'skull crusher',
  'kickback',
  'overhead extension',
  'french press',
  'close grip',
  'close-grip',
  'dip',
  'פשיטת מרפק',
  'יד אחורית',
  'מקבילים',
  'קיק-בק',
];

const BICEP_NAME_PATTERNS = [
  'bicep',
  'curl',
  'hammer',
  'preacher',
  'concentration',
  'כפיפת מרפק',
  'כפיפת מוט',
  'כפיפת פטיש',
  'יד קדמית',
];

/** Map any raw English/Hebrew coarse or granular muscle name onto one of the 7 canonical groups. */
export function canonicalizeVolumeMuscle(
  raw: string | null | undefined,
  exerciseName?: string
): CanonicalMuscleGroup | null {
  const cleaned = (raw ?? '').trim().toLowerCase();
  if (!cleaned) return null;

  const direct = MUSCLE_SYNONYMS[cleaned];
  if (direct) return direct;

  // Coarse "Arms" / "ידיים" bucket — split by exercise name when possible.
  if (cleaned === 'arms' || cleaned === 'ידיים') {
    const lowerName = (exerciseName ?? '').trim().toLowerCase();
    if (TRICEP_NAME_PATTERNS.some((p) => lowerName.includes(p))) return 'Triceps';
    if (BICEP_NAME_PATTERNS.some((p) => lowerName.includes(p))) return 'Biceps';
    return null;
  }

  return null;
}

// ----------------------------------------------------------------------------
// Catalog lookup for secondary muscles (lazy singleton, pure over static data)
// ----------------------------------------------------------------------------

let secondaryLookupCache: Map<string, readonly CanonicalMuscleGroup[]> | null = null;

function normalizeNameKey(name: string): string {
  return name.trim().replace(/\s+/g, ' ').toLowerCase();
}

function getSecondaryLookup(): Map<string, readonly CanonicalMuscleGroup[]> {
  if (secondaryLookupCache) return secondaryLookupCache;
  const map = new Map<string, readonly CanonicalMuscleGroup[]>();

  for (const ex of getBUILT_IN_EXERCISES('')) {
    if (!ex.name || !ex.secondaryMuscles || ex.secondaryMuscles.length === 0) continue;
    const primary = canonicalizeVolumeMuscle(ex.muscleGroup, ex.name);
    const secondaries = Array.from(
      new Set(
        ex.secondaryMuscles
          .map((m) => canonicalizeVolumeMuscle(m, ex.name))
          .filter((m): m is CanonicalMuscleGroup => m !== null && m !== primary)
      )
    );
    if (secondaries.length === 0) continue;

    const fullKey = normalizeNameKey(ex.name);
    if (fullKey) map.set(fullKey, secondaries);

    // Also index Hebrew and English halves of bilingual `'עברית | English'` catalog names.
    const parts = ex.name.split('|');
    for (const part of parts) {
      const key = normalizeNameKey(part);
      if (key && !map.has(key)) map.set(key, secondaries);
    }
  }

  secondaryLookupCache = map;
  return map;
}

interface ExerciseWithOptionalSecondary extends WorkoutExercise {
  secondaryMuscles?: readonly string[];
}

function resolveSecondaryMuscles(
  exercise: ExerciseWithOptionalSecondary,
  primary: CanonicalMuscleGroup | null
): readonly CanonicalMuscleGroup[] {
  // Explicit secondaryMuscles on the exercise (if enriched or passed in tests) win first.
  if (Array.isArray(exercise.secondaryMuscles) && exercise.secondaryMuscles.length > 0) {
    return Array.from(
      new Set(
        exercise.secondaryMuscles
          .map((m) => canonicalizeVolumeMuscle(m, exercise.exerciseName || exercise.name))
          .filter((m): m is CanonicalMuscleGroup => m !== null && m !== primary)
      )
    );
  }

  const lookup = getSecondaryLookup();
  const candidates = [exercise.exerciseName, exercise.name].filter(
    (n): n is string => typeof n === 'string' && n.trim().length > 0
  );
  for (const candidate of candidates) {
    const fullHit = lookup.get(normalizeNameKey(candidate));
    if (fullHit) return fullHit.filter((m) => m !== primary);
    for (const part of candidate.split('|')) {
      const partHit = lookup.get(normalizeNameKey(part));
      if (partHit) return partHit.filter((m) => m !== primary);
    }
  }

  return [];
}

// ----------------------------------------------------------------------------
// Customizable landmark persistence (localStorage + cloud mirror)
// ----------------------------------------------------------------------------

function sanitizeThresholds(
  base: MuscleVolumeLandmark,
  override?: Partial<VolumeLandmarkThresholds>
): MuscleVolumeLandmark {
  if (!override) return base;
  const validNum = (n: unknown, fallback: number): number =>
    typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= 60 ? Math.round(n) : fallback;

  const mv = validNum(override.mv, base.mv);
  const mev = Math.max(mv, validNum(override.mev, base.mev));
  const mavLow = Math.max(mev, validNum(override.mavLow, base.mavLow));
  const mavHigh = Math.max(mavLow, validNum(override.mavHigh, base.mavHigh));
  const mrv = Math.max(mavHigh, validNum(override.mrv, base.mrv));
  return { ...base, mv, mev, mavLow, mavHigh, mrv };
}

export function readVolumeLandmarks(): Record<CanonicalMuscleGroup, MuscleVolumeLandmark> {
  const result = { ...DEFAULT_VOLUME_LANDMARKS } as Record<
    CanonicalMuscleGroup,
    MuscleVolumeLandmark
  >;
  if (typeof localStorage === 'undefined') return result;

  try {
    const raw = localStorage.getItem(VOLUME_LANDMARKS_STORAGE_KEY);
    if (!raw) return result;
    const parsed =
      safeJsonParse<Partial<Record<CanonicalMuscleGroup, Partial<VolumeLandmarkThresholds>>>>(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return result;

    for (const muscle of CANONICAL_MUSCLE_ORDER) {
      result[muscle] = sanitizeThresholds(DEFAULT_VOLUME_LANDMARKS[muscle], parsed[muscle]);
    }
  } catch (err) {
    logger.analytics.warn('Failed to read custom volume landmarks', err);
  }
  return result;
}

export function saveVolumeLandmarks(
  overrides: Partial<Record<CanonicalMuscleGroup, Partial<VolumeLandmarkThresholds>>>
): Record<CanonicalMuscleGroup, MuscleVolumeLandmark> {
  const merged = readVolumeLandmarks();
  for (const muscle of CANONICAL_MUSCLE_ORDER) {
    if (overrides[muscle]) {
      merged[muscle] = sanitizeThresholds(merged[muscle], overrides[muscle]);
    }
  }

  if (typeof localStorage !== 'undefined') {
    try {
      const payload: Record<string, VolumeLandmarkThresholds> = {};
      for (const muscle of CANONICAL_MUSCLE_ORDER) {
        const { mv, mev, mavLow, mavHigh, mrv } = merged[muscle];
        payload[muscle] = { mv, mev, mavLow, mavHigh, mrv };
      }
      localStorage.setItem(VOLUME_LANDMARKS_STORAGE_KEY, JSON.stringify(payload));
      mirrorLocalKey(VOLUME_LANDMARKS_STORAGE_KEY);
    } catch (err) {
      logger.analytics.warn('Failed to save custom volume landmarks', err);
    }
  }

  return merged;
}

export function resetVolumeLandmarks(): Record<CanonicalMuscleGroup, MuscleVolumeLandmark> {
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.removeItem(VOLUME_LANDMARKS_STORAGE_KEY);
    } catch {
      // ignore storage errors
    }
  }
  return { ...DEFAULT_VOLUME_LANDMARKS } as Record<CanonicalMuscleGroup, MuscleVolumeLandmark>;
}

// ----------------------------------------------------------------------------
// Core volume landmark computation
// ----------------------------------------------------------------------------

/** Classify weekly working sets against MEV / MAV / MRV thresholds into 4 zones. */
export function classifyVolumeZone(sets: number, landmark: VolumeLandmarkThresholds): VolumeZone {
  if (sets > landmark.mrv) return 'above_mrv';
  if (sets > landmark.mavHigh) return 'approaching_mrv';
  if (sets >= landmark.mev) return 'optimal_mav';
  return 'below_mev';
}

function buildCoachingVerdict(entries: readonly MuscleVolumeEntry[], totalSets: number): string {
  if (totalSets <= 0) {
    return 'טרם נרשמו סטים של כוח בתקופה שנבחרה.';
  }

  const optimal: MuscleVolumeEntry[] = [];
  const above: MuscleVolumeEntry[] = [];
  const approaching: MuscleVolumeEntry[] = [];
  const below: MuscleVolumeEntry[] = [];
  for (const m of entries) {
    if (m.zone === 'optimal_mav') optimal.push(m);
    else if (m.zone === 'above_mrv') above.push(m);
    else if (m.zone === 'approaching_mrv') approaching.push(m);
    else below.push(m);
  }

  const parts: string[] = [];

  if (optimal.length > 0) {
    parts.push(
      optimal.length === 1
        ? `שריר אחד (${optimal[0]?.label}) בטווח צמיחה`
        : `${optimal.length} שרירים בטווח צמיחה`
    );
  }

  if (above.length > 0) {
    const names = above
      .slice(0, 2)
      .map((m) => m.label)
      .join(' ו');
    parts.push(`${names} מעל MRV — שווה להוריד עומס`);
  } else if (approaching.length > 0) {
    const names = approaching
      .slice(0, 2)
      .map((m) => m.label)
      .join(' ו');
    parts.push(`${names} קרובים ל-MRV`);
  }

  if (below.length > 0 && parts.length < 2) {
    const trainedBelow = below.filter((m) => m.sets > 0);
    const priority = trainedBelow[0] ?? below[0];
    if (priority) {
      parts.push(`${priority.label} מתחת ל-MEV`);
    }
  }

  if (parts.length === 0) {
    return 'כל קבוצות השרירים מתחת לסף האפקטיבי (MEV) השבוע.';
  }

  return parts.join(' · ');
}

function firstStrengthWeekMs(sessions: readonly WorkoutSession[]): number | null {
  let earliest = Number.POSITIVE_INFINITY;
  for (const session of completedOnly(sessions)) {
    const hasStrength = (session.exercises ?? []).some(
      (ex) =>
        countsTowardMuscleWork(ex) &&
        (ex.sets ?? []).some((s) => s.isCompleted && !s.isWarmup && !s.skipped)
    );
    if (!hasStrength) continue;
    const t = new Date(session.startTime).getTime();
    if (!Number.isNaN(t) && t < earliest) earliest = t;
  }
  if (!Number.isFinite(earliest)) return null;
  return weekStartAt(new Date(earliest), 0).getTime();
}

/**
 * Compute weekly hard working sets per canonical muscle group against
 * MV / MEV / MAV / MRV landmarks. Pure and deterministic when `now` and
 * `landmarks` are injected.
 */
export function computeVolumeLandmarks(
  sessions: readonly WorkoutSession[],
  options: ComputeVolumeLandmarksOptions = {}
): VolumeLandmarksSummary {
  const period: VolumePeriod = options.period ?? 'this_week';
  const includeSecondary = options.includeSecondary ?? false;
  const now = options.now ?? new Date();

  const landmarks: Record<CanonicalMuscleGroup, MuscleVolumeLandmark> = {
    ...readVolumeLandmarks(),
  };
  if (options.landmarks) {
    for (const muscle of CANONICAL_MUSCLE_ORDER) {
      if (options.landmarks[muscle]) {
        landmarks[muscle] = sanitizeThresholds(landmarks[muscle], options.landmarks[muscle]);
      }
    }
  }

  // Select Sunday-based week slice(s) matching utils/trainingWeek.ts.
  let scopedSessions: WorkoutSession[] = [];
  let weeksAveraged = 1;

  if (period === 'this_week') {
    scopedSessions = sessionsInWeek(sessions, weekStartAt(now, 0));
  } else if (period === 'last_week') {
    scopedSessions = sessionsInWeek(sessions, weekStartAt(now, -1));
  } else {
    const firstWeek = firstStrengthWeekMs(sessions);
    const activeWeekStarts: Date[] = [];
    for (let offset = -3; offset <= 0; offset++) {
      const start = weekStartAt(now, offset);
      if (firstWeek !== null && start.getTime() < firstWeek) continue;
      activeWeekStarts.push(start);
    }
    weeksAveraged = Math.max(1, activeWeekStarts.length);
    for (const start of activeWeekStarts) {
      scopedSessions.push(...sessionsInWeek(sessions, start));
    }
  }

  const directTotals = new Map<CanonicalMuscleGroup, number>();
  const secondaryTotals = new Map<CanonicalMuscleGroup, number>();
  for (const muscle of CANONICAL_MUSCLE_ORDER) {
    directTotals.set(muscle, 0);
    secondaryTotals.set(muscle, 0);
  }

  for (const session of scopedSessions) {
    for (const exercise of session.exercises ?? []) {
      if (!countsTowardMuscleWork(exercise)) continue;

      const workingSets = (exercise.sets ?? []).filter(
        (set) => set.isCompleted && !set.isWarmup && !set.skipped
      ).length;
      if (workingSets <= 0) continue;

      const primaryKey = resolveMuscleKey(exercise);
      const primary = canonicalizeVolumeMuscle(primaryKey, exercise.exerciseName || exercise.name);

      if (primary) {
        directTotals.set(primary, (directTotals.get(primary) ?? 0) + workingSets);
      }

      if (includeSecondary) {
        const secondaries = resolveSecondaryMuscles(
          exercise as ExerciseWithOptionalSecondary,
          primary
        );
        for (const sec of secondaries) {
          secondaryTotals.set(
            sec,
            (secondaryTotals.get(sec) ?? 0) + workingSets * SECONDARY_CREDIT_FACTOR
          );
        }
      }
    }
  }

  const muscles: MuscleVolumeEntry[] = CANONICAL_MUSCLE_ORDER.map((muscle) => {
    const directSets = round1((directTotals.get(muscle) ?? 0) / weeksAveraged);
    const secondarySets = includeSecondary
      ? round1((secondaryTotals.get(muscle) ?? 0) / weeksAveraged)
      : 0;
    const sets = round1(directSets + secondarySets);
    const landmark = landmarks[muscle];
    const zone = classifyVolumeZone(sets, landmark);
    return {
      muscle,
      label: landmark.label,
      directSets,
      secondarySets,
      sets,
      zone,
      landmark,
    };
  });

  let rawTotalSets = 0;
  let optimalCount = 0;
  let belowMevCount = 0;
  let approachingMrvCount = 0;
  let aboveMrvCount = 0;
  for (const m of muscles) {
    rawTotalSets += m.sets;
    if (m.zone === 'optimal_mav') optimalCount++;
    else if (m.zone === 'below_mev') belowMevCount++;
    else if (m.zone === 'approaching_mrv') approachingMrvCount++;
    else aboveMrvCount++;
  }
  const totalSets = round1(rawTotalSets);

  return {
    period,
    includeSecondary,
    weeksAveraged,
    totalSets,
    muscles,
    optimalCount,
    belowMevCount,
    approachingMrvCount,
    aboveMrvCount,
    verdict: buildCoachingVerdict(muscles, totalSets),
  };
}
