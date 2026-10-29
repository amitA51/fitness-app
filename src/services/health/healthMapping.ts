// ============================================================================
// Apple Health / Health Connect workout → cardio WorkoutSession
// ============================================================================
// Pure. `healthImport.ts` reads the phone's health store through
// @capgo/capacitor-health; this module decides which workouts are cardio the
// app knows, builds each one the same way the log sheet does (so an imported
// run reads like any other run), and decides when two records are the same
// workout.

import type { AggregatedSample, Workout, WorkoutType } from '@capgo/capacitor-health';
import type { CardioActivity, WorkoutSession, WorkoutSet } from '../../types';
import {
  buildCardioSession,
  cardioActivityConfig,
  cardioEffortsOf,
  isCardioExercise,
  isCardioSession,
} from '../../utils/cardio';

export type HealthPlatform = 'ios' | 'android';

// ---------------------------------------------------------------------------
// Which workout types are cardio here
// ---------------------------------------------------------------------------

/**
 * The platform's workout type → the app's activity, or null to skip it.
 * Strength is skipped on purpose, as with Strava: lifting is logged in the app
 * itself, set by set. So are the generic "other", rest and breathing sessions,
 * and sports with nothing in common with any of the app's activities (golf,
 * fishing, sailing): they would only add minutes to the cardio week. Sports
 * that play like one of ours go to their nearest kin (squash plays like padel).
 * A Record over the plugin's own union, so a type added upstream fails the
 * typecheck instead of being silently dropped.
 */
export const WORKOUT_TYPE_TO_ACTIVITY: Readonly<Record<WorkoutType, CardioActivity | null>> = {
  // Running and walking
  running: 'run',
  runningTreadmill: 'treadmill',
  trackAndField: 'run',
  walking: 'walk',
  hiking: 'hike',
  snowshoeing: 'hike',
  wheelchair: 'other',
  wheelchairRunPace: 'other',
  wheelchairWalkPace: 'other',
  // Cycling
  cycling: 'cycle',
  bikingStationary: 'indoor_cycle',
  handCycling: 'cycle',
  // Water
  swimming: 'swim',
  swimmingPool: 'swim',
  swimmingOpenWater: 'swim',
  rowing: 'row',
  rowingMachine: 'row',
  paddleSports: 'kayak',
  paddling: 'kayak',
  surfing: 'surf',
  surfingSports: 'surf',
  waterFitness: 'other',
  waterPolo: 'other',
  waterSports: null,
  sailing: null,
  scubaDiving: null,
  underwaterDiving: null,
  // Gym cardio machines
  elliptical: 'elliptical',
  stairClimbing: 'stairs',
  stairClimbingMachine: 'stairs',
  stairs: 'stairs',
  stepTraining: 'other',
  jumpRope: 'jump_rope',
  // Studio and conditioning
  highIntensityIntervalTraining: 'hiit',
  mixedCardio: 'hiit',
  bootCamp: 'hiit',
  burpee: 'hiit',
  jumpingJack: 'hiit',
  crossTraining: 'crossfit',
  exerciseClass: 'other',
  yoga: 'yoga',
  mindAndBody: 'yoga',
  taiChi: 'yoga',
  pilates: 'pilates',
  barre: 'pilates',
  flexibility: 'stretching',
  stretching: 'stretching',
  preparationAndRecovery: 'stretching',
  dance: 'dance',
  dancing: 'dance',
  cardioDance: 'dance',
  socialDance: 'dance',
  boxing: 'combat',
  kickboxing: 'combat',
  martialArts: 'combat',
  wrestling: 'combat',
  fencing: 'combat',
  gymnastics: 'other',
  // Racket and court games
  badminton: 'padel',
  squash: 'padel',
  racquetball: 'padel',
  pickleball: 'padel',
  tennis: 'tennis',
  tableTennis: 'tennis',
  basketball: 'basketball',
  volleyball: 'basketball',
  handball: 'basketball',
  // Field games
  soccer: 'soccer',
  americanFootball: 'other',
  australianFootball: 'other',
  rugby: 'other',
  lacrosse: 'other',
  hockey: 'other',
  iceHockey: 'other',
  rollerHockey: 'other',
  baseball: null,
  softball: null,
  cricket: null,
  // Mountains and snow
  climbing: 'climbing',
  rockClimbing: 'climbing',
  skiing: 'ski',
  downhillSkiing: 'ski',
  crossCountrySkiing: 'ski',
  snowboarding: 'ski',
  snowSports: 'ski',
  // Strength — logged in the app, set by set
  strengthTraining: null,
  traditionalStrengthTraining: null,
  functionalStrengthTraining: null,
  weightlifting: null,
  coreTraining: null,
  calisthenics: null,
  backExtension: null,
  barbellShoulderPress: null,
  benchPress: null,
  benchSitUp: null,
  crunch: null,
  deadlift: null,
  dumbbellCurlLeftArm: null,
  dumbbellCurlRightArm: null,
  dumbbellFrontRaise: null,
  dumbbellLateralRaise: null,
  dumbbellTricepsExtensionLeftArm: null,
  dumbbellTricepsExtensionRightArm: null,
  dumbbellTricepsExtensionTwoArm: null,
  forwardTwist: null,
  latPullDown: null,
  lunge: null,
  plank: null,
  upperTwist: null,
  // Not a workout to count
  meditation: null,
  guidedBreathing: null,
  cooldown: null,
  transition: null,
  other: null,
  // Sports with no kin among the app's activities
  archery: null,
  bowling: null,
  curling: null,
  discSports: null,
  frisbeedisc: null,
  equestrianSports: null,
  fishing: null,
  hunting: null,
  fitnessGaming: null,
  golf: null,
  paraGliding: null,
  play: null,
  skatingSports: null,
  skating: null,
  iceSkating: null,
};

/** HealthKit marks a treadmill run or a trainer ride with this metadata key. */
const INDOOR_KEY = 'HKIndoorWorkout';

const isIndoor = (w: Pick<Workout, 'metadata'>): boolean => {
  const v = w.metadata?.[INDOOR_KEY];
  return v === '1' || v === 'true';
};

/** The activity a workout is logged as, or null to skip it. */
export function activityForWorkout(
  w: Pick<Workout, 'workoutType' | 'metadata'>
): CardioActivity | null {
  const activity = WORKOUT_TYPE_TO_ACTIVITY[w.workoutType] ?? null;
  if (isIndoor(w) && (activity === 'run' || activity === 'walk')) return 'treadmill';
  if (isIndoor(w) && activity === 'cycle') return 'indoor_cycle';
  return activity;
}

// ---------------------------------------------------------------------------
// A stable session id
// ---------------------------------------------------------------------------

/** cyrb128: a fast 128-bit string hash. Not cryptographic; it only has to be stable and spread out. */
function hash128(text: string): [number, number, number, number] {
  let h1 = 1779033703;
  let h2 = 3144134277;
  let h3 = 1013904242;
  let h4 = 2773480762;
  for (let i = 0; i < text.length; i++) {
    const k = text.charCodeAt(i);
    h1 = h2 ^ Math.imul(h1 ^ k, 597399067);
    h2 = h3 ^ Math.imul(h2 ^ k, 2869860233);
    h3 = h4 ^ Math.imul(h3 ^ k, 951274213);
    h4 = h1 ^ Math.imul(h4 ^ k, 2716044179);
  }
  h1 = Math.imul(h3 ^ (h1 >>> 18), 597399067);
  h2 = Math.imul(h4 ^ (h2 >>> 22), 2869860233);
  h3 = Math.imul(h1 ^ (h3 >>> 17), 951274213);
  h4 = Math.imul(h2 ^ (h4 >>> 19), 2716044179);
  h1 ^= h2 ^ h3 ^ h4;
  h2 ^= h1;
  h3 ^= h1;
  h4 ^= h1;
  return [h1 >>> 0, h2 >>> 0, h3 >>> 0, h4 >>> 0];
}

/** What identifies one workout in the phone's store, across imports. */
export function healthWorkoutKey(
  platform: HealthPlatform,
  w: Pick<Workout, 'platformId' | 'workoutType' | 'startDate'>
): string {
  return w.platformId
    ? `${platform}:${w.platformId}`
    : `${platform}:${w.workoutType}:${Date.parse(w.startDate)}`;
}

/**
 * The app's session id for a health workout: the same on every import, so a
 * workout is never saved twice. A HealthKit UUID is shared by every iPhone on
 * the same Apple ID, so two devices mint the same id too. UUID-shaped (version
 * 8, RFC 9562): the cloud's workout_sessions.id is uuid.
 */
export function healthSessionId(key: string): string {
  const hex = hash128(`sparkos-health:${key}`)
    .map((n) => n.toString(16).padStart(8, '0'))
    .join('');
  const variant = ((Number.parseInt(hex.charAt(16), 16) & 0x3) | 0x8).toString(16);
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    `8${hex.slice(13, 16)}`,
    `${variant}${hex.slice(17, 20)}`,
    hex.slice(20, 32),
  ].join('-');
}

// ---------------------------------------------------------------------------
// Heart rate over the workout
// ---------------------------------------------------------------------------

export interface HeartRateSummary {
  avg: number | null;
  max: number | null;
}

/**
 * Average and highest heart rate from the store's aggregated buckets. Android
 * returns one bucket that starts with the workout; iOS anchors day buckets at
 * midnight, so a workout across midnight comes back in two, weighted here by
 * how much of the workout each one covers.
 */
export function summarizeHeartRate(
  samples: readonly Pick<AggregatedSample, 'startDate' | 'endDate' | 'values'>[],
  startIso: string,
  endIso: string
): HeartRateSummary {
  const start = Date.parse(startIso);
  const end = Date.parse(endIso);
  let weighted = 0;
  let weight = 0;
  let max: number | null = null;
  for (const s of samples) {
    const avg = s.values.average;
    const top = s.values.max;
    if (typeof top === 'number' && top > 0) max = Math.max(max ?? 0, top);
    if (typeof avg !== 'number' || avg <= 0) continue;
    const overlap = Math.min(Date.parse(s.endDate), end) - Math.max(Date.parse(s.startDate), start);
    const w = Number.isFinite(overlap) && overlap > 0 ? overlap : 1;
    weighted += avg * w;
    weight += w;
  }
  return {
    avg: weight > 0 ? Math.round(weighted / weight) : null,
    max: max !== null ? Math.round(max) : null,
  };
}

// ---------------------------------------------------------------------------
// The session
// ---------------------------------------------------------------------------

const positiveOrNull = (n: number | null | undefined): number | null =>
  typeof n === 'number' && Number.isFinite(n) && n > 0 ? n : null;

/**
 * The cardio session of one health workout, or null when its type is not
 * cardio the app tracks or it recorded no time. iOS reports moving time,
 * Android the wall-clock span; either is the session's duration.
 */
export function healthSessionFrom(
  workout: Workout,
  platform: HealthPlatform,
  hr: HeartRateSummary | null,
  weightKg: number | null,
  now: number = Date.now()
): WorkoutSession | null {
  const activity = activityForWorkout(workout);
  if (!activity) return null;
  const start = Date.parse(workout.startDate);
  if (!Number.isFinite(start)) return null;
  const end = Date.parse(workout.endDate);
  const wallSec = Number.isFinite(end) && end > start ? (end - start) / 1000 : 0;
  const durationSec = workout.duration > 0 ? workout.duration : wallSec;
  if (durationSec <= 0) return null;
  const distanceM = positiveOrNull(workout.totalDistance);

  const session = buildCardioSession(
    {
      activity,
      startTime: new Date(start).toISOString(),
      endTime: new Date(start + Math.max(durationSec, wallSec) * 1000).toISOString(),
      durationSec,
      distanceKm: distanceM !== null ? distanceM / 1000 : null,
      avgHr: hr?.avg ?? null,
      maxHr: hr?.max ?? null,
      calories: positiveOrNull(workout.totalEnergyBurned),
      weightKg,
    },
    now
  );

  return { ...session, id: healthSessionId(healthWorkoutKey(platform, workout)) };
}

// ---------------------------------------------------------------------------
// The same workout from two places
// ---------------------------------------------------------------------------

/** Starts this close together… */
export const SAME_START_MS = 2 * 60 * 1000;
/** …and durations this close (share of the longer one) = the same workout. */
export const SAME_DURATION_SHARE = 0.1;

interface Timed {
  startTime: string;
  duration: number;
}

/** True when two sessions are one workout seen twice (a watch and Strava, or a watch and the log sheet). */
export function isSameWorkout(a: Timed, b: Timed): boolean {
  const startA = Date.parse(a.startTime);
  const startB = Date.parse(b.startTime);
  if (!Number.isFinite(startA) || !Number.isFinite(startB)) return false;
  if (Math.abs(startA - startB) > SAME_START_MS) return false;
  const longer = Math.max(a.duration, b.duration);
  return longer > 0 && Math.abs(a.duration - b.duration) <= longer * SAME_DURATION_SHARE;
}

/**
 * How many measured facts a session's cardio carries: distance, average and
 * highest heart rate, the device's calories, km splits, a route. What "the
 * richer one" is judged by when the same workout arrives twice.
 */
export function cardioRichness(session: Pick<WorkoutSession, 'exercises'>): number {
  let score = 0;
  for (const e of cardioEffortsOf(session)) {
    if (e.distanceKm > 0) score++;
    if (e.avgHr !== null) score++;
    if (e.maxHr !== null) score++;
    if (e.typedCalories !== null) score++;
    if (e.splits.length > 0) score++;
    if (e.route) score++;
  }
  return score;
}

/**
 * An existing one-effort cardio session with the watch's measurements filled in
 * where it has none: distance, heart rate, calories. Everything the user or
 * Strava already recorded stays as it was (activity, notes, effort, splits,
 * route). Null when there is nothing to add, or the session is not a single
 * cardio effort (a gym session that happens to contain a treadmill warm-up).
 */
export function withHealthMeasurements(
  existing: WorkoutSession,
  incoming: WorkoutSession,
  now: number = Date.now()
): WorkoutSession | null {
  if (!isCardioSession(existing) || cardioEffortsOf(existing).length !== 1) return null;
  const source = cardioEffortsOf(incoming)[0];
  const target = cardioEffortsOf(existing)[0];
  if (!source || !target) return null;

  const fill: Partial<WorkoutSet> = {};
  if (target.distanceKm <= 0 && source.distanceKm > 0) {
    if (cardioActivityConfig(target.activity).distance !== 'none') {
      fill.distanceKm = source.distanceKm;
    }
  }
  if (target.avgHr === null && source.avgHr !== null) fill.avgHr = source.avgHr;
  if (target.maxHr === null && source.maxHr !== null) fill.maxHr = source.maxHr;
  if (target.typedCalories === null && source.typedCalories !== null) {
    fill.calories = source.typedCalories;
  }
  if (Object.keys(fill).length === 0) return null;

  const exIndex = existing.exercises.findIndex(
    (ex) => ex.exerciseId === target.exerciseId && isCardioExercise(ex)
  );
  const exercise = existing.exercises[exIndex];
  if (!exercise) return null;
  const setIndex = exercise.sets.findIndex((s) => (!!s.completedAt || s.isCompleted) && !s.skipped);
  if (setIndex < 0) return null;

  const exercises = existing.exercises.map((ex, i) =>
    i === exIndex
      ? { ...ex, sets: ex.sets.map((s, j) => (j === setIndex ? { ...s, ...fill } : s)) }
      : ex
  );
  const caloriesBurned =
    fill.calories !== undefined ? Math.round(fill.calories) : existing.caloriesBurned;
  return { ...existing, exercises, caloriesBurned, updatedAt: new Date(now).toISOString() };
}

export interface HealthImportPlan {
  /** New sessions to save. */
  create: WorkoutSession[];
  /** Existing sessions the watch made richer (same id, filled-in measurements). */
  update: WorkoutSession[];
  /** Health workouts dropped as a copy of something already here. */
  duplicates: number;
}

/**
 * Decide what an import saves. `incoming` are health sessions built by
 * `healthSessionFrom`; `existing` is everything already in the app. The same
 * workout seen twice keeps the richer record: an existing session wins a tie
 * and a gym session always wins; when the watch knows more, the existing
 * session gets the watch's measurements. Two health copies of one workout (a
 * watch and the Strava app both write to the store) keep the richer copy.
 */
export function planHealthImport(
  incoming: readonly WorkoutSession[],
  existing: readonly WorkoutSession[],
  now: number = Date.now()
): HealthImportPlan {
  const knownIds = new Set(existing.map((s) => s.id));
  const others = existing.filter((s) => s.status !== 'cancelled');
  const create: WorkoutSession[] = [];
  const updated = new Map<string, WorkoutSession>();
  let duplicates = 0;

  const ordered = [...incoming].sort((a, b) => Date.parse(a.startTime) - Date.parse(b.startTime));
  for (const session of ordered) {
    if (knownIds.has(session.id)) continue;

    const twin = others.find((s) => isSameWorkout(s, session));
    if (twin) {
      duplicates++;
      const current = updated.get(twin.id) ?? twin;
      if (cardioRichness(session) > cardioRichness(current)) {
        const richer = withHealthMeasurements(current, session, now);
        if (richer) updated.set(twin.id, richer);
      }
      continue;
    }

    const sibling = create.findIndex((s) => isSameWorkout(s, session));
    const kept = create[sibling];
    if (kept) {
      duplicates++;
      if (cardioRichness(session) > cardioRichness(kept)) create[sibling] = session;
      continue;
    }
    create.push(session);
  }

  return { create, update: [...updated.values()], duplicates };
}
