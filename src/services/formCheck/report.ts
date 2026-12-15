// ============================================================================
// formCheck/report — turn a checked set into words: the tempo read-out shown
// under the rep timeline, and the plain-text report handed to the AI coach.
// ----------------------------------------------------------------------------
// The report format follows IronM (github.com/thetahealth/ironm, Apache-2.0,
// formcheck.js — videoReport): every number is computed by the rules, and each
// fault says what was measured and from what threshold, so the coach explains
// a measurement instead of guessing from pixels. The tempo read-out is ours,
// inspired by KineticAI's per-rep timing (idea only, no code).
// ============================================================================

import { VIEW_HE } from './analyser';
import { KIND_SETUP } from './moves';
import { RULE, type RuleId, holdSummary, joinHe, summary } from './rules';
import type { RecordedRep, VideoResult } from './session';

export const REPORT_TAG = 'בדיקת תנועה במצלמה';

/** Minimum reps before a slowdown means anything. */
export const TEMPO_MIN_REPS = 4;
/** Last reps this much slower than the first ones ≈ close to failure. */
export const SLOWDOWN_NEAR_FAILURE = 0.3;
export const SLOWDOWN_STEADY = 0.1;
/** Concentric / tempo slowdown percentage thresholds for RIR estimation. */
export const VELOCITY_LOSS_MODERATE_PCT = 15;
export const VELOCITY_LOSS_NEAR_FAILURE_PCT = 30;

export type RirZone = 'reserve' | 'moderate' | 'near-failure';

export interface VelocityFatigueInput {
  readonly durationS: number;
  readonly eccentricMs?: number;
  readonly concentricMs?: number;
  readonly unclear?: boolean;
}

export interface VelocityFatigueEstimate {
  /** Slowdown / velocity loss percentage (>= 0) from the opening reps to the closing reps. */
  readonly velocityLossPct: number;
  readonly zone: RirZone;
  /** Concise Hebrew RIR estimate derived from velocity loss. */
  readonly rirEstimateHe: string;
  /** True when computed directly from per-rep concentric phase times. */
  readonly fromConcentric: boolean;
}

export interface TempoInsight {
  readonly fastest: RecordedRep;
  readonly slowest: RecordedRep;
  /** (avg of the last 2 − avg of the first 2) / avg of the first 2. */
  readonly slowdown: number;
  readonly note: string;
  /** Velocity-based fatigue slowdown percentage (>= 0) when >= TEMPO_MIN_REPS timed reps exist. */
  readonly velocityLossPct: number | null;
  /** Estimated reps in reserve in Hebrew, or null when fewer than TEMPO_MIN_REPS timed reps exist. */
  readonly rirEstimateHe: string | null;
  readonly rirZone: RirZone | null;
  /** True when velocity loss was measured from concentric split times rather than total rep duration. */
  readonly fromConcentric: boolean;
}

const avg = (xs: readonly number[]): number => xs.reduce((a, b) => a + b, 0) / (xs.length || 1);

/** (avg of the last 2 − avg of the first 2) / avg of the first 2, in rep order. */
export function slowdownOf(durations: readonly number[]): number {
  const first = avg(durations.slice(0, 2));
  const last = avg(durations.slice(-2));
  return first > 0 ? (last - first) / first : 0;
}

/** Map a velocity-loss slowdown percentage into a concise Hebrew RIR band. */
export function estimateRirFromSlowdown(velocityLossPct: number): {
  readonly zone: RirZone;
  readonly rirEstimateHe: string;
} {
  if (velocityLossPct >= VELOCITY_LOSS_NEAR_FAILURE_PCT) {
    return { zone: 'near-failure', rirEstimateHe: 'קרוב לכישלון (0–1 RIR)' };
  }
  if (velocityLossPct >= VELOCITY_LOSS_MODERATE_PCT) {
    return { zone: 'moderate', rirEstimateHe: '1–2 חזרות במאגר' };
  }
  return { zone: 'reserve', rirEstimateHe: '3+ חזרות במאגר' };
}

/**
 * Estimate concentric velocity loss % and RIR from a set's reps.
 * Prefers concentric-phase durations (`concentricMs`) when available across at
 * least `TEMPO_MIN_REPS` clear reps (isolating true lifting slowdown from
 * deliberate slow eccentrics), falling back to total rep durations otherwise.
 */
export function computeVelocityFatigue(
  reps: readonly VelocityFatigueInput[]
): VelocityFatigueEstimate | null {
  const clear = reps.filter((r) => !r.unclear && Number.isFinite(r.durationS) && r.durationS > 0);
  if (clear.length < TEMPO_MIN_REPS) return null;
  const concentric = clear
    .map((r) => r.concentricMs)
    .filter((ms): ms is number => typeof ms === 'number' && Number.isFinite(ms) && ms > 0);
  const fromConcentric = concentric.length >= TEMPO_MIN_REPS;
  const series = fromConcentric ? concentric : clear.map((r) => r.durationS);
  const velocityLossPct = Math.max(0, Math.round(slowdownOf(series) * 100));
  const { zone, rirEstimateHe } = estimateRirFromSlowdown(velocityLossPct);
  return { velocityLossPct, zone, rirEstimateHe, fromConcentric };
}

/**
 * How the set's speed changed. Reps grinding slower toward the end is the
 * classic sign of approaching failure (velocity loss); a steady tempo suggests
 * reps were left in the tank. A hint only — never a verdict.
 */
export function tempoInsight(reps: readonly RecordedRep[]): TempoInsight | null {
  const timed = reps.filter((r) => !r.unclear && r.durationS > 0);
  if (timed.length < 2) return null;
  const byTime = [...timed].sort((a, b) => a.durationS - b.durationS);
  const fastest = byTime[0];
  const slowest = byTime[byTime.length - 1];
  if (!fastest || !slowest) return null;
  const slowdown = slowdownOf(timed.map((r) => r.durationS));
  const fatigue = computeVelocityFatigue(timed);
  let note = `החזרה הארוכה: ${slowest.n} (${slowest.durationS.toFixed(1)} שנ׳)`;
  if (fatigue) {
    const pct = fatigue.velocityLossPct;
    if (fatigue.zone === 'near-failure') {
      note = `החזרות האחרונות איטיות ב־${pct}% מהראשונות — קרוב לכישלון (0–1 RIR).`;
    } else if (fatigue.zone === 'reserve') {
      note = 'קצב יציב עד הסוף — כנראה נשארו עוד חזרות במאגר (3+ RIR).';
    } else {
      note = `האטה של ${pct}% לקראת הסוף — בערך 1–2 חזרות במאגר.`;
    }
  }
  return {
    fastest,
    slowest,
    slowdown,
    note,
    velocityLossPct: fatigue?.velocityLossPct ?? null,
    rirEstimateHe: fatigue?.rirEstimateHe ?? null,
    rirZone: fatigue?.zone ?? null,
    fromConcentric: fatigue?.fromConcentric ?? false,
  };
}

/** The headline result line for a clip or a live set. */
export function resultLine(r: VideoResult): string {
  if (KIND_SETUP[r.kind].hold) {
    const seconds = r.sets.reduce((n, s) => n + (s.mode === 'hold' ? s.seconds : 0), 0);
    const counts: Partial<Record<RuleId, number>> = {};
    for (const c of r.cues) counts[c.id] = (counts[c.id] ?? 0) + 1;
    return holdSummary(seconds, counts);
  }
  return (
    summary(
      r.reps.length,
      r.reps.map((x) => x.faults),
      r.reps.every((x) => x.judged),
      r.reps.filter((x) => x.unclear && x.judged).length
    ) || 'לא נספרה אף חזרה שלמה'
  );
}

const sec = (x: number) => `שנייה ${Math.max(1, Math.round(x))}`;

/**
 * The text handed to the AI coach. Bracketed with a tag so the chat can show
 * it as a card and the coach knows the numbers came from the device.
 */
export function formCheckReport(
  r: VideoResult,
  exerciseName: string,
  maxChars = REPORT_MAX_CHARS
): string {
  const full = buildReport(r, exerciseName, true);
  if (full.length <= maxChars) return full;
  // Too long for the chat box: drop the "how it was measured" notes first,
  // then the per-rep lines from the end, keeping the head and the result.
  const lines = buildReport(r, exerciseName, false).split('\n');
  while (lines.join('\n').length > maxChars && lines.length > 4) lines.splice(lines.length - 2, 1);
  return lines.join('\n');
}

/** The AI coach's question box holds 1,200 characters. */
export const REPORT_MAX_CHARS = 1100;

function buildReport(r: VideoResult, exerciseName: string, withMeasures: boolean): string {
  const seenPct = Math.round((r.seen / (r.frames || 1)) * 100);
  const lines = [
    `〔${REPORT_TAG}〕`,
    `תרגיל: ${exerciseName}; צילום ${r.view ? VIEW_HE[r.view] : '—'}; ${Math.round(r.seconds)} שניות, הגוף נראה ב־${seenPct}% מהזמן`,
    `תוצאה: ${resultLine(r)}`,
  ];
  let ids: RuleId[] = [];
  if (KIND_SETUP[r.kind].hold) {
    for (const c of r.cues) lines.push(`${sec(c.at)}: ${RULE[c.id].name}`);
    ids = [...new Set(r.cues.map((c) => c.id))];
  } else {
    for (const x of r.reps) {
      if (x.faults.length) {
        lines.push(
          `חזרה ${x.n} (${sec(x.at)}): ${x.faults.map((id) => RULE[id].name).join(', ')} — ${x.detail}`
        );
      }
    }
    const good = r.reps.filter((x) => !x.faults.length && !x.unclear).map((x) => x.n);
    if (good.length && good.length < r.reps.length) lines.push(`חזרות בלי הערות: ${joinHe(good)}`);
    const tempo = tempoInsight(r.reps);
    if (tempo) {
      lines.push(
        `משך החזרות (שניות): ${r.reps.map((x) => x.durationS.toFixed(1)).join(', ')} — ${tempo.note}`
      );
    }
    ids = [...new Set(r.reps.flatMap((x) => x.faults))];
  }
  if (ids.length && withMeasures) {
    lines.push('איך כל הערה נמדדה:');
    for (const id of ids) {
      const x = RULE[id];
      lines.push(`- ${x.name}: ${x.measure}; נחשב כשהערך ${x.bad}. סיבה נפוצה: ${x.why}.`);
    }
    lines.push('הספים מבוססי ניסיון ולא מחקר — רמז לבדיקה, לא אבחנה.');
  }
  lines.push(`〔/${REPORT_TAG}〕`);
  return lines.join('\n');
}

const REPORT_RE = new RegExp(`〔${REPORT_TAG}〕\\n([\\s\\S]*?)\\n〔/${REPORT_TAG}〕`);

/** Pull a report back out of a chat message (to render it as a card). */
export function parseFormCheckReport(text: string): { body: string[]; rest: string } | null {
  const m = REPORT_RE.exec(text);
  if (!m?.[1]) return null;
  return { body: m[1].split('\n'), rest: text.replace(REPORT_RE, '').trim() };
}
