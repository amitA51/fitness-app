// Pure session-to-session form comparison logic for FormComparisonCard.
// Compares an exercise's Latest scored check against its Previous (or Best
// prior) check: score delta, clean rep rate delta, tempo consistency, and
// resolved vs recurring/new faults.
import {
  type SetFormRepInput,
  computeSetFormScore,
  faultPenalty,
} from '../../../services/formCheck/formScore';
import type { FormCheckEntry } from '../../../services/formCheck/history';
import { type RuleId, byRank } from '../../../services/formCheck/rules';

export type ComparisonBaselineMode = 'previous' | 'best';

export interface SessionCheckSnapshot {
  readonly at: string;
  readonly score: number;
  readonly cleanPct: number;
  readonly consistencyScore: number | null;
  readonly tempoAvgS: number | null;
  readonly faults: readonly RuleId[];
  readonly reps: number;
}

export interface SessionFormComparison {
  readonly mode: ComparisonBaselineMode;
  readonly canToggleBest: boolean;
  readonly latest: SessionCheckSnapshot;
  readonly baseline: SessionCheckSnapshot;
  /** Latest score minus baseline score (points, e.g. +8 or -5). */
  readonly scoreDelta: number;
  /** Latest clean rep percentage minus baseline clean rep percentage. */
  readonly cleanRateDeltaPct: number;
  /** Latest tempo consistency (0–100) when >= 2 timed reps were recorded, else null. */
  readonly tempoConsistency: number | null;
  /** Delta in tempo consistency when both sessions have timed reps, else null. */
  readonly tempoConsistencyDelta: number | null;
  /** Faults present in baseline that disappeared in latest (most critical first). */
  readonly resolvedFaults: readonly RuleId[];
  /** Faults present in both baseline and latest (most critical first). */
  readonly recurringFaults: readonly RuleId[];
  /** Faults newly appearing in latest (most critical first). */
  readonly newFaults: readonly RuleId[];
}

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

function entryToReps(e: FormCheckEntry): SetFormRepInput[] | null {
  if (!e.repFaults || e.repFaults.length === 0) return null;
  let remainingUnclear = Math.max(0, e.unclear ?? 0);
  const unclearFlags = new Array<boolean>(e.repFaults.length).fill(false);
  for (let i = e.repFaults.length - 1; i >= 0 && remainingUnclear > 0; i--) {
    if ((e.repFaults[i]?.length ?? 0) === 0) {
      unclearFlags[i] = true;
      remainingUnclear -= 1;
    }
  }
  let sIdx = 0;
  return e.repFaults.map((faults, i) => {
    const isUnclear = unclearFlags[i] === true;
    const durationS = !isUnclear && e.repS && sIdx < e.repS.length ? (e.repS[sIdx++] ?? 0) : 0;
    return {
      faults,
      durationS,
      unclear: isUnclear,
      judged: e.judged !== false,
    };
  });
}

function tempoConsistencyFromRepS(repS?: readonly number[]): {
  readonly consistencyScore: number | null;
  readonly tempoAvgS: number | null;
} {
  if (!repS || repS.length === 0) return { consistencyScore: null, tempoAvgS: null };
  const valid = repS.filter((s) => Number.isFinite(s) && s > 0);
  if (valid.length === 0) return { consistencyScore: null, tempoAvgS: null };
  const mean = valid.reduce((a, b) => a + b, 0) / valid.length;
  const tempoAvgS = Math.round(mean * 100) / 100;
  if (valid.length < 2) return { consistencyScore: null, tempoAvgS };
  const variance = valid.reduce((sum, d) => sum + (d - mean) ** 2, 0) / valid.length;
  const cv = mean > 0 ? Math.sqrt(variance) / mean : 0;
  const consistencyScore = Math.round(clamp(100 - Math.max(0, cv - 0.05) * 140, 0, 100));
  return { consistencyScore, tempoAvgS };
}

/** Score a single FormCheckEntry deterministically for session-to-session comparison. */
export function scoreFormCheckEntry(e: FormCheckEntry): SessionCheckSnapshot | null {
  if (e.warmup || e.judged === false) return null;

  const isHold = !e.reps && (e.seconds ?? 0) > 0;
  if (isHold) {
    const unique = byRank([...new Set<RuleId>(e.faults)]);
    let deduction = 0;
    for (const id of unique) deduction += faultPenalty(id) * 0.6;
    const score = Math.round(clamp(100 - deduction, 0, 100));
    return {
      at: e.at,
      score,
      cleanPct: unique.length === 0 ? 100 : 0,
      consistencyScore: null,
      tempoAvgS: null,
      faults: unique,
      reps: 0,
    };
  }

  if (e.reps <= 0) return null;

  const repInputs = entryToReps(e);
  if (repInputs) {
    const res = computeSetFormScore(repInputs);
    if (res.score === null) return null;
    const hasTimedPair = (e.repS?.filter((s) => Number.isFinite(s) && s > 0).length ?? 0) >= 2;
    const faults = byRank([...new Set<RuleId>(e.faults)]);
    return {
      at: e.at,
      score: res.score,
      cleanPct: Math.round(res.cleanRatio * 100),
      consistencyScore: hasTimedPair ? res.consistencyScore : null,
      tempoAvgS: res.tempoAvgS,
      faults,
      reps: e.reps,
    };
  }

  // Legacy / gallery-video check without per-rep faults.
  const tempo = tempoConsistencyFromRepS(e.repS);
  if (e.faults.length === 0) {
    return {
      at: e.at,
      score: 100,
      cleanPct: 100,
      consistencyScore: tempo.consistencyScore,
      tempoAvgS: tempo.tempoAvgS,
      faults: [],
      reps: e.reps,
    };
  }

  const unique = byRank([...new Set<RuleId>(e.faults)]);
  let deduction = 0;
  for (const id of unique) deduction += faultPenalty(id) * 0.55;
  return {
    at: e.at,
    score: Math.round(clamp(100 - deduction, 0, 100)),
    cleanPct: e.reps > 1 ? 50 : 0,
    consistencyScore: tempo.consistencyScore,
    tempoAvgS: tempo.tempoAvgS,
    faults: unique,
    reps: e.reps,
  };
}

/**
 * Compare the latest scored check of an exercise against its previous (or best
 * prior) check. Returns null when fewer than 2 scored checks exist.
 */
export function compareFormSessions(
  entries: readonly FormCheckEntry[],
  mode: ComparisonBaselineMode = 'previous'
): SessionFormComparison | null {
  const chronological = [...entries].sort((a, b) => {
    const ta = Date.parse(a.at);
    const tb = Date.parse(b.at);
    if (Number.isFinite(ta) && Number.isFinite(tb)) return ta - tb;
    return a.at.localeCompare(b.at);
  });

  const snapshots: SessionCheckSnapshot[] = [];
  for (const entry of chronological) {
    const snap = scoreFormCheckEntry(entry);
    if (snap) snapshots.push(snap);
  }

  if (snapshots.length < 2) return null;

  const latest = snapshots[snapshots.length - 1] as SessionCheckSnapshot;
  const previous = snapshots[snapshots.length - 2] as SessionCheckSnapshot;

  let bestPrior = previous;
  for (let i = 0; i < snapshots.length - 1; i++) {
    const cand = snapshots[i] as SessionCheckSnapshot;
    if (
      cand.score > bestPrior.score ||
      (cand.score === bestPrior.score && i > snapshots.indexOf(bestPrior))
    ) {
      bestPrior = cand;
    }
  }

  const canToggleBest = snapshots.length >= 3;
  const resolvedMode: ComparisonBaselineMode = canToggleBest ? mode : 'previous';
  const baseline = resolvedMode === 'best' ? bestPrior : previous;

  const latestFaults = new Set<RuleId>(latest.faults);
  const baselineFaults = new Set<RuleId>(baseline.faults);

  const resolvedFaults = byRank(baseline.faults.filter((id) => !latestFaults.has(id)));
  const recurringFaults = byRank(latest.faults.filter((id) => baselineFaults.has(id)));
  const newFaults = byRank(latest.faults.filter((id) => !baselineFaults.has(id)));

  const tempoConsistency = latest.consistencyScore;
  const tempoConsistencyDelta =
    latest.consistencyScore !== null && baseline.consistencyScore !== null
      ? latest.consistencyScore - baseline.consistencyScore
      : null;

  return {
    mode: resolvedMode,
    canToggleBest,
    latest,
    baseline,
    scoreDelta: latest.score - baseline.score,
    cleanRateDeltaPct: latest.cleanPct - baseline.cleanPct,
    tempoConsistency,
    tempoConsistencyDelta,
    resolvedFaults,
    recurringFaults,
    newFaults,
  };
}
