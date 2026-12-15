// ============================================================================
// formCheck/jointCounter — counts reps from ONE joint, from any camera angle.
// ----------------------------------------------------------------------------
// The per-exercise rules (kinds.ts) read 2D angles, so they need the right
// view (side or front) and every joint they judge. In a real gym the phone is
// often at an angle, or sees only the arms on a bench. MediaPipe also returns
// "world" landmarks — a 3D skeleton in metres — whose joint angles barely
// change with the camera angle (front-view squat: knee 77° in 3D, 145° in 2D).
//
// So when the rules can't see enough, this counts by the exercise's main
// joint in 3D, relative to the trainee's own start position: a rep is leaving
// rest by ENTER degrees, travelling at least MIN_AMP, and coming most of the
// way back. No technique is judged here — only counting.
//
// Tuned on 13 public clips (12 exact, the 13th 4 of 5 with a plate hiding the
// hand) and on bench/chest-press clips cropped to the upper body only.
// ============================================================================

import type { Landmark } from './geometry';
import { createWorldSmoother } from './oneEuroFilter';
import type { MoveKind } from './rules';

/** A MediaPipe world landmark: metres, origin between the hips. */
export interface Point3 {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

type JointName = 'elbow' | 'knee' | 'hip' | 'shoulder';

export interface CountJoint {
  readonly joint: JointName;
  /** The angle at rest is large ('high', e.g. a straight arm) or small ('low'). */
  readonly rest: 'high' | 'low';
}

/** [a, b, c] landmark indexes of the angle at b, left side then right side. */
const TRIPLES: Record<JointName, readonly [readonly number[], readonly number[]]> = {
  elbow: [
    [11, 13, 15],
    [12, 14, 16],
  ],
  knee: [
    [23, 25, 27],
    [24, 26, 28],
  ],
  hip: [
    [11, 23, 25],
    [12, 24, 26],
  ],
  shoulder: [
    [23, 11, 13],
    [24, 12, 14],
  ],
};

const elbowHigh: CountJoint = { joint: 'elbow', rest: 'high' };
const kneeHigh: CountJoint = { joint: 'knee', rest: 'high' };
const hipHigh: CountJoint = { joint: 'hip', rest: 'high' };

/** The joint each family moves the most. Holds, shrugs, calves and flyes have none. */
export const COUNT_JOINT: Partial<Record<MoveKind, CountJoint>> = {
  squat: kneeHigh,
  jumpsquat: kneeHigh,
  split: kneeHigh,
  lateral: kneeHigh,
  pushup: elbowHigh,
  kneepush: elbowHigh,
  bench: elbowHigh,
  dip: elbowHigh,
  skull: elbowHigh,
  overhead: elbowHigh,
  curl: elbowHigh,
  row: elbowHigh,
  bentrow: elbowHigh,
  pullup: elbowHigh,
  upright: elbowHigh,
  press: { joint: 'elbow', rest: 'low' },
  kickback: { joint: 'elbow', rest: 'low' },
  rdl: hipHigh,
  deadlift: hipHigh,
  goodmorning: hipHigh,
  slrdl: hipHigh,
  kb: hipHigh,
  legraise: hipHigh,
  hangraise: hipHigh,
  bridge: { joint: 'hip', rest: 'low' },
  raise: { joint: 'shoulder', rest: 'low' },
  jacks: { joint: 'shoulder', rest: 'low' },
};

/** Degrees away from rest that start a rep. */
const ENTER = 30;
/** A rep travels at least this far; less is fidgeting. */
const MIN_AMP = 40;
/** Back this share of the way to rest ends the rep… */
const RETURN = 0.6;
/** …or this many degrees back from the far end, whichever comes first. */
const BACK_ABS = 35;
const MIN_REP_MS = 400;
/** Image-landmark visibility the joint's three points need. */
const MIN_VIS = 0.5;
/** Switch to the other side only when it is clearly better seen. */
const SIDE_MARGIN = 0.15;

function angle3(a: Point3, b: Point3, c: Point3): number | null {
  const ux = a.x - b.x;
  const uy = a.y - b.y;
  const uz = a.z - b.z;
  const vx = c.x - b.x;
  const vy = c.y - b.y;
  const vz = c.z - b.z;
  const n = Math.hypot(ux, uy, uz) * Math.hypot(vx, vy, vz);
  if (!n) return null;
  const cos = Math.max(-1, Math.min(1, (ux * vx + uy * vy + uz * vz) / n));
  return (Math.acos(cos) * 180) / Math.PI;
}

export interface CountedRep {
  readonly startedAt: number;
  readonly durationMs: number;
  /** ms from rep start to peak excursion / turnaround. */
  readonly eccentricMs?: number;
  /** ms from turnaround back to rest. */
  readonly concentricMs?: number;
}

export interface JointCounter {
  /** Feed one frame; returns the rep that just ended, if any. */
  push(image: readonly Landmark[], world: readonly Point3[] | null, t: number): CountedRep | null;
  /** The joint's three points are clearly seen on the last frame. */
  readonly seen: boolean;
  /** Between reps (not in the middle of one). */
  readonly resting: boolean;
  /** The 3D angle on the last frame (for the movement timeline). */
  readonly value: number | null;
  reset(): void;
}

export function createJointCounter(spec: CountJoint): JointCounter {
  const sign = spec.rest === 'high' ? 1 : -1; // flip so rest is always "high"
  const [left, right] = TRIPLES[spec.joint];
  const worldSmoother = createWorldSmoother();
  let side: 0 | 1 | null = null;
  // Last 3 values for zero-allocation 3-frame median (exact match with sorted[len >> 1]).
  let r0 = 0;
  let r1 = 0;
  let r2 = 0;
  let rCount = 0;
  let inRep = false;
  let peak: number | null = null;
  let far = 0;
  let farAt = 0;
  let startedAt = 0;
  let seen = false;
  let value: number | null = null;

  const minVis = (image: readonly Landmark[], ids: readonly number[]): number => {
    const v0 = image[ids[0] ?? -1]?.visibility ?? 0;
    const v1 = image[ids[1] ?? -1]?.visibility ?? 0;
    const v2 = image[ids[2] ?? -1]?.visibility ?? 0;
    return v0 < v1 ? (v0 < v2 ? v0 : v2) : v1 < v2 ? v1 : v2;
  };

  /** The 3D angle on the better-seen side, or null when neither is clear. */
  function read(
    image: readonly Landmark[],
    world: readonly Point3[] | null,
    t: number
  ): number | null {
    if (!world || world.length < 33) return null;
    const smoothWorld = worldSmoother.smooth(world, t, image);
    const lVis = minVis(image, left);
    const rVis = minVis(image, right);
    const best: 0 | 1 = lVis >= rVis ? 0 : 1;
    const bestVis = best === 0 ? lVis : rVis;
    const sideVis = side === 0 ? lVis : rVis;
    if (side == null || bestVis > sideVis + SIDE_MARGIN) side = best;
    if ((side === 0 ? lVis : rVis) < MIN_VIS) return null;
    const triple = side === 0 ? left : right;
    const a = smoothWorld[triple[0] ?? -1];
    const b = smoothWorld[triple[1] ?? -1];
    const c = smoothWorld[triple[2] ?? -1];
    return a && b && c ? angle3(a, b, c) : null;
  }

  return {
    push(image, world, t) {
      const v = read(image, world, t);
      seen = v != null;
      value = v;
      if (v == null) return null;
      // Median of the last three frames: one wild frame can't start or end a rep.
      let med: number;
      if (rCount === 0) {
        r0 = v;
        rCount = 1;
        med = v;
      } else if (rCount === 1) {
        r1 = v;
        rCount = 2;
        med = r0 > r1 ? r0 : r1;
      } else {
        if (rCount === 2) {
          r2 = v;
          rCount = 3;
        } else {
          r0 = r1;
          r1 = r2;
          r2 = v;
        }
        med = r0 > r1 ? (r1 > r2 ? r1 : r0 < r2 ? r0 : r2) : r0 > r2 ? r0 : r1 < r2 ? r1 : r2;
      }
      const x = sign * med;
      if (!inRep) {
        peak = peak == null ? x : Math.max(peak, x);
        if (x < peak - ENTER) {
          inRep = true;
          far = x;
          farAt = t;
          startedAt = t;
        }
        return null;
      }
      if (x < far) {
        far = x;
        farAt = t;
      }
      const top = peak ?? x;
      if (x <= far + Math.min(RETURN * (top - far), BACK_ABS)) return null;
      inRep = false;
      peak = x;
      const durationMs = t - startedAt;
      if (top - far < MIN_AMP || durationMs < MIN_REP_MS) return null;
      const eccentricMs = Math.max(0, Math.min(durationMs, Math.round(farAt - startedAt)));
      const concentricMs = Math.max(0, Math.round(durationMs - eccentricMs));
      return { startedAt, durationMs, eccentricMs, concentricMs };
    },
    get seen() {
      return seen;
    },
    get resting() {
      return !inRep;
    },
    get value() {
      return value;
    },
    reset() {
      worldSmoother.reset();
      side = null;
      rCount = 0;
      inRep = false;
      peak = null;
      far = 0;
      farAt = 0;
      startedAt = 0;
      seen = false;
      value = null;
    },
  };
}
