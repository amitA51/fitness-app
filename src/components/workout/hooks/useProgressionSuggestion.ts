// useProgressionSuggestion — the progression engine's next target for the exercise
// on screen.
//
// services/progressionService decides increase / hold / back off from the lifter's
// own history (including a 1-session cold-start 'יעד היום' tier). This hook feeds
// it the same recent-sessions list the "last time" strip reads (usePreviousData's
// shared cache, so opening an exercise costs no second read) plus calibrated
// recovery & training-load scores whenever recent recovery logs exist.

import { useEffect, useMemo, useState } from 'react';
import { type RecoveryLog, getRecoveryLogsByDateRange } from '../../../services/bodyStatsService';
import { type AthleteProfile, readAthleteProfile } from '../../../services/intelligence/profile';
import {
  type ExerciseProgressionData,
  calculateProgression,
} from '../../../services/progressionService';
import { suggestStartWeight } from '../../../services/startWeight';
import { calculateTrainingLoad } from '../../../services/trainingLoadService';
import type { WorkoutSession } from '../../../types';
import { toLocalDateStr } from '../../../utils/dateUtils';
import { loadRecentSessions, peekRecentSessions } from './usePreviousData';

export type SuggestionKind = 'increase' | 'hold' | 'decrease';

export interface ProgressionSuggestion {
  kind: SuggestionKind;
  /** kg a tap puts into the current set; null leaves the weight alone. */
  weight: number | null;
  /** Reps a tap puts into the current set; null leaves the reps alone. */
  reps: number | null;
  /** The number on the chip, e.g. "75 ק״ג" or "9 חזרות". */
  value: string;
  /** One short Hebrew line under the chip. */
  reason: string;
  /** What the button does, for screen readers. */
  ariaLabel: string;
}

export interface ProgressionSuggestionInput {
  exerciseName: string | undefined;
  /** Catalogue equipment key; unknown equipment keeps the classic 2.5 kg step. */
  equipment: string | undefined;
  /** A program's prescribed range, e.g. "8-10". Its top is the rep bar. */
  repRange: string | undefined;
  /** Working sets planned for this exercise today. */
  workingSets: number;
  /**
   * The coach's explicit load for this exercise (live `exercise.targetWeight`).
   * When set, the coach's plan wins: no competing chip. The sets already open
   * at that load, and every set can still be changed by hand.
   */
  prescribedWeight?: number;
  /** Optional pre-loaded recovery logs (defaults to cached 4-day read). */
  recoveryLogs?: RecoveryLog[];
}

/** Top of a prescribed rep range: "8-10" → 10, "~6–8" → 8, "12" → 12, "AMRAP" → null. */
export function parseRepRangeTop(range: string | undefined): number | null {
  if (!range) return null;
  const numbers = (range.match(/\d+/g) ?? []).map(Number).filter((n) => n > 0 && n <= 100);
  return numbers.length > 0 ? Math.max(...numbers) : null;
}

const formatKg = (kg: number): string => String(Math.round(kg * 100) / 100);

/**
 * The chip for an engine verdict, or null when there is nothing worth saying:
 * zero sessions of history (brand-new movement), or a plain hold with no
 * evidence behind it. Single-session history produces a concrete cold-start
 * 'יעד היום' suggestion.
 */
export function toProgressionSuggestion(
  data: ExerciseProgressionData
): ProgressionSuggestion | null {
  if (data.history.length < 1) return null;
  const top = data.reasons[0];
  if (!top || top.code === 'GENERAL_MAINTAIN' || top.code === 'NEW_EXERCISE') return null;

  const reason = top.short ?? top.message;
  const loaded = data.currentWeight > 0;
  const reps = data.suggestedReps;

  let kind: SuggestionKind;
  let weight: number | null;
  switch (data.recommendation) {
    case 'INCREASE_WEIGHT':
      if (!(data.weightChange > 0)) return null;
      kind = 'increase';
      weight = data.suggestedWeight;
      break;
    case 'INCREASE_REPS':
      if (reps == null) return null;
      kind = 'increase';
      weight = loaded ? data.currentWeight : null;
      break;
    case 'DECREASE_WEIGHT':
    case 'DELOAD':
      kind = 'decrease';
      weight = loaded && data.suggestedWeight < data.currentWeight ? data.suggestedWeight : null;
      if (weight == null && reps == null) return null;
      break;
    default:
      kind = 'hold';
      weight = loaded ? data.currentWeight : null;
      if (weight == null && reps == null) return null;
  }

  // The chip names the number that moves: reps for a reps progression, the
  // load otherwise (a hold shows the load it keeps).
  const showsReps = reps != null && (data.recommendation === 'INCREASE_REPS' || weight == null);
  const value = showsReps ? `${reps} חזרות` : `${formatKg(weight ?? 0)} ק״ג`;
  const action =
    kind === 'increase'
      ? `להעלות ל-${value}`
      : kind === 'decrease'
        ? `להוריד ל-${value}`
        : `להישאר על ${value}`;

  return {
    kind,
    weight,
    reps,
    value,
    reason,
    ariaLabel: `${action}. ${reason}. לחיצה ממלאת את הסט הנוכחי`,
  };
}

/** A first working weight for a never-logged exercise, or null. */
export function startWeightSuggestion(
  exerciseName: string,
  profile: AthleteProfile = readAthleteProfile()
): ProgressionSuggestion | null {
  const start = suggestStartWeight(exerciseName, profile);
  if (!start) return null;
  return {
    kind: 'hold',
    weight: start.kg,
    reps: null,
    value: start.label,
    reason: `משקל התחלה מוצע. ${start.hint}`,
    ariaLabel: `להתחיל ב־${start.label}. ${start.hint}. לחיצה ממלאת את הסט הנוכחי`,
  };
}

/** The recent-first session list, from the shared cache when it is fresh. */
function useRecentSessions(refreshKey: string | undefined): WorkoutSession[] | null {
  const [sessions, setSessions] = useState<WorkoutSession[] | null>(() => peekRecentSessions());

  useEffect(() => {
    if (!refreshKey) return;
    let cancelled = false;
    loadRecentSessions()
      .then((list) => {
        if (!cancelled) setSessions(list);
      })
      .catch(() => {
        // No history to reason from: the chip simply stays away. The "last
        // time" strip reports read failures through its own hook.
      });
    return () => {
      cancelled = true;
    };
  }, [refreshKey]);

  return sessions;
}

// Short-lived module cache for recent recovery logs (mirrors loadRecentSessions
// so switching exercises mid-workout doesn't re-scan IndexedDB on every card).
const RECOVERY_CACHE_TTL_MS = 60_000;
let recoveryCache: { data: RecoveryLog[] | null; timestamp: number } = {
  data: null,
  timestamp: 0,
};
let recoveryInFlight: Promise<RecoveryLog[]> | null = null;

function peekRecentRecoveryLogs(): RecoveryLog[] | null {
  return recoveryCache.data && Date.now() - recoveryCache.timestamp < RECOVERY_CACHE_TTL_MS
    ? recoveryCache.data
    : null;
}

function loadRecentRecoveryLogs(): Promise<RecoveryLog[]> {
  const cached = peekRecentRecoveryLogs();
  if (cached) return Promise.resolve(cached);
  if (!recoveryInFlight) {
    const now = new Date();
    const start = new Date(now);
    start.setDate(start.getDate() - 4);
    const read = getRecoveryLogsByDateRange(toLocalDateStr(start), toLocalDateStr(now))
      .then((logs) => {
        recoveryCache = { data: logs, timestamp: Date.now() };
        return logs;
      })
      .catch(() => []);
    recoveryInFlight = read;
    read.finally(() => {
      if (recoveryInFlight === read) recoveryInFlight = null;
    });
  }
  return recoveryInFlight;
}

/** Recent recovery logs (last 4 days), cached for 1 minute; falls back to []. */
function useRecentRecoveryLogs(
  refreshKey: string | undefined,
  override?: RecoveryLog[]
): RecoveryLog[] {
  const [logs, setLogs] = useState<RecoveryLog[]>(() => override ?? peekRecentRecoveryLogs() ?? []);

  useEffect(() => {
    if (override) {
      setLogs(override);
      return;
    }
    if (!refreshKey) return;
    let cancelled = false;
    loadRecentRecoveryLogs()
      .then((list) => {
        if (!cancelled) setLogs(list);
      })
      .catch(() => {
        // Non-fatal: progression still runs from session history alone.
      });
    return () => {
      cancelled = true;
    };
  }, [refreshKey, override]);

  return override ?? logs;
}

/** The progression chip for the exercise on screen, or null while there is none. */
export function useProgressionSuggestion({
  exerciseName,
  equipment,
  repRange,
  workingSets,
  prescribedWeight,
  recoveryLogs: recoveryLogsOverride,
}: ProgressionSuggestionInput): ProgressionSuggestion | null {
  const sessions = useRecentSessions(exerciseName);
  const recoveryLogs = useRecentRecoveryLogs(exerciseName, recoveryLogsOverride);
  const prescribedReps = parseRepRangeTop(repRange);
  // Even a reps-only verdict carries the lifter's own history load, so a tap
  // would quietly replace the coach's number. Nothing to offer here.
  const coachPrescribed = typeof prescribedWeight === 'number' && prescribedWeight > 0;

  const trainingLoad = useMemo(() => {
    if (!sessions || sessions.length === 0 || recoveryLogs.length === 0) return null;
    return calculateTrainingLoad(sessions, recoveryLogs);
  }, [sessions, recoveryLogs]);

  return useMemo(() => {
    if (coachPrescribed || !sessions || !exerciseName) return null;
    // Feed calibrated recoveryScore and fatigueScore only when fresh recovery
    // data exists (and gate fatigueScore on active weekly volume so the 25-pt
    // empty-week noVolumePenalty never masquerades as elevated training load).
    const recoveryScore = trainingLoad?.hasRecoveryData ? trainingLoad.recoveryScore : null;
    const fatigueScore =
      trainingLoad?.hasRecoveryData && trainingLoad.weeklySessionCount > 0
        ? trainingLoad.fatigueScore
        : null;

    const verdict = calculateProgression({
      // Ids are minted fresh every workout; the engine matches history by name.
      exerciseId: '',
      exerciseName,
      targetReps: prescribedReps ?? 8,
      targetSets: Math.max(1, workingSets),
      sessions,
      equipment,
      prescribedReps,
      recoveryScore,
      fatigueScore,
    });
    // Never logged this movement: offer a first working weight from the
    // trainee's bodyweight, sex, experience and age (IronM's starting-weight
    // table) instead of an empty chip.
    if (verdict.history.length === 0) return startWeightSuggestion(exerciseName);
    return toProgressionSuggestion(verdict);
  }, [
    coachPrescribed,
    sessions,
    exerciseName,
    equipment,
    prescribedReps,
    workingSets,
    trainingLoad,
  ]);
}

export default useProgressionSuggestion;
