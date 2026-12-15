// Pure summary statistics & standout-lift derivation for WorkoutSummary
import type { WorkoutSession } from '../../../types';
import { cardioActivityConfig } from '../../../utils/cardio/activities';
import { cardioDistance, cardioPace } from '../../../utils/cardio/format';
import { type CardioEffort, cardioEffortsOf } from '../../../utils/cardio/session';
import { computeSessionStats } from '../../../utils/workoutMath';
import type { WorkoutShareStats } from '../../../utils/workoutShareCard';
import { cardioEffortText } from '../../cardio/CardioEffortLine';
import { splitExerciseName } from '../core/exerciseDisplayName';
import { holdOrBodyweightLine } from '../core/exerciseModes';

export interface SummaryExerciseStat {
  name: string | undefined;
  setsCompleted: number;
  totalVolume: number;
  bestSet?: { weight: number; reps: number };
  cardioLine?: string;
  modeLine?: string;
}

export interface ComputedSummaryStats {
  totalVolume: number;
  totalSets: number;
  totalReps: number;
  /** Duration in MINUTES (for the StatsGrid count-up number). */
  duration: number;
  /** Canonical duration in SECONDS (for the human formatDuration label). */
  durationSec: number;
  exerciseCount: number;
  exerciseStats: SummaryExerciseStat[];
  /** "הליכון 20:00 · 3.2 ק״מ" for the share receipt; empty without cardio. */
  cardioReceipt: string;
  /** Share-card hero for a cardio-only workout (distance + pace). */
  cardioHero: WorkoutShareStats['hero'] | null;
}

export function computeSummaryStats(session: Partial<WorkoutSession>): ComputedSummaryStats {
  const { totalVolume, totalSets, totalReps, exerciseCount, exerciseStats } = computeSessionStats(
    session,
    { excludeWarmup: true }
  );

  const durationSec = session.duration && session.duration > 0 ? session.duration : 0;
  const duration = Math.round(durationSec / 60);

  const cardio = cardioEffortsOf({ exercises: session.exercises ?? [] });
  const cardioByName = new Map(cardio.map((e) => [e.exerciseName, cardioEffortText(e)]));
  const modeByName = new Map<string, string>();
  for (const ex of session.exercises ?? []) {
    const line = holdOrBodyweightLine(ex.sets ?? []);
    if (!line) continue;
    for (const key of [ex.exerciseName, ex.name]) {
      if (key) modeByName.set(key, line);
    }
  }

  const cardioReceipt = cardio
    .map((e) => `${cardioActivityConfig(e.activity).label} ${cardioEffortText(e)}`)
    .join(' · ');
  const first = cardio[0];
  const firstDist = first ? cardioDistance(first.activity, first.distanceKm) : null;
  const firstPace = first ? cardioPace(first.activity, first.distanceKm, first.durationSec) : null;
  const cardioHero = firstDist
    ? {
        value: firstDist.value,
        label: `${firstDist.unit} ${cardioActivityConfig((first as CardioEffort).activity).label}`,
        secondary: firstPace ? { value: firstPace.value, label: firstPace.unit } : undefined,
      }
    : null;

  return {
    totalVolume,
    totalSets,
    totalReps,
    duration,
    durationSec,
    exerciseCount,
    exerciseStats: exerciseStats.map((e) => ({
      ...e,
      cardioLine: cardioByName.get(e.name ?? ''),
      modeLine: cardioByName.has(e.name ?? '') ? undefined : modeByName.get(e.name ?? ''),
    })),
    cardioReceipt,
    cardioHero,
  };
}

/**
 * Standout lift in O(n): prefer a PR exercise with a best set, otherwise the
 * single heaviest logged best set. Avoids sorting the exercise array.
 */
export function findTopLift(
  exerciseStats: readonly SummaryExerciseStat[],
  prExercises: ReadonlySet<string>
): { exerciseName: string; weight: number; reps: number } | null {
  let prCandidate: SummaryExerciseStat | null = null;
  let heaviestCandidate: SummaryExerciseStat | null = null;
  let heaviestWeight = Number.NEGATIVE_INFINITY;

  for (const ex of exerciseStats) {
    if (!ex.bestSet || !ex.name) continue;
    if (!prCandidate && prExercises.has(ex.name)) {
      prCandidate = ex;
    }
    if (ex.bestSet.weight > heaviestWeight) {
      heaviestWeight = ex.bestSet.weight;
      heaviestCandidate = ex;
    }
  }

  const chosen = prCandidate ?? heaviestCandidate;
  if (!chosen?.bestSet || !chosen.name) return null;
  return {
    exerciseName: splitExerciseName(chosen.name).primary,
    weight: chosen.bestSet.weight,
    reps: chosen.bestSet.reps,
  };
}
