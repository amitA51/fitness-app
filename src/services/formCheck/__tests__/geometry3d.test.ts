import { describe, expect, it } from 'vitest';
import { type Landmark, P, SIDE_INDEX } from '../geometry';
import {
  type Point3,
  angle3d,
  bestSideAngle3d,
  bodyLineDeviation3d,
  evaluateObliqueView,
  hipBelowKnee3d,
  jointAngle3d,
  torsoLean3d,
} from '../geometry3d';

const RAD = Math.PI / 180;

/** Rotate a 3D point around the vertical Y-axis (simulates moving camera yaw). */
function rotateYPoint(p: Point3, yawDeg: number): Point3 {
  const rad = yawDeg * RAD;
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  return {
    x: p.x * c + p.z * s,
    y: p.y,
    z: -p.x * s + p.z * c,
  };
}

function rotateYWorld(world: readonly Point3[], yawDeg: number): Point3[] {
  return world.map((p) => rotateYPoint(p, yawDeg));
}

function makeEmptyWorld(): Point3[] {
  return Array.from({ length: 33 }, () => ({ x: 0, y: 0, z: 0 }));
}

function makeLandmarksWithVis(visByIndex: Readonly<Record<number, number>>): Landmark[] {
  const lm: Landmark[] = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility: 0.1 }));
  for (const [k, vis] of Object.entries(visByIndex)) {
    lm[Number(k)] = { x: 0.5, y: 0.5, visibility: vis };
  }
  return lm;
}

/** Build a standing skeleton facing the camera (+x right, +y down, z=0). */
function makeStandingWorld(hingeDeg = 0): Point3[] {
  const w = makeEmptyWorld();
  const torsoLen = 0.52;
  const rad = hingeDeg * RAD;
  // Forward hinge leans shoulders toward -z (toward camera when facing +0° yaw) and raises y slightly
  const shY = -torsoLen * Math.cos(rad);
  const shZ = -torsoLen * Math.sin(rad);

  w[P.ls] = { x: 0.2, y: shY, z: shZ };
  w[P.rs] = { x: -0.2, y: shY, z: shZ };
  w[P.lh] = { x: 0.12, y: 0, z: 0 };
  w[P.rh] = { x: -0.12, y: 0, z: 0 };
  w[P.lk] = { x: 0.12, y: 0.42, z: 0 };
  w[P.rk] = { x: -0.12, y: 0.42, z: 0 };
  w[P.la] = { x: 0.12, y: 0.84, z: 0 };
  w[P.ra] = { x: -0.12, y: 0.84, z: 0 };
  return w;
}

/** Build a plank/pushup body along the X axis (shoulders at -0.7, ankles at +0.7). */
function makePlankWorld(opts: {
  hipDropY?: number;
  hipLateralZ?: number;
  shoulderY?: number;
  ankleY?: number;
  flipDirection?: boolean;
}): Point3[] {
  const w = makeEmptyWorld();
  const dir = opts.flipDirection ? -1 : 1;
  const sy = opts.shoulderY ?? 0;
  const ay = opts.ankleY ?? 0;
  const midY = (sy + ay) * 0.5;
  const hy = midY + (opts.hipDropY ?? 0);
  const hz = opts.hipLateralZ ?? 0;

  w[P.ls] = { x: -0.7 * dir, y: sy, z: -0.18 };
  w[P.rs] = { x: -0.7 * dir, y: sy, z: 0.18 };
  w[P.lh] = { x: 0, y: hy, z: hz - 0.14 };
  w[P.rh] = { x: 0, y: hy, z: hz + 0.14 };
  w[P.la] = { x: 0.7 * dir, y: ay, z: -0.1 };
  w[P.ra] = { x: 0.7 * dir, y: ay, z: 0.1 };
  return w;
}

describe('formCheck/geometry3d — angle3d & jointAngle3d', () => {
  it('computes exact 60°, 90°, and 180° angles invariant across camera Y-rotations', () => {
    const yaws = [0, 30, 45, 60, 90] as const;

    // 90° right angle
    const a90: Point3 = { x: 0, y: -1, z: 0 };
    const b90: Point3 = { x: 0, y: 0, z: 0 };
    const c90: Point3 = { x: 0, y: 0, z: -1 };

    // 180° straight line
    const a180: Point3 = { x: 0, y: -0.5, z: 0 };
    const b180: Point3 = { x: 0, y: 0, z: 0 };
    const c180: Point3 = { x: 0, y: 0.5, z: 0 };

    // 60° equilateral triangle angle
    const a60: Point3 = { x: 0, y: -1, z: 0 };
    const b60: Point3 = { x: 0, y: 0, z: 0 };
    const c60: Point3 = { x: Math.sin(60 * RAD), y: -Math.cos(60 * RAD), z: 0 };

    for (const yaw of yaws) {
      expect(
        Math.abs(
          angle3d(rotateYPoint(a90, yaw), rotateYPoint(b90, yaw), rotateYPoint(c90, yaw)) - 90
        )
      ).toBeLessThan(0.5);
      expect(
        Math.abs(
          angle3d(rotateYPoint(a180, yaw), rotateYPoint(b180, yaw), rotateYPoint(c180, yaw)) - 180
        )
      ).toBeLessThan(0.5);
      expect(
        Math.abs(
          angle3d(rotateYPoint(a60, yaw), rotateYPoint(b60, yaw), rotateYPoint(c60, yaw)) - 60
        )
      ).toBeLessThan(0.5);
    }
  });

  it('returns NaN-free fallback for zero-length vectors in angle3d and null in jointAngle3d', () => {
    const origin: Point3 = { x: 0, y: 0, z: 0 };
    expect(angle3d(origin, origin, { x: 1, y: 0, z: 0 })).toBe(180);
    expect(angle3d({ x: Number.NaN, y: 0, z: 0 }, origin, { x: 1, y: 0, z: 0 })).toBe(180);

    const collapsed = makeEmptyWorld();
    expect(jointAngle3d(collapsed, P.lh, P.lk, P.la)).toBeNull();
    expect(jointAngle3d(null, P.lh, P.lk, P.la)).toBeNull();
    expect(jointAngle3d(undefined, P.lh, P.lk, P.la)).toBeNull();
  });
});

describe('formCheck/geometry3d — bestSideAngle3d', () => {
  const LEFT_ELBOW = [P.ls, SIDE_INDEX.l.e, SIDE_INDEX.l.w] as const;
  const RIGHT_ELBOW = [P.rs, SIDE_INDEX.r.e, SIDE_INDEX.r.w] as const;

  function makeAsymmetricArmsWorld(): Point3[] {
    const w = makeEmptyWorld();
    // Left elbow = 90°
    w[P.ls] = { x: 0.2, y: -0.5, z: 0 };
    w[SIDE_INDEX.l.e] = { x: 0.2, y: -0.2, z: 0 };
    w[SIDE_INDEX.l.w] = { x: 0.2, y: -0.2, z: -0.3 };
    // Right elbow = 120°
    w[P.rs] = { x: -0.2, y: -0.5, z: 0 };
    w[SIDE_INDEX.r.e] = { x: -0.2, y: -0.2, z: 0 };
    w[SIDE_INDEX.r.w] = {
      x: -0.2,
      y: -0.2 + 0.3 * Math.cos(60 * RAD),
      z: -0.3 * Math.sin(60 * RAD),
    };
    return w;
  }

  it('picks the better-seen side or averages both when both exceed 0.65 visibility', () => {
    const w = makeAsymmetricArmsWorld();

    // Left much clearer than right (right visible at 0.5 <= 0.65) -> picks left (90°)
    const leftClearer = makeLandmarksWithVis({
      [P.ls]: 0.9,
      [SIDE_INDEX.l.e]: 0.9,
      [SIDE_INDEX.l.w]: 0.85,
      [P.rs]: 0.55,
      [SIDE_INDEX.r.e]: 0.5,
      [SIDE_INDEX.r.w]: 0.5,
    });
    expect(bestSideAngle3d(w, leftClearer, LEFT_ELBOW, RIGHT_ELBOW)).toBeCloseTo(90, 2);

    // Right much clearer than left -> picks right (120°)
    const rightClearer = makeLandmarksWithVis({
      [P.ls]: 0.5,
      [SIDE_INDEX.l.e]: 0.5,
      [SIDE_INDEX.l.w]: 0.5,
      [P.rs]: 0.92,
      [SIDE_INDEX.r.e]: 0.9,
      [SIDE_INDEX.r.w]: 0.88,
    });
    expect(bestSideAngle3d(w, rightClearer, LEFT_ELBOW, RIGHT_ELBOW)).toBeCloseTo(120, 2);

    // Both clearly visible (> 0.65) -> averages 90° and 120° = 105°
    const bothClear = makeLandmarksWithVis({
      [P.ls]: 0.9,
      [SIDE_INDEX.l.e]: 0.85,
      [SIDE_INDEX.l.w]: 0.8,
      [P.rs]: 0.9,
      [SIDE_INDEX.r.e]: 0.85,
      [SIDE_INDEX.r.w]: 0.8,
    });
    expect(bestSideAngle3d(w, bothClear, LEFT_ELBOW, RIGHT_ELBOW)).toBeCloseTo(105, 2);

    // Rotated by 40° oblique yaw: identical 3D average within < 0.5°
    const rotated = rotateYWorld(w, 40);
    expect(
      Math.abs((bestSideAngle3d(rotated, bothClear, LEFT_ELBOW, RIGHT_ELBOW) ?? 0) - 105)
    ).toBeLessThan(0.5);

    // Both sides occluded below minVis -> null
    const occluded = makeLandmarksWithVis({ [P.ls]: 0.2, [P.rs]: 0.2 });
    expect(bestSideAngle3d(w, occluded, LEFT_ELBOW, RIGHT_ELBOW)).toBeNull();

    // Without 2D landmarks -> averages available 3D sides
    expect(bestSideAngle3d(w, null, LEFT_ELBOW, RIGHT_ELBOW)).toBeCloseTo(105, 2);
  });
});

describe('formCheck/geometry3d — torsoLean3d', () => {
  it('measures 0° upright and 45° hinge identically across 0°–90° camera yaw rotations', () => {
    const upright = makeStandingWorld(0);
    const hinge45 = makeStandingWorld(45);

    for (const yaw of [0, 30, 40, 55, 90]) {
      const leanUp = torsoLean3d(rotateYWorld(upright, yaw));
      expect(leanUp).not.toBeNull();
      expect(Math.abs((leanUp ?? 99) - 0)).toBeLessThan(0.5);

      const lean45 = torsoLean3d(rotateYWorld(hinge45, yaw));
      expect(lean45).not.toBeNull();
      expect(Math.abs((lean45 ?? 0) - 45)).toBeLessThan(0.5);
    }
  });

  it('caps horizontal or inverted trunks at 90° and returns null on missing world', () => {
    const horizontal = makeStandingWorld(90);
    expect(torsoLean3d(horizontal)).toBeCloseTo(90, 2);

    const pastHorizontal = makeStandingWorld(105);
    expect(torsoLean3d(pastHorizontal)).toBe(90);

    expect(torsoLean3d(null)).toBeNull();
    expect(torsoLean3d(makeEmptyWorld())).toBeNull();
  });
});

describe('formCheck/geometry3d — evaluateObliqueView', () => {
  it('classifies front, oblique diagonal (25°–65°), and pure side profiles accurately', () => {
    const base = makeStandingWorld(0); // ls.x = +0.2, rs.x = -0.2, z = 0

    // Pure front (0° yaw)
    const front = evaluateObliqueView(rotateYWorld(base, 0));
    expect(front.isOblique).toBe(false);
    expect(front.yawDeg).toBeCloseTo(0, 2);

    // 15° slight turn -> still front, not oblique
    const slight = evaluateObliqueView(rotateYWorld(base, 15));
    expect(slight.isOblique).toBe(false);
    expect(slight.yawDeg).toBeCloseTo(15, 2);

    // 30°, 45°, 55° diagonal phone placements -> oblique!
    for (const yaw of [25, 30, 45, 55, 65]) {
      const info = evaluateObliqueView(rotateYWorld(base, yaw));
      expect(info.isOblique).toBe(true);
      expect(info.yawDeg).toBeCloseTo(yaw, 2);
      // Rotating +yaw moves ls (x=+0.2) to z = -0.2*sin(yaw) < 0 (closer to camera) -> 'L'
      expect(info.preferredSide).toBe('L');
    }

    // Opposite diagonal (-40° yaw) puts right shoulder closer to camera (smaller z) -> 'R'
    const rightCloser = evaluateObliqueView(rotateYWorld(base, -40));
    expect(rightCloser.isOblique).toBe(true);
    expect(rightCloser.yawDeg).toBeCloseTo(40, 2);
    expect(rightCloser.preferredSide).toBe('R');

    // Pure side (90° yaw) -> not oblique
    const side = evaluateObliqueView(rotateYWorld(base, 90));
    expect(side.isOblique).toBe(false);
    expect(side.yawDeg).toBeCloseTo(90, 2);

    // Null / degenerate fallback
    expect(evaluateObliqueView(null)).toEqual({
      isOblique: false,
      yawDeg: 0,
      preferredSide: 'L',
    });
  });
});

describe('formCheck/geometry3d — hipBelowKnee3d', () => {
  it('distinguishes standing, shallow, parallel, and below-parallel squats regardless of yaw', () => {
    const makeSquatPose = (kneeOffsetY: number, kneeForwardZ: number): Point3[] => {
      const w = makeEmptyWorld();
      w[P.lh] = { x: 0.12, y: 0, z: 0 };
      w[P.rh] = { x: -0.12, y: 0, z: 0 };
      w[P.lk] = { x: 0.12, y: kneeOffsetY, z: -kneeForwardZ };
      w[P.rk] = { x: -0.12, y: kneeOffsetY, z: -kneeForwardZ };
      return w;
    };

    const standing = makeSquatPose(0.42, 0);
    const shallow = makeSquatPose(0.21, 0.3637); // thigh length ~0.42, hip 50% of thigh above knee
    const parallel = makeSquatPose(0, 0.42);
    const deep = makeSquatPose(-0.105, 0.4066); // hip below knee (+0.25)

    for (const yaw of [0, 35, 50, 90]) {
      expect(hipBelowKnee3d(rotateYWorld(standing, yaw))).toBeCloseTo(-1.0, 2);
      expect(hipBelowKnee3d(rotateYWorld(shallow, yaw))).toBeCloseTo(-0.5, 2);
      expect(hipBelowKnee3d(rotateYWorld(parallel, yaw))).toBeCloseTo(0, 2);
      expect(hipBelowKnee3d(rotateYWorld(deep, yaw))).toBeCloseTo(0.25, 2);
    }

    // Respects 2D landmark visibility when provided
    const lmLeftOnly = makeLandmarksWithVis({ [P.lh]: 0.9, [P.lk]: 0.9, [P.rh]: 0.1, [P.rk]: 0.1 });
    expect(hipBelowKnee3d(parallel, lmLeftOnly)).toBeCloseTo(0, 2);

    const lmHidden = makeLandmarksWithVis({});
    expect(hipBelowKnee3d(parallel, lmHidden)).toBeNull();
    expect(hipBelowKnee3d(null)).toBeNull();
  });
});

describe('formCheck/geometry3d — bodyLineDeviation3d', () => {
  it('reports 0° on straight horizontal or inclined planks across oblique camera angles', () => {
    const flatPlank = makePlankWorld({ hipDropY: 0 });
    const inclinePushup = makePlankWorld({ shoulderY: -0.4, ankleY: 0, hipDropY: 0 });

    for (const yaw of [0, 35, 55, 90]) {
      expect(bodyLineDeviation3d(rotateYWorld(flatPlank, yaw))).toEqual({ sagDeg: 0, pikeDeg: 0 });
      expect(bodyLineDeviation3d(rotateYWorld(inclinePushup, yaw))).toEqual({
        sagDeg: 0,
        pikeDeg: 0,
      });
    }
  });

  it('detects hip sag and hip pike consistently across 0°–90° yaw and either facing direction', () => {
    // 0.20 m hip drop on 1.4 m shoulder-to-ankle span -> deviation = 2 * atan(0.2 / 0.7) ≈ 31.89°
    const expectedDeg = 2 * Math.atan2(0.2, 0.7) * (180 / Math.PI);

    const saggingRight = makePlankWorld({ hipDropY: 0.2, flipDirection: false });
    const saggingLeft = makePlankWorld({ hipDropY: 0.2, flipDirection: true });
    const piking = makePlankWorld({ hipDropY: -0.2 });

    for (const yaw of [0, 35, 55, 90]) {
      const sagR = bodyLineDeviation3d(rotateYWorld(saggingRight, yaw));
      expect(sagR).not.toBeNull();
      expect(Math.abs((sagR?.sagDeg ?? 0) - expectedDeg)).toBeLessThan(0.5);
      expect(sagR?.pikeDeg).toBe(0);

      const sagL = bodyLineDeviation3d(rotateYWorld(saggingLeft, yaw));
      expect(sagL).not.toBeNull();
      expect(Math.abs((sagL?.sagDeg ?? 0) - expectedDeg)).toBeLessThan(0.5);
      expect(sagL?.pikeDeg).toBe(0);

      const pike = bodyLineDeviation3d(rotateYWorld(piking, yaw));
      expect(pike).not.toBeNull();
      expect(pike?.sagDeg).toBe(0);
      expect(Math.abs((pike?.pikeDeg ?? 0) - expectedDeg)).toBeLessThan(0.5);
    }
  });

  it('ignores pure lateral XZ wobble with zero vertical sag or pike and handles invalid input', () => {
    const lateralOnly = makePlankWorld({ hipDropY: 0, hipLateralZ: 0.12 });
    expect(bodyLineDeviation3d(rotateYWorld(lateralOnly, 35))).toEqual({ sagDeg: 0, pikeDeg: 0 });
    expect(bodyLineDeviation3d(null)).toBeNull();
    expect(bodyLineDeviation3d(makeEmptyWorld())).toBeNull();
  });
});
