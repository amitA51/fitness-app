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
import { createMedian3 } from './repSignal';
import type { MoveKind } from './rules';

/** A MediaPipe world landmark: metres, origin between the hips. */
export interface Point3 {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

type JointName = 'elbow' | 'knee' | 'hip' | 'shoulder' | 'ankle' | 'chest';

export interface CountJoint {
  readonly joint: JointName;
  /** The angle at rest is large ('high', e.g. a straight arm) or small ('low'). */
  readonly rest: 'high' | 'low';
}

/** [a, b, c] landmark indexes of the angle at b, left side then right side. */
const TRIPLES: Record<
  JointName,
  readonly [readonly [number, number, number], readonly [number, number, number]]
> = {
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
  ankle: [
    [25, 27, 31],
    [26, 28, 32],
  ],
  chest: [
    [12, 11, 13],
    [11, 12, 14],
  ],
};

const elbowHigh: CountJoint = { joint: 'elbow', rest: 'high' };
const elbowLow: CountJoint = { joint: 'elbow', rest: 'low' };
const kneeHigh: CountJoint = { joint: 'knee', rest: 'high' };
const kneeLow: CountJoint = { joint: 'knee', rest: 'low' };
const hipHigh: CountJoint = { joint: 'hip', rest: 'high' };
const shoulderLow: CountJoint = { joint: 'shoulder', rest: 'low' };

/** Primary 3D joint for every one of the 43 movement families. */
export const COUNT_JOINT: Readonly<Record<MoveKind, CountJoint>> = {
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
  press: elbowLow,
  kickback: elbowLow,
  rdl: hipHigh,
  deadlift: hipHigh,
  goodmorning: hipHigh,
  slrdl: hipHigh,
  kb: hipHigh,
  legraise: hipHigh,
  hangraise: hipHigh,
  bridge: { joint: 'hip', rest: 'low' },
  raise: shoulderLow,
  shrugs: shoulderLow,
  fly: shoulderLow,
  jacks: shoulderLow,
  calf: { joint: 'ankle', rest: 'low' },
  plank: hipHigh,
  sideplank: hipHigh,
  pulldown: elbowHigh,
  cablerow: elbowHigh,
  pushdown: elbowLow,
  facepull: elbowHigh,
  chestfly: { joint: 'chest', rest: 'high' },
  legpress: kneeHigh,
  legext: kneeLow,
  legcurl: kneeHigh,
  crunch: hipHigh,
  wallsit: kneeHigh,
  hollowhold: hipHigh,
};

/** Degrees away from rest that start a rep. */
const ENTER = 30;
/** A rep travels at least this far; less is fidgeting. */
const MIN_AMP = 40;
/** Back this share of the way to rest ends the rep… */
const RETURN = 0.6;
/** …or this many degrees back from the far end, whichever comes first. */
const BACK_ABS = 35;
const MIN_REP_MS = 450;
/** Minimum cooldown after a rep completes before another rep can start. */
const REFRACTORY_MS = 250;
/** Consecutive filtered frames past enter / return required to transition state. */
const CONFIRM_FRAMES = 2;
/** Image-landmark visibility the joint's three points need. */
const MIN_VIS = 0.5;
/** Switch to the other side only when it is clearly better seen. */
const SIDE_MARGIN = 0.15;

function isFinitePoint3(p: Point3 | undefined): p is Point3 {
  return p != null && Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.z);
}

function angle3(a: Point3, b: Point3, c: Point3): number | null {
  if (!isFinitePoint3(a) || !isFinitePoint3(b) || !isFinitePoint3(c)) return null;
  const ux = a.x - b.x;
  const uy = a.y - b.y;
  const uz = a.z - b.z;
  const vx = c.x - b.x;
  const vy = c.y - b.y;
  const vz = c.z - b.z;
  const n = Math.hypot(ux, uy, uz) * Math.hypot(vx, vy, vz);
  if (!(n > 1e-9)) return null;
  const cos = Math.max(-1, Math.min(1, (ux * vx + uy * vy + uz * vz) / n));
  return (Math.acos(cos) * 180) / Math.PI;
}

function tripleAngle3(
  world: readonly Point3[],
  ids: readonly [number, number, number]
): number | null {
  const a = world[ids[0]];
  const b = world[ids[1]];
  const c = world[ids[2]];
  return a && b && c ? angle3(a, b, c) : null;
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
  /** The One-Euro smoothed 3D world landmarks from the last push, or null. */
  readonly smoothWorld: readonly Point3[] | null;
  reset(): void;
}

export function createJointCounter(spec: CountJoint): JointCounter {
  const sign = spec.rest === 'high' ? 1 : -1; // flip so rest is always "high"
  const [left, right] = TRIPLES[spec.joint];
  const worldSmoother = createWorldSmoother();
  const med3 = createMedian3();
  let side: 0 | 1 | null = null;
  let inRep = false;
  let enterStreak = 0;
  let exitStreak = 0;
  let lastRepAt = Number.NEGATIVE_INFINITY;
  let peak: number | null = null;
  let far = 0;
  let farAt = 0;
  let startedAt = 0;
  let seen = false;
  let value: number | null = null;
  let lastSmoothWorld: readonly Point3[] | null = null;

  const visAt = (image: readonly Landmark[], idx: number): number => {
    const v = image[idx]?.visibility;
    return typeof v === 'number' && Number.isFinite(v) ? v : 0;
  };

  const minVis = (image: readonly Landmark[], ids: readonly [number, number, number]): number => {
    if (image.length === 0) return 1;
    const v0 = visAt(image, ids[0]);
    const v1 = visAt(image, ids[1]);
    const v2 = visAt(image, ids[2]);
    return v0 < v1 ? (v0 < v2 ? v0 : v2) : v1 < v2 ? v1 : v2;
  };

  const weightedVis = (
    image: readonly Landmark[],
    ids: readonly [number, number, number]
  ): number => {
    if (image.length === 0) return 1;
    const v0 = visAt(image, ids[0]);
    const v1 = visAt(image, ids[1]);
    const v2 = visAt(image, ids[2]);
    const lo = v0 < v1 ? (v0 < v2 ? v0 : v2) : v1 < v2 ? v1 : v2;
    return lo * 0.7 + ((v0 + v1 + v2) / 3) * 0.3;
  };

  /**
   * The 3D angle on the better-seen valid side, or null when neither side has
   * finite non-zero 3D vectors and adequate 2D landmark visibility.
   */
  function read(
    image: readonly Landmark[],
    world: readonly Point3[] | null,
    t: number
  ): number | null {
    if (!world || world.length < 33) {
      lastSmoothWorld = null;
      return null;
    }
    const smoothWorld = worldSmoother.smooth(world, t, image);
    lastSmoothWorld = smoothWorld;

    const lAngle = tripleAngle3(smoothWorld, left);
    const rAngle = tripleAngle3(smoothWorld, right);
    const lVis = minVis(image, left);
    const rVis = minVis(image, right);
    const lValid = lAngle !== null && lVis >= MIN_VIS;
    const rValid = rAngle !== null && rVis >= MIN_VIS;

    if (!lValid && !rValid) return null;
    if (inRep && side != null) {
      // Freeze the active side mid-rep so plate/arm occlusion never causes a side-switch spike.
      if (side === 0) return lValid ? lAngle : null;
      return rValid ? rAngle : null;
    }
    if (lValid && !rValid) {
      side = 0;
      return lAngle;
    }
    if (!lValid && rValid) {
      side = 1;
      return rAngle;
    }

    const lScore = weightedVis(image, left);
    const rScore = weightedVis(image, right);
    const best: 0 | 1 = lScore >= rScore ? 0 : 1;
    const bestScore = best === 0 ? lScore : rScore;
    const curScore = side === 0 ? lScore : rScore;
    if (side == null || bestScore > curScore + SIDE_MARGIN) side = best;
    return side === 0 ? lAngle : rAngle;
  }

  return {
    push(image, world, t) {
      const v = read(image, world, t);
      seen = v != null;
      value = v;
      if (v == null) {
        enterStreak = 0;
        exitStreak = 0;
        return null;
      }
      // Median of the last three frames: one wild frame can't start or end a rep.
      const med = med3.push(v);
      const x = sign * med;
      if (!inRep) {
        peak = peak == null ? x : Math.max(peak, x);
        if (t - lastRepAt < REFRACTORY_MS) {
          enterStreak = 0;
          return null;
        }
        if (x < peak - ENTER) {
          enterStreak += 1;
          if (enterStreak >= CONFIRM_FRAMES) {
            inRep = true;
            enterStreak = 0;
            exitStreak = 0;
            far = x;
            farAt = t;
            startedAt = t;
          }
        } else {
          enterStreak = 0;
        }
        return null;
      }
      if (x < far) {
        far = x;
        farAt = t;
      }
      const top = peak ?? x;
      if (x <= far + Math.min(RETURN * (top - far), BACK_ABS)) {
        exitStreak = 0;
        return null;
      }
      exitStreak += 1;
      if (exitStreak < CONFIRM_FRAMES) return null;
      inRep = false;
      enterStreak = 0;
      exitStreak = 0;
      peak = x;
      const durationMs = t - startedAt;
      if (top - far < MIN_AMP || durationMs < MIN_REP_MS) return null;
      lastRepAt = t;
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
    get smoothWorld() {
      return lastSmoothWorld;
    },
    reset() {
      worldSmoother.reset();
      med3.reset();
      side = null;
      inRep = false;
      enterStreak = 0;
      exitStreak = 0;
      lastRepAt = Number.NEGATIVE_INFINITY;
      peak = null;
      far = 0;
      farAt = 0;
      startedAt = 0;
      seen = false;
      value = null;
      lastSmoothWorld = null;
    },
  };
}
