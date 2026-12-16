import { describe, expect, it } from 'vitest';
import { type FormEvent, createAnalyser } from '../analyser';
import { createFramingDetector, evaluateFramingRaw } from '../framing';
import type { Landmark } from '../geometry';
import type { Point3 } from '../jointCounter';
import { computePoseConfidence } from '../lighting';
import { FAULT_JOINTS, RULE } from '../rules';
import { canEvaluateRuleJoints } from '../visibilityScope';
import { STAND, type SidePose, sidePose, squatRep } from './syntheticPose';

const FRAME_MS = 33;
const DEG = Math.PI / 180;

const pt = (x: number, y: number, visibility = 0.95): Landmark => ({ x, y, visibility });
const hidden = (): Landmark => ({ x: 0, y: 1.2, visibility: 0 });

/** Rotate a 3D world landmark around the vertical Y axis by `yawDeg`. */
function rotateY(p: Point3, yawDeg: number): Point3 {
  const rad = yawDeg * DEG;
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  return {
    x: p.x * c + p.z * s,
    y: p.y,
    z: -p.x * s + p.z * c,
  };
}

/** Build a 2D upper-only side-view pose with legs/ankles completely hidden (visibility = 0). */
function makeUpperOnlySidePose(opts: {
  elbowDeg: number;
  armUp?: boolean;
  torsoLeanDeg?: number;
  upperArmDriftDeg?: number;
  lying?: boolean;
}): Landmark[] {
  const lm: Landmark[] = Array.from({ length: 33 }, () => hidden());
  const { elbowDeg, armUp = false, torsoLeanDeg = 0, upperArmDriftDeg = 0, lying = false } = opts;

  let sh: { x: number; y: number };
  let hip: { x: number; y: number };
  let el: { x: number; y: number };
  let wr: { x: number; y: number };

  if (lying) {
    // Bench press: lying supine horizontally, upper body only in frame.
    sh = { x: 0.34, y: 0.62 };
    hip = { x: 0.66, y: 0.64 };
    const ua = 0.16;
    const fa = 0.16;
    // Upper arm goes up (-y) & slightly toward hip when lowering; elbow bends toward chest.
    const halfSpread = (180 - elbowDeg) * 0.5 * DEG;
    el = {
      x: sh.x + ua * Math.sin(halfSpread),
      y: sh.y - ua * Math.cos(halfSpread),
    };
    wr = {
      x: sh.x,
      y: el.y - fa * Math.cos(halfSpread),
    };
  } else {
    hip = { x: 0.5, y: 0.78 };
    const torsoL = 0.3;
    sh = {
      x: hip.x - torsoL * Math.sin(torsoLeanDeg * DEG),
      y: hip.y - torsoL * Math.cos(torsoLeanDeg * DEG),
    };
    const ua = 0.16;
    const fa = 0.16;
    if (armUp) {
      // Lat pulldown: arms reach upward from shoulder; bending elbow pulls wrist down toward chest.
      const uaAngle = Math.max(0, (180 - elbowDeg) * 0.65) * DEG;
      el = {
        x: sh.x + ua * Math.sin(uaAngle),
        y: sh.y - ua * Math.cos(uaAngle),
      };
      // Direction from elbow back to shoulder
      const backX = (sh.x - el.x) / ua;
      const backY = (sh.y - el.y) / ua;
      // Rotate vector by elbowDeg to place wrist (keeping wrist above shoulder at start)
      const rad = elbowDeg * DEG;
      const cos = Math.cos(rad);
      const sin = Math.sin(rad);
      wr = {
        x: el.x + fa * (backX * cos - backY * sin),
        y: el.y + fa * (backX * sin + backY * cos),
      };
    } else {
      // Standing curl / pushdown: upper arm points down (+y) with optional forward drift.
      const driftRad = upperArmDriftDeg * DEG;
      el = {
        x: sh.x + ua * Math.sin(driftRad),
        y: sh.y + ua * Math.cos(driftRad),
      };
      const backX = (sh.x - el.x) / ua;
      const backY = (sh.y - el.y) / ua;
      const rad = elbowDeg * DEG;
      const cos = Math.cos(rad);
      const sin = Math.sin(rad);
      wr = {
        x: el.x + fa * (backX * cos + backY * sin),
        y: el.y + fa * (-backX * sin + backY * cos),
      };
    }
  }

  const placeSide = (dx: number, ear: number, s: number, e: number, w: number, h: number) => {
    lm[s] = pt(sh.x + dx, sh.y);
    lm[e] = pt(el.x + dx, el.y);
    lm[w] = pt(wr.x + dx, wr.y);
    lm[h] = pt(hip.x + dx, hip.y);
    lm[ear] = pt(sh.x + dx - (lying ? 0.08 : 0.01), sh.y - (lying ? 0.02 : 0.09));
  };
  placeSide(0, 7, 11, 13, 15, 23);
  placeSide(0.01, 8, 12, 14, 16, 24);
  lm[0] = pt(sh.x + (lying ? -0.1 : 0.04), sh.y - (lying ? 0.06 : 0.09));
  return lm;
}

/** Build a 2D lower-only side-view pose with head, shoulders, elbows, wrists hidden (visibility = 0). */
function makeLowerOnlySidePose(opts: {
  kneeDeg: number;
  mode: 'legpress' | 'legext' | 'legcurl' | 'wallsit';
}): Landmark[] {
  const lm: Landmark[] = Array.from({ length: 33 }, () => hidden());
  const { kneeDeg, mode } = opts;

  let hip: { x: number; y: number };
  let knee: { x: number; y: number };
  let ankle: { x: number; y: number };
  const thigh = 0.24;
  const shin = 0.24;

  if (mode === 'wallsit') {
    // Wall sit: back against wall on left, ankle planted at (0.62, 0.86), shin vertical, thigh rotates by kneeDeg.
    ankle = { x: 0.62, y: 0.86 };
    knee = { x: ankle.x, y: ankle.y - shin };
    const rad = kneeDeg * DEG;
    // Vector from knee to ankle is (0, +1); rotating toward -x by kneeDeg gives hip.
    hip = {
      x: knee.x - thigh * Math.sin(rad),
      y: knee.y + thigh * Math.cos(rad),
    };
  } else if (mode === 'legext') {
    // Seated leg extension: hip at (0.34, 0.56), thigh horizontal to knee (0.58, 0.56), shin swings up with kneeDeg.
    hip = { x: 0.34, y: 0.56 };
    knee = { x: hip.x + thigh, y: hip.y };
    // Vector knee -> hip is (-1, 0). Rotating counter-clockwise by kneeDeg puts ankle down at 90°, right at 180°.
    const rad = kneeDeg * DEG;
    ankle = {
      x: knee.x - shin * Math.cos(rad),
      y: knee.y + shin * Math.sin(rad),
    };
  } else if (mode === 'legcurl') {
    // Prone leg curl: hip at (0.3, 0.62), knee at (0.54, 0.62), ankle curls upward (-y) as kneeDeg shrinks.
    hip = { x: 0.3, y: 0.62 };
    knee = { x: hip.x + thigh, y: hip.y };
    const rad = kneeDeg * DEG;
    ankle = {
      x: knee.x - shin * Math.cos(rad),
      y: knee.y - shin * Math.sin(rad),
    };
  } else {
    // Angled 45° leg press: hip at (0.28, 0.72), knee bends toward chest then extends diagonally up-right.
    hip = { x: 0.28, y: 0.72 };
    const half = (180 - kneeDeg) * 0.5 * DEG;
    const axisAng = -35 * DEG;
    const thighAng = axisAng - half;
    knee = {
      x: hip.x + thigh * Math.cos(thighAng),
      y: hip.y + thigh * Math.sin(thighAng),
    };
    const shinAng = axisAng + half;
    ankle = {
      x: knee.x + shin * Math.cos(shinAng),
      y: knee.y + shin * Math.sin(shinAng),
    };
  }

  const placeLeg = (dx: number, h: number, k: number, a: number) => {
    lm[h] = pt(hip.x + dx, hip.y);
    lm[k] = pt(knee.x + dx, knee.y);
    lm[a] = pt(ankle.x + dx, ankle.y);
  };
  placeLeg(0, 23, 25, 27);
  placeLeg(0.01, 24, 26, 28);
  return lm;
}

/** Build a 2D side push-up pose with optional ankle cropping and hip sag. */
function makePushupPose(opts: {
  elbowDeg: number;
  cropAnkles?: boolean;
  sagOffset?: number;
}): Landmark[] {
  const lm: Landmark[] = Array.from({ length: 33 }, () => pt(0.5, 0.5));
  const { elbowDeg, cropAnkles = false, sagOffset = 0 } = opts;
  const ua = 0.14;
  const fa = 0.14;
  // Hands planted on floor at (0.26, 0.80); shoulder drops as elbow bends.
  const half = (180 - elbowDeg) * 0.5 * DEG;
  const wr = { x: 0.26, y: 0.8 };
  const el = { x: wr.x + fa * Math.sin(half), y: wr.y - fa * Math.cos(half) };
  const sh = { x: wr.x, y: el.y - ua * Math.cos(half) };
  const hip = { x: 0.54, y: sh.y + 0.08 + sagOffset };
  const knee = { x: 0.7, y: sh.y + 0.14 + sagOffset * 0.5 };
  const ankle = { x: 0.86, y: 0.8 };

  const place = (dx: number, s: number, e: number, w: number, h: number, k: number, a: number) => {
    lm[s] = pt(sh.x + dx, sh.y);
    lm[e] = pt(el.x + dx, el.y);
    lm[w] = pt(wr.x + dx, wr.y);
    lm[h] = pt(hip.x + dx, hip.y);
    lm[k] = pt(knee.x + dx, knee.y);
    lm[a] = cropAnkles ? hidden() : pt(ankle.x + dx, ankle.y);
  };
  place(0, 11, 13, 15, 23, 25, 27);
  place(0.008, 12, 14, 16, 24, 26, 28);
  lm[0] = pt(sh.x - 0.08, sh.y - 0.03);
  if (cropAnkles) {
    for (const i of [29, 30, 31, 32]) lm[i] = hidden();
  }
  return lm;
}

/** Build a 2D hollow-body hold pose (supine on floor, optional arch & optional ankle crop). */
function makeHollowPose(opts: {
  mode: 'good' | 'arch' | 'situp';
  cropAnkles?: boolean;
}): Landmark[] {
  const lm: Landmark[] = Array.from({ length: 33 }, () => pt(0.5, 0.5));
  const { mode, cropAnkles = false } = opts;

  const sh =
    mode === 'situp'
      ? { x: 0.45, y: 0.36 }
      : mode === 'arch'
        ? { x: 0.22, y: 0.78 }
        : { x: 0.22, y: 0.69 };
  const hip = mode === 'arch' ? { x: 0.5, y: 0.66 } : { x: 0.5, y: 0.79 };
  const knee = mode === 'arch' ? { x: 0.66, y: 0.74 } : { x: 0.66, y: 0.74 };
  const ankle = mode === 'arch' ? { x: 0.82, y: 0.8 } : { x: 0.82, y: 0.68 };

  const place = (dx: number, s: number, e: number, w: number, h: number, k: number, a: number) => {
    lm[s] = pt(sh.x + dx, sh.y);
    lm[e] = pt(sh.x + dx - 0.08, sh.y - 0.04);
    lm[w] = pt(sh.x + dx - 0.14, sh.y - 0.06);
    lm[h] = pt(hip.x + dx, hip.y);
    lm[k] = pt(knee.x + dx, knee.y);
    lm[a] = cropAnkles ? hidden() : pt(ankle.x + dx, ankle.y);
  };
  place(0, 11, 13, 15, 23, 25, 27);
  place(0.008, 12, 14, 16, 24, 26, 28);
  lm[0] = pt(sh.x - 0.06, sh.y - 0.04);
  if (cropAnkles) {
    for (const i of [29, 30, 31, 32]) lm[i] = hidden();
  }
  return lm;
}

/** Build a 3D oblique (yaw-rotated) squat skeleton in MediaPipe world coordinates (+y down). */
function makeObliqueSquatFrame(opts: {
  yawDeg: number;
  thighDeg: number;
  shinDeg: number;
  torsoLeanDeg: number;
}): { lm: Landmark[]; world: Point3[] } {
  const { yawDeg, thighDeg, shinDeg, torsoLeanDeg } = opts;
  const thighL = 0.42;
  const shinL = 0.42;
  const torsoL = 0.52;
  const halfSh = 0.2;
  const halfHip = 0.12;

  // Build in body-local coordinates (+z forward, +y down, origin at hips).
  const buildSide = (xSign: -1 | 1) => {
    const hip: Point3 = { x: xSign * halfHip, y: 0, z: 0 };
    const sh: Point3 = {
      x: xSign * halfSh,
      y: -torsoL * Math.cos(torsoLeanDeg * DEG),
      z: torsoL * Math.sin(torsoLeanDeg * DEG),
    };
    const knee: Point3 = {
      x: xSign * halfHip,
      y: thighL * Math.cos(thighDeg * DEG),
      z: thighL * Math.sin(thighDeg * DEG),
    };
    const ankle: Point3 = {
      x: xSign * halfHip,
      y: knee.y + shinL * Math.cos(shinDeg * DEG),
      z: knee.z - shinL * Math.sin(shinDeg * DEG),
    };
    const elbow: Point3 = { x: sh.x, y: sh.y + 0.25, z: sh.z + 0.05 };
    const wrist: Point3 = { x: sh.x, y: elbow.y + 0.22, z: elbow.z + 0.1 };
    return {
      hip: rotateY(hip, yawDeg),
      sh: rotateY(sh, yawDeg),
      knee: rotateY(knee, yawDeg),
      ankle: rotateY(ankle, yawDeg),
      elbow: rotateY(elbow, yawDeg),
      wrist: rotateY(wrist, yawDeg),
    };
  };

  const L = buildSide(-1);
  const R = buildSide(1);
  const world: Point3[] = Array.from({ length: 33 }, () => ({ x: 0, y: 0, z: 0 }));
  world[11] = L.sh;
  world[12] = R.sh;
  world[13] = L.elbow;
  world[14] = R.elbow;
  world[15] = L.wrist;
  world[16] = R.wrist;
  world[23] = L.hip;
  world[24] = R.hip;
  world[25] = L.knee;
  world[26] = R.knee;
  world[27] = L.ankle;
  world[28] = R.ankle;

  // Project onto 2D image coordinates [0..1]
  const proj = (p: Point3): Landmark => pt(0.5 + p.x * 0.45, 0.46 + p.y * 0.42, 0.95);
  const lm: Landmark[] = world.map(proj);
  lm[0] = proj({ x: (L.sh.x + R.sh.x) * 0.5, y: L.sh.y - 0.16, z: (L.sh.z + R.sh.z) * 0.5 });
  return { lm, world };
}

/** Build a 3D oblique push-up skeleton rotated around Y by `yawDeg`. */
function makeObliquePushupFrame(opts: {
  yawDeg: number;
  elbowDeg: number;
  sagMeters?: number;
}): { lm: Landmark[]; world: Point3[] } {
  const { yawDeg, elbowDeg, sagMeters = 0 } = opts;
  const ua = 0.3;
  const fa = 0.28;
  const half = (180 - elbowDeg) * 0.5 * DEG;

  // Body lies along Z axis before yaw rotation (shoulders at z = -0.5, hips at 0, ankles at +0.7).
  const buildSide = (xSign: -1 | 1) => {
    const sh: Point3 = { x: xSign * 0.2, y: -0.1, z: -0.55 };
    const hip: Point3 = { x: xSign * 0.13, y: 0.0 + sagMeters, z: 0.0 };
    const knee: Point3 = { x: xSign * 0.12, y: 0.08 + sagMeters * 0.4, z: 0.4 };
    const ankle: Point3 = { x: xSign * 0.12, y: 0.14, z: 0.8 };
    const elbow: Point3 = {
      x: sh.x + xSign * ua * Math.sin(half),
      y: sh.y + ua * Math.cos(half),
      z: sh.z,
    };
    const wrist: Point3 = {
      x: sh.x,
      y: elbow.y + fa * Math.cos(half),
      z: sh.z,
    };
    return {
      sh: rotateY(sh, yawDeg),
      hip: rotateY(hip, yawDeg),
      knee: rotateY(knee, yawDeg),
      ankle: rotateY(ankle, yawDeg),
      elbow: rotateY(elbow, yawDeg),
      wrist: rotateY(wrist, yawDeg),
    };
  };

  const L = buildSide(-1);
  const R = buildSide(1);
  const world: Point3[] = Array.from({ length: 33 }, () => ({ x: 0, y: 0, z: 0 }));
  world[11] = L.sh;
  world[12] = R.sh;
  world[13] = L.elbow;
  world[14] = R.elbow;
  world[15] = L.wrist;
  world[16] = R.wrist;
  world[23] = L.hip;
  world[24] = R.hip;
  world[25] = L.knee;
  world[26] = R.knee;
  world[27] = L.ankle;
  world[28] = R.ankle;

  const proj = (p: Point3): Landmark => pt(0.5 + p.x * 0.35, 0.55 + p.y * 0.35, 0.95);
  const lm: Landmark[] = world.map(proj);
  lm[0] = proj({ x: (L.sh.x + R.sh.x) * 0.5, y: L.sh.y - 0.12, z: L.sh.z - 0.1 });
  return { lm, world };
}

/** Build a 3D oblique upper-body skeleton (for pulldown / pushdown / press) rotated by `yawDeg`. */
function makeObliqueUpperFrame(opts: {
  yawDeg: number;
  elbowDeg: number;
  torsoLeanDeg?: number;
}): { lm: Landmark[]; world: Point3[] } {
  const { yawDeg, elbowDeg, torsoLeanDeg = 0 } = opts;
  const torsoL = 0.52;
  const ua = 0.3;
  const fa = 0.28;

  const buildSide = (xSign: -1 | 1) => {
    const hip: Point3 = { x: xSign * 0.13, y: 0, z: 0 };
    const sh: Point3 = {
      x: xSign * 0.2,
      y: -torsoL * Math.cos(torsoLeanDeg * DEG),
      z: -torsoL * Math.sin(torsoLeanDeg * DEG),
    };
    const elbow: Point3 = { x: sh.x, y: sh.y + ua, z: sh.z };
    const a = Math.PI - elbowDeg * DEG;
    const wrist: Point3 = {
      x: elbow.x,
      y: elbow.y + fa * Math.cos(a),
      z: elbow.z + fa * Math.sin(a),
    };
    return {
      hip: rotateY(hip, yawDeg),
      sh: rotateY(sh, yawDeg),
      elbow: rotateY(elbow, yawDeg),
      wrist: rotateY(wrist, yawDeg),
    };
  };

  const L = buildSide(-1);
  const R = buildSide(1);
  const world: Point3[] = Array.from({ length: 33 }, () => ({ x: 0, y: 0, z: 0 }));
  world[11] = L.sh;
  world[12] = R.sh;
  world[13] = L.elbow;
  world[14] = R.elbow;
  world[15] = L.wrist;
  world[16] = R.wrist;
  world[23] = L.hip;
  world[24] = R.hip;

  const proj = (p: Point3): Landmark => pt(0.5 + p.x * 0.45, 0.55 + p.y * 0.45, 0.95);
  const lm: Landmark[] = Array.from({ length: 33 }, () => hidden());
  for (const idx of [11, 12, 13, 14, 15, 16, 23, 24]) {
    lm[idx] = proj(world[idx] as Point3);
  }
  lm[0] = proj({ x: (L.sh.x + R.sh.x) * 0.5, y: L.sh.y - 0.15, z: (L.sh.z + R.sh.z) * 0.5 });
  return { lm, world };
}

/** Build a 3D oblique leg-press skeleton rotated around Y by `yawDeg`. */
function makeObliqueLegPressFrame(opts: {
  yawDeg: number;
  kneeDeg: number;
}): { lm: Landmark[]; world: Point3[] } {
  const { yawDeg, kneeDeg } = opts;
  const thigh = 0.44;
  const shin = 0.44;
  const half = (180 - kneeDeg) * 0.5 * DEG;

  const buildSide = (xSign: -1 | 1) => {
    const hip: Point3 = { x: xSign * 0.13, y: 0.1, z: 0 };
    const sh: Point3 = { x: xSign * 0.2, y: -0.25, z: -0.35 };
    const knee: Point3 = {
      x: hip.x,
      y: hip.y - thigh * Math.sin(0.55 + half),
      z: hip.z + thigh * Math.cos(0.55 + half),
    };
    const ankle: Point3 = {
      x: knee.x,
      y: knee.y - shin * Math.sin(0.55 - half),
      z: knee.z + shin * Math.cos(0.55 - half),
    };
    return {
      sh: rotateY(sh, yawDeg),
      hip: rotateY(hip, yawDeg),
      knee: rotateY(knee, yawDeg),
      ankle: rotateY(ankle, yawDeg),
    };
  };

  const L = buildSide(-1);
  const R = buildSide(1);
  const world: Point3[] = Array.from({ length: 33 }, () => ({ x: 0, y: 0, z: 0 }));
  world[11] = L.sh;
  world[12] = R.sh;
  world[23] = L.hip;
  world[24] = R.hip;
  world[25] = L.knee;
  world[26] = R.knee;
  world[27] = L.ankle;
  world[28] = R.ankle;

  const proj = (p: Point3): Landmark => pt(0.5 + p.x * 0.45, 0.58 + p.y * 0.45, 0.95);
  const lm: Landmark[] = Array.from({ length: 33 }, () => hidden());
  for (const idx of [11, 12, 23, 24, 25, 26, 27, 28]) {
    lm[idx] = proj(world[idx] as Point3);
  }
  return { lm, world };
}

function sweep(start: number, peak: number, frames = 40): number[] {
  return Array.from({ length: frames + 1 }, (_, i) => {
    const d = Math.sin((Math.PI * i) / frames);
    return start + (peak - start) * d;
  });
}

describe('V4 Partial-Body Engine — upper-only filming', () => {
  it('returns optimal framing, upper_only coverage, and 3 signal bars when legs/ankles are hidden', () => {
    const cases = [
      { kind: 'pulldown' as const, lm: makeUpperOnlySidePose({ elbowDeg: 165, armUp: true }) },
      { kind: 'pushdown' as const, lm: makeUpperOnlySidePose({ elbowDeg: 85 }) },
      { kind: 'curl' as const, lm: makeUpperOnlySidePose({ elbowDeg: 165 }) },
      { kind: 'bench' as const, lm: makeUpperOnlySidePose({ elbowDeg: 165, lying: true }) },
    ];

    for (const { kind, lm } of cases) {
      expect(evaluateFramingRaw(lm, kind)).toBe('optimal');
      const detector = createFramingDetector();
      const reading = detector.update(lm, kind, 0);
      expect(reading?.status).toBe('optimal');
      expect(reading?.isOptimal).toBe(true);
      expect(reading?.coverageMode).toBe('upper_only');

      const conf = computePoseConfidence(lm, kind);
      expect(conf.confidence).toBeGreaterThanOrEqual(0.8);
      expect(conf.bars).toBe(3);
    }
  });

  it('counts reps and judges pulldown, pushdown, curl, and bench upper-only without nagging about legs', () => {
    // 1. Lat Pulldown: clean rep + excessive lean-back rep
    const pd = createAnalyser({ width: 1000, height: 1000, kind: 'pulldown' });
    const pdEvents: FormEvent[] = [];
    let t = 0;
    const feedPd = (angles: number[], leanDeg = 10) => {
      for (const deg of angles) {
        pdEvents.push(
          ...pd.step(
            makeUpperOnlySidePose({ elbowDeg: deg, armUp: true, torsoLeanDeg: leanDeg }),
            t
          )
        );
        t += FRAME_MS;
      }
    };
    feedPd(
      Array.from({ length: 16 }, () => 165),
      10
    );
    expect(pd.coverageMode).toBe('upper_only');
    expect(pd.framingReady).toBe(true);
    feedPd(sweep(165, 80, 40), 10); // clean rep
    feedPd(sweep(165, 118, 40), 42); // shallow + leaning back > 30°
    const pdReps = pdEvents.filter(
      (e): e is Extract<FormEvent, { type: 'rep' }> => e.type === 'rep'
    );
    expect(pdReps).toHaveLength(2);
    expect(pdReps[0]?.faults).toEqual([]);
    expect(pdReps[1]?.faults).toContain('pullLean');
    expect(pdReps[1]?.faults).toContain('pullShort');
    const pdStatuses = pdEvents
      .filter((e): e is Extract<FormEvent, { type: 'status' }> => e.type === 'status')
      .map((e) => e.text);
    expect(pdStatuses.every((s) => !s.includes('רגליים') && !s.includes('להתרחק'))).toBe(true);

    // 2. Tricep Pushdown: clean lockout + short lockout
    const td = createAnalyser({ width: 1000, height: 1000, kind: 'pushdown' });
    const tdEvents: FormEvent[] = [];
    t = 0;
    const feedTd = (angles: number[]) => {
      for (const deg of angles) {
        tdEvents.push(...td.step(makeUpperOnlySidePose({ elbowDeg: deg }), t));
        t += FRAME_MS;
      }
    };
    feedTd(Array.from({ length: 16 }, () => 85));
    expect(td.coverageMode).toBe('upper_only');
    feedTd(sweep(85, 168, 40)); // clean full lockout
    feedTd(sweep(85, 142, 40)); // short lockout (< 155°)
    const tdReps = tdEvents.filter(
      (e): e is Extract<FormEvent, { type: 'rep' }> => e.type === 'rep'
    );
    expect(tdReps).toHaveLength(2);
    expect(tdReps[0]?.faults).toEqual([]);
    expect(tdReps[1]?.faults).toContain('pushShort');

    // 3. Bicep Curl: clean rep + elbow drift rep
    const cu = createAnalyser({ width: 1000, height: 1000, kind: 'curl' });
    const cuEvents: FormEvent[] = [];
    t = 0;
    const feedCu = (angles: number[], drift = 0) => {
      for (const deg of angles) {
        cuEvents.push(
          ...cu.step(makeUpperOnlySidePose({ elbowDeg: deg, upperArmDriftDeg: drift }), t)
        );
        t += FRAME_MS;
      }
    };
    feedCu(
      Array.from({ length: 16 }, () => 165),
      0
    );
    expect(cu.coverageMode).toBe('upper_only');
    feedCu(sweep(165, 55, 40), 5); // clean curl
    feedCu(sweep(165, 55, 40), 42); // elbow drift > 30°
    const cuReps = cuEvents.filter(
      (e): e is Extract<FormEvent, { type: 'rep' }> => e.type === 'rep'
    );
    expect(cuReps).toHaveLength(2);
    expect(cuReps[0]?.faults).toEqual([]);
    expect(cuReps[1]?.faults).toContain('elbowDrift');

    // 4. Bench Press (upper-only with hips visible, knees/ankles hidden): slow clean + fast drop
    const bp = createAnalyser({ width: 1000, height: 1000, kind: 'bench' });
    const bpEvents: FormEvent[] = [];
    t = 0;
    const feedBp = (angles: number[], stepMs = FRAME_MS) => {
      for (const deg of angles) {
        bpEvents.push(...bp.step(makeUpperOnlySidePose({ elbowDeg: deg, lying: true }), t));
        t += stepMs;
      }
    };
    feedBp(Array.from({ length: 16 }, () => 165));
    expect(bp.coverageMode).toBe('upper_only');
    feedBp(sweep(165, 85, 40), 33); // controlled 0.66 s lowering
    // Brief lockout pause (> 250 ms refractory), then fast drop (< 0.3 s) with >= 450 ms total rep
    feedBp([165, 165, 165, 165, 165, 165, 165, 165], 45);
    feedBp([115, 85, 92, 100, 108, 116, 124, 132, 140, 146, 152, 158, 165, 165], 45);
    const bpReps = bpEvents.filter(
      (e): e is Extract<FormEvent, { type: 'rep' }> => e.type === 'rep'
    );
    expect(bpReps).toHaveLength(2);
    expect(bpReps[0]?.faults).toEqual([]);
    expect(bpReps[1]?.faults).toContain('dropFast');
  });
});

describe('V4 Partial-Body Engine — lower-only filming', () => {
  it('returns optimal framing, lower_only coverage, and 3 signal bars when head/arms are hidden', () => {
    const cases = [
      { kind: 'legpress' as const, lm: makeLowerOnlySidePose({ kneeDeg: 160, mode: 'legpress' }) },
      { kind: 'legext' as const, lm: makeLowerOnlySidePose({ kneeDeg: 95, mode: 'legext' }) },
      { kind: 'legcurl' as const, lm: makeLowerOnlySidePose({ kneeDeg: 160, mode: 'legcurl' }) },
      { kind: 'wallsit' as const, lm: makeLowerOnlySidePose({ kneeDeg: 92, mode: 'wallsit' }) },
    ];

    for (const { kind, lm } of cases) {
      expect(evaluateFramingRaw(lm, kind)).toBe('optimal');
      const detector = createFramingDetector();
      const reading = detector.update(lm, kind, 0);
      expect(reading?.status).toBe('optimal');
      expect(reading?.isOptimal).toBe(true);
      expect(reading?.coverageMode).toBe('lower_only');

      const conf = computePoseConfidence(lm, kind);
      expect(conf.confidence).toBeGreaterThanOrEqual(0.8);
      expect(conf.bars).toBe(3);
    }
  });

  it('counts reps and judges lower-body rules for legpress, legext, and legcurl with upper body hidden', () => {
    // 1. Leg Press: deep rep + shallow rep (> 100°)
    const lp = createAnalyser({ width: 1000, height: 1000, kind: 'legpress' });
    const lpEvents: FormEvent[] = [];
    let t = 0;
    const feedLp = (angles: number[]) => {
      for (const deg of angles) {
        lpEvents.push(...lp.step(makeLowerOnlySidePose({ kneeDeg: deg, mode: 'legpress' }), t));
        t += FRAME_MS;
      }
    };
    feedLp(Array.from({ length: 16 }, () => 162));
    expect(lp.coverageMode).toBe('lower_only');
    expect(lp.framingReady).toBe(true);
    feedLp(sweep(162, 85, 40)); // clean deep rep
    feedLp(sweep(162, 114, 40)); // shallow rep -> legShallow
    const lpReps = lpEvents.filter(
      (e): e is Extract<FormEvent, { type: 'rep' }> => e.type === 'rep'
    );
    expect(lpReps).toHaveLength(2);
    expect(lpReps[0]?.faults).toEqual([]);
    expect(lpReps[1]?.faults).toContain('legShallow');

    // 2. Leg Extension: full lockout + short extension (< 155°)
    const le = createAnalyser({ width: 1000, height: 1000, kind: 'legext' });
    const leEvents: FormEvent[] = [];
    t = 0;
    const feedLe = (angles: number[]) => {
      for (const deg of angles) {
        leEvents.push(...le.step(makeLowerOnlySidePose({ kneeDeg: deg, mode: 'legext' }), t));
        t += FRAME_MS;
      }
    };
    feedLe(Array.from({ length: 16 }, () => 95));
    expect(le.coverageMode).toBe('lower_only');
    feedLe(sweep(95, 168, 40)); // clean extension
    feedLe(sweep(95, 140, 40)); // short extension -> extShort
    const leReps = leEvents.filter(
      (e): e is Extract<FormEvent, { type: 'rep' }> => e.type === 'rep'
    );
    expect(leReps).toHaveLength(2);
    expect(leReps[0]?.faults).toEqual([]);
    expect(leReps[1]?.faults).toContain('extShort');

    // 3. Leg Curl (even with shoulders completely hidden!): full curl + short curl (> 100°)
    const lc = createAnalyser({ width: 1000, height: 1000, kind: 'legcurl' });
    const lcEvents: FormEvent[] = [];
    t = 0;
    const feedLc = (angles: number[]) => {
      for (const deg of angles) {
        lcEvents.push(...lc.step(makeLowerOnlySidePose({ kneeDeg: deg, mode: 'legcurl' }), t));
        t += FRAME_MS;
      }
    };
    feedLc(Array.from({ length: 16 }, () => 160));
    expect(lc.coverageMode).toBe('lower_only');
    feedLc(sweep(160, 75, 40)); // clean curl
    feedLc(sweep(160, 112, 40)); // short curl -> curlShort (curlHip suppressed!)
    const lcReps = lcEvents.filter(
      (e): e is Extract<FormEvent, { type: 'rep' }> => e.type === 'rep'
    );
    expect(lcReps).toHaveLength(2);
    expect(lcReps[0]?.faults).toEqual([]);
    expect(lcReps[1]?.faults).toContain('curlShort');
    expect(lcReps[1]?.faults).not.toContain('curlHip');
  });
});

describe('V4 Partial-Body Engine — partial occlusion gating (cropped ankles)', () => {
  const cropAnklesOnly = (lm: Landmark[]): Landmark[] => lm.map((p, i) => (i >= 27 ? hidden() : p));

  it('squat with cropped ankles suppresses heel checks while still judging depth and torso lean', () => {
    const sample = cropAnklesOnly(sidePose(STAND));
    expect(canEvaluateRuleJoints(sample, FAULT_JOINTS.heel, RULE.heel.view)).toBe(false);
    expect(canEvaluateRuleJoints(sample, FAULT_JOINTS.depth, RULE.depth.view)).toBe(true);
    expect(canEvaluateRuleJoints(sample, FAULT_JOINTS.lean, RULE.lean.view)).toBe(true);

    const a = createAnalyser({ width: 1000, height: 1000, kind: 'squat' });
    const events: FormEvent[] = [];
    let t = 0;
    const feed = (poses: SidePose[]) => {
      for (const p of poses) {
        events.push(...a.step(cropAnklesOnly(sidePose(p)), t));
        t += FRAME_MS;
      }
    };

    const deepClean: SidePose = { shin: 35, thigh: 100, torso: 32 };
    const shallowLeaning: SidePose = { shin: 22, thigh: 58, torso: 58, heelLift: 0.12 };

    feed(Array.from({ length: 20 }, () => STAND));
    expect(a.framingReady).toBe(true);
    feed([...squatRep(deepClean, 40), ...squatRep(shallowLeaning, 40)]);

    const reps = events.filter((e): e is Extract<FormEvent, { type: 'rep' }> => e.type === 'rep');
    expect(reps).toHaveLength(2);
    expect(reps[0]?.judged).toBe(true);
    expect(reps[0]?.faults).toEqual([]);
    expect(reps[1]?.judged).toBe(true);
    expect(reps[1]?.faults).toContain('depth');
    expect(reps[1]?.faults).toContain('lean');
    expect(reps[1]?.faults).not.toContain('heel');
  });

  it('push-up with cropped ankles suppresses sag/pike while still coaching shallowPush', () => {
    const a = createAnalyser({ width: 1000, height: 1000, kind: 'pushup' });
    const events: FormEvent[] = [];
    let t = 0;
    const feed = (angles: number[], sagOffset = 0) => {
      for (const deg of angles) {
        events.push(...a.step(makePushupPose({ elbowDeg: deg, cropAnkles: true, sagOffset }), t));
        t += FRAME_MS;
      }
    };

    feed(Array.from({ length: 16 }, () => 168));
    expect(a.framingReady).toBe(true);
    feed(sweep(168, 82, 40), 0.08); // deep push-up with sag offset -> sag suppressed because ankles cropped
    feed(sweep(168, 103, 40), 0.08); // shallow push-up -> shallowPush judged, sag still suppressed

    const reps = events.filter((e): e is Extract<FormEvent, { type: 'rep' }> => e.type === 'rep');
    expect(reps).toHaveLength(2);
    expect(reps[0]?.faults).toEqual([]);
    expect(reps[1]?.faults).toContain('shallowPush');
    expect(reps[1]?.faults).not.toContain('sag');
    expect(reps[1]?.faults).not.toContain('pike');
  });
});

describe('V4 Partial-Body Engine — 3D oblique-angle form coaching (35° diagonal)', () => {
  it('activates oblique3d on 35° diagonal squats, counts reps, and judges 3D depth & lean', () => {
    const a = createAnalyser({ width: 1000, height: 1000, kind: 'squat' });
    const events: FormEvent[] = [];
    let t = 0;

    const feedFrame = (thighDeg: number, shinDeg: number, torsoLeanDeg: number) => {
      const { lm, world } = makeObliqueSquatFrame({
        yawDeg: 35,
        thighDeg,
        shinDeg,
        torsoLeanDeg,
      });
      events.push(...a.step(lm, t, world));
      t += FRAME_MS;
    };

    // Warm up > 1.5 s at 35° oblique angle so analyser locks into 3D oblique coaching
    for (let i = 0; i < 55; i++) feedFrame(0, 0, 5);
    expect(a.oblique3d).toBe(true);
    expect(a.framingReady).toBe(true);

    // Rep 1: clean deep squat (thigh 100°, shin 30°, lean 28°)
    for (let i = 0; i <= 45; i++) {
      const d = Math.sin((Math.PI * i) / 45);
      feedFrame(100 * d, 30 * d, 5 + 23 * d);
    }
    for (let i = 0; i < 8; i++) feedFrame(0, 0, 5);

    // Rep 2: shallow + leaning squat (thigh 52°, shin 25° -> knee bends ~77°, hip above knee, lean 58°)
    for (let i = 0; i <= 45; i++) {
      const d = Math.sin((Math.PI * i) / 45);
      feedFrame(52 * d, 25 * d, 5 + 53 * d);
    }
    for (let i = 0; i < 8; i++) feedFrame(0, 0, 5);

    const reps = events.filter((e): e is Extract<FormEvent, { type: 'rep' }> => e.type === 'rep');
    expect(reps).toHaveLength(2);
    expect(reps[0]?.judged).toBe(true);
    expect(reps[0]?.faults).toEqual([]);
    expect(reps[1]?.judged).toBe(true);
    expect(reps[1]?.faults).toContain('depth');
    expect(reps[1]?.faults).toContain('lean');

    const setEv = a.endSet().find((e) => e.type === 'set');
    expect(setEv?.type === 'set' && setEv.mode === 'reps' && setEv.judged).toBe(true);
  });

  it('coaches pushup (sag + shallowPush), pulldown (pullLean), legpress (legShallow), and pushdown (pushShort) at 35° oblique', () => {
    // Push-up at 35° oblique
    const pu = createAnalyser({ width: 1000, height: 1000, kind: 'pushup' });
    const puEvents: FormEvent[] = [];
    let t = 0;
    for (let i = 0; i < 55; i++) {
      const { lm, world } = makeObliquePushupFrame({ yawDeg: 35, elbowDeg: 170 });
      puEvents.push(...pu.step(lm, t, world));
      t += FRAME_MS;
    }
    expect(pu.oblique3d).toBe(true);
    for (const deg of [...sweep(170, 114, 45), 170, 170, 170, 170]) {
      const { lm, world } = makeObliquePushupFrame({ yawDeg: 35, elbowDeg: deg, sagMeters: 0.28 });
      puEvents.push(...pu.step(lm, t, world));
      t += FRAME_MS;
    }
    const puReps = puEvents.filter(
      (e): e is Extract<FormEvent, { type: 'rep' }> => e.type === 'rep'
    );
    expect(puReps).toHaveLength(1);
    expect(puReps[0]?.judged).toBe(true);
    expect(puReps[0]?.faults).toContain('sag');
    expect(puReps[0]?.faults).toContain('shallowPush');

    // Lat Pulldown at 35° oblique
    const pd = createAnalyser({ width: 1000, height: 1000, kind: 'pulldown' });
    const pdEvents: FormEvent[] = [];
    t = 0;
    for (let i = 0; i < 55; i++) {
      const { lm, world } = makeObliqueUpperFrame({ yawDeg: 35, elbowDeg: 165, torsoLeanDeg: 10 });
      pdEvents.push(...pd.step(lm, t, world));
      t += FRAME_MS;
    }
    expect(pd.oblique3d).toBe(true);
    for (const deg of [...sweep(165, 80, 45), 165, 165, 165, 165]) {
      const { lm, world } = makeObliqueUpperFrame({ yawDeg: 35, elbowDeg: deg, torsoLeanDeg: 40 });
      pdEvents.push(...pd.step(lm, t, world));
      t += FRAME_MS;
    }
    const pdReps = pdEvents.filter(
      (e): e is Extract<FormEvent, { type: 'rep' }> => e.type === 'rep'
    );
    expect(pdReps).toHaveLength(1);
    expect(pdReps[0]?.judged).toBe(true);
    expect(pdReps[0]?.faults).toContain('pullLean');

    // Leg Press at 35° oblique
    const lp = createAnalyser({ width: 1000, height: 1000, kind: 'legpress' });
    const lpEvents: FormEvent[] = [];
    t = 0;
    for (let i = 0; i < 55; i++) {
      const { lm, world } = makeObliqueLegPressFrame({ yawDeg: 35, kneeDeg: 168 });
      lpEvents.push(...lp.step(lm, t, world));
      t += FRAME_MS;
    }
    expect(lp.oblique3d).toBe(true);
    for (const deg of [...sweep(168, 114, 45), 168, 168, 168, 168]) {
      const { lm, world } = makeObliqueLegPressFrame({ yawDeg: 35, kneeDeg: deg });
      lpEvents.push(...lp.step(lm, t, world));
      t += FRAME_MS;
    }
    const lpReps = lpEvents.filter(
      (e): e is Extract<FormEvent, { type: 'rep' }> => e.type === 'rep'
    );
    expect(lpReps).toHaveLength(1);
    expect(lpReps[0]?.judged).toBe(true);
    expect(lpReps[0]?.faults).toContain('legShallow');

    // Tricep Pushdown at 35° oblique (rest: 'low', short lockout < 155°)
    const td = createAnalyser({ width: 1000, height: 1000, kind: 'pushdown' });
    const tdEvents: FormEvent[] = [];
    t = 0;
    for (let i = 0; i < 55; i++) {
      const { lm, world } = makeObliqueUpperFrame({ yawDeg: 35, elbowDeg: 75 });
      tdEvents.push(...td.step(lm, t, world));
      t += FRAME_MS;
    }
    expect(td.oblique3d).toBe(true);
    for (const deg of [...sweep(75, 142, 45), 75, 75, 75, 75]) {
      const { lm, world } = makeObliqueUpperFrame({ yawDeg: 35, elbowDeg: deg });
      tdEvents.push(...td.step(lm, t, world));
      t += FRAME_MS;
    }
    const tdReps = tdEvents.filter(
      (e): e is Extract<FormEvent, { type: 'rep' }> => e.type === 'rep'
    );
    expect(tdReps).toHaveLength(1);
    expect(tdReps[0]?.judged).toBe(true);
    expect(tdReps[0]?.faults).toContain('pushShort');
  });
});

describe('V4 Isometric Holds — wallsit & hollowhold', () => {
  it('wallsit ticks seconds in lower-only mode, fires wallHigh above 112°, and ends cleanly when standing', () => {
    const a = createAnalyser({ width: 1000, height: 1000, kind: 'wallsit' });
    const events: FormEvent[] = [];
    let t = 0;

    // Hold solid 92° wall sit (head/arms completely cropped) for ~2.8 s
    for (let i = 0; i < 85; i++) {
      events.push(...a.step(makeLowerOnlySidePose({ kneeDeg: 92, mode: 'wallsit' }), t));
      t += FRAME_MS;
    }
    expect(a.coverageMode).toBe('lower_only');
    expect(events.some((e) => e.type === 'start')).toBe(true);
    const ticks = events.filter((e) => e.type === 'tick');
    expect(ticks.length).toBeGreaterThanOrEqual(2);

    // Slide too high (124° > 112°) for 10 frames -> wallHigh cue
    for (let i = 0; i < 10; i++) {
      events.push(...a.step(makeLowerOnlySidePose({ kneeDeg: 124, mode: 'wallsit' }), t));
      t += FRAME_MS;
    }
    expect(events.some((e) => e.type === 'cue' && e.id === 'wallHigh')).toBe(true);

    // Stand tall (172° > 150°) for > 1.5 s -> set ends cleanly automatically
    for (let i = 0; i < 55; i++) {
      events.push(...a.step(makeLowerOnlySidePose({ kneeDeg: 172, mode: 'wallsit' }), t));
      t += FRAME_MS;
    }
    const setEv = events.find((e) => e.type === 'set');
    expect(setEv?.type).toBe('set');
    if (setEv?.type === 'set' && setEv.mode === 'hold') {
      expect(setEv.seconds).toBeGreaterThanOrEqual(2);
      expect(setEv.counts.wallHigh).toBe(1);
    } else {
      throw new Error('Expected wallsit hold set event');
    }
  });

  it('hollowhold ticks seconds, fires hollowArch when lower back arches, and ends cleanly when sitting up', () => {
    const a = createAnalyser({ width: 1000, height: 1000, kind: 'hollowhold' });
    const events: FormEvent[] = [];
    let t = 0;

    // Good braced hollow dish for ~2.8 s
    for (let i = 0; i < 85; i++) {
      events.push(...a.step(makeHollowPose({ mode: 'good' }), t));
      t += FRAME_MS;
    }
    expect(events.some((e) => e.type === 'start')).toBe(true);
    expect(events.filter((e) => e.type === 'tick').length).toBeGreaterThanOrEqual(2);

    // Arch lower back off the floor for 10 frames -> hollowArch cue
    for (let i = 0; i < 10; i++) {
      events.push(...a.step(makeHollowPose({ mode: 'arch' }), t));
      t += FRAME_MS;
    }
    expect(events.some((e) => e.type === 'cue' && e.id === 'hollowArch')).toBe(true);

    // Sit up out of hollow hold for > 1.5 s -> set ends cleanly automatically
    for (let i = 0; i < 55; i++) {
      events.push(...a.step(makeHollowPose({ mode: 'situp' }), t));
      t += FRAME_MS;
    }
    const setEv = events.find((e) => e.type === 'set');
    expect(setEv?.type).toBe('set');
    if (setEv?.type === 'set' && setEv.mode === 'hold') {
      expect(setEv.seconds).toBeGreaterThanOrEqual(2);
      expect(setEv.counts.hollowArch).toBe(1);
    } else {
      throw new Error('Expected hollowhold hold set event');
    }
  });

  it('hollowhold still tracks and fires hollowArch when ankles are cropped (knee fallback)', () => {
    const a = createAnalyser({ width: 1000, height: 1000, kind: 'hollowhold' });
    const events: FormEvent[] = [];
    let t = 0;
    for (let i = 0; i < 75; i++) {
      events.push(...a.step(makeHollowPose({ mode: 'good', cropAnkles: true }), t));
      t += FRAME_MS;
    }
    expect(events.filter((e) => e.type === 'tick').length).toBeGreaterThanOrEqual(1);
    for (let i = 0; i < 10; i++) {
      events.push(...a.step(makeHollowPose({ mode: 'arch', cropAnkles: true }), t));
      t += FRAME_MS;
    }
    expect(events.some((e) => e.type === 'cue' && e.id === 'hollowArch')).toBe(true);
  });
});
