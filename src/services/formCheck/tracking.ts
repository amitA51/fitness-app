// ============================================================================
// formCheck/tracking — small stateful helpers that keep the analyser steady
// on real camera input: which body side to read, which way the trainee
// faces, which body parts are missing, and which reps at the edges of a set
// were not real reps.
// ============================================================================

import type { JointKey, Landmark } from './geometry';
import { SIDE_INDEX } from './geometry';

export type Side = 'l' | 'r';

/**
 * Side view: read the side nearer the camera. Deciding that afresh on every
 * frame made the measured joint jump between the near and the hidden side
 * whenever their confidence was close — a jump in the elbow angle is a
 * phantom rep. The side is kept until the other one is clearly better for a
 * while.
 */
export function createSideLock(margin = 0.6, holdMs = 400) {
  let side: Side | null = null;
  let betterSince: number | null = null;
  return {
    pick(lm: readonly Landmark[], need: readonly JointKey[], t: number): Side {
      const score = (s: Side) =>
        need.reduce((n, k) => n + (lm[SIDE_INDEX[s][k]]?.visibility ?? 0), 0);
      const l = score('l');
      const r = score('r');
      if (side == null) {
        side = l >= r ? 'l' : 'r';
        return side;
      }
      const other: Side = side === 'l' ? 'r' : 'l';
      const lead = (other === 'l' ? l - r : r - l) / Math.max(1, need.length);
      if (lead > margin / need.length || lead > 0.25) {
        betterSince ??= t;
        if (t - betterSince >= holdMs) {
          side = other;
          betterSince = null;
        }
      } else betterSince = null;
      return side;
    },
    reset() {
      side = null;
      betterSince = null;
    },
  };
}

export type ViewVote = 'side' | 'front' | 'slant';

/**
 * Side, front or slanted, from shoulder width against torso length (works
 * lying down too). A single frame near a boundary flickers between two
 * answers, so the analyser asks for the view most frames agreed on lately.
 */
export function createViewVote(windowMs = 1000) {
  const recent: { t: number; v: ViewVote }[] = [];
  return {
    push(v: ViewVote, t: number): void {
      recent.push({ t, v });
      while (recent.length && t - (recent[0]?.t ?? t) > windowMs) recent.shift();
    },
    /** The share of recent frames that voted `v` (0–1). */
    share(v: ViewVote): number {
      const len = recent.length;
      if (!len) return 0;
      let count = 0;
      for (let i = 0; i < len; i++) {
        if (recent[i]?.v === v) count += 1;
      }
      return count / len;
    },
    /** The most common recent vote. */
    get top(): ViewVote | null {
      let side = 0;
      let front = 0;
      let slant = 0;
      for (let i = 0; i < recent.length; i++) {
        const v = recent[i]?.v;
        if (v === 'side') side += 1;
        else if (v === 'front') front += 1;
        else if (v === 'slant') slant += 1;
      }
      if (side === 0 && front === 0 && slant === 0) return null;
      if (side >= front && side >= slant) return 'side';
      if (front >= slant) return 'front';
      return 'slant';
    },
    reset() {
      recent.length = 0;
    },
  };
}

export function classifyView(shoulderWidth: number, torso: number): ViewVote {
  const r = shoulderWidth / (torso || 1);
  return r > 0.45 ? 'front' : r < 0.28 ? 'side' : 'slant';
}

const PART: Readonly<Record<JointKey, string>> = {
  ear: 'הראש',
  s: 'הכתפיים',
  e: 'המרפקים',
  w: 'כפות הידיים',
  h: 'האגן',
  k: 'הברכיים',
  a: 'הקרסוליים',
  heel: 'כפות הרגליים',
  toe: 'כפות הרגליים',
};

/**
 * "לא רואה את הברכיים והקרסוליים" — which of the needed joints the camera
 * can't see on either side, and whether they fell off the frame edge (step
 * back) or are just hidden (turn a little / clear the view).
 */
export function missingHint(
  lm: readonly Landmark[],
  need: readonly JointKey[],
  isSeen: (p: Landmark | undefined) => boolean
): string | null {
  const missing: JointKey[] = need.filter(
    (k) => !isSeen(lm[SIDE_INDEX.l[k]]) && !isSeen(lm[SIDE_INDEX.r[k]])
  );
  if (!missing.length) return null;
  const parts = [...new Set(missing.map((k) => PART[k]))];
  const names =
    parts.length === 1
      ? (parts[0] ?? '')
      : `${parts.slice(0, -1).join(', ')} ו${parts[parts.length - 1]}`;
  const edge = missing.some((k) =>
    [SIDE_INDEX.l[k], SIDE_INDEX.r[k]].some((i) => {
      const p = lm[i];
      return !!p && (p.y >= 0.98 || p.y <= 0.02 || p.x <= 0.02 || p.x >= 0.98);
    })
  );
  return edge
    ? `לא רואה את ${names} — להתרחק קצת מהטלפון`
    : `לא רואה טוב את ${names} — אולי משהו מסתיר, או שחשוך מדי`;
}

// ---- Trimming the edges of a set -------------------------------------------
// From IronM (github.com/thetahealth/ironm, Apache-2.0, formcheck.js §380):
// picking the dumbbells up before a set and putting them down after it look
// like a rep. When the set ends, drop a first rep that stands far apart from
// the rest, and a last rep that is far apart or much shallower than usual.

const TRIM_FAR = 20;
const TRIM_GAP = 2;
const TRIM_GAP_MIN_MS = 3000;

const median = (xs: readonly number[]): number => {
  const s = [...xs].sort((a, b) => a - b);
  return s[(s.length - 1) >> 1] ?? 0;
};

export interface RepLogEntry {
  /** ms when the rep started. */
  readonly start: number;
  /** ms when the rep finished. */
  readonly t: number;
  /** The extreme the metric reached in the rep. */
  readonly far: number;
}

/** 0-based indexes of reps to drop. Sets of 3 reps or fewer are left alone. */
export function trimEdges(log: readonly RepLogEntry[], lowRest = false): number[] {
  const keep = log.map((_, i) => i);
  const dropped: number[] = [];
  const at = (i: number): RepLogEntry => log[i] as RepLogEntry;
  while (keep.length > 3) {
    const far = median(keep.map((i) => at(i).far));
    const shallow = (i: number) => (lowRest ? -1 : 1) * (at(i).far - far) > TRIM_FAR;
    // Idle time between reps (this one's start − the previous one's end): a
    // slow grinding last rep is long, but it starts right after the one before.
    const gaps = keep.slice(1).map((i, j) => at(i).start - at(keep[j] as number).t);
    const lone = (gap: number | undefined, rest: number[]) =>
      gap != null && gap > TRIM_GAP_MIN_MS && gap > TRIM_GAP * median(rest);
    const last = keep[keep.length - 1] as number;
    if (lone(gaps[0], gaps.slice(1, 4))) dropped.push(keep.shift() as number);
    else if (shallow(last) || lone(gaps[gaps.length - 1], gaps.slice(-4, -1)))
      dropped.push(keep.pop() as number);
    else break;
  }
  return dropped.sort((a, b) => a - b);
}
