// Synthetic MediaPipe-style skeletons for the form-check tests: a side-on
// trainee on a 1000×1000 frame, posed by a few joint angles. Real recorded
// landmarks would be better; these keep the state machines honest without
// shipping video in the repo.
import type { Landmark } from '../geometry';
import type { Point3 } from '../jointCounter';

const DEG = Math.PI / 180;
const VIS = 0.95;

export interface SidePose {
  /** Shin forward tilt from vertical (deg). */
  shin: number;
  /** Thigh angle from vertical, rotating backwards (deg). 90 = horizontal. */
  thigh: number;
  /** Torso forward lean from vertical (deg). */
  torso: number;
  /** Heel lift (0–1 image units). */
  heelLift?: number;
}

const pt = (x: number, y: number, visibility = VIS): Landmark => ({ x, y, visibility });

/** A side-on (facing +x) standing/squatting body. */
export function sidePose({ shin, thigh, torso, heelLift = 0 }: SidePose): Landmark[] {
  const LS = 0.2;
  const LT = 0.2;
  const LB = 0.28;
  const ankle = { x: 0.5, y: 0.88 - heelLift };
  const knee = { x: ankle.x + LS * Math.sin(shin * DEG), y: ankle.y - LS * Math.cos(shin * DEG) };
  const hip = { x: knee.x - LT * Math.sin(thigh * DEG), y: knee.y - LT * Math.cos(thigh * DEG) };
  const sh = { x: hip.x + LB * Math.sin(torso * DEG), y: hip.y - LB * Math.cos(torso * DEG) };
  const lm: Landmark[] = Array.from({ length: 33 }, () => pt(0.5, 0.5));
  const side = (
    dx: number,
    ids: {
      ear: number;
      s: number;
      e: number;
      w: number;
      h: number;
      k: number;
      a: number;
      heel: number;
      toe: number;
    }
  ) => {
    lm[ids.s] = pt(sh.x + dx, sh.y);
    lm[ids.e] = pt(sh.x + dx + 0.05, sh.y + 0.12);
    lm[ids.w] = pt(sh.x + dx + 0.12, sh.y + 0.12);
    lm[ids.h] = pt(hip.x + dx, hip.y);
    lm[ids.k] = pt(knee.x + dx, knee.y);
    lm[ids.a] = pt(ankle.x + dx, ankle.y);
    lm[ids.heel] = pt(ankle.x + dx - 0.03, 0.9);
    lm[ids.toe] = pt(ankle.x + dx + 0.06, 0.905);
    lm[ids.ear] = pt(sh.x + dx - 0.01, sh.y - 0.09);
  };
  side(0, { ear: 7, s: 11, e: 13, w: 15, h: 23, k: 25, a: 27, heel: 29, toe: 31 });
  side(0.01, { ear: 8, s: 12, e: 14, w: 16, h: 24, k: 26, a: 28, heel: 30, toe: 32 });
  lm[0] = pt(sh.x + 0.04, sh.y - 0.09); // nose in front of the ear: facing +x
  lm[9] = pt(sh.x + 0.035, sh.y - 0.06);
  lm[10] = pt(sh.x + 0.035, sh.y - 0.06);
  // The heel point follows the ankle when lifted.
  if (heelLift) {
    lm[29] = pt(ankle.x - 0.03, 0.9 - heelLift);
    lm[30] = pt(ankle.x - 0.02, 0.9 - heelLift);
  }
  return lm;
}

export const STAND: SidePose = { shin: 0, thigh: 0, torso: 0 };

/** Frames for one squat rep from standing to `bottom` and back (30 fps). */
export function squatRep(bottom: SidePose, frames = 40): SidePose[] {
  const out: SidePose[] = [];
  for (let i = 0; i <= frames; i++) {
    const d = Math.sin((Math.PI * i) / frames); // 0 → 1 → 0
    out.push({
      shin: bottom.shin * d,
      thigh: bottom.thigh * d,
      torso: bottom.torso * d,
      heelLift: (bottom.heelLift ?? 0) * d,
    });
  }
  return out;
}

/** A side-on plank: shoulder, hip, ankle near-horizontal; `sag` drops the hip. */
export function plankPose(sag = 0): Landmark[] {
  const lm: Landmark[] = Array.from({ length: 33 }, () => pt(0.5, 0.5));
  const y = 0.7;
  const put = (
    dx: number,
    s: number,
    e: number,
    w: number,
    h: number,
    k: number,
    a: number,
    ear: number,
    heel: number,
    toe: number
  ) => {
    lm[s] = pt(0.25 + dx, y);
    lm[e] = pt(0.25 + dx, y + 0.12);
    lm[w] = pt(0.27 + dx, y + 0.2);
    lm[h] = pt(0.5 + dx, y + sag);
    lm[k] = pt(0.62 + dx, y + 0.02 + sag / 2);
    lm[a] = pt(0.75 + dx, y + 0.04);
    lm[ear] = pt(0.2 + dx, y - 0.04);
    lm[heel] = pt(0.77 + dx, y + 0.03);
    lm[toe] = pt(0.76 + dx, y + 0.07);
  };
  put(0, 11, 13, 15, 23, 25, 27, 7, 29, 31);
  put(0.005, 12, 14, 16, 24, 26, 28, 8, 30, 32);
  lm[0] = pt(0.17, y - 0.03);
  return lm;
}

export interface FrontPose {
  /** How far the hips have dropped (0 = standing, 1 = a full leg length). */
  drop: number;
  /** Distance between the knees (image units). */
  kneeW: number;
  /** Distance between the ankles (image units). */
  ankW: number;
}

/** A body facing the camera, feet `ankW` apart. */
export function frontPose({ drop, kneeW, ankW }: FrontPose): Landmark[] {
  const lm: Landmark[] = Array.from({ length: 33 }, () => pt(0.5, 0.5));
  const ankleY = 0.88;
  const hipY = 0.48 + drop * 0.4;
  const kneeY = (hipY + ankleY) / 2;
  const shY = hipY - 0.28;
  const put = (sign: number, ids: number[]) => {
    const [ear, s, e, w, h, k, a, heel, toe] = ids as [
      number,
      number,
      number,
      number,
      number,
      number,
      number,
      number,
      number,
    ];
    lm[ear] = pt(0.5 + sign * 0.04, shY - 0.09);
    lm[s] = pt(0.5 + sign * 0.1, shY);
    lm[e] = pt(0.5 + sign * 0.1, shY + 0.12);
    lm[w] = pt(0.5 + sign * 0.1, shY + 0.2);
    lm[h] = pt(0.5 + sign * 0.05, hipY);
    lm[k] = pt(0.5 + (sign * kneeW) / 2, kneeY);
    lm[a] = pt(0.5 + (sign * ankW) / 2, ankleY);
    lm[heel] = pt(0.5 + (sign * ankW) / 2, ankleY + 0.02);
    lm[toe] = pt(0.5 + (sign * (ankW + 0.04)) / 2, ankleY + 0.03);
  };
  put(-1, [7, 11, 13, 15, 23, 25, 27, 29, 31]);
  put(1, [8, 12, 14, 16, 24, 26, 28, 30, 32]);
  lm[0] = pt(0.5, shY - 0.08);
  return lm;
}

/** Frames for one front-view squat: knees from the standing line to `bottomKneeW`. */
export function frontSquatRep(bottomKneeW: number, ankW = 0.3, frames = 40): FrontPose[] {
  const standKneeW = (0.1 + ankW) / 2; // on the straight hip–ankle line
  return Array.from({ length: frames + 1 }, (_, i) => {
    const d = Math.sin((Math.PI * i) / frames);
    return { drop: 0.6 * d, kneeW: standKneeW + (bottomKneeW - standKneeW) * d, ankW };
  });
}

/** A 3D skeleton whose left elbow is bent to `deg`, in an arbitrary 3D direction. */
export function worldWithElbow(deg: number, tilt = 0): Point3[] {
  const w: Point3[] = Array.from({ length: 33 }, () => ({ x: 0, y: 0, z: 0 }));
  const shoulder = { x: 0.2, y: -0.4, z: 0 };
  const elbow = { x: 0.2, y: -0.1, z: 0 };
  // Upper arm points down (+y); the forearm leaves the elbow at `deg` from it,
  // swung out of the image plane by `tilt` (a camera at an angle).
  const a = Math.PI - deg * DEG;
  const wrist = {
    x: elbow.x + 0.25 * Math.sin(a) * Math.cos(tilt * DEG),
    y: elbow.y + 0.25 * Math.cos(a),
    z: elbow.z + 0.25 * Math.sin(a) * Math.sin(tilt * DEG),
  };
  w[11] = shoulder;
  w[13] = elbow;
  w[15] = wrist;
  w[12] = { x: -0.2, y: -0.4, z: 0 };
  w[14] = { x: -0.2, y: -0.1, z: 0 };
  w[16] = { x: -0.2, y: 0.2, z: 0 };
  return w;
}

/** `reps` presses: straight (160°) → bent (`bottom`) → straight, 45 frames each. */
export const presses = (reps: number, bottom = 80): number[] =>
  Array.from({ length: reps }, () =>
    Array.from({ length: 45 }, (_, i) => 160 - (160 - bottom) * Math.sin((Math.PI * i) / 45))
  ).flat();

/** A lifter on a bench filmed close: arms in frame, hips and legs off the edge. */
export function armsOnly(): Landmark[] {
  const lm: Landmark[] = Array.from({ length: 33 }, () => pt(1.05, 0.6, 0.9));
  const arm = (s: number, e: number, w: number, dx: number) => {
    lm[s] = pt(0.6 + dx, 0.55);
    lm[e] = pt(0.62 + dx, 0.7);
    lm[w] = pt(0.6 + dx, 0.4);
  };
  arm(11, 13, 15, 0);
  arm(12, 14, 16, 0.01);
  for (const i of [0, 7, 8]) lm[i] = pt(0.4, 0.55);
  return lm;
}
