// ============================================================================
// formCheck/formScore — deterministic set & exercise technique scoring.
// ----------------------------------------------------------------------------
// Pure calculation over measured rep faults and timing. Safety-critical faults
// (rank 1: valgus, back sag, bar drift, lower-back arch, etc.) weigh more than
// ROM or secondary refinement faults (rank >= 2). When technique was not judged
// (count-only angle or unclear reps), score stays null — never invented.
// ============================================================================

import type { FormCheckEntry } from './history';
import { type RirZone, TEMPO_MIN_REPS, computeVelocityFatigue, slowdownOf } from './report';
import { RULE, type RuleId, byRank } from './rules';

export type { RirZone } from './report';

export type FormGrade = 'elite' | 'solid' | 'work';

export interface SetFormRepInput {
  readonly faults: readonly RuleId[];
  readonly durationS: number;
  /** Optional eccentric phase duration (ms) from rep start to turnaround. */
  readonly eccentricMs?: number;
  /** Optional concentric phase duration (ms) from turnaround to lockout. */
  readonly concentricMs?: number;
  readonly unclear?: boolean;
  readonly judged?: boolean;
}

export interface SetFormScore {
  /** 0–100 technique & control score, or null when no reps were judged. */
  readonly score: number | null;
  /** Fraction of judged reps with zero faults (0–1; 0 when none judged). */
  readonly cleanRatio: number;
  /** 0–100 tempo steadiness across timed reps (100 when < 2 timed reps). */
  readonly consistencyScore: number;
  /** Mean duration (seconds) across clearly timed reps, or null. */
  readonly tempoAvgS: number | null;
  /** Percentage slowdown from start to end of set (positive = slower), or null. */
  readonly tempoDriftPct: number | null;
  /** Velocity-based slowdown % (concentric phase preferred, >= 0) across >= 4 clear reps, or null. */
  readonly concentricVelocityLossPct: number | null;
  /** Estimated reps in reserve in Hebrew derived from velocity loss, or null. */
  readonly rirEstimateHe: string | null;
  readonly rirZone: RirZone | null;
  /** Mean eccentric phase duration (seconds) when split timing was measured, or null. */
  readonly avgEccentricS: number | null;
  /** Mean concentric phase duration (seconds) when split timing was measured, or null. */
  readonly avgConcentricS: number | null;
  readonly grade: FormGrade | null;
  /** Natural, concise Hebrew verdict for the set summary card. */
  readonly summaryHe: string;
}

export type TrendDirection = 'improving' | 'steady' | 'declining' | 'insufficient';

export interface FormTrendPoint {
  readonly at: string;
  readonly score: number;
  readonly reps: number;
  readonly cleanRatio: number;
  readonly faults: readonly RuleId[];
}

export interface FaultFrequency {
  readonly id: RuleId;
  readonly count: number;
}

export interface ExerciseFormTrend {
  /** Chronological (oldest to newest) scored checks for the Form Lab chart. */
  readonly points: readonly FormTrendPoint[];
  readonly latestScore: number | null;
  readonly averageScore: number | null;
  /** Newer-half mean minus older-half mean (null when fewer than 2 points). */
  readonly deltaScore: number | null;
  readonly direction: TrendDirection;
  /** Clean-rep fraction across judged reps (0–1), or null when none judged. */
  readonly cleanRepRate: number | null;
  readonly judgedReps: number;
  /** Most frequent recurring fault (ties broken by safety rank). */
  readonly topFault: FaultFrequency | null;
  /** All observed faults sorted by frequency desc, then safety rank asc. */
  readonly faultCounts: readonly FaultFrequency[];
}

/** Per-rep point deduction by rule severity rank (rank 1 = safety-critical). */
const PENALTY_RANK_1 = 60;
const PENALTY_RANK_2 = 38;
const PENALTY_RANK_OTHER = 20;

const GRADE_ELITE_MIN = 90;
const GRADE_SOLID_MIN = 70;
const TREND_DELTA_THRESHOLD = 4;

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

const round2 = (v: number): number => Math.round(v * 100) / 100;

/** Point deduction for one fault on one rep based on its rule severity rank. */
export function faultPenalty(id: RuleId): number {
  const rank = RULE[id].rank;
  if (rank <= 1) return PENALTY_RANK_1;
  if (rank === 2) return PENALTY_RANK_2;
  return PENALTY_RANK_OTHER;
}

function repTechniqueScore(faults: readonly RuleId[]): number {
  if (faults.length === 0) return 100;
  const unique = new Set<RuleId>(faults);
  let deduction = 0;
  for (const id of unique) deduction += faultPenalty(id);
  return clamp(100 - deduction, 0, 100);
}

function computeTempoMetrics(reps: readonly SetFormRepInput[]): {
  readonly tempoAvgS: number | null;
  readonly tempoDriftPct: number | null;
  readonly consistencyScore: number;
  readonly concentricVelocityLossPct: number | null;
  readonly rirEstimateHe: string | null;
  readonly rirZone: RirZone | null;
  readonly avgEccentricS: number | null;
  readonly avgConcentricS: number | null;
} {
  const clear = reps.filter((r) => !r.unclear && Number.isFinite(r.durationS) && r.durationS > 0);
  const durations = clear.map((r) => r.durationS);
  const eccVals = clear
    .map((r) => r.eccentricMs)
    .filter((ms): ms is number => typeof ms === 'number' && Number.isFinite(ms) && ms > 0);
  const conVals = clear
    .map((r) => r.concentricMs)
    .filter((ms): ms is number => typeof ms === 'number' && Number.isFinite(ms) && ms > 0);
  const avgEccentricS =
    eccVals.length > 0 ? round2(eccVals.reduce((a, b) => a + b, 0) / eccVals.length / 1000) : null;
  const avgConcentricS =
    conVals.length > 0 ? round2(conVals.reduce((a, b) => a + b, 0) / conVals.length / 1000) : null;
  const fatigue = computeVelocityFatigue(clear);
  const concentricVelocityLossPct = fatigue?.velocityLossPct ?? null;
  const rirEstimateHe = fatigue?.rirEstimateHe ?? null;
  const rirZone = fatigue?.zone ?? null;

  if (durations.length === 0) {
    return {
      tempoAvgS: null,
      tempoDriftPct: null,
      consistencyScore: 0,
      concentricVelocityLossPct,
      rirEstimateHe,
      rirZone,
      avgEccentricS,
      avgConcentricS,
    };
  }
  const mean = durations.reduce((a, b) => a + b, 0) / durations.length;
  const tempoAvgS = round2(mean);
  if (durations.length < 2) {
    return {
      tempoAvgS,
      tempoDriftPct: null,
      consistencyScore: 100,
      concentricVelocityLossPct,
      rirEstimateHe,
      rirZone,
      avgEccentricS,
      avgConcentricS,
    };
  }
  const variance = durations.reduce((sum, d) => sum + (d - mean) ** 2, 0) / durations.length;
  const cv = mean > 0 ? Math.sqrt(variance) / mean : 0;
  const consistencyScore = Math.round(clamp(100 - Math.max(0, cv - 0.05) * 140, 0, 100));

  let driftRatio: number;
  if (durations.length >= TEMPO_MIN_REPS) {
    driftRatio = slowdownOf(durations);
  } else {
    const first = durations[0] ?? 0;
    const last = durations[durations.length - 1] ?? 0;
    driftRatio = first > 0 ? (last - first) / first : 0;
  }
  const tempoDriftPct = Math.round(driftRatio * 100);
  return {
    tempoAvgS,
    tempoDriftPct,
    consistencyScore,
    concentricVelocityLossPct,
    rirEstimateHe,
    rirZone,
    avgEccentricS,
    avgConcentricS,
  };
}

function pickTopFault(judged: readonly SetFormRepInput[]): RuleId | null {
  const counts = new Map<RuleId, number>();
  for (const rep of judged) {
    const unique = new Set<RuleId>(rep.faults);
    for (const id of unique) counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  if (counts.size === 0) return null;
  // Prioritize safety rank first (consistent with set summary), then frequency.
  return (
    [...counts.entries()].sort(([aId, aCount], [bId, bCount]) => {
      const rankDiff = RULE[aId].rank - RULE[bId].rank;
      if (rankDiff !== 0) return rankDiff;
      return bCount - aCount;
    })[0]?.[0] ?? null
  );
}

function gradeOf(score: number): FormGrade {
  if (score >= GRADE_ELITE_MIN) return 'elite';
  if (score >= GRADE_SOLID_MIN) return 'solid';
  return 'work';
}

function buildSummaryHe(grade: FormGrade, cleanRatio: number, topFault: RuleId | null): string {
  if (grade === 'elite') {
    if (cleanRatio === 1 || !topFault) return 'טכניקה נקייה לאורך כל הסט';
    return `סט נקי מאוד — הערה קלה: ${RULE[topFault].short}`;
  }
  if (grade === 'solid') {
    return topFault ? `ביצוע טוב — לשים לב: ${RULE[topFault].name}` : 'ביצוע יציב';
  }
  return topFault ? `דגש לתיקון בסט הבא: ${RULE[topFault].name}` : 'כדאי להאט ולשמור על קצב אחיד';
}

/**
 * Compute deterministic technique score, tempo consistency, and Hebrew summary
 * for a finished set. Returns `score: null` and `grade: null` whenever no reps
 * were judged (e.g., count-only angle or all reps unclear).
 */
export function computeSetFormScore(reps: readonly SetFormRepInput[]): SetFormScore {
  if (reps.length === 0) {
    return {
      score: null,
      cleanRatio: 0,
      consistencyScore: 0,
      tempoAvgS: null,
      tempoDriftPct: null,
      concentricVelocityLossPct: null,
      rirEstimateHe: null,
      rirZone: null,
      avgEccentricS: null,
      avgConcentricS: null,
      grade: null,
      summaryHe: 'אין חזרות לניתוח',
    };
  }

  const {
    tempoAvgS,
    tempoDriftPct,
    consistencyScore,
    concentricVelocityLossPct,
    rirEstimateHe,
    rirZone,
    avgEccentricS,
    avgConcentricS,
  } = computeTempoMetrics(reps);
  const judged = reps.filter((r) => r.judged !== false && r.unclear !== true);

  if (judged.length === 0) {
    const countOnly = reps.some((r) => r.judged === false);
    return {
      score: null,
      cleanRatio: 0,
      consistencyScore,
      tempoAvgS,
      tempoDriftPct,
      concentricVelocityLossPct,
      rirEstimateHe,
      rirZone,
      avgEccentricS,
      avgConcentricS,
      grade: null,
      summaryHe: countOnly
        ? 'ספירה בלבד — הטכניקה לא נבדקה מהזווית הזו'
        : 'החזרות לא נראו בבירור לבדיקת טכניקה',
    };
  }

  const cleanCount = judged.filter((r) => r.faults.length === 0).length;
  const cleanRatio = cleanCount / judged.length;
  const techAvg = judged.reduce((sum, r) => sum + repTechniqueScore(r.faults), 0) / judged.length;

  const hasTempo = tempoAvgS !== null && tempoDriftPct !== null;
  const blended = hasTempo ? techAvg * 0.9 + consistencyScore * 0.1 : techAvg;
  const score = Math.round(clamp(blended, 0, 100));
  const grade = gradeOf(score);
  const topFault = pickTopFault(judged);

  return {
    score,
    cleanRatio,
    consistencyScore,
    tempoAvgS,
    tempoDriftPct,
    concentricVelocityLossPct,
    rirEstimateHe,
    rirZone,
    avgEccentricS,
    avgConcentricS,
    grade,
    summaryHe: buildSummaryHe(grade, cleanRatio, topFault),
  };
}

function entryToReps(e: FormCheckEntry): SetFormRepInput[] | null {
  if (!e.repFaults || e.repFaults.length === 0) return null;
  let remainingUnclear = Math.max(0, e.unclear ?? 0);
  // Mark unclear reps from the tail of clean entries so clear/unclear counts match history.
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

/**
 * Aggregate historical `FormCheckEntry` records for one exercise into a
 * chronological trend series, clean-rep rate, and top recurring fault.
 * Skips warm-up sets and count-only sets where technique was not judged.
 */
export function computeExerciseFormTrend(entries: readonly FormCheckEntry[]): ExerciseFormTrend {
  const chronological = [...entries]
    .filter((e) => !e.warmup && e.judged !== false)
    .sort((a, b) => {
      const ta = Date.parse(a.at);
      const tb = Date.parse(b.at);
      if (Number.isFinite(ta) && Number.isFinite(tb)) return ta - tb;
      return a.at.localeCompare(b.at);
    });

  const points: FormTrendPoint[] = [];
  const faultTally = new Map<RuleId, number>();
  let totalJudgedReps = 0;
  let totalCleanReps = 0;

  const addFault = (id: RuleId, n = 1) => {
    faultTally.set(id, (faultTally.get(id) ?? 0) + n);
  };

  for (const e of chronological) {
    const isHold = !e.reps && (e.seconds ?? 0) > 0;
    if (isHold) {
      const unique = byRank([...new Set<RuleId>(e.faults)]);
      let deduction = 0;
      for (const id of unique) {
        deduction += faultPenalty(id) * 0.6;
        addFault(id, 1);
      }
      const score = Math.round(clamp(100 - deduction, 0, 100));
      points.push({
        at: e.at,
        score,
        reps: 0,
        cleanRatio: unique.length === 0 ? 1 : 0,
        faults: unique,
      });
      continue;
    }

    if (e.reps <= 0) continue;

    const repInputs = entryToReps(e);
    if (repInputs) {
      const res = computeSetFormScore(repInputs);
      if (res.score === null) continue;
      const judged = repInputs.filter((r) => r.judged !== false && !r.unclear);
      totalJudgedReps += judged.length;
      totalCleanReps += judged.filter((r) => r.faults.length === 0).length;
      for (const r of judged) {
        for (const id of new Set<RuleId>(r.faults)) addFault(id, 1);
      }
      points.push({
        at: e.at,
        score: res.score,
        reps: e.reps,
        cleanRatio: res.cleanRatio,
        faults: byRank([...new Set<RuleId>(e.faults)]),
      });
      continue;
    }

    // Legacy or video entry saved without per-rep faults.
    if (e.faults.length === 0) {
      totalJudgedReps += e.reps;
      totalCleanReps += e.reps;
      points.push({
        at: e.at,
        score: 100,
        reps: e.reps,
        cleanRatio: 1,
        faults: [],
      });
    } else {
      const unique = byRank([...new Set<RuleId>(e.faults)]);
      let deduction = 0;
      for (const id of unique) {
        deduction += faultPenalty(id) * 0.55;
        addFault(id, 1);
      }
      points.push({
        at: e.at,
        score: Math.round(clamp(100 - deduction, 0, 100)),
        reps: e.reps,
        cleanRatio: e.reps > 1 ? 0.5 : 0,
        faults: unique,
      });
    }
  }

  const faultCounts: FaultFrequency[] = [...faultTally.entries()]
    .map(([id, count]) => ({ id, count }))
    .sort((a, b) => {
      if (b.count !== a.count) return b.count - a.count;
      return RULE[a.id].rank - RULE[b.id].rank;
    });

  const latestScore = points.length > 0 ? (points[points.length - 1]?.score ?? null) : null;
  const averageScore =
    points.length > 0
      ? Math.round(points.reduce((sum, p) => sum + p.score, 0) / points.length)
      : null;

  let deltaScore: number | null = null;
  let direction: TrendDirection = 'insufficient';
  if (points.length >= 2) {
    const mid = Math.floor(points.length / 2);
    const older = points.slice(0, mid);
    const newer = points.slice(mid);
    const oldAvg = older.reduce((s, p) => s + p.score, 0) / older.length;
    const newAvg = newer.reduce((s, p) => s + p.score, 0) / newer.length;
    deltaScore = Math.round(newAvg - oldAvg);
    if (deltaScore >= TREND_DELTA_THRESHOLD) direction = 'improving';
    else if (deltaScore <= -TREND_DELTA_THRESHOLD) direction = 'declining';
    else direction = 'steady';
  }

  return {
    points,
    latestScore,
    averageScore,
    deltaScore,
    direction,
    cleanRepRate: totalJudgedReps > 0 ? totalCleanReps / totalJudgedReps : null,
    judgedReps: totalJudgedReps,
    topFault: faultCounts[0] ?? null,
    faultCounts,
  };
}
