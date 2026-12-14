// ============================================================================
// formCheck/workoutReview — what the camera saw during one workout.
// ----------------------------------------------------------------------------
// Per exercise: the sets and reps it counted, how many reps had no remark,
// the faults that kept coming back (and in which sets), and whether the last
// set slowed down near the end (close to failure) or kept its pace (reps left
// in the tank). Shown on the workout summary and handed to the AI debrief as
// measured facts — the AI explains, it does not guess.
// ============================================================================

import { type FormCheckEntry, readFormCheckHistory } from './history';
import { SLOWDOWN_NEAR_FAILURE, SLOWDOWN_STEADY, TEMPO_MIN_REPS, slowdownOf } from './report';
import { RULE, type RuleId, byRank, joinHe } from './rules';

/** Sets saved up to this long after the workout ended still belong to it. */
const END_SLACK_MS = 5 * 60_000;

export interface FaultTally {
  readonly id: RuleId;
  /** Reps with this fault (sets, for holds). */
  readonly count: number;
  /** 1-based set numbers where it showed. */
  readonly sets: readonly number[];
}

export interface ExerciseReview {
  readonly exercise: string;
  /** Per set, in order: reps — or seconds, for holds. */
  readonly amounts: readonly number[];
  readonly hold: boolean;
  /** Reps whose technique was checked (right angle, clearly seen). */
  readonly judgedReps: number;
  /** Of those, reps with no remark. */
  readonly cleanReps: number;
  /** Sets that were only counted (the angle didn't allow a technique check). */
  readonly countOnlySets: readonly number[];
  /** Most important first. */
  readonly faults: readonly FaultTally[];
  /** The last set long enough to read its pace: how much it slowed down. */
  readonly lastTempo: { readonly set: number; readonly slowdown: number } | null;
}

/** Live checks saved during a workout, oldest first. */
export function checksDuring(
  startIso: string | undefined,
  endIso: string | null | undefined,
  now: number = Date.now()
): FormCheckEntry[] {
  const from = startIso ? Date.parse(startIso) : Number.NaN;
  if (!Number.isFinite(from)) return [];
  const end = endIso ? Date.parse(endIso) : now;
  const to = (Number.isFinite(end) ? end : now) + END_SLACK_MS;
  return readFormCheckHistory()
    .filter((e) => {
      const t = Date.parse(e.at);
      return e.source === 'live' && t >= from && t <= to;
    })
    .reverse();
}

function reviewOne(exercise: string, sets: readonly FormCheckEntry[]): ExerciseReview {
  const hold = sets.every((e) => !e.reps && (e.seconds ?? 0) > 0);
  const tally = new Map<RuleId, { count: number; sets: Set<number> }>();
  const note = (id: RuleId, set: number, n = 1) => {
    const t = tally.get(id) ?? { count: 0, sets: new Set<number>() };
    t.count += n;
    t.sets.add(set);
    tally.set(id, t);
  };
  let judgedReps = 0;
  let cleanReps = 0;
  const countOnlySets: number[] = [];
  let lastTempo: ExerciseReview['lastTempo'] = null;
  sets.forEach((e, i) => {
    // The set's number in the workout; older checks didn't keep it.
    const set = e.set ?? i + 1;
    if (hold || !e.reps) {
      for (const id of e.faults) note(id, set);
      return;
    }
    if (e.judged === false) {
      countOnlySets.push(set);
    } else if (e.repFaults) {
      const unclear = e.unclear ?? 0;
      judgedReps += e.reps - unclear;
      cleanReps += e.repFaults.filter((f) => f.length === 0).length - unclear;
      for (const f of e.repFaults) for (const id of f) note(id, set);
    } else if (e.faults.length === 0) {
      // Saved before per-rep detail was kept: only a clean set is certain.
      judgedReps += e.reps;
      cleanReps += e.reps;
    } else {
      for (const id of e.faults) note(id, set);
    }
    if (e.repS && e.repS.length >= TEMPO_MIN_REPS) {
      lastTempo = { set, slowdown: slowdownOf(e.repS) };
    }
  });
  const faults = byRank([...tally.keys()]).map((id) => {
    const t = tally.get(id);
    return { id, count: t?.count ?? 0, sets: [...(t?.sets ?? [])].sort((a, b) => a - b) };
  });
  return {
    exercise,
    amounts: sets.map((e) => (hold ? (e.seconds ?? 0) : e.reps)),
    hold,
    judgedReps,
    cleanReps: Math.max(0, cleanReps),
    countOnlySets,
    faults,
    lastTempo,
  };
}

/**
 * Group a workout's checks by exercise, in the order they were filmed.
 * Warm-up sets are left out: they are not sets of the exercise.
 */
export function reviewChecks(entries: readonly FormCheckEntry[]): ExerciseReview[] {
  const byExercise = new Map<string, FormCheckEntry[]>();
  for (const e of entries) {
    if (e.warmup) continue;
    byExercise.set(e.exercise, [...(byExercise.get(e.exercise) ?? []), e]);
  }
  return [...byExercise.entries()].map(([exercise, sets]) => reviewOne(exercise, sets));
}

const repsHe = (n: number): string => (n === 1 ? 'חזרה אחת' : `${n} חזרות`);
const setsHe = (sets: readonly number[]): string =>
  sets.length === 1 ? `סט ${sets[0]}` : `סטים ${joinHe(sets)}`;

/** "4 סטים: 8·8·7·6 חזרות" */
export function amountsText(r: ExerciseReview): string {
  const n = r.amounts.length;
  return `${n === 1 ? 'סט אחד' : `${n} סטים`}: ${r.amounts.join('·')} ${r.hold ? 'שניות' : 'חזרות'}`;
}

/** "29 מתוך 32 חזרות בלי הערות" — null when nothing was judged. */
export function cleanText(r: ExerciseReview): string | null {
  if (r.hold || r.judgedReps <= 0) return null;
  if (r.cleanReps === r.judgedReps) {
    return r.judgedReps === 1 ? 'החזרה בלי הערות' : `כל ${r.judgedReps} החזרות בלי הערות`;
  }
  return `${r.cleanReps} מתוך ${r.judgedReps} חזרות בלי הערות`;
}

/** "לא עמוק — 3 חזרות (סטים 3 ו־4)" */
export function faultText(r: ExerciseReview, f: FaultTally): string {
  const amount = r.hold ? (f.count === 1 ? 'סט אחד' : `${f.count} סטים`) : repsHe(f.count);
  return `${RULE[f.id].short} — ${amount} (${setsHe(f.sets)})`;
}

/** The pace of the last set, or null when it was too short to tell. */
export function tempoText(r: ExerciseReview): string | null {
  const t = r.lastTempo;
  if (!t) return null;
  const pct = Math.round(Math.abs(t.slowdown) * 100);
  const which = t.set === r.amounts.length ? 'בסט האחרון' : `בסט ${t.set}`;
  if (t.slowdown >= SLOWDOWN_NEAR_FAILURE) {
    return `${which} החזרות האטו ב־${pct}% — קרוב לכישלון`;
  }
  if (t.slowdown <= SLOWDOWN_STEADY) return `${which} הקצב נשאר יציב — כנראה נשארו עוד חזרות`;
  return `${which} האטה של ${pct}% לקראת הסוף`;
}

/** "רק ספירה בסטים 1 ו־2 (מהזווית הזו הטכניקה לא נבדקת)" */
export function countOnlyText(r: ExerciseReview): string | null {
  if (!r.countOnlySets.length) return null;
  return `${setsHe(r.countOnlySets)}: רק ספירה — מהזווית שצולמה הטכניקה לא נבדקת`;
}

/** One line per exercise, for the AI debrief (measured facts only). */
export function reviewLines(reviews: readonly ExerciseReview[]): string[] {
  return reviews.map((r) => {
    const parts = [
      amountsText(r),
      cleanText(r),
      ...r.faults.slice(0, 3).map((f) => faultText(r, f)),
      countOnlyText(r),
      tempoText(r),
    ].filter(Boolean);
    return `• ${r.exercise}: ${parts.join('. ')}`;
  });
}
