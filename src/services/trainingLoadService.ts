import type { WorkoutExercise, WorkoutSession, WorkoutSet } from '../types';
import { cardioEffortsOf } from '../utils/cardio';
import { completedSetsVolume } from '../utils/workoutMath';
import { type RecoveryLog, calculateRecoveryScore } from './bodyStatsService';
import {
  RECOVERY_BANDS,
  VOLUME_SPIKE_PERCENT,
  readinessBandFromFatigue,
  recommendationFromFatigue,
} from './intelligence/scoringThresholds';

/**
 * RPE factor used to convert raw volume into a fatigue-weighted "load". When a
 * session/week has no logged RPE we assume a moderate effort (RPE 7 -> 0.7).
 * The SAME default is applied to both the acute and the chronic window so the
 * acute:chronic ratio compares like-with-like (see TL-1 fix).
 */
const DEFAULT_RPE_FACTOR = 0.7;

export type TrainingLoadRecommendation = 'push' | 'maintain' | 'deload' | 'rest';
export type TrainingLoadConstraint =
  | 'recovery'
  | 'load_spike'
  | 'high_rpe'
  | 'low_volume'
  | 'balanced';
export type MuscleRecoveryStatus = 'fresh' | 'trained' | 'fatigued' | 'neglected';

export interface MuscleRecoveryState {
  muscle: string;
  daysSinceLastTrained: number | null;
  recoveryScore: number;
  status: MuscleRecoveryStatus;
  weeklyVolume: number;
  previousWeeklyVolume: number;
  volumeChangePercent: number;
  isTight: boolean;
}

export interface TrainingLoadResult {
  acuteLoad: number;
  chronicLoad: number;
  acuteChronicRatio: number;
  averageRPE: number | null;
  fatigueScore: number;
  muscles: MuscleRecoveryState[];
  previousWeeklyVolume: number;
  primaryConstraint: TrainingLoadConstraint;
  recoveryScore: number | null;
  readinessLabel: 'low' | 'moderate' | 'good' | 'high';
  readinessScore: number;
  recommendation: TrainingLoadRecommendation;
  weeklySessionCount: number;
  weeklyVolume: number;
  volumeChangePercent: number;
  /** True when at least one acute-week working set carried an RPE. When false,
   * acuteLoad/fatigue used the DEFAULT_RPE_FACTOR assumption — consumers should
   * treat the recommendation as lower-confidence (see dataSufficiency). */
  hasRpeData: boolean;
  /** True when a recovery log fed the recovery penalty (else a default was used). */
  hasRecoveryData: boolean;
  /** True when there is enough history (>=1 prior week) for a meaningful ACWR. */
  hasChronicBaseline: boolean;
}

export interface TrainingLoadOptions {
  now?: Date;
}

const DAY_MS = 24 * 60 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;
const RECOVERY_FRESH_HOURS = 48;
const RECOVERY_STALE_HOURS = 72;
/** Neutral recovery baseline whose penalty ((100 - 82) * 0.45 = 8.1) matches the no-log default (8). */
const NEUTRAL_RECOVERY_BASELINE = 82;

const TIGHT_AREA_TO_MUSCLE_GROUP: Record<string, string> = {
  // Hebrew BODY_AREAS and synonyms
  חזה: 'Chest',
  כתפיים: 'Shoulders',
  צוואר: 'Shoulders',
  גב: 'Back',
  'גב עליון': 'Back',
  'גב תחתון': 'Back',
  'גב רחב': 'Back',
  'גב אמצעי': 'Back',
  טרפזים: 'Back',
  רגליים: 'Legs',
  'שרירי ארבע ראשי': 'Legs',
  'ארבע ראשי': 'Legs',
  'ירך אחורית': 'Legs',
  'מיתרי הירך': 'Legs',
  ישבן: 'Legs',
  תאומים: 'Legs',
  אכילס: 'Legs',
  'גיד אכילס': 'Legs',
  'מפרקי ירך': 'Legs',
  'כופפי הירך': 'Legs',
  ידיים: 'Arms',
  'יד קדמית': 'Arms',
  'יד אחורית': 'Arms',
  ביצפס: 'Arms',
  טריצפס: 'Arms',
  אמות: 'Arms',
  בטן: 'Core',
  ליבה: 'Core',
  'בטן אלכסונית': 'Core',
  // English canonical keys and granular muscle names
  chest: 'Chest',
  shoulders: 'Shoulders',
  neck: 'Shoulders',
  back: 'Back',
  'upper back': 'Back',
  'lower back': 'Back',
  'middle back': 'Back',
  lats: 'Back',
  traps: 'Back',
  legs: 'Legs',
  quads: 'Legs',
  quadriceps: 'Legs',
  hamstrings: 'Legs',
  glutes: 'Legs',
  calves: 'Legs',
  soleus: 'Legs',
  hips: 'Legs',
  'hip flexors': 'Legs',
  achilles: 'Legs',
  adductors: 'Legs',
  abductors: 'Legs',
  arms: 'Arms',
  biceps: 'Arms',
  triceps: 'Arms',
  forearms: 'Arms',
  brachialis: 'Arms',
  core: 'Core',
  abs: 'Core',
  abdominals: 'Core',
  obliques: 'Core',
};

/**
 * Map a Hebrew `BODY_AREAS` label (or granular English muscle key) onto the
 * canonical English muscle group used across workout sessions (`Chest`, `Back`,
 * `Legs`, `Shoulders`, `Arms`, `Core`). Unknown custom labels pass through trimmed.
 */
export function mapTightAreaToMuscleGroup(area: string): string {
  const trimmed = area.trim();
  if (!trimmed) return '';
  return (
    TIGHT_AREA_TO_MUSCLE_GROUP[trimmed] ??
    TIGHT_AREA_TO_MUSCLE_GROUP[trimmed.toLowerCase()] ??
    trimmed
  );
}

const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));

const round = (value: number, decimals = 0): number => {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
};

const getDateKey = (date: Date): string => {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

const daysBetween = (latest: Date, earlierDateKey: string): number => {
  const latestMidnight = new Date(getDateKey(latest));
  const earlierMidnight = new Date(earlierDateKey);
  return Math.max(0, Math.floor((latestMidnight.getTime() - earlierMidnight.getTime()) / DAY_MS));
};

const getMuscle = (exercise: WorkoutExercise): string =>
  exercise.muscleGroup || exercise.targetMuscle || 'Unknown';

const isCompletedWorkingSet = (set: WorkoutSet): boolean => set.isCompleted && !set.isWarmup;

function getExerciseVolume(exercise: WorkoutExercise): number {
  return completedSetsVolume(exercise.sets.filter(isCompletedWorkingSet));
}

function getSessionVolume(session: WorkoutSession): number {
  // Prefer computing from working sets for consistent warmup exclusion.
  // Fall back to the persisted session.totalVolume when no set data is
  // populated (summary/legacy sessions) so volume isn't under-counted to 0.
  const hasSetData = session.exercises.some((exercise) => exercise.sets.length > 0);
  if (!hasSetData) {
    const fallback = session.totalVolume ?? 0;
    return Number.isFinite(fallback) ? fallback : 0;
  }
  return session.exercises.reduce((sum, exercise) => sum + getExerciseVolume(exercise), 0);
}

function getSessionAverageRPE(session: WorkoutSession): number | null {
  let sum = 0;
  let count = 0;
  for (const exercise of session.exercises) {
    for (const set of exercise.sets) {
      if (isCompletedWorkingSet(set) && set.rpe != null) {
        sum += set.rpe;
        count++;
      }
    }
  }
  return count > 0 ? sum / count : null;
}

function getLatestRecoveryLog(recoveryLogs: RecoveryLog[]): RecoveryLog | null {
  if (recoveryLogs.length === 0) return null;
  let latest = recoveryLogs[0]!;
  let latestStamp = latest.updatedAt ?? latest.createdAt ?? '';
  for (let i = 1; i < recoveryLogs.length; i++) {
    const candidate = recoveryLogs[i]!;
    const dateCmp = candidate.date.localeCompare(latest.date);
    if (dateCmp > 0) {
      latest = candidate;
      latestStamp = candidate.updatedAt ?? candidate.createdAt ?? '';
    } else if (dateCmp === 0) {
      const candidateStamp = candidate.updatedAt ?? candidate.createdAt ?? '';
      if (candidateStamp.localeCompare(latestStamp) > 0) {
        latest = candidate;
        latestStamp = candidateStamp;
      }
    }
  }
  return latest;
}

function recoveryLogAgeHours(log: RecoveryLog, now: Date): number {
  const calendarDays = daysBetween(now, log.date);
  const stampStr = log.updatedAt || log.createdAt;
  if (stampStr) {
    const stampMs = new Date(stampStr).getTime();
    if (!Number.isNaN(stampMs)) {
      // Only trust the timestamp when it aligns with the logged calendar date;
      // a back-dated entry for last week must still be treated as old.
      const stampDateMs = new Date(getDateKey(new Date(stampMs))).getTime();
      const logDateMs = new Date(log.date.slice(0, 10)).getTime();
      const stampDayDiff = Math.abs(Math.round((stampDateMs - logDateMs) / DAY_MS));
      if (Number.isFinite(stampDayDiff) && stampDayDiff <= 1) {
        return Math.max(0, (now.getTime() - stampMs) / HOUR_MS);
      }
    }
  }
  // Calendar-day fallback when timestamp is absent or back-dated:
  // day 0 → 0h, day 1 → 24h, day 2 → 60h (midway in 48–72h decay), day 3+ → 72h+ (stale).
  if (calendarDays <= 1) return calendarDays * 24;
  if (calendarDays === 2) return 60;
  return calendarDays * 24;
}

/**
 * Resolve the latest recovery score with 48–72h staleness decay:
 * - <= 48h old: full recovery score
 * - 48–72h old: decays linearly toward the neutral baseline (82) so old logs
 *   do not abruptly flip or indefinitely suppress readiness
 * - >= 72h old: ignored (returns null)
 */
export function latestRecoveryScore(
  recoveryLogs: RecoveryLog[],
  now: Date = new Date()
): number | null {
  const latest = getLatestRecoveryLog(recoveryLogs);
  if (!latest) return null;
  const ageHours = recoveryLogAgeHours(latest, now);
  if (ageHours >= RECOVERY_STALE_HOURS) return null;
  const rawScore = calculateRecoveryScore(latest).overall;
  if (ageHours <= RECOVERY_FRESH_HOURS) return rawScore;
  const freshness =
    (RECOVERY_STALE_HOURS - ageHours) / (RECOVERY_STALE_HOURS - RECOVERY_FRESH_HOURS);
  return Math.round(rawScore * freshness + NEUTRAL_RECOVERY_BASELINE * (1 - freshness));
}

/**
 * RPE-weighted load of a single session: volume * (avgRPE/10), falling back to
 * DEFAULT_RPE_FACTOR when the session has no logged RPE. Used for BOTH the acute
 * and chronic windows so the acute:chronic ratio is unit-consistent (TL-1).
 */
function getSessionLoad(session: WorkoutSession): number {
  const avgRPE = getSessionAverageRPE(session);
  const factor = avgRPE !== null ? avgRPE / 10 : DEFAULT_RPE_FACTOR;
  return getSessionVolume(session) * factor;
}

/**
 * Per-muscle readiness (0-100) from days since last trained. Rises from a
 * freshly-trained low, peaks in the recovery window (~day 3), then declines as
 * neglect/detraining sets in, so a neglected muscle scores LOWER than a freshly
 * recovered one (the previous flat-100 plateau made them indistinguishable).
 *   day0 ~50 · day1 ~67 · day2 ~83 · day3 100 · day7 ~82 · day14 ~50 · day21+ ~floor 35
 */
function muscleReadinessFromDays(days: number): number {
  if (days <= 0) return 50;
  if (days <= 3) return 50 + days * (50 / 3); // ramp up to the 100 peak at day 3
  if (days <= 14) return Math.max(50, 100 - (days - 3) * 4.5); // decline through the week
  return Math.max(35, 50 - (days - 14) * 1.5); // long-neglect floor
}

function getPrimaryConstraint(params: {
  averageRPE: number | null;
  recoveryScore: number | null;
  weeklyVolume: number;
  volumeChangePercent: number;
}): TrainingLoadConstraint {
  const { averageRPE, recoveryScore, weeklyVolume, volumeChangePercent } = params;

  if (recoveryScore !== null && recoveryScore < RECOVERY_BANDS.LOW) return 'recovery';
  if (volumeChangePercent > VOLUME_SPIKE_PERCENT) return 'load_spike';
  if (averageRPE !== null && averageRPE >= 8.5) return 'high_rpe';
  if (weeklyVolume === 0) return 'low_volume';
  return 'balanced';
}

function calculateMuscleRecovery(params: {
  now: Date;
  previousSessions: WorkoutSession[];
  tightAreas: string[];
  weeklySessions: WorkoutSession[];
}): MuscleRecoveryState[] {
  const { now, previousSessions, tightAreas, weeklySessions } = params;
  const weeklyVolumeByMuscle = new Map<string, number>();
  const previousVolumeByMuscle = new Map<string, number>();
  const lastTrainedByMuscle = new Map<string, string>();

  const addMuscleVolume = (map: Map<string, number>, exercise: WorkoutExercise) => {
    const muscle = getMuscle(exercise);
    map.set(muscle, (map.get(muscle) ?? 0) + getExerciseVolume(exercise));
  };

  for (const session of weeklySessions) {
    for (const exercise of session.exercises) {
      addMuscleVolume(weeklyVolumeByMuscle, exercise);
      const muscle = getMuscle(exercise);
      const previousDate = lastTrainedByMuscle.get(muscle);
      if (!previousDate || session.date > previousDate) {
        lastTrainedByMuscle.set(muscle, session.date);
      }
    }
  }

  for (const session of previousSessions) {
    for (const exercise of session.exercises) {
      addMuscleVolume(previousVolumeByMuscle, exercise);
      const muscle = getMuscle(exercise);
      const previousDate = lastTrainedByMuscle.get(muscle);
      if (!previousDate || session.date > previousDate) {
        lastTrainedByMuscle.set(muscle, session.date);
      }
    }
  }

  const trainedMuscles = new Set([
    ...weeklyVolumeByMuscle.keys(),
    ...previousVolumeByMuscle.keys(),
  ]);
  const mappedTightAreas = new Set(
    tightAreas.map((area) => mapTightAreaToMuscleGroup(area)).filter(Boolean)
  );
  const coveredCanonicalGroups = new Set(
    Array.from(trainedMuscles).map((muscle) => mapTightAreaToMuscleGroup(muscle))
  );
  const muscles = new Set<string>(trainedMuscles);
  for (const tightGroup of mappedTightAreas) {
    if (!coveredCanonicalGroups.has(tightGroup)) {
      muscles.add(tightGroup);
    }
  }

  return Array.from(muscles)
    .map((muscle) => {
      const weeklyVolume = weeklyVolumeByMuscle.get(muscle) ?? 0;
      const previousWeeklyVolume = previousVolumeByMuscle.get(muscle) ?? 0;
      const volumeChangePercent =
        previousWeeklyVolume > 0
          ? Math.round(((weeklyVolume - previousWeeklyVolume) / previousWeeklyVolume) * 100)
          : weeklyVolume > 0
            ? 100
            : 0;
      const lastTrained = lastTrainedByMuscle.get(muscle);
      const daysSinceLastTrained = lastTrained ? daysBetween(now, lastTrained) : null;
      const isTight =
        mappedTightAreas.has(muscle) || mappedTightAreas.has(mapTightAreaToMuscleGroup(muscle));

      // Physiological readiness curve: a freshly-trained muscle is fatigued (low),
      // readiness climbs to a peak around the recovery window, then DECLINES as the
      // muscle is increasingly neglected/detrained. This restores monotonic meaning
      // to the scalar — previously the term only subtracted for days<3 and plateaued
      // at a flat 100, so a 2-week-neglected muscle scored the SAME 100 as a perfectly
      // recovered one (TL-3) and days 3-6 were indistinguishable (TL-8).
      let recoveryScore =
        daysSinceLastTrained !== null ? muscleReadinessFromDays(daysSinceLastTrained) : 100;
      if (volumeChangePercent > VOLUME_SPIKE_PERCENT) {
        recoveryScore -= Math.min(
          30,
          Math.round((volumeChangePercent - VOLUME_SPIKE_PERCENT) * 0.3)
        );
      }
      if (isTight) {
        recoveryScore -= 45;
      }
      recoveryScore = clamp(Math.round(recoveryScore), 0, 100);

      let status: MuscleRecoveryStatus = 'fresh';
      if (isTight || recoveryScore < 55) {
        status = 'fatigued';
      } else if (daysSinceLastTrained !== null && daysSinceLastTrained >= 7) {
        status = 'neglected';
      } else if (daysSinceLastTrained !== null && daysSinceLastTrained <= 2) {
        status = 'trained';
      }

      return {
        muscle,
        daysSinceLastTrained,
        recoveryScore,
        status,
        weeklyVolume,
        previousWeeklyVolume,
        volumeChangePercent,
        isTight,
      };
    })
    .sort((a, b) => a.recoveryScore - b.recoveryScore || a.muscle.localeCompare(b.muscle));
}

export function calculateTrainingLoad(
  sessions: WorkoutSession[],
  recoveryLogs: RecoveryLog[] = [],
  options: TrainingLoadOptions = {}
): TrainingLoadResult {
  const now = options.now ?? new Date();
  const todayKey = getDateKey(now);
  // Strictly 7 inclusive calendar days for acute ([now-6d, now]), 7 days for
  // previous week ([now-13d, now-7d]), and 21 days (3 x 7-day blocks) for the
  // chronic baseline ([now-27d, now-7d]) so ACWR compares 7d vs 7d cleanly.
  const weekStart = new Date(now);
  weekStart.setDate(weekStart.getDate() - 6);
  const previousWeekStart = new Date(now);
  previousWeekStart.setDate(previousWeekStart.getDate() - 13);
  const chronicStart = new Date(now);
  chronicStart.setDate(chronicStart.getDate() - 27);

  const weekStartKey = getDateKey(weekStart);
  const previousWeekStartKey = getDateKey(previousWeekStart);
  const chronicStartKey = getDateKey(chronicStart);

  const weeklySessions: WorkoutSession[] = [];
  const previousSessions: WorkoutSession[] = [];
  // Chronic baseline = the 3 weeks BEFORE the acute week ([-28d, -7d)). Excluding
  // the acute week makes acute-vs-chronic a genuine comparison against an
  // independent baseline; previously the 28-day window CONTAINED the acute week,
  // so a spike inflated both sides and the ratio was biased toward 1 (TL-2).
  const baselineSessions: WorkoutSession[] = [];

  for (const session of sessions) {
    if (session.status !== 'completed') continue;
    const d = session.date;
    if (d >= weekStartKey && d <= todayKey) {
      weeklySessions.push(session);
    } else if (d >= chronicStartKey && d < weekStartKey) {
      baselineSessions.push(session);
      if (d >= previousWeekStartKey) {
        previousSessions.push(session);
      }
    }
  }

  let weeklyVolume = 0;
  let weeklyRpeSum = 0;
  let weeklyRpeCount = 0;
  let acuteLoad = 0;
  // Load stays a lifting measure (kg × RPE), but a week of runs is not "no
  // training": cardio sessions lift the empty-week penalty and label.
  let trainedCardio = false;
  for (const session of weeklySessions) {
    const vol = getSessionVolume(session);
    const avgRpe = getSessionAverageRPE(session);
    weeklyVolume += vol;
    if (avgRpe !== null) {
      weeklyRpeSum += avgRpe;
      weeklyRpeCount++;
    }
    // Both sides are RPE-weighted load (volume * RPE/10, same DEFAULT_RPE_FACTOR
    // fallback), so the ratio is unit-consistent (TL-1). Chronic is the mean
    // weekly load over the 3-week baseline.
    acuteLoad += vol * (avgRpe !== null ? avgRpe / 10 : DEFAULT_RPE_FACTOR);
    if (!trainedCardio && cardioEffortsOf(session).length > 0) {
      trainedCardio = true;
    }
  }

  const previousWeeklyVolume = previousSessions.reduce(
    (sum, session) => sum + getSessionVolume(session),
    0
  );
  const volumeChangePercent =
    previousWeeklyVolume > 0
      ? Math.round(((weeklyVolume - previousWeeklyVolume) / previousWeeklyVolume) * 100)
      : weeklyVolume > 0
        ? 100
        : 0;

  const averageRPE = weeklyRpeCount > 0 ? weeklyRpeSum / weeklyRpeCount : null;

  let baselineLoad = 0;
  const baselineWeekSet = new Set<number>();
  for (const session of baselineSessions) {
    baselineLoad += getSessionLoad(session);
    baselineWeekSet.add(Math.floor((daysBetween(now, session.date) - 7) / 7));
  }
  // Divide by the number of prior weeks that ACTUALLY have data (1-3), not a fixed
  // 3. A cold start with only one prior week would otherwise be divided by 3,
  // understating the baseline and inflating the ratio into a false load spike.
  const chronicLoad = baselineLoad / Math.max(1, baselineWeekSet.size);
  const acuteChronicRatio = chronicLoad > 0 ? acuteLoad / chronicLoad : acuteLoad > 0 ? 1.0 : 0;

  const recoveryScore = latestRecoveryScore(recoveryLogs, now);
  const recoveryPenalty = recoveryScore !== null ? (100 - recoveryScore) * 0.45 : 8;
  const loadSpikePenalty = Math.max(0, acuteChronicRatio - 1) * 35;
  const rpePenalty = averageRPE !== null && averageRPE > 8 ? (averageRPE - 8) * 12 : 0;
  const frequencyPenalty = weeklySessions.length >= 6 ? 10 : 0;
  const noVolumePenalty = weeklyVolume === 0 && !trainedCardio ? 25 : 0;
  const fatigueScore = clamp(
    Math.round(
      recoveryPenalty + loadSpikePenalty + rpePenalty + frequencyPenalty + noVolumePenalty
    ),
    0,
    100
  );
  const readinessScore = clamp(100 - fatigueScore, 0, 100);
  const primaryConstraint = getPrimaryConstraint({
    averageRPE,
    recoveryScore,
    // A cardio-only week is training, not a low-volume week.
    weeklyVolume: trainedCardio && weeklyVolume === 0 ? 1 : weeklyVolume,
    volumeChangePercent,
  });
  const latestRecovery = getLatestRecoveryLog(recoveryLogs);
  const activeTightAreas =
    latestRecovery && recoveryLogAgeHours(latestRecovery, now) < RECOVERY_STALE_HOURS
      ? latestRecovery.tightAreas
      : [];

  return {
    acuteLoad: Math.round(acuteLoad),
    chronicLoad: Math.round(chronicLoad),
    acuteChronicRatio: round(acuteChronicRatio, 2),
    averageRPE: averageRPE !== null ? round(averageRPE, 1) : null,
    fatigueScore,
    muscles: calculateMuscleRecovery({
      now,
      previousSessions,
      tightAreas: activeTightAreas,
      weeklySessions,
    }),
    previousWeeklyVolume,
    primaryConstraint,
    recoveryScore,
    readinessLabel: readinessBandFromFatigue(fatigueScore),
    readinessScore,
    recommendation: recommendationFromFatigue(fatigueScore),
    weeklySessionCount: weeklySessions.length,
    weeklyVolume,
    volumeChangePercent,
    hasRpeData: weeklyRpeCount > 0,
    hasRecoveryData: recoveryScore !== null,
    hasChronicBaseline: baselineSessions.length > 0,
  };
}
