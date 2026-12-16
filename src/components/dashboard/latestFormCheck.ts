// ============================================================================
// latestFormCheck — lightweight read-only badge helper for Dashboard Home.
// Reads `form_check_history_v1` directly and uses a compact compile-time
// exhaustive rank table instead of importing `formCheck/history` (11 kB) and
// `formCheck/rules` (40.7 kB) into the Dashboard chunk, while matching
// computeSetFormScore / computeExerciseFormTrend exactly (pinned by unit test).
// ============================================================================

import type { FormCheckEntry } from '../../services/formCheck/history';
import type { RuleId } from '../../services/formCheck/rules';
import { safeJsonParseOr } from '../../utils/safeJson';

export type FormBadgeGrade = 'elite' | 'solid' | 'work';

export interface LatestFormCheckBadge {
  readonly score: number;
  readonly exercise: string;
  readonly grade: FormBadgeGrade;
  readonly at: string;
}

const FORM_CHECK_HISTORY_KEY = 'form_check_history_v1';
const COACH_WINDOW_DAYS = 30;

const PENALTY_RANK_1 = 60;
const PENALTY_RANK_2 = 38;
const PENALTY_RANK_OTHER = 20;

/**
 * Exhaustive fault rank lookup mirroring `RULE[id].rank` in
 * `src/services/formCheck/rules.ts`. TypeScript enforces key exhaustiveness
 * against `RuleId`, and `latestFormCheck.test.ts` verifies exact value parity.
 */
export const FORM_RULE_RANK: Readonly<Record<RuleId, number>> = {
  valgus: 1,
  depth: 2,
  lean: 3,
  heel: 4,
  sag: 1,
  pike: 2,
  shallowPush: 3,
  bar: 1,
  squatty: 2,
  splitDepth: 1,
  splitLean: 2,
  bridgeTop: 1,
  lockout: 2,
  arch: 1,
  shrug: 1,
  hipDrop: 1,
  shrugLow: 1,
  swing: 1,
  elbowDrift: 2,
  dipDeep: 1,
  armFwd: 2,
  chinUp: 1,
  hangLow: 2,
  rowTop: 2,
  feetOut: 1,
  armsUp: 2,
  calfLow: 1,
  sideKnee: 1,
  sideLean: 2,
  legLow: 1,
  legBend: 2,
  dropFast: 1,
  hipUp: 2,
  torsoRise: 1,
  rowShort: 2,
  kbArms: 2,
  hipOpen: 1,
  seesaw: 2,
  hangHalf: 1,
  hangSwing: 2,
  elbowHigh: 1,
  flyLow: 2,
  armSwing: 1,
  kickShort: 2,
  pullLean: 1,
  pullShort: 2,
  rowLean: 1,
  cableRowShort: 2,
  pushElbow: 1,
  pushShort: 2,
  faceLow: 1,
  faceShort: 2,
  flyBend: 1,
  flyShort: 2,
  legShallow: 1,
  legLock: 2,
  extShort: 1,
  curlHip: 1,
  curlShort: 2,
  crunchShort: 1,
  crunchFast: 2,
  wallHigh: 1,
  hollowArch: 1,
};

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

const isKnownRuleId = (id: unknown): id is RuleId =>
  typeof id === 'string' && Object.prototype.hasOwnProperty.call(FORM_RULE_RANK, id);

const isRawEntry = (x: unknown): x is FormCheckEntry => {
  if (!x || typeof x !== 'object') return false;
  const e = x as Record<string, unknown>;
  return (
    typeof e.at === 'string' &&
    typeof e.exercise === 'string' &&
    typeof e.result === 'string' &&
    typeof e.reps === 'number' &&
    Array.isArray(e.faults)
  );
};

function readHistoryLightweight(): FormCheckEntry[] {
  if (typeof localStorage === 'undefined') return [];
  let stored: string | null = null;
  try {
    stored = localStorage.getItem(FORM_CHECK_HISTORY_KEY);
  } catch {
    return [];
  }
  const parsed = safeJsonParseOr<unknown>(stored, []);
  if (!Array.isArray(parsed)) return [];
  return parsed.filter(isRawEntry).map((e) => ({
    ...e,
    faults: e.faults.filter(isKnownRuleId),
    repFaults: Array.isArray(e.repFaults)
      ? e.repFaults.map((f) => (Array.isArray(f) ? f.filter(isKnownRuleId) : []))
      : undefined,
    repS: Array.isArray(e.repS) ? e.repS.filter((s) => typeof s === 'number') : undefined,
    warmup: e.warmup === true ? true : undefined,
  }));
}

function faultPenalty(id: RuleId): number {
  const rank = FORM_RULE_RANK[id];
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
  const history = readHistoryLightweight();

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
