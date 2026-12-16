// ============================================================================
// latestFormCheck — lightweight read-only badge helper for Dashboard Home.
// Uses formCheck/history + formCheck/rules directly (keeping report.ts out of
// the Dashboard chunk) while matching computeSetFormScore / computeExerciseFormTrend.
// ============================================================================

import {
  COACH_WINDOW_DAYS,
  type FormCheckEntry,
  readFormCheckHistory,
} from '../../services/formCheck/history';
import { RULE, type RuleId } from '../../services/formCheck/rules';

export type FormBadgeGrade = 'elite' | 'solid' | 'work';

export interface LatestFormCheckBadge {
  readonly score: number;
  readonly exercise: string;
  readonly grade: FormBadgeGrade;
  readonly at: string;
}

const PENALTY_RANK_1 = 60;
const PENALTY_RANK_2 = 38;
const PENALTY_RANK_OTHER = 20;

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

function faultPenalty(id: RuleId): number {
  const rank = RULE[id].rank;
  if (rank <= 1) return PENALTY_RANK_1;
  if (rank === 2) return PENALTY_RANK_2;
  return PENALTY_RANK_OTHER;
}

function scoreEntry(entry: FormCheckEntry): number | null {
  if (entry.warmup || entry.judged === false) return null;

  const isHold = !entry.reps && (entry.seconds ?? 0) > 0;
  if (isHold) {
    const unique = new Set<RuleId>(entry.faults);
    let deduction = 0;
    for (const id of unique) deduction += faultPenalty(id) * 0.6;
    return Math.round(clamp(100 - deduction, 0, 100));
  }

  if (entry.reps <= 0) return null;

  if (entry.repFaults && entry.repFaults.length > 0) {
    let remainingUnclear = Math.max(0, entry.unclear ?? 0);
    const unclearFlags = new Array<boolean>(entry.repFaults.length).fill(false);
    for (let i = entry.repFaults.length - 1; i >= 0 && remainingUnclear > 0; i--) {
      if ((entry.repFaults[i]?.length ?? 0) === 0) {
        unclearFlags[i] = true;
        remainingUnclear -= 1;
      }
    }

    const judgedScores: number[] = [];
    for (let i = 0; i < entry.repFaults.length; i++) {
      if (unclearFlags[i]) continue;
      const faults = entry.repFaults[i] ?? [];
      if (faults.length === 0) {
        judgedScores.push(100);
        continue;
      }
      const unique = new Set<RuleId>(faults);
      let deduction = 0;
      for (const id of unique) deduction += faultPenalty(id);
      judgedScores.push(clamp(100 - deduction, 0, 100));
    }

    if (judgedScores.length === 0) return null;
    const techAvg = judgedScores.reduce((sum, s) => sum + s, 0) / judgedScores.length;

    const durations = (entry.repS ?? []).filter((d) => Number.isFinite(d) && d > 0);
    if (durations.length >= 2) {
      const mean = durations.reduce((a, b) => a + b, 0) / durations.length;
      const variance = durations.reduce((sum, d) => sum + (d - mean) ** 2, 0) / durations.length;
      const cv = mean > 0 ? Math.sqrt(variance) / mean : 0;
      const consistencyScore = Math.round(clamp(100 - Math.max(0, cv - 0.05) * 140, 0, 100));
      return Math.round(clamp(techAvg * 0.9 + consistencyScore * 0.1, 0, 100));
    }

    return Math.round(clamp(techAvg, 0, 100));
  }

  if (entry.faults.length === 0) return 100;
  const unique = new Set<RuleId>(entry.faults);
  let deduction = 0;
  for (const id of unique) deduction += faultPenalty(id) * 0.55;
  return Math.round(clamp(100 - deduction, 0, 100));
}

function gradeOf(score: number): FormBadgeGrade {
  if (score >= 90) return 'elite';
  if (score >= 70) return 'solid';
  return 'work';
}

/**
 * Returns the latest scored camera/video technique check within the last 30 days,
 * or `null` when no recent judged check exists.
 */
export function readLatestFormCheckBadge(now: Date = new Date()): LatestFormCheckBadge | null {
  const cutoff = now.getTime() - COACH_WINDOW_DAYS * 24 * 60 * 60 * 1000;
  const history = readFormCheckHistory();

  let best: { entry: FormCheckEntry; score: number; ts: number } | null = null;
  for (const entry of history) {
    const ts = Date.parse(entry.at);
    if (!Number.isFinite(ts) || ts < cutoff) continue;
    const score = scoreEntry(entry);
    if (score === null) continue;
    if (!best || ts > best.ts) {
      best = { entry, score, ts };
    }
  }

  if (!best) return null;
  return {
    score: best.score,
    exercise: best.entry.exercise,
    grade: gradeOf(best.score),
    at: best.entry.at,
  };
}
