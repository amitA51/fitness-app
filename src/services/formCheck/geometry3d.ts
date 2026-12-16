// ============================================================================
// formCheck/geometry3d — 3D oblique-angle biomechanics on MediaPipe world
// landmarks (metres, origin at hip midpoint, +x right, +y down, +z away).
// ----------------------------------------------------------------------------
// 2D image-space angles foreshorten badly when a trainee places the phone at a
// 30°–55° diagonal corner in a tight gym. These pure, zero-allocation helpers
// compute true Y-rotation-invariant 3D joint angles, trunk lean, squat depth,
// and plank alignment directly from MediaPipe `worldLandmarks`.
// ============================================================================

import { type Landmark, P } from './geometry';

/** A MediaPipe world landmark in 3D metres, centered at the hip midpoint (+y down). */
export interface Point3 {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

export interface ObliqueViewInfo {
  /** True when estimated body yaw lies in the diagonal oblique band (25°–65°). */
  readonly isOblique: boolean;
  /** Estimated body yaw relative to camera in degrees (0° = pure front, 90° = pure side). */
  readonly yawDeg: number;
  /** Body side closer to the camera (smaller z in MediaPipe world coordinates). */
  readonly preferredSide: 'L' | 'R';
}

export interface BodyLineDeviation3d {
  /** Degrees the hip sags below the 3D shoulder–ankle line (0 when straight or piking). */
  readonly sagDeg: number;
  /** Degrees the hip pikes above the 3D shoulder–ankle line (0 when straight or sagging). */
  readonly pikeDeg: number;
}

const DEG = 180 / Math.PI;
const EPS = 1e-9;

/** Default minimum 2D visibility for picking a side in `bestSideAngle3d`. */
export const DEFAULT_3D_MIN_VIS = 0.4;
/** When both sides exceed this 2D visibility, average both 3D joint angles for lower variance. */
export const BOTH_SIDES_AVG_VIS = 0.65;
/** Yaw window (degrees) classified as oblique diagonal placement. */
export const OBLIQUE_MIN_YAW_DEG = 25;
export const OBLIQUE_MAX_YAW_DEG = 65;

const DEFAULT_OBLIQUE_VIEW: ObliqueViewInfo = Object.freeze({
  isOblique: false,
  yawDeg: 0,
  preferredSide: 'L',
});

const STRAIGHT_LINE: BodyLineDeviation3d = Object.freeze({
  sagDeg: 0,
  pikeDeg: 0,
});

function isFinitePoint3(p: Point3 | undefined): p is Point3 {
  return p != null && Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.z);
}

function len3(x: number, y: number, z: number): number {
  return Math.sqrt(x * x + y * y + z * z);
}

function visAt(lm: readonly Landmark[], idx: number): number {
  const p = lm[idx];
  return p != null && Number.isFinite(p.visibility) ? p.visibility : 0;
}

function minVis2(lm: readonly Landmark[], i0: number, i1: number): number {
  const v0 = visAt(lm, i0);
  const v1 = visAt(lm, i1);
  return v0 < v1 ? v0 : v1;
}

function minVis3(lm: readonly Landmark[], triple: readonly [number, number, number]): number {
  const v0 = visAt(lm, triple[0]);
  const v1 = visAt(lm, triple[1]);
  const v2 = visAt(lm, triple[2]);
  return v0 < v1 ? (v0 < v2 ? v0 : v2) : v1 < v2 ? v1 : v2;
}

/**
 * True 3D angle at vertex `b` between `b -> a` and `b -> c` in degrees `[0, 180]`.
 * Returns `180` as a NaN-free fallback if either vector has zero length or non-finite inputs.
 */
export function angle3d(a: Point3, b: Point3, c: Point3): number {
  if (!isFinitePoint3(a) || !isFinitePoint3(b) || !isFinitePoint3(c)) return 180;
  const ux = a.x - b.x;
  const uy = a.y - b.y;
  const uz = a.z - b.z;
  const vx = c.x - b.x;
  const vy = c.y - b.y;
  const vz = c.z - b.z;
  const denom = len3(ux, uy, uz) * len3(vx, vy, vz);
  if (!(denom > EPS)) return 180;
  const rawCos = (ux * vx + uy * vy + uz * vz) / denom;
  const clamped = rawCos > 1 ? 1 : rawCos < -1 ? -1 : rawCos;
  return Math.acos(clamped) * DEG;
}

/**
 * 3D angle at landmark `b` between `a -> b -> c` in `world`, or `null` when
 * any landmark is missing, non-finite, or collapsed to zero length.
 */
export function jointAngle3d(
  world: readonly Point3[] | null | undefined,
  a: number,
  b: number,
  c: number
): number | null {
  if (!world) return null;
  const pa = world[a];
  const pb = world[b];
  const pc = world[c];
  if (!isFinitePoint3(pa) || !isFinitePoint3(pb) || !isFinitePoint3(pc)) return null;
  const ux = pa.x - pb.x;
  const uy = pa.y - pb.y;
  const uz = pa.z - pb.z;
  const vx = pc.x - pb.x;
  const vy = pc.y - pb.y;
  const vz = pc.z - pb.z;
  const denom = len3(ux, uy, uz) * len3(vx, vy, vz);
  if (!(denom > EPS)) return null;
  const rawCos = (ux * vx + uy * vy + uz * vz) / denom;
  const clamped = rawCos > 1 ? 1 : rawCos < -1 ? -1 : rawCos;
  return Math.acos(clamped) * DEG;
}

/**
 * Camera-angle-invariant 3D joint angle chosen by 2D landmark visibility:
 * - If both sides exceed `0.65` visibility, averages left and right 3D angles.
 * - Otherwise uses the side with higher minimum visibility (provided `>= minVis`).
 * - When `lm` is omitted/null, averages available 3D sides directly.
 */
export function bestSideAngle3d(
  world: readonly Point3[] | null | undefined,
  lm: readonly Landmark[] | null | undefined,
  leftTriple: readonly [number, number, number],
  rightTriple: readonly [number, number, number],
  minVis: number = DEFAULT_3D_MIN_VIS
): number | null {
  if (!world) return null;
  const leftAngle = jointAngle3d(world, leftTriple[0], leftTriple[1], leftTriple[2]);
  const rightAngle = jointAngle3d(world, rightTriple[0], rightTriple[1], rightTriple[2]);
  if (leftAngle === null && rightAngle === null) return null;

  if (!lm || lm.length === 0) {
    if (leftAngle !== null && rightAngle !== null) return (leftAngle + rightAngle) * 0.5;
    return leftAngle ?? rightAngle;
  }

  const lVis = leftAngle !== null ? minVis3(lm, leftTriple) : -1;
  const rVis = rightAngle !== null ? minVis3(lm, rightTriple) : -1;
  const lOk = leftAngle !== null && lVis >= minVis;
  const rOk = rightAngle !== null && rVis >= minVis;

  if (!lOk && !rOk) return null;
  if (lOk && rOk) {
    if (lVis > BOTH_SIDES_AVG_VIS && rVis > BOTH_SIDES_AVG_VIS) {
      return (leftAngle + rightAngle) * 0.5;
    }
    return lVis >= rVis ? leftAngle : rightAngle;
  }
  return lOk ? leftAngle : rightAngle;
}

/**
 * True 3D trunk inclination from vertical (degrees in `[0, 90]`) between the
 * hip midpoint `(23, 24)` and shoulder midpoint `(11, 12)`.
 *
 * Uses horizontal magnitude `sqrt(dx^2 + dz^2)` against vertical height
 * `hipY - shY`, making it invariant to any camera yaw around the vertical axis.
 */
export function torsoLean3d(world: readonly Point3[] | null | undefined): number | null {
  if (!world) return null;
  const ls = world[P.ls];
  const rs = world[P.rs];
  const lh = world[P.lh];
  const rh = world[P.rh];
  if (!isFinitePoint3(ls) || !isFinitePoint3(rs) || !isFinitePoint3(lh) || !isFinitePoint3(rh)) {
    return null;
  }

  const shX = (ls.x + rs.x) * 0.5;
  const shY = (ls.y + rs.y) * 0.5;
  const shZ = (ls.z + rs.z) * 0.5;
  const hipX = (lh.x + rh.x) * 0.5;
  const hipY = (lh.y + rh.y) * 0.5;
  const hipZ = (lh.z + rh.z) * 0.5;

  const dx = shX - hipX;
  const dy = hipY - shY; // positive when upright (+y points down in MediaPipe world)
  const dz = shZ - hipZ;
  const horiz = Math.sqrt(dx * dx + dz * dz);

  if (horiz <= EPS && Math.abs(dy) <= EPS) return null;
  if (dy <= 0) return 90;
  return Math.atan2(horiz, dy) * DEG;
}

/**
 * Estimates body yaw relative to the camera from the 3D shoulder vector `(12 - 11)`
 * in the horizontal XZ plane:
 * - `0°`: pure front / back facing
 * - `25°..65°`: oblique diagonal placement (`isOblique = true`)
 * - `90°`: pure side profile
 *
 * `preferredSide` picks the side closer to the camera (smaller `z`).
 */
export function evaluateObliqueView(world: readonly Point3[] | null | undefined): ObliqueViewInfo {
  if (!world) return DEFAULT_OBLIQUE_VIEW;
  const ls = world[P.ls];
  const rs = world[P.rs];
  if (!isFinitePoint3(ls) || !isFinitePoint3(rs)) return DEFAULT_OBLIQUE_VIEW;

  const dx = Math.abs(rs.x - ls.x);
  const dz = Math.abs(rs.z - ls.z);
  if (dx <= EPS && dz <= EPS) return DEFAULT_OBLIQUE_VIEW;

  const yawDeg = Math.atan2(dz, dx) * DEG;
  const isOblique = yawDeg >= OBLIQUE_MIN_YAW_DEG && yawDeg <= OBLIQUE_MAX_YAW_DEG;
  const preferredSide: 'L' | 'R' = ls.z <= rs.z ? 'L' : 'R';

  return { isOblique, yawDeg, preferredSide };
}

function legDepthRatio3d(hip: Point3 | undefined, knee: Point3 | undefined): number | null {
  if (!isFinitePoint3(hip) || !isFinitePoint3(knee)) return null;
  const thighLen = len3(hip.x - knee.x, hip.y - knee.y, hip.z - knee.z);
  if (!(thighLen > EPS)) return null;
  return (hip.y - knee.y) / thighLen;
}

/**
 * Normalized vertical hip-to-knee ratio in 3D world metres:
 * `(hipY - kneeY) / thighLen3d`.
 *
 * Because `+y` points downward in MediaPipe world space:
 * - Standing tall: `≈ -1.0`
 * - Shallow squat (hip above knee): negative (e.g. `-0.4`)
 * - Parallel squat (hip level with knee): `0.0`
 * - Below parallel (hip below knee): positive (e.g. `+0.15`)
 *
 * Invariant to oblique yaw around the vertical axis because `thighLen3d` is
 * never foreshortened in 3D.
 */
export function hipBelowKnee3d(
  world: readonly Point3[] | null | undefined,
  lm?: readonly Landmark[] | null
): number | null {
  if (!world) return null;
  const lRatio = legDepthRatio3d(world[P.lh], world[P.lk]);
  const rRatio = legDepthRatio3d(world[P.rh], world[P.rk]);
  if (lRatio === null && rRatio === null) return null;

  if (!lm || lm.length === 0) {
    if (lRatio !== null && rRatio !== null) return (lRatio + rRatio) * 0.5;
    return lRatio ?? rRatio;
  }

  const lVis = lRatio !== null ? minVis2(lm, P.lh, P.lk) : -1;
  const rVis = rRatio !== null ? minVis2(lm, P.rh, P.rk) : -1;
  const lOk = lRatio !== null && lVis >= DEFAULT_3D_MIN_VIS;
  const rOk = rRatio !== null && rVis >= DEFAULT_3D_MIN_VIS;

  if (!lOk && !rOk) return null;
  if (lOk && rOk) {
    if (lVis > BOTH_SIDES_AVG_VIS && rVis > BOTH_SIDES_AVG_VIS) {
      return (lRatio + rRatio) * 0.5;
    }
    return lVis >= rVis ? lRatio : rRatio;
  }
  return lOk ? lRatio : rRatio;
}

/**
 * Computes 3D shoulder–hip–ankle straightness for planks, push-ups, and hollow
 * holds in the body's own vertical sagittal plane (invariant to camera yaw).
 *
 * Projects the shoulder, hip, and ankle midpoints onto the vertical plane
 * spanned by the horizontal shoulder→ankle axis and gravity (`+y` down):
 * - `sagDeg > 0`: hips dropped below the shoulder–ankle line
 * - `pikeDeg > 0`: hips lifted above the shoulder–ankle line
 * - Both `0` when aligned or purely swaying laterally without vertical sag/pike.
 */
export function bodyLineDeviation3d(
  world: readonly Point3[] | null | undefined
): BodyLineDeviation3d | null {
  if (!world) return null;
  const ls = world[P.ls];
  const rs = world[P.rs];
  const lh = world[P.lh];
  const rh = world[P.rh];
  const la = world[P.la];
  const ra = world[P.ra];
  if (
    !isFinitePoint3(ls) ||
    !isFinitePoint3(rs) ||
    !isFinitePoint3(lh) ||
    !isFinitePoint3(rh) ||
    !isFinitePoint3(la) ||
    !isFinitePoint3(ra)
  ) {
    return null;
  }

  const sx = (ls.x + rs.x) * 0.5;
  const sy = (ls.y + rs.y) * 0.5;
  const sz = (ls.z + rs.z) * 0.5;

  const hx = (lh.x + rh.x) * 0.5;
  const hy = (lh.y + rh.y) * 0.5;
  const hz = (lh.z + rh.z) * 0.5;

  const ax = (la.x + ra.x) * 0.5;
  const ay = (la.y + ra.y) * 0.5;
  const az = (la.z + ra.z) * 0.5;

  const saX = ax - sx;
  const saY = ay - sy;
  const saZ = az - sz;
  const saHoriz = Math.sqrt(saX * saX + saZ * saZ);

  if (saHoriz <= EPS) {
    // Collapsed skeleton vs purely vertical standing body.
    return Math.abs(saY) <= EPS ? null : STRAIGHT_LINE;
  }

  // Body-aligned horizontal unit axis from shoulders toward ankles in XZ plane.
  const ex = saX / saHoriz;
  const ez = saZ / saHoriz;

  // Coordinates in the vertical sagittal plane (u along body horizontal, v = +y down):
  // S = (0, sy), H = (hu, hy), A = (saHoriz, ay).
  const hu = (hx - sx) * ex + (hz - sz) * ez;

  // Vectors from hip H to shoulder S and ankle A in the sagittal plane.
  const u1 = -hu;
  const v1 = sy - hy;
  const u2 = saHoriz - hu;
  const v2 = ay - hy;

  const denom = Math.sqrt(u1 * u1 + v1 * v1) * Math.sqrt(u2 * u2 + v2 * v2);
  if (!(denom > EPS)) return null;

  const rawCos = (u1 * u2 + v1 * v2) / denom;
  const clamped = rawCos > 1 ? 1 : rawCos < -1 ? -1 : rawCos;
  const deviationDeg = 180 - Math.acos(clamped) * DEG;

  if (deviationDeg <= EPS) return STRAIGHT_LINE;

  // Vertical position of the straight S->A line at horizontal coordinate `hu`.
  const lineY = sy + (hu / saHoriz) * saY;
  const deltaY = hy - lineY; // > 0 means hip is below the line (+y is down) -> sag

  if (Math.abs(deltaY) <= EPS) return STRAIGHT_LINE;
  if (deltaY > 0) return { sagDeg: deviationDeg, pikeDeg: 0 };
  return { sagDeg: 0, pikeDeg: deviationDeg };
}
