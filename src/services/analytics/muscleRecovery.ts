// ============================================================================
// SPARKOS FITNESS — Per-Muscle Recovery & Fatigue Engine
// ============================================================================
// Pure deterministic physiology model estimating per-muscle recovery (0..100%)
// across all 14 canonical body regions in `muscleMapData.ts` from the last 7
// days of completed strength workouts.
//
// Model highlights:
// - Excludes non-completed sessions, cardio exercises, warm-up sets, and
//   deliberately skipped sets.
// - Resolves fine-grained primary (weight 1.0) and secondary (weight 0.45)
//   muscles via exercise metadata + the built-in catalog (`builtInExercises.ts`).
// - Evidence-based recovery windows scaled by muscle size (large ~72h, medium
//   ~56h, small ~42–44h) and per-session effective working-set dose.
// ============================================================================

import { type MuscleRegion, regionsForMuscle } from '../../components/fitness/muscleMapData';
import { resolveMuscleKey } from '../../constants/muscleNames';
import { getBUILT_IN_EXERCISES } from '../../data/builtInExercises';
import type { WorkoutExercise, WorkoutSession, WorkoutSet } from '../../types';
import { countsTowardMuscleWork, parseLocalDate } from './shared';

export type MuscleSize = 'large' | 'medium' | 'small';
export type MuscleRecoveryStatus = 'fresh' | 'recovering' | 'fatigued' | 'untrained';
export type BodyViewSide = 'front' | 'back' | 'both';

export interface MuscleDefinition {
  readonly id: MuscleRegion;
  readonly nameHe: string;
  readonly size: MuscleSize;
  /** Baseline recovery window (hours) for a standard 8-set working session. */
  readonly baseRecoveryHours: number;
  /** Primary anatomical view where the region is rendered. */
  readonly side: BodyViewSide;
  /** Relative training-recommendation priority (higher = major compound target). */
  readonly recommendationPriority: number;
}

export interface MuscleRecoveryItem {
  id: MuscleRegion;
  nameHe: string;
  size: MuscleSize;
  side: BodyViewSide;
  /** Estimated recovery percentage (0..100 integer). Untrained muscles report 100. */
  recoveryPct: number;
  status: MuscleRecoveryStatus;
  /** Hours elapsed since the most recent session that loaded this muscle, or null if untrained in 7d. */
  hoursSinceTrained: number | null;
  /** Hours remaining until the muscle reaches fresh (>= 85%). 0 when already fresh or untrained. */
  hoursUntilFresh: number;
  /** Weighted working sets accumulated in the last 7 days (primary 1.0, secondary 0.45). */
  recentWorkingSets: number;
  /** Most recent exercise names that targeted this muscle (most recent first, up to 5). */
  lastExercises: string[];
}

export interface MuscleRecoveryReport {
  /** All 14 canonical body regions in stable display order. */
  muscles: MuscleRecoveryItem[];
  /** O(1) lookup by MuscleRegion id. */
  byId: Record<MuscleRegion, MuscleRecoveryItem>;
  /** Muscles ready to train today (status 'fresh' or 'untrained'), ordered by training priority. */
  readyToTrain: MuscleRecoveryItem[];
  /** Currently fatigued muscles (status 'fatigued'), ordered most-fatigued first. */
  needsRest: MuscleRecoveryItem[];
  /** Size-weighted overall recovery score across the body (0..100 integer). */
  overallScore: number;
  /** Completed strength sessions inspected within the 7-day window. */
  recentSessionCount: number;
  /** True when at least one working set was logged within the last 7 days. */
  hasRecentWorkouts: boolean;
}

/** Optional runtime metadata that tests or enriched sessions may attach directly. */
type ExerciseWithMuscles = WorkoutExercise & {
  primaryMuscle?: string;
  secondaryMuscles?: readonly string[];
};

interface CatalogMuscleInfo {
  primaryMuscle?: string;
  muscleGroup?: string;
  secondaryMuscles: readonly string[];
}

interface SessionLoad {
  elapsedHours: number;
  initFatigue: number;
  windowHours: number;
}

const HOUR_MS = 60 * 60 * 1000;
export const RECOVERY_WINDOW_DAYS = 7;
const WINDOW_HOURS = RECOVERY_WINDOW_DAYS * 24;
export const PRIMARY_MUSCLE_WEIGHT = 1.0;
export const SECONDARY_MUSCLE_WEIGHT = 0.45;
export const FRESH_THRESHOLD = 85;
export const RECOVERING_THRESHOLD = 50;

/** Reference working-set count representing a full standard session (scale = 1.0). */
const REFERENCE_WORKING_SETS = 8;
const MIN_VOLUME_SCALE = 0.45;
const MAX_VOLUME_SCALE = 1.17;
/** Decay constant controlling how quickly per-session dose saturates initial fatigue. */
const FATIGUE_SATURATION_SETS = 3.2;

const SIZE_WEIGHT: Record<MuscleSize, number> = {
  large: 1.5,
  medium: 1.0,
  small: 0.7,
};

/**
 * Canonical 14 body regions matching `MuscleRegion` in `muscleMapData.ts`.
 * Hebrew labels align with `src/constants/muscleNames.ts` and
 * `src/constants/exerciseClassification.ts`.
 */
export const MUSCLE_DEFINITIONS: readonly MuscleDefinition[] = [
  {
    id: 'chest',
    nameHe: 'חזה',
    size: 'large',
    baseRecoveryHours: 72,
    side: 'front',
    recommendationPriority: 14,
  },
  {
    id: 'lats',
    nameHe: 'גב רחב',
    size: 'large',
    baseRecoveryHours: 72,
    side: 'back',
    recommendationPriority: 13,
  },
  {
    id: 'quads',
    nameHe: 'ארבע ראשי',
    size: 'large',
    baseRecoveryHours: 72,
    side: 'front',
    recommendationPriority: 12,
  },
  {
    id: 'hamstrings',
    nameHe: 'מיתרי הירך',
    size: 'large',
    baseRecoveryHours: 72,
    side: 'back',
    recommendationPriority: 11,
  },
  {
    id: 'glutes',
    nameHe: 'ישבן',
    size: 'large',
    baseRecoveryHours: 72,
    side: 'back',
    recommendationPriority: 10,
  },
  {
    id: 'shoulders',
    nameHe: 'כתפיים',
    size: 'medium',
    baseRecoveryHours: 56,
    side: 'front',
    recommendationPriority: 9,
  },
  {
    id: 'lowerback',
    nameHe: 'גב תחתון',
    size: 'large',
    baseRecoveryHours: 72,
    side: 'back',
    recommendationPriority: 8,
  },
  {
    id: 'traps',
    nameHe: 'טרפזים',
    size: 'medium',
    baseRecoveryHours: 56,
    side: 'back',
    recommendationPriority: 7,
  },
  {
    id: 'biceps',
    nameHe: 'יד קדמית',
    size: 'small',
    baseRecoveryHours: 44,
    side: 'front',
    recommendationPriority: 6,
  },
  {
    id: 'triceps',
    nameHe: 'יד אחורית',
    size: 'small',
    baseRecoveryHours: 44,
    side: 'back',
    recommendationPriority: 5,
  },
  {
    id: 'abs',
    nameHe: 'בטן',
    size: 'small',
    baseRecoveryHours: 42,
    side: 'front',
    recommendationPriority: 4,
  },
  {
    id: 'calves',
    nameHe: 'תאומים',
    size: 'small',
    baseRecoveryHours: 44,
    side: 'both',
    recommendationPriority: 3,
  },
  {
    id: 'obliques',
    nameHe: 'בטן אלכסונית',
    size: 'small',
    baseRecoveryHours: 42,
    side: 'front',
    recommendationPriority: 2,
  },
  {
    id: 'forearms',
    nameHe: 'אמות',
    size: 'small',
    baseRecoveryHours: 42,
    side: 'both',
    recommendationPriority: 1,
  },
] as const;

const MUSCLE_DEF_BY_ID: ReadonlyMap<MuscleRegion, MuscleDefinition> = new Map(
  MUSCLE_DEFINITIONS.map((def) => [def.id, def])
);

const MUSCLE_PRIORITY_BY_ID: ReadonlyMap<MuscleRegion, number> = new Map(
  MUSCLE_DEFINITIONS.map((def) => [def.id, def.recommendationPriority])
);

/**
 * Supplemental mapping for fine-grained `primaryMuscle` keys from the built-in
 * exercise catalog and granular Hebrew names not directly listed in
 * `muscleMapData.ts`.
 */
const SUPPLEMENTAL_KEY_TO_REGIONS: Record<string, readonly MuscleRegion[]> = {
  quadriceps: ['quads'],
  abdominals: ['abs'],
  'middle back': ['lats', 'traps'],
  'upper back': ['traps', 'lats'],
  lowerback: ['lowerback'],
  abductors: ['glutes'],
  neck: ['traps'],
  'ארבע ראשי': ['quads'],
  'שרירי ארבע ראשי': ['quads'],
  'מיתרי הירך': ['hamstrings'],
  'ירך אחורית': ['hamstrings'],
  ישבן: ['glutes'],
  תאומים: ['calves'],
  'גב רחב': ['lats'],
  'גב אמצעי': ['lats', 'traps'],
  'גב עליון': ['traps', 'lats'],
  'גב תחתון': ['lowerback'],
  טרפזים: ['traps'],
  אמות: ['forearms'],
  'בטן אלכסונית': ['obliques'],
};

/** Resolve any raw English/Hebrew muscle key onto canonical `MuscleRegion` ids. */
export function resolveCanonicalRegions(raw: string | undefined | null): MuscleRegion[] {
  const trimmed = raw?.trim();
  if (!trimmed) return [];
  const base = regionsForMuscle(trimmed);
  if (base.length > 0) return base;
  const lower = trimmed.toLowerCase();
  const extra = SUPPLEMENTAL_KEY_TO_REGIONS[lower] ?? SUPPLEMENTAL_KEY_TO_REGIONS[trimmed];
  return extra ? [...extra] : [];
}

// Lazy singleton lookup index built once from the static built-in catalog so
// persisted sessions (which store exerciseName + coarse targetMuscle) inherit
// accurate primaryMuscle & secondaryMuscles automatically.
let catalogIndexCache: Map<string, CatalogMuscleInfo> | null = null;

function getCatalogIndex(): Map<string, CatalogMuscleInfo> {
  if (catalogIndexCache) return catalogIndexCache;
  const index = new Map<string, CatalogMuscleInfo>();
  const catalog = getBUILT_IN_EXERCISES('');

  for (const entry of catalog) {
    const rawName = entry.name?.trim();
    if (!rawName) continue;
    const info: CatalogMuscleInfo = {
      primaryMuscle: entry.primaryMuscle,
      muscleGroup: entry.muscleGroup,
      secondaryMuscles: entry.secondaryMuscles ?? [],
    };
    const fullKey = rawName.toLowerCase();
    index.set(fullKey, info);

    const pipeIdx = rawName.indexOf('|');
    if (pipeIdx !== -1) {
      const hePart = rawName.slice(0, pipeIdx).trim().toLowerCase();
      const enPart = rawName
        .slice(pipeIdx + 1)
        .trim()
        .toLowerCase();
      if (hePart && !index.has(hePart)) index.set(hePart, info);
      if (enPart && !index.has(enPart)) index.set(enPart, info);
    }
  }

  catalogIndexCache = index;
  return index;
}

function lookupCatalogExercise(ex: WorkoutExercise): CatalogMuscleInfo | undefined {
  const index = getCatalogIndex();
  const candidates = [ex.exerciseName, ex.name];
  for (const raw of candidates) {
    const trimmed = raw?.trim();
    if (!trimmed) continue;
    const lower = trimmed.toLowerCase();
    const direct = index.get(lower);
    if (direct) return direct;

    const pipeIdx = trimmed.indexOf('|');
    if (pipeIdx !== -1) {
      const enPart = trimmed
        .slice(pipeIdx + 1)
        .trim()
        .toLowerCase();
      const hePart = trimmed.slice(0, pipeIdx).trim().toLowerCase();
      if (enPart && index.has(enPart)) return index.get(enPart);
      if (hePart && index.has(hePart)) return index.get(hePart);
    }
  }
  return undefined;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

/** True when a set represents actual completed working volume. */
function isWorkingSet(set: WorkoutSet): boolean {
  return set.isCompleted === true && !set.isWarmup && !set.skipped;
}

/** Effort multiplier per working set (1.0 default when no RPE/technique tags are logged). */
function setEffortFactor(set: WorkoutSet): number {
  if (set.rpeTag === 'deload' || (typeof set.rpe === 'number' && set.rpe <= 6)) {
    return 0.85;
  }
  if (
    set.isFailure ||
    set.rpeTag === 'near-failure' ||
    (typeof set.rpe === 'number' && set.rpe >= 9)
  ) {
    return 1.12;
  }
  return 1.0;
}

/** Resolve the completion timestamp (ms) for a session, falling back to local noon of `date`. */
function getSessionTimestampMs(session: WorkoutSession): number | null {
  const candidates = [session.endTime, session.startTime];
  for (const iso of candidates) {
    if (!iso) continue;
    const ms = new Date(iso).getTime();
    if (!Number.isNaN(ms)) return ms;
  }
  if (session.date) {
    const d = parseLocalDate(session.date.slice(0, 10));
    d.setHours(12, 0, 0, 0);
    const ms = d.getTime();
    if (!Number.isNaN(ms)) return ms;
  }
  return null;
}

/**
 * Resolve an exercise's primary and secondary canonical regions.
 * Primary always takes precedence over secondary if a region appears in both.
 */
function resolveExerciseRegions(ex: ExerciseWithMuscles): {
  primary: MuscleRegion[];
  secondary: MuscleRegion[];
} {
  const catalog = lookupCatalogExercise(ex);
  const coarseRaw = resolveMuscleKey(ex);
  const coarseRegions = resolveCanonicalRegions(coarseRaw);

  let primaryRegions: MuscleRegion[] = [];
  if (ex.primaryMuscle) {
    primaryRegions = resolveCanonicalRegions(ex.primaryMuscle);
  }
  if (primaryRegions.length === 0 && catalog?.primaryMuscle) {
    const catalogPrimary = resolveCanonicalRegions(catalog.primaryMuscle);
    // Prefer the catalog's fine-grained prime mover when it refines or agrees
    // with the session's targetMuscle (e.g. "Legs" -> "hamstrings"), or when
    // the session has no targetMuscle.
    const refinesCoarse =
      coarseRegions.length === 0 || catalogPrimary.every((r) => coarseRegions.includes(r));
    if (catalogPrimary.length > 0 && refinesCoarse) {
      primaryRegions = catalogPrimary;
    }
  }
  if (primaryRegions.length === 0) {
    primaryRegions = coarseRegions;
  }

  const primarySet = new Set<MuscleRegion>(primaryRegions);
  const secondaryRaw = ex.secondaryMuscles ?? catalog?.secondaryMuscles ?? [];
  const secondarySet = new Set<MuscleRegion>();
  for (const raw of secondaryRaw) {
    for (const region of resolveCanonicalRegions(raw)) {
      if (!primarySet.has(region)) {
        secondarySet.add(region);
      }
    }
  }

  return {
    primary: [...primarySet],
    secondary: [...secondarySet],
  };
}

/** Volume-scaled recovery duration (hours) for one session's dose on a muscle. */
function recoveryWindowHours(baseHours: number, sessionDose: number): number {
  const scale = clamp(
    MIN_VOLUME_SCALE + (1 - MIN_VOLUME_SCALE) * (sessionDose / REFERENCE_WORKING_SETS),
    MIN_VOLUME_SCALE,
    MAX_VOLUME_SCALE
  );
  return baseHours * scale;
}

/** Initial acute fatigue (0..100) inflicted immediately after a session dose. */
function initialFatigueForDose(sessionDose: number): number {
  if (sessionDose <= 0) return 0;
  return Math.min(100, 100 * (1 - Math.exp(-sessionDose / FATIGUE_SATURATION_SETS)));
}

/** Total remaining fatigue (0..100) across a muscle's recent session loads at `now + extraHours`. */
function remainingFatigueAt(loads: readonly SessionLoad[], extraHours: number): number {
  let total = 0;
  for (const load of loads) {
    const elapsed = load.elapsedHours + extraHours;
    if (elapsed >= load.windowHours) continue;
    const progress = Math.max(0, elapsed) / load.windowHours;
    total += load.initFatigue * (1 - progress);
  }
  return Math.min(100, total);
}

/** Hours remaining until `recoveryPct` reaches `FRESH_THRESHOLD` (85%). */
function computeHoursUntilFresh(loads: readonly SessionLoad[], currentRecoveryPct: number): number {
  if (currentRecoveryPct >= FRESH_THRESHOLD || loads.length === 0) return 0;

  let hi = 0;
  for (const load of loads) {
    const rem = Math.max(0, load.windowHours - load.elapsedHours);
    if (rem > hi) hi = rem;
  }
  if (hi <= 0) return 0;

  let lo = 0;
  for (let i = 0; i < 24; i++) {
    const mid = (lo + hi) / 2;
    const pct = clamp(Math.round(100 - remainingFatigueAt(loads, mid)), 0, 100);
    if (pct >= FRESH_THRESHOLD) {
      hi = mid;
    } else {
      lo = mid;
    }
  }
  return Math.max(1, Math.ceil(hi));
}

function statusForRecovery(recoveryPct: number, trained: boolean): MuscleRecoveryStatus {
  if (!trained) return 'untrained';
  if (recoveryPct >= FRESH_THRESHOLD) return 'fresh';
  if (recoveryPct >= RECOVERING_THRESHOLD) return 'recovering';
  return 'fatigued';
}

/**
 * Compute per-muscle recovery, fatigue, ready-to-train recommendations, and an
 * overall body recovery score from completed workouts in the last 7 days.
 */
export function computeMuscleRecovery(
  sessions: readonly WorkoutSession[],
  now: Date = new Date()
): MuscleRecoveryReport {
  const nowMs = now.getTime();

  interface MuscleAccumulator {
    loads: SessionLoad[];
    recentWorkingSets: number;
    minElapsedHours: number | null;
    exercises: Array<{ name: string; elapsedHours: number }>;
  }

  const accumulators = new Map<MuscleRegion, MuscleAccumulator>();
  for (const def of MUSCLE_DEFINITIONS) {
    accumulators.set(def.id, {
      loads: [],
      recentWorkingSets: 0,
      minElapsedHours: null,
      exercises: [],
    });
  }

  let recentSessionCount = 0;

  for (const session of sessions) {
    if (session.status !== 'completed') continue;

    const sessionMs = getSessionTimestampMs(session);
    if (sessionMs === null) continue;

    const rawElapsedHours = (nowMs - sessionMs) / HOUR_MS;
    if (rawElapsedHours > WINDOW_HOURS || rawElapsedHours < -1) continue;
    const elapsedHours = Math.max(0, rawElapsedHours);

    // Aggregate per-muscle dose within this session before applying the
    // non-linear fatigue curve so multiple exercises for the same muscle combine
    // naturally (e.g. Bench + Incline + Flyes = 10 hard chest sets).
    const sessionEffectiveDose = new Map<MuscleRegion, number>();
    const sessionRawSets = new Map<MuscleRegion, number>();
    const sessionExerciseNames = new Map<MuscleRegion, Set<string>>();

    let sessionHadWorkingSet = false;

    for (const rawEx of session.exercises ?? []) {
      const ex = rawEx as ExerciseWithMuscles;
      if (!countsTowardMuscleWork(ex)) continue;

      let rawCount = 0;
      let effortSum = 0;
      for (const set of ex.sets ?? []) {
        if (!isWorkingSet(set)) continue;
        rawCount++;
        effortSum += setEffortFactor(set);
      }
      if (rawCount === 0) continue;

      const { primary, secondary } = resolveExerciseRegions(ex);
      if (primary.length === 0 && secondary.length === 0) continue;

      sessionHadWorkingSet = true;
      const displayName = (ex.exerciseName || ex.name || '').trim();

      const apply = (regions: readonly MuscleRegion[], weight: number) => {
        for (const region of regions) {
          sessionEffectiveDose.set(
            region,
            (sessionEffectiveDose.get(region) ?? 0) + effortSum * weight
          );
          sessionRawSets.set(region, (sessionRawSets.get(region) ?? 0) + rawCount * weight);
          if (displayName) {
            let names = sessionExerciseNames.get(region);
            if (!names) {
              names = new Set<string>();
              sessionExerciseNames.set(region, names);
            }
            names.add(displayName);
          }
        }
      };

      apply(primary, PRIMARY_MUSCLE_WEIGHT);
      apply(secondary, SECONDARY_MUSCLE_WEIGHT);
    }

    if (!sessionHadWorkingSet) continue;
    recentSessionCount += 1;

    for (const [region, dose] of sessionEffectiveDose.entries()) {
      const def = MUSCLE_DEF_BY_ID.get(region);
      const acc = accumulators.get(region);
      if (!def || !acc || dose <= 0) continue;

      acc.loads.push({
        elapsedHours,
        initFatigue: initialFatigueForDose(dose),
        windowHours: recoveryWindowHours(def.baseRecoveryHours, dose),
      });
      acc.recentWorkingSets += sessionRawSets.get(region) ?? 0;
      if (acc.minElapsedHours === null || elapsedHours < acc.minElapsedHours) {
        acc.minElapsedHours = elapsedHours;
      }
      const names = sessionExerciseNames.get(region);
      if (names) {
        for (const name of names) {
          acc.exercises.push({ name, elapsedHours });
        }
      }
    }
  }

  const muscles: MuscleRecoveryItem[] = [];
  const byId = {} as Record<MuscleRegion, MuscleRecoveryItem>;
  let weightedScoreSum = 0;
  let totalWeight = 0;

  for (const def of MUSCLE_DEFINITIONS) {
    const acc = accumulators.get(def.id)!;
    const trained = acc.loads.length > 0;
    const remainingFatigue = trained ? remainingFatigueAt(acc.loads, 0) : 0;
    const recoveryPct = trained ? clamp(Math.round(100 - remainingFatigue), 0, 100) : 100;
    const status = statusForRecovery(recoveryPct, trained);
    const hoursUntilFresh = trained ? computeHoursUntilFresh(acc.loads, recoveryPct) : 0;
    const hoursSinceTrained = acc.minElapsedHours !== null ? round1(acc.minElapsedHours) : null;

    // Deduplicate recent exercises ordered most-recent first (smallest elapsedHours).
    const sortedExercises = [...acc.exercises].sort((a, b) => a.elapsedHours - b.elapsedHours);
    const seen = new Set<string>();
    const lastExercises: string[] = [];
    for (const entry of sortedExercises) {
      if (seen.has(entry.name)) continue;
      seen.add(entry.name);
      lastExercises.push(entry.name);
      if (lastExercises.length >= 5) break;
    }

    const item: MuscleRecoveryItem = {
      id: def.id,
      nameHe: def.nameHe,
      size: def.size,
      side: def.side,
      recoveryPct,
      status,
      hoursSinceTrained,
      hoursUntilFresh,
      recentWorkingSets: round1(acc.recentWorkingSets),
      lastExercises,
    };

    muscles.push(item);
    byId[def.id] = item;

    const w = SIZE_WEIGHT[def.size];
    weightedScoreSum += recoveryPct * w;
    totalWeight += w;
  }

  const overallScore =
    totalWeight > 0 ? clamp(Math.round(weightedScoreSum / totalWeight), 0, 100) : 100;

  const needsRest = muscles
    .filter((m) => m.status === 'fatigued')
    .sort((a, b) => a.recoveryPct - b.recoveryPct || b.recentWorkingSets - a.recentWorkingSets);

  const readyToTrain = muscles
    .filter((m) => m.status === 'fresh' || m.status === 'untrained')
    .sort((a, b) => {
      // Highest recovery first; among equal recovery (e.g. 100%), prefer major
      // compound targets so the daily recommendation strip stays actionable.
      if (b.recoveryPct !== a.recoveryPct) return b.recoveryPct - a.recoveryPct;
      return (MUSCLE_PRIORITY_BY_ID.get(b.id) ?? 0) - (MUSCLE_PRIORITY_BY_ID.get(a.id) ?? 0);
    });

  return {
    muscles,
    byId,
    readyToTrain,
    needsRest,
    overallScore,
    recentSessionCount,
    hasRecentWorkouts: recentSessionCount > 0,
  };
}
