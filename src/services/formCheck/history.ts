// ============================================================================
// formCheck/history — remember what the camera found, so "what was wrong with
// my squat last time?" has an answer and the AI coach sees recent checks.
// ----------------------------------------------------------------------------
// Idea from IronM (github.com/thetahealth/ironm, Apache-2.0,
// ironm_agent/form_checks.py): keep one line per check, show the coach the
// latest few from the last 30 days. Stored on the device only (localStorage,
// user-scoped — cleared on account switch); never synced, never the video.
// ============================================================================

import { logger } from '../../utils/logger';
import { safeJsonParseOr } from '../../utils/safeJson';
import type { SetEvent } from './analyser';
import { type SetBarPathSummary, sanitizeSetBarPathSummary } from './barPath';
import { RULE, type RuleId, holdSummary, summary } from './rules';

export const FORM_CHECK_HISTORY_KEY = 'form_check_history_v1';
/** Keep at most this many entries on the device (a filmed workout is ~20 sets). */
const MAX_ENTRIES = 300;
/** The coach sees checks from this many days back… */
export const COACH_WINDOW_DAYS = 30;
/** …as at most this many lines (one per exercise per day). */
export const COACH_MAX_CHECKS = 6;

export interface FormCheckEntry {
  /** ISO timestamp. */
  readonly at: string;
  readonly exercise: string;
  readonly source: 'live' | 'video';
  readonly reps: number;
  /** For holds (plank). */
  readonly seconds?: number;
  /** The one-line result ("8 חזרות. בחזרות 5 ו־6: לא עמוק"). */
  readonly result: string;
  /** Faults seen, most important first, de-duplicated. */
  readonly faults: readonly RuleId[];
  /** Live sets: each rep's faults, in order. */
  readonly repFaults?: readonly (readonly RuleId[])[];
  /**
   * Live sets: each clearly seen rep's duration, seconds, in order. Reps partly
   * out of view are left out — they tend to look slow.
   */
  readonly repS?: readonly number[];
  /** False when only counted (technique not checked from that angle). */
  readonly judged?: boolean;
  /** Reps partly out of view (not judged). */
  readonly unclear?: number;
  /** Live sets: the working set's number in the workout (1-based). */
  readonly set?: number;
  /** Live sets: a warm-up set (not counted as a set of the exercise). */
  readonly warmup?: boolean;
  /** Compact downsampled bar-path / joint trajectory summary (Rep 1 vs Final Rep). */
  readonly barPath?: SetBarPathSummary;
}

/** Which set of the workout a live check belongs to. */
export interface SetPlace {
  /** Working-set number, 1-based. */
  readonly set?: number;
  readonly warmup?: boolean;
}

const isEntry = (x: unknown): x is FormCheckEntry => {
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

export function readFormCheckHistory(): FormCheckEntry[] {
  if (typeof localStorage === 'undefined') return [];
  let stored: string | null = null;
  try {
    stored = localStorage.getItem(FORM_CHECK_HISTORY_KEY);
  } catch {
    return [];
  }
  const parsed = safeJsonParseOr<unknown>(stored, []);
  if (!Array.isArray(parsed)) return [];
  const known = (id: unknown): id is RuleId => typeof id === 'string' && id in RULE;
  return parsed.filter(isEntry).map((e) => {
    const { barPath: rawBarPath, ...rest } = e;
    const barPath = sanitizeSetBarPathSummary(rawBarPath);
    return {
      ...rest,
      faults: e.faults.filter(known),
      repFaults: Array.isArray(e.repFaults)
        ? e.repFaults.map((f) => (Array.isArray(f) ? f.filter(known) : []))
        : undefined,
      repS: Array.isArray(e.repS) ? e.repS.filter((s) => typeof s === 'number') : undefined,
      set: typeof e.set === 'number' && e.set > 0 ? e.set : undefined,
      warmup: e.warmup === true ? true : undefined,
      ...(barPath ? { barPath } : {}),
    };
  });
}

/**
 * Save a check. An entry with the same time and exercise replaces the old
 * one: a set that went on after a pause is saved again, whole.
 */
export function saveFormCheck(entry: FormCheckEntry): void {
  if (typeof localStorage === 'undefined') return;
  if (!entry.reps && !entry.seconds) return; // nothing measured — nothing to remember
  try {
    const others = readFormCheckHistory().filter(
      (e) => e.at !== entry.at || e.exercise !== entry.exercise
    );
    const next = [entry, ...others].slice(0, MAX_ENTRIES);
    localStorage.setItem(FORM_CHECK_HISTORY_KEY, JSON.stringify(next));
  } catch (err) {
    logger.workout.warn('form check: history not saved', err);
  }
}

/** Faults across all sets of a check, de-duplicated, most important first. */
export function faultsOf(faultsByRep: readonly (readonly RuleId[])[]): RuleId[] {
  const all = new Set<RuleId>();
  for (const f of faultsByRep) for (const id of f) all.add(id);
  return [...all].sort((a, b) => RULE[a].rank - RULE[b].rank);
}

/** Faults of a finished set — per-rep faults, or the hold's counted ones. */
export function faultsOfSet(e: SetEvent): RuleId[] {
  if (e.mode === 'reps') return faultsOf(e.faults);
  const held = (Object.keys(e.counts) as RuleId[]).filter((id) => (e.counts[id] ?? 0) > 0);
  return faultsOf([held]);
}

/**
 * One history entry for a live set. `parts` are the set's pieces when a pause
 * split it (the count carried on): they are saved as one set.
 */
export function liveSetEntry(
  exercise: string,
  at: string,
  parts: readonly SetEvent[],
  place: SetPlace = {}
): FormCheckEntry | null {
  const last = parts[parts.length - 1];
  if (!last) return null;
  const where = {
    ...(place.set ? { set: place.set } : {}),
    ...(place.warmup ? { warmup: true } : {}),
  };
  if (last.mode === 'hold') {
    const seconds = parts.reduce((n, p) => n + (p.mode === 'hold' ? p.seconds : 0), 0);
    const counts: Partial<Record<RuleId, number>> = {};
    for (const p of parts) {
      if (p.mode !== 'hold') continue;
      for (const [id, n] of Object.entries(p.counts) as [RuleId, number][]) {
        counts[id] = (counts[id] ?? 0) + n;
      }
    }
    const merged: SetEvent = { type: 'set', mode: 'hold', seconds, counts, text: '' };
    return {
      at,
      exercise,
      source: 'live',
      reps: 0,
      seconds,
      result: parts.length > 1 ? holdSummary(seconds, counts) : last.text,
      faults: faultsOfSet(merged),
      ...where,
    };
  }
  const reps = parts.flatMap((p) => (p.mode === 'reps' ? [p] : []));
  const repFaults = reps.flatMap((p) => p.faults);
  const judged = reps.every((p) => p.judged !== false);
  const unclear = reps.reduce((n, p) => n + (p.unclear ?? 0), 0);
  const count = repFaults.length;
  const durations = reps.flatMap((p) => p.repMs ?? []);
  const unclearRep = reps.flatMap((p) => p.repMs?.map((_, i) => p.repUnclear?.[i] === true) ?? []);
  const clearS = durations.length === count ? durations.filter((_, i) => !unclearRep[i]) : [];
  const barPaths = reps.map((p) => p.barPath).filter((bp): bp is SetBarPathSummary => bp != null);
  let mergedBarPath: SetBarPathSummary | undefined;
  if (barPaths.length === 1) {
    mergedBarPath = barPaths[0];
  } else if (barPaths.length > 1) {
    const firstBp = barPaths[0];
    const lastBp = barPaths[barPaths.length - 1];
    if (firstBp && lastBp) {
      let totalRepCount = 0;
      let driftWeighted = 0;
      let straightWeighted = 0;
      for (const bp of barPaths) {
        const w = Math.max(1, bp.repCount);
        totalRepCount += w;
        driftWeighted += bp.avgHorizontalDriftPct * w;
        straightWeighted += bp.avgStraightnessScore * w;
      }
      const tailRep = lastBp.lastRep ?? lastBp.firstRep;
      mergedBarPath = {
        anchor: firstBp.anchor,
        firstRep: firstBp.firstRep,
        ...(tailRep ? { lastRep: tailRep } : {}),
        avgHorizontalDriftPct: Math.round((driftWeighted / totalRepCount) * 10) / 10,
        avgStraightnessScore: Math.round(straightWeighted / totalRepCount),
        repCount: totalRepCount,
      };
    }
  }
  return {
    at,
    exercise,
    source: 'live',
    reps: count,
    result: parts.length > 1 ? summary(count, repFaults, judged, unclear) : last.text,
    faults: faultsOf(repFaults),
    repFaults,
    ...(clearS.length ? { repS: clearS.map((ms) => Math.round(ms / 100) / 10) } : {}),
    judged,
    unclear,
    ...(mergedBarPath ? { barPath: mergedBarPath } : {}),
    ...where,
  };
}

/** Recent checks for one exercise (newest first). */
export function recentChecksFor(exercise: string, limit = 3): FormCheckEntry[] {
  return readFormCheckHistory()
    .filter((e) => e.exercise === exercise)
    .slice(0, limit);
}

/**
 * Lines for the AI coach context: one per exercise per day within the window,
 * newest first. A single set keeps its own line ("09/12 סקוואט (מצלמה): 8
 * חזרות. בחזרות 5 ו־6: לא עמוק — ירידה לא מספיק עמוקה"); a filmed workout
 * folds its sets ("14/12 סקוואט (מצלמה): 4 סטים — 8·8·7·6 חזרות — ירידה…").
 */
export function formCheckContextLines(now: Date = new Date()): string[] {
  const cutoff = now.getTime() - COACH_WINDOW_DAYS * 24 * 60 * 60 * 1000;
  const groups = new Map<string, FormCheckEntry[]>();
  for (const e of readFormCheckHistory()) {
    const t = Date.parse(e.at);
    if (!Number.isFinite(t) || t < cutoff || e.warmup) continue;
    const d = new Date(t);
    const day = `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`;
    const key = `${day} ${e.exercise} (${e.source === 'video' ? 'סרטון' : 'מצלמה'})`;
    groups.set(key, [...(groups.get(key) ?? []), e]);
  }
  return [...groups.entries()].slice(0, COACH_MAX_CHECKS).map(([key, sets]) => {
    const names = faultsOf(sets.map((e) => e.faults))
      .map((id) => RULE[id].name)
      .join(', ');
    const tail = names ? ` — ${names}` : '';
    const first = sets[0];
    if (sets.length === 1 && first) return `${key}: ${first.result}${tail}`;
    const inOrder = [...sets].reverse();
    const hold = inOrder.every((e) => !e.reps && e.seconds);
    const amounts = inOrder.map((e) => (hold ? (e.seconds ?? 0) : e.reps)).join('·');
    return `${key}: ${sets.length} סטים — ${amounts} ${hold ? 'שניות' : 'חזרות'}${tail}`;
  });
}
