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
import { RULE, type RuleId } from './rules';

export const FORM_CHECK_HISTORY_KEY = 'form_check_history_v1';
/** Keep at most this many entries on the device. */
const MAX_ENTRIES = 60;
/** The coach sees checks from this many days back… */
export const COACH_WINDOW_DAYS = 30;
/** …and at most this many of them. */
export const COACH_MAX_CHECKS = 3;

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
  const parsed = safeJsonParseOr<unknown>(localStorage.getItem(FORM_CHECK_HISTORY_KEY), []);
  if (!Array.isArray(parsed)) return [];
  return parsed
    .filter(isEntry)
    .map((e) => ({ ...e, faults: e.faults.filter((id): id is RuleId => id in RULE) }));
}

export function saveFormCheck(entry: FormCheckEntry): void {
  if (typeof localStorage === 'undefined') return;
  if (!entry.reps && !entry.seconds) return; // nothing measured — nothing to remember
  try {
    const next = [entry, ...readFormCheckHistory()].slice(0, MAX_ENTRIES);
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

/** Recent checks for one exercise (newest first). */
export function recentChecksFor(exercise: string, limit = 3): FormCheckEntry[] {
  return readFormCheckHistory()
    .filter((e) => e.exercise === exercise)
    .slice(0, limit);
}

/**
 * Lines for the AI coach context: the latest checks within the window, e.g.
 * "09/12 סקוואט אחורי (מצלמה): 8 חזרות. בחזרות 5 ו־6: לא עמוק — ירידה לא מספיק עמוקה".
 */
export function formCheckContextLines(now: Date = new Date()): string[] {
  const cutoff = now.getTime() - COACH_WINDOW_DAYS * 24 * 60 * 60 * 1000;
  return readFormCheckHistory()
    .filter((e) => {
      const t = Date.parse(e.at);
      return Number.isFinite(t) && t >= cutoff;
    })
    .slice(0, COACH_MAX_CHECKS)
    .map((e) => {
      const d = new Date(e.at);
      const day = `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`;
      const how = e.source === 'video' ? 'סרטון' : 'מצלמה';
      const names = e.faults.map((id) => RULE[id].name).join(', ');
      return `${day} ${e.exercise} (${how}): ${e.result}${names ? ` — ${names}` : ''}`;
    });
}
