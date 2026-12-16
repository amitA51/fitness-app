// ============================================================================
// formCheck/exerciseGuides — biomechanical demonstration & setup library for
// all 43 MoveKind families.
// ----------------------------------------------------------------------------
// Every keyframe is generated with forward/inverse kinematics in a normalized
// [0..100] SVG viewBox so limb lengths stay constant across 60 fps phase
// interpolation and every angle matches the exercise's real biomechanics.
// ============================================================================

import type { CameraView, MoveKind, RuleId } from './rules';

export type StickJointKey =
  | 'head'
  | 'neck'
  | 'shoulderL'
  | 'shoulderR'
  | 'elbowL'
  | 'elbowR'
  | 'wristL'
  | 'wristR'
  | 'hipL'
  | 'hipR'
  | 'kneeL'
  | 'kneeR'
  | 'ankleL'
  | 'ankleR';

export interface Point2D {
  readonly x: number;
  readonly y: number;
}

export type StickJoints = Readonly<Record<StickJointKey, Point2D>>;

export interface BarLine {
  readonly x1: number;
  readonly y1: number;
  readonly x2: number;
  readonly y2: number;
}

export interface BenchRect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface ExercisePhase {
  readonly labelHe: string;
  readonly joints: StickJoints;
  readonly focusJoint?: StickJointKey;
  readonly targetAngleDeg?: number;
  readonly barLine?: BarLine;
  readonly floorY?: number;
  readonly benchRect?: BenchRect;
}

export interface PhonePlacement {
  readonly height: 'floor' | 'waist' | 'chest';
  readonly distanceM: string;
  readonly angleHe: string;
}

export interface MistakeDemo {
  readonly ruleId: RuleId;
  readonly labelHe: string;
  readonly phases: readonly ExercisePhase[];
}

export interface ExerciseGuide {
  readonly kind: MoveKind;
  readonly titleHe: string;
  readonly view: CameraView;
  readonly phonePlacement: PhonePlacement;
  readonly primaryMuscles: readonly string[];
  readonly targetCue: string;
  readonly steps: readonly [string, string, string];
  readonly mistakes: readonly RuleId[];
  readonly phases: readonly ExercisePhase[];
  readonly mistakeDemo?: MistakeDemo;
}

/** Stick-figure skeleton connections for the interactive 60 fps SVG demonstrator. */
export const STICK_BONES: ReadonlyArray<readonly [StickJointKey, StickJointKey]> = [
  ['head', 'neck'],
  ['neck', 'shoulderL'],
  ['neck', 'shoulderR'],
  ['shoulderL', 'shoulderR'],
  ['shoulderL', 'hipL'],
  ['shoulderR', 'hipR'],
  ['hipL', 'hipR'],
  ['shoulderL', 'elbowL'],
  ['elbowL', 'wristL'],
  ['shoulderR', 'elbowR'],
  ['elbowR', 'wristR'],
  ['hipL', 'kneeL'],
  ['kneeL', 'ankleL'],
  ['hipR', 'kneeR'],
  ['kneeR', 'ankleR'],
];

export const STICK_JOINT_KEYS: readonly StickJointKey[] = [
  'head',
  'neck',
  'shoulderL',
  'shoulderR',
  'elbowL',
  'elbowR',
  'wristL',
  'wristR',
  'hipL',
  'hipR',
  'kneeL',
  'kneeR',
  'ankleL',
  'ankleR',
];

/** Linearly interpolate two stick-figure keyframes (`t` clamped to `[0, 1]`). */
export function interpolatePhase(a: ExercisePhase, b: ExercisePhase, t: number): StickJoints {
  const u = Math.min(1, Math.max(0, t));
  const out = {} as Record<StickJointKey, Point2D>;
  for (const k of STICK_JOINT_KEYS) {
    const p = a.joints[k];
    const q = b.joints[k];
    out[k] = {
      x: p.x + (q.x - p.x) * u,
      y: p.y + (q.y - p.y) * u,
    };
  }
  return out;
}

// ============================================================================
// Kinematic pose builders (pure math, guaranteed [0..100] SVG viewBox bounds)
// ============================================================================

const DEG = Math.PI / 180;
const r1 = (n: number): number => Math.round(n * 10) / 10;
const pt = (x: number, y: number): Point2D => ({
  x: r1(Math.min(96, Math.max(4, x))),
  y: r1(Math.min(96, Math.max(4, y))),
});
const shift = (p: Point2D, dx: number, dy: number): Point2D => pt(p.x + dx, p.y + dy);
const ray = (p: Point2D, len: number, deg: number): Point2D =>
  pt(p.x + len * Math.cos(deg * DEG), p.y + len * Math.sin(deg * DEG));

/**
 * Solve the middle joint (elbow or knee) for a 2-bone chain connecting `a` -> `b` -> `c`.
 * `bendSign` (+1 or -1) picks which side of the `a->c` chord the joint bends toward.
 */
function solveTwoBone(
  a: Point2D,
  c: Point2D,
  len1: number,
  len2: number,
  bendSign: 1 | -1
): Point2D {
  const dx = c.x - a.x;
  const dy = c.y - a.y;
  const dist = Math.hypot(dx, dy);
  if (dist < 1e-4) return pt(a.x, a.y + len1);
  const clamped = Math.min(len1 + len2 - 0.1, Math.max(Math.abs(len1 - len2) + 0.1, dist));
  const cosA = (len1 * len1 + clamped * clamped - len2 * len2) / (2 * len1 * clamped);
  const clampedCos = Math.min(1, Math.max(-1, cosA));
  const base = Math.atan2(dy, dx);
  const offset = Math.acos(clampedCos) * bendSign;
  return pt(a.x + len1 * Math.cos(base + offset), a.y + len1 * Math.sin(base + offset));
}

interface SideStandConfig {
  ankleX?: number;
  ankleY?: number;
  scale?: number;
  /** Angle ankle -> knee (deg; -90 = straight up, -70 = shin leaning forward). */
  shinDeg: number;
  /** Angle knee -> hip (deg; -90 = up, 180 = horizontal back, -160 = thigh back-up). */
  thighDeg: number;
  /** Angle hip -> shoulder (deg; -90 = upright, -45 = leaned forward, 0 = horizontal right). */
  torsoDeg: number;
  /** Angle shoulder -> elbow (deg). */
  upperArmDeg: number;
  /** Angle elbow -> wrist (deg). */
  forearmDeg: number;
  /** Optional independent back leg angles from hip (hip -> backKnee -> backAnkle). */
  backLeg?: {
    thighDownDeg: number;
    shinDownDeg: number;
  };
  /** Optional head angle override (defaults to torsoDeg). */
  headDeg?: number;
}

/** Build a proportional side-view standing/hinging figure facing right (+x). */
function sideStand(c: SideStandConfig): StickJoints {
  const s = c.scale ?? 0.9;
  const shin = 19 * s;
  const thigh = 20 * s;
  const torso = 23 * s;
  const neckL = 4.5 * s;
  const headL = 5.5 * s;
  const uArm = 13 * s;
  const fArm = 12 * s;

  const ankleL = pt(c.ankleX ?? 50, c.ankleY ?? 88);
  const kneeL = ray(ankleL, shin, c.shinDeg);
  const hipL = ray(kneeL, thigh, c.thighDeg);
  const shoulderL = ray(hipL, torso, c.torsoDeg);
  const hDeg = c.headDeg ?? c.torsoDeg;
  const neck = ray(shoulderL, neckL, hDeg);
  const head = ray(neck, headL, hDeg);
  const elbowL = ray(shoulderL, uArm, c.upperArmDeg);
  const wristL = ray(elbowL, fArm, c.forearmDeg);

  // Far side gets a small 2.5D depth offset so limbs stay distinct in profile.
  const dx = 2.6;
  const dy = -1.2;
  const shoulderR = shift(shoulderL, dx, dy);
  const elbowR = shift(elbowL, dx, dy);
  const wristR = shift(wristL, dx, dy);
  const hipR = shift(hipL, dx * 0.8, dy * 0.8);

  let kneeR: Point2D;
  let ankleR: Point2D;
  if (c.backLeg) {
    kneeR = ray(hipR, thigh, c.backLeg.thighDownDeg);
    ankleR = ray(kneeR, shin, c.backLeg.shinDownDeg);
  } else {
    kneeR = shift(kneeL, dx, dy);
    ankleR = shift(ankleL, dx, dy);
  }

  return {
    head,
    neck,
    shoulderL,
    shoulderR,
    elbowL,
    elbowR,
    wristL,
    wristR,
    hipL,
    hipR,
    kneeL,
    kneeR,
    ankleL,
    ankleR,
  };
}

/** Build a side-view body line pinned at ankle (left) & hands (right) — push-up, plank, row. */
function sideLine(cfg: {
  ankle: Point2D;
  wrist: Point2D;
  bodyDeg: number;
  scale?: number;
  elbowBend: 1 | -1;
  kneeOnFloor?: boolean;
}): StickJoints {
  const s = cfg.scale ?? 0.84;
  const shin = 18 * s;
  const thigh = 19 * s;
  const torso = 22 * s;
  const neckL = 4.5 * s;
  const headL = 5.5 * s;
  const uArm = 13.5 * s;
  const fArm = 13 * s;

  let ankleL: Point2D;
  let kneeL: Point2D;
  let hipL: Point2D;
  if (cfg.kneeOnFloor) {
    kneeL = cfg.ankle;
    ankleL = ray(kneeL, shin * 0.78, 165);
    hipL = ray(kneeL, thigh, cfg.bodyDeg);
  } else {
    ankleL = cfg.ankle;
    kneeL = ray(ankleL, shin, cfg.bodyDeg);
    hipL = ray(kneeL, thigh, cfg.bodyDeg);
  }
  const shoulderL = ray(hipL, torso, cfg.bodyDeg);
  const neck = ray(shoulderL, neckL, cfg.bodyDeg);
  const head = ray(neck, headL, cfg.bodyDeg);
  const wristL = cfg.wrist;
  const elbowL = solveTwoBone(shoulderL, wristL, uArm, fArm, cfg.elbowBend);

  const dx = 1.8;
  const dy = -1.4;
  return {
    head,
    neck,
    shoulderL,
    shoulderR: shift(shoulderL, dx, dy),
    elbowL,
    elbowR: shift(elbowL, dx, dy),
    wristL,
    wristR: shift(wristL, dx, dy),
    hipL,
    hipR: shift(hipL, dx, dy),
    kneeL,
    kneeR: shift(kneeL, dx, dy),
    ankleL,
    ankleR: shift(ankleL, dx, dy),
  };
}

/** Build a side-view lying supine pose (bridge, bench, skull, leg raise). */
function sideLying(cfg: {
  shoulder: Point2D;
  hip: Point2D;
  knee: Point2D;
  ankle: Point2D;
  elbow: Point2D;
  wrist: Point2D;
  headOffset?: Point2D;
}): StickJoints {
  const ho = cfg.headOffset ?? { x: -8.5, y: -1 };
  const neck = pt(cfg.shoulder.x + ho.x * 0.45, cfg.shoulder.y + ho.y * 0.45);
  const head = pt(cfg.shoulder.x + ho.x, cfg.shoulder.y + ho.y);
  const dx = 1.6;
  const dy = -1.6;
  return {
    head,
    neck,
    shoulderL: cfg.shoulder,
    shoulderR: shift(cfg.shoulder, dx, dy),
    elbowL: cfg.elbow,
    elbowR: shift(cfg.elbow, dx, dy),
    wristL: cfg.wrist,
    wristR: shift(cfg.wrist, dx, dy),
    hipL: cfg.hip,
    hipR: shift(cfg.hip, dx, dy),
    kneeL: cfg.knee,
    kneeR: shift(cfg.knee, dx, dy),
    ankleL: cfg.ankle,
    ankleR: shift(cfg.ankle, dx, dy),
  };
}

interface FrontStandConfig {
  centerX?: number;
  hipY?: number;
  torsoLen?: number;
  shoulderHalf?: number;
  hipHalf?: number;
  ankleSpread?: number;
  kneeSpread?: number;
  ankleY?: number;
  /** Right-arm upper-arm angle from right shoulder (0 = out right, 90 = down, -90 = up). Left mirrors. */
  armUpperDeg: number;
  /** Right-arm forearm angle from right elbow. Left mirrors. */
  armForearmDeg: number;
  shoulderDropY?: number;
  scale?: number;
}

/** Build a symmetric front-view figure facing the camera. */
function frontStand(c: FrontStandConfig): StickJoints {
  const s = c.scale ?? 0.9;
  const cx = c.centerX ?? 50;
  const hipY = c.hipY ?? 51;
  const torso = (c.torsoLen ?? 23) * s;
  const shHalf = (c.shoulderHalf ?? 10) * s;
  const hHalf = (c.hipHalf ?? 7) * s;
  const aSpread = c.ankleSpread ?? 10;
  const kSpread = c.kneeSpread ?? aSpread;
  const ankleY = c.ankleY ?? 88;
  const shY = hipY - torso + (c.shoulderDropY ?? 0);
  const neckY = shY - 3.5 * s;
  const headY = neckY - 6 * s;
  const kneeY = hipY + (ankleY - hipY) * 0.5;
  const uArm = 13 * s;
  const fArm = 12 * s;

  const shoulderR = pt(cx + shHalf, shY);
  const shoulderL = pt(cx - shHalf, shY);
  const elbowR = ray(shoulderR, uArm, c.armUpperDeg);
  const wristR = ray(elbowR, fArm, c.armForearmDeg);
  const elbowL = pt(cx - (elbowR.x - cx), elbowR.y);
  const wristL = pt(cx - (wristR.x - cx), wristR.y);

  return {
    head: pt(cx, headY),
    neck: pt(cx, neckY),
    shoulderL,
    shoulderR,
    elbowL,
    elbowR,
    wristL,
    wristR,
    hipL: pt(cx - hHalf, hipY),
    hipR: pt(cx + hHalf, hipY),
    kneeL: pt(cx - kSpread, kneeY),
    kneeR: pt(cx + kSpread, kneeY),
    ankleL: pt(cx - aSpread, ankleY),
    ankleR: pt(cx + aSpread, ankleY),
  };
}

/** Build a front-view hanging pull-up pose with hands pinned to an overhead bar. */
function frontPullup(barY: number, shoulderY: number, gripHalf = 15): StickJoints {
  const cx = 50;
  const shHalf = 9.5;
  const hHalf = 6.5;
  const torso = 20;
  const thigh = 16;
  const shin = 15;
  const uArm = 13.5;
  const fArm = 13;

  const shoulderL = pt(cx - shHalf, shoulderY);
  const shoulderR = pt(cx + shHalf, shoulderY);
  const wristL = pt(cx - gripHalf, barY);
  const wristR = pt(cx + gripHalf, barY);
  const elbowL = solveTwoBone(shoulderL, wristL, uArm, fArm, -1);
  const elbowR = solveTwoBone(shoulderR, wristR, uArm, fArm, 1);
  const hipY = shoulderY + torso;
  const kneeY = hipY + thigh;
  const ankleY = Math.min(92, kneeY + shin);

  return {
    head: pt(cx, shoulderY - 8.5),
    neck: pt(cx, shoulderY - 3),
    shoulderL,
    shoulderR,
    elbowL,
    elbowR,
    wristL,
    wristR,
    hipL: pt(cx - hHalf, hipY),
    hipR: pt(cx + hHalf, hipY),
    kneeL: pt(cx - hHalf * 0.9, kneeY),
    kneeR: pt(cx + hHalf * 0.9, kneeY),
    ankleL: pt(cx - hHalf * 0.8, ankleY),
    ankleR: pt(cx + hHalf * 0.8, ankleY),
  };
}

/** Build a side-view hanging leg raise with hands pinned on an overhead bar. */
function sideHanging(hipFlexDeg: number): StickJoints {
  const wristL = pt(46, 12);
  const elbowL = pt(46, 23);
  const shoulderL = pt(46, 34);
  const neck = pt(46, 30);
  const head = pt(47.5, 25);
  const hipL = pt(46, 54);
  // 0 deg = straight down (+90), 90 deg = horizontal forward (0).
  const legDeg = 90 - hipFlexDeg;
  const kneeL = ray(hipL, 17, legDeg);
  const ankleL = ray(kneeL, 16, legDeg + 4);
  const dx = 2;
  const dy = -1;
  return {
    head,
    neck,
    shoulderL,
    shoulderR: shift(shoulderL, dx, dy),
    elbowL,
    elbowR: shift(elbowL, dx, dy),
    wristL,
    wristR: shift(wristL, dx, dy),
    hipL,
    hipR: shift(hipL, dx, dy),
    kneeL,
    kneeR: shift(kneeL, dx, dy),
    ankleL,
    ankleR: shift(ankleL, dx, dy),
  };
}

/** Build a side-view dip pose with hands pinned on parallel bars. */
function sideDip(shoulderY: number, leanDeg = -78): StickJoints {
  const wristL = pt(50, 56);
  const shoulderL = pt(50, shoulderY);
  const elbowL = solveTwoBone(shoulderL, wristL, 13, 12.5, 1);
  const neck = ray(shoulderL, 4, leanDeg);
  const head = ray(neck, 5.5, leanDeg);
  const hipL = ray(shoulderL, 20, leanDeg + 180);
  const kneeL = ray(hipL, 15, 78);
  const ankleL = ray(kneeL, 14, 130);
  const dx = 2.4;
  const dy = -1.2;
  return {
    head,
    neck,
    shoulderL,
    shoulderR: shift(shoulderL, dx, dy),
    elbowL,
    elbowR: shift(elbowL, dx, dy),
    wristL,
    wristR: shift(wristL, dx, dy),
    hipL,
    hipR: shift(hipL, dx, dy),
    kneeL,
    kneeR: shift(kneeL, dx, dy),
    ankleL,
    ankleR: shift(ankleL, dx, dy),
  };
}

/** Build a side-view bench press / skullcrusher pose on a flat bench. */
function benchPose(wrist: Point2D, elbowBend: 1 | -1, hipLiftY = 0): StickJoints {
  const shoulder = pt(30, 62);
  const hip = pt(54, 62 - hipLiftY);
  const knee = pt(72, 65 - hipLiftY * 0.25);
  const ankle = pt(74, 86);
  const elbow = solveTwoBone(shoulder, wrist, 13.5, 13, elbowBend);
  return sideLying({
    shoulder,
    hip,
    knee,
    ankle,
    elbow,
    wrist,
    headOffset: { x: -9, y: -1 },
  });
}

const BENCH_RECT: BenchRect = { x: 18, y: 65, width: 46, height: 5 };
const PULLDOWN_SEAT: BenchRect = { x: 26, y: 66, width: 24, height: 5 };
const CABLEROW_BENCH: BenchRect = { x: 20, y: 74, width: 42, height: 5 };
const LEGPRESS_SEAT: BenchRect = { x: 20, y: 75, width: 28, height: 5 };
const LEGEXT_SEAT: BenchRect = { x: 24, y: 62, width: 34, height: 6 };
const LEGCURL_PAD: BenchRect = { x: 18, y: 66, width: 46, height: 6 };

const barAt = (p: Point2D, halfW = 7): BarLine => ({
  x1: r1(Math.max(4, p.x - halfW)),
  y1: p.y,
  x2: r1(Math.min(96, p.x + halfW)),
  y2: p.y,
});

const cableTo = (hand: Point2D, pulley: Point2D): BarLine => ({
  x1: hand.x,
  y1: hand.y,
  x2: pulley.x,
  y2: pulley.y,
});

const sledPlate = (ankle: Point2D): BarLine => ({
  x1: r1(Math.max(4, ankle.x - 6)),
  y1: r1(Math.max(4, ankle.y - 6)),
  x2: r1(Math.min(96, ankle.x + 6)),
  y2: r1(Math.min(96, ankle.y + 6)),
});

/** Build a side-view body line with explicit lower-back sag (for mistake demos). */
function sideLineSag(cfg: {
  ankle: Point2D;
  wrist: Point2D;
  bodyDeg: number;
  hipDropY: number;
  elbowBend: 1 | -1;
}): StickJoints {
  const base = sideLine(cfg);
  return {
    ...base,
    hipL: shift(base.hipL, 0, cfg.hipDropY),
    hipR: shift(base.hipR, 0, cfg.hipDropY),
    kneeL: shift(base.kneeL, 0, cfg.hipDropY * 0.45),
    kneeR: shift(base.kneeR, 0, cfg.hipDropY * 0.45),
  };
}

interface SideSeatedConfig {
  hip?: Point2D;
  knee?: Point2D;
  ankle?: Point2D;
  torsoDeg: number;
  upperArmDeg: number;
  forearmDeg: number;
  scale?: number;
  headDeg?: number;
}

/** Build a proportional side-view seated cable/machine figure facing right (+x). */
function sideSeated(c: SideSeatedConfig): StickJoints {
  const s = c.scale ?? 0.9;
  const torso = 23 * s;
  const neckL = 4.5 * s;
  const headL = 5.5 * s;
  const uArm = 13 * s;
  const fArm = 12 * s;

  const hipL = c.hip ?? pt(36, 63);
  const kneeL = c.knee ?? pt(56, 63);
  const ankleL = c.ankle ?? pt(57, 86);
  const shoulderL = ray(hipL, torso, c.torsoDeg);
  const hDeg = c.headDeg ?? c.torsoDeg;
  const neck = ray(shoulderL, neckL, hDeg);
  const head = ray(neck, headL, hDeg);
  const elbowL = ray(shoulderL, uArm, c.upperArmDeg);
  const wristL = ray(elbowL, fArm, c.forearmDeg);

  const dx = 2.4;
  const dy = -1.2;
  return {
    head,
    neck,
    shoulderL,
    shoulderR: shift(shoulderL, dx, dy),
    elbowL,
    elbowR: shift(elbowL, dx, dy),
    wristL,
    wristR: shift(wristL, dx, dy),
    hipL,
    hipR: shift(hipL, dx * 0.8, dy * 0.8),
    kneeL,
    kneeR: shift(kneeL, dx, dy),
    ankleL,
    ankleR: shift(ankleL, dx, dy),
  };
}

/** Build a side-view face pull pose with elbows held high at shoulder level. */
function sideFacePull(pullT: number): StickJoints {
  const ankleL = pt(42, 88);
  const kneeL = pt(43, 71);
  const hipL = pt(42, 53);
  const shoulderL = pt(41, 32);
  const neck = pt(41, 28);
  const head = pt(41, 22.5);
  // Horizontal abduction + external rotation sweeps elbows back along shoulder height.
  const elbowL = pt(53 - 23 * pullT, 32 - 1.2 * pullT);
  const wristL = pt(64 - 26 * pullT, 31 - 9 * pullT);
  const dx = 2.4;
  const dy = -1.2;
  return {
    head,
    neck,
    shoulderL,
    shoulderR: shift(shoulderL, dx, dy),
    elbowL,
    elbowR: shift(elbowL, dx, dy),
    wristL,
    wristR: shift(wristL, dx, dy),
    hipL,
    hipR: shift(hipL, dx * 0.8, dy * 0.8),
    kneeL,
    kneeR: shift(kneeL, dx, dy),
    ankleL,
    ankleR: shift(ankleL, dx, dy),
  };
}

/** Build a symmetric front-view chest fly with softly bent arms sweeping to midline. */
function frontChestFly(closeT: number): StickJoints {
  const cx = 50;
  const elbowR = pt(73 - 12 * closeT, 34 + 4 * closeT);
  const wristR = pt(85 - 32.5 * closeT, 33 + 3 * closeT);
  return {
    head: pt(cx, 21),
    neck: pt(cx, 27),
    shoulderL: pt(40, 31),
    shoulderR: pt(60, 31),
    elbowL: pt(100 - elbowR.x, elbowR.y),
    elbowR,
    wristL: pt(100 - wristR.x, wristR.y),
    wristR,
    hipL: pt(43.5, 53),
    hipR: pt(56.5, 53),
    kneeL: pt(41, 70),
    kneeR: pt(59, 70),
    ankleL: pt(40, 88),
    ankleR: pt(60, 88),
  };
}

/** Build a side-view 45-degree leg press pose on an angled sled seat. */
function sideLegPress(ankle: Point2D): StickJoints {
  const shoulder = pt(25, 56);
  const hip = pt(42, 72);
  const elbow = pt(34, 67);
  const wrist = pt(44, 71);
  const knee = solveTwoBone(hip, ankle, 22, 21, -1);
  return sideLying({
    shoulder,
    hip,
    knee,
    ankle,
    elbow,
    wrist,
    headOffset: { x: -8, y: -9 },
  });
}

/** Build a side-view seated leg extension pose pivoting the shin around the knee. */
function sideLegExt(shinDeg: number): StickJoints {
  const hipL = pt(34, 59);
  const shoulderL = pt(30, 36);
  const neck = pt(29, 32);
  const head = pt(28, 26);
  const elbowL = pt(35, 48);
  const wristL = pt(42, 60);
  const kneeL = pt(56, 59);
  const ankleL = ray(kneeL, 21, shinDeg);
  const dx = 2.4;
  const dy = -1.2;
  return {
    head,
    neck,
    shoulderL,
    shoulderR: shift(shoulderL, dx, dy),
    elbowL,
    elbowR: shift(elbowL, dx, dy),
    wristL,
    wristR: shift(wristL, dx, dy),
    hipL,
    hipR: shift(hipL, dx * 0.8, dy * 0.8),
    kneeL,
    kneeR: shift(kneeL, dx, dy),
    ankleL,
    ankleR: shift(ankleL, dx, dy),
  };
}

/** Build a side-view prone leg curl pose on a padded bench. */
function sideLegCurl(shinDeg: number): StickJoints {
  const head = pt(16, 58);
  const neck = pt(21, 60);
  const shoulderL = pt(26, 62);
  const elbowL = pt(22, 70);
  const wristL = pt(18, 76);
  const hipL = pt(46, 63);
  const kneeL = pt(65, 64);
  const ankleL = ray(kneeL, 19, shinDeg);
  const dx = 1.8;
  const dy = -1.4;
  return {
    head,
    neck,
    shoulderL,
    shoulderR: shift(shoulderL, dx, dy),
    elbowL,
    elbowR: shift(elbowL, dx, dy),
    wristL,
    wristR: shift(wristL, dx, dy),
    hipL,
    hipR: shift(hipL, dx, dy),
    kneeL,
    kneeR: shift(kneeL, dx, dy),
    ankleL,
    ankleR: shift(ankleL, dx, dy),
  };
}

/** Build a side-view supine floor crunch pose with knees bent. */
function sideCrunch(torsoDeg: number): StickJoints {
  const hipL = pt(48, 82);
  const kneeL = pt(64, 62);
  const ankleL = pt(78, 83);
  const shoulderL = ray(hipL, 22, torsoDeg);
  const neck = ray(shoulderL, 4.5, torsoDeg + 8);
  const head = ray(neck, 5.5, torsoDeg + 14);
  const elbowL = ray(shoulderL, 10, torsoDeg + 56);
  const wristL = ray(head, 4.2, torsoDeg + 64);
  const dx = 1.6;
  const dy = -1.6;
  return {
    head,
    neck,
    shoulderL,
    shoulderR: shift(shoulderL, dx, dy),
    elbowL,
    elbowR: shift(elbowL, dx, dy),
    wristL,
    wristR: shift(wristL, dx, dy),
    hipL,
    hipR: shift(hipL, dx, dy),
    kneeL,
    kneeR: shift(kneeL, dx, dy),
    ankleL,
    ankleR: shift(ankleL, dx, dy),
  };
}

/** Build a side-view isometric wall sit pose with back flat against vertical wall at x=30. */
function sideWallSit(hipY: number): StickJoints {
  const hipL = pt(34, hipY);
  const shoulderL = pt(34, hipY - 23);
  const neck = pt(34, hipY - 27.5);
  const head = pt(34, hipY - 33);
  const ankleL = pt(55, 88);
  const kneeL = solveTwoBone(hipL, ankleL, 21, 21, -1);
  const elbowL = pt(37, hipY - 11);
  const wristL = pt(45, hipY - 7);
  const dx = 2.4;
  const dy = -1.2;
  return {
    head,
    neck,
    shoulderL,
    shoulderR: shift(shoulderL, dx, dy),
    elbowL,
    elbowR: shift(elbowL, dx, dy),
    wristL,
    wristR: shift(wristL, dx, dy),
    hipL,
    hipR: shift(hipL, dx * 0.8, dy * 0.8),
    kneeL,
    kneeR: shift(kneeL, dx, dy),
    ankleL,
    ankleR: shift(ankleL, dx, dy),
  };
}

/** Build a side-view supine hollow-body isometric hold with lower back pressed to floor. */
function sideHollowHold(shoulderLift: number, legLift: number): StickJoints {
  const hipL = pt(48, 82);
  const shoulderL = pt(27, 82 - shoulderLift);
  const neck = pt(23, 79 - shoulderLift);
  const head = pt(19, 75 - shoulderLift);
  const elbowL = pt(15, 76 - shoulderLift);
  const wristL = pt(7, 71 - shoulderLift);
  const kneeL = pt(68, 82 - legLift * 0.45);
  const ankleL = pt(87, 82 - legLift);
  const dx = 1.6;
  const dy = -1.5;
  return {
    head,
    neck,
    shoulderL,
    shoulderR: shift(shoulderL, dx, dy),
    elbowL,
    elbowR: shift(elbowL, dx, dy),
    wristL,
    wristR: shift(wristL, dx, dy),
    hipL,
    hipR: shift(hipL, dx, dy),
    kneeL,
    kneeR: shift(kneeL, dx, dy),
    ankleL,
    ankleR: shift(ankleL, dx, dy),
  };
}

// ============================================================================
// Precomputed poses for cable/bar guides so barLine aligns seamlessly with hands
// ============================================================================

const PULLDOWN_TOP = sideSeated({ torsoDeg: -96, upperArmDeg: -72, forearmDeg: -78 });
const PULLDOWN_MID = sideSeated({ torsoDeg: -102, upperArmDeg: -10, forearmDeg: -76 });
const PULLDOWN_BOT = sideSeated({ torsoDeg: -104, upperArmDeg: 68, forearmDeg: -60 });
const PULLDOWN_BAD_MID = sideSeated({ torsoDeg: -124, upperArmDeg: -22, forearmDeg: -82 });
const PULLDOWN_BAD_BOT = sideSeated({ torsoDeg: -136, upperArmDeg: 28, forearmDeg: -72 });

const CABLEROW_PULLEY = pt(90, 52);
const CABLEROW_EXT = sideSeated({
  hip: pt(34, 70),
  knee: pt(56, 68),
  ankle: pt(76, 75),
  torsoDeg: -84,
  upperArmDeg: 10,
  forearmDeg: 6,
});
const CABLEROW_MID = sideSeated({
  hip: pt(34, 70),
  knee: pt(56, 68),
  ankle: pt(76, 75),
  torsoDeg: -90,
  upperArmDeg: 58,
  forearmDeg: 8,
});
const CABLEROW_PEAK = sideSeated({
  hip: pt(34, 70),
  knee: pt(56, 68),
  ankle: pt(76, 75),
  torsoDeg: -93,
  upperArmDeg: 112,
  forearmDeg: 12,
});

const PUSHDOWN_PULLEY = pt(74, 10);
const PUSHDOWN_TOP = sideStand({
  ankleX: 44,
  shinDeg: -86,
  thighDeg: -94,
  torsoDeg: -80,
  upperArmDeg: 84,
  forearmDeg: -10,
});
const PUSHDOWN_MID = sideStand({
  ankleX: 44,
  shinDeg: -86,
  thighDeg: -94,
  torsoDeg: -80,
  upperArmDeg: 84,
  forearmDeg: 38,
});
const PUSHDOWN_BOT = sideStand({
  ankleX: 44,
  shinDeg: -86,
  thighDeg: -94,
  torsoDeg: -80,
  upperArmDeg: 84,
  forearmDeg: 82,
});
const PUSHDOWN_BAD_MID = sideStand({
  ankleX: 44,
  shinDeg: -86,
  thighDeg: -94,
  torsoDeg: -76,
  upperArmDeg: 50,
  forearmDeg: 40,
});
const PUSHDOWN_BAD_BOT = sideStand({
  ankleX: 44,
  shinDeg: -86,
  thighDeg: -94,
  torsoDeg: -72,
  upperArmDeg: 38,
  forearmDeg: 78,
});

const FACEPULL_PULLEY = pt(90, 28);
const FACEPULL_START = sideFacePull(0);
const FACEPULL_MID = sideFacePull(0.5);
const FACEPULL_PEAK = sideFacePull(1);

// ============================================================================
// Complete 43-family exercise guide catalog
// ============================================================================

export const EXERCISE_GUIDES: Readonly<Record<MoveKind, ExerciseGuide>> = {
  // ---- 1. Squat ----
  squat: {
    kind: 'squat',
    titleHe: 'סקוואט',
    view: 'any',
    phonePlacement: {
      height: 'waist',
      distanceM: '2–3 מ׳',
      angleHe: 'מהצד לבדיקת עומק ונטייה, או מלפנים לבדיקת ברכיים',
    },
    primaryMuscles: ['ארבע-ראשי', 'ישבן', 'ליבה'],
    targetCue: 'ירך מתחת לקו הברך (90° ומטה)',
    steps: [
      'לעמוד ברוחב כתפיים עם בהונות פתוחות מעט החוצה ובטן אסופה.',
      'לשלוח את האגן אחורה ולמטה בשליטה, כשהברכיים עוקבות אחרי קו הבהונות.',
      'לדחוף דרך כל כף הרגל בחזרה לעמידה זקופה ולנעול אגן למעלה.',
    ],
    mistakes: ['valgus', 'depth', 'lean'],
    phases: [
      {
        labelHe: 'עמידת מוצא',
        joints: sideStand({
          shinDeg: -88,
          thighDeg: -92,
          torsoDeg: -90,
          upperArmDeg: 100,
          forearmDeg: -100,
        }),
        barLine: { x1: 42, y1: 27, x2: 58, y2: 27 },
        floorY: 90,
      },
      {
        labelHe: 'ירידה מבוקרת',
        joints: sideStand({
          shinDeg: -72,
          thighDeg: -135,
          torsoDeg: -72,
          upperArmDeg: 112,
          forearmDeg: -88,
        }),
        barLine: { x1: 42, y1: 35, x2: 58, y2: 35 },
        floorY: 90,
      },
      {
        labelHe: 'עומק מלא',
        joints: sideStand({
          shinDeg: -66,
          thighDeg: 176,
          torsoDeg: -62,
          upperArmDeg: 120,
          forearmDeg: -82,
        }),
        focusJoint: 'kneeL',
        targetAngleDeg: 85,
        barLine: { x1: 41, y1: 53, x2: 57, y2: 53 },
        floorY: 90,
      },
      {
        labelHe: 'עלייה ונעילה',
        joints: sideStand({
          shinDeg: -87,
          thighDeg: -93,
          torsoDeg: -90,
          upperArmDeg: 100,
          forearmDeg: -100,
        }),
        barLine: { x1: 42, y1: 27, x2: 58, y2: 27 },
        floorY: 90,
      },
    ],
    mistakeDemo: {
      ruleId: 'valgus',
      labelHe: 'ברכיים קורסות פנימה',
      phases: [
        {
          labelHe: 'עמידת מוצא',
          joints: frontStand({
            hipY: 52,
            ankleY: 88,
            ankleSpread: 13,
            kneeSpread: 13,
            armUpperDeg: 18,
            armForearmDeg: -65,
            scale: 0.88,
          }),
          barLine: { x1: 24, y1: 30, x2: 76, y2: 30 },
          floorY: 90,
        },
        {
          labelHe: 'ברכיים נכנסות פנימה',
          joints: frontStand({
            hipY: 61,
            ankleY: 88,
            ankleSpread: 13,
            kneeSpread: 7.5,
            armUpperDeg: 18,
            armForearmDeg: -65,
            scale: 0.88,
          }),
          barLine: { x1: 24, y1: 39, x2: 76, y2: 39 },
          floorY: 90,
        },
        {
          labelHe: 'נקודת הטעות — ברכיים פנימה',
          joints: frontStand({
            hipY: 68,
            ankleY: 88,
            ankleSpread: 13,
            kneeSpread: 4.5,
            armUpperDeg: 18,
            armForearmDeg: -65,
            scale: 0.88,
          }),
          focusJoint: 'kneeL',
          targetAngleDeg: 85,
          barLine: { x1: 24, y1: 46, x2: 76, y2: 46 },
          floorY: 90,
        },
        {
          labelHe: 'עלייה עם קריסת ברכיים',
          joints: frontStand({
            hipY: 56,
            ankleY: 88,
            ankleSpread: 13,
            kneeSpread: 8.5,
            armUpperDeg: 18,
            armForearmDeg: -65,
            scale: 0.88,
          }),
          barLine: { x1: 24, y1: 34, x2: 76, y2: 34 },
          floorY: 90,
        },
      ],
    },
  },

  // ---- 2. Jump squat ----
  jumpsquat: {
    kind: 'jumpsquat',
    titleHe: 'סקוואט קפיצה',
    view: 'any',
    phonePlacement: {
      height: 'waist',
      distanceM: '2–3 מ׳',
      angleHe: 'מלפנים או מהצד, עם מרווח מעל הראש לקפיצה',
    },
    primaryMuscles: ['ארבע-ראשי', 'ישבן', 'תאומים'],
    targetCue: 'נחיתה רכה עם ברכיים בקו כפות הרגליים',
    steps: [
      'לרדת לחצי סקוואט בשליטה ולהניף את הידיים אחורה לטעינה.',
      'להתפרץ למעלה בקפיצה ישרה תוך יישור מלא של הירך, הברך והקרסול.',
      'לנחות ברכות על כריות כף הרגל ולספוג את הנחיתה ישר לסקוואט הבא.',
    ],
    mistakes: ['valgus'],
    phases: [
      {
        labelHe: 'עמידה',
        joints: frontStand({
          hipY: 54,
          ankleY: 88,
          ankleSpread: 11,
          kneeSpread: 11,
          armUpperDeg: 82,
          armForearmDeg: 88,
          scale: 0.84,
        }),
        floorY: 90,
      },
      {
        labelHe: 'טעינה למטה',
        joints: frontStand({
          hipY: 66,
          ankleY: 88,
          ankleSpread: 12,
          kneeSpread: 13,
          armUpperDeg: 55,
          armForearmDeg: 120,
          scale: 0.84,
        }),
        focusJoint: 'kneeL',
        targetAngleDeg: 100,
        floorY: 90,
      },
      {
        labelHe: 'קפיצה בשיא',
        joints: frontStand({
          hipY: 42,
          ankleY: 76,
          ankleSpread: 9,
          kneeSpread: 9,
          armUpperDeg: -65,
          armForearmDeg: -82,
          scale: 0.84,
        }),
        floorY: 90,
      },
      {
        labelHe: 'נחיתה רכה',
        joints: frontStand({
          hipY: 64,
          ankleY: 88,
          ankleSpread: 12,
          kneeSpread: 13,
          armUpperDeg: 65,
          armForearmDeg: 110,
          scale: 0.84,
        }),
        floorY: 90,
      },
    ],
  },

  // ---- 3. Push-up ----
  pushup: {
    kind: 'pushup',
    titleHe: 'שכיבות סמיכה',
    view: 'side',
    phonePlacement: {
      height: 'floor',
      distanceM: '2 מ׳',
      angleHe: 'מהצד בגובה הרצפה, מהראש עד כפות הרגליים',
    },
    primaryMuscles: ['חזה', 'יד אחורית', 'כתף קדמית'],
    targetCue: 'גוף בקו ישר ומרפק מתחת ל־90°',
    steps: [
      'להציב ידיים מעט רחב מהכתפיים ולכווץ בטן וישבן לקו גוף ישר.',
      'להוריד את החזה לכיוון הרצפה כשהמרפקים נפתחים בזווית נוחה לאחור.',
      'לדחוף את הרצפה בחזרה ליישור ידיים מלא בלי להפיל את האגן.',
    ],
    mistakes: ['sag', 'pike', 'shallowPush'],
    phases: [
      {
        labelHe: 'עמדת מוצא',
        joints: sideLine({
          ankle: pt(16, 84),
          wrist: pt(68, 84),
          bodyDeg: -22,
          elbowBend: -1,
        }),
        floorY: 86,
      },
      {
        labelHe: 'ירידה בשליטה',
        joints: sideLine({
          ankle: pt(16, 84),
          wrist: pt(68, 84),
          bodyDeg: -14,
          elbowBend: -1,
        }),
        floorY: 86,
      },
      {
        labelHe: 'חזה קרוב לרצפה',
        joints: sideLine({
          ankle: pt(16, 84),
          wrist: pt(68, 84),
          bodyDeg: -6,
          elbowBend: -1,
        }),
        focusJoint: 'elbowL',
        targetAngleDeg: 90,
        floorY: 86,
      },
      {
        labelHe: 'דחיפה למעלה',
        joints: sideLine({
          ankle: pt(16, 84),
          wrist: pt(68, 84),
          bodyDeg: -22,
          elbowBend: -1,
        }),
        floorY: 86,
      },
    ],
    mistakeDemo: {
      ruleId: 'sag',
      labelHe: 'גב תחתון שוקע',
      phases: [
        {
          labelHe: 'עמדת מוצא',
          joints: sideLineSag({
            ankle: pt(16, 84),
            wrist: pt(68, 84),
            bodyDeg: -22,
            hipDropY: 4,
            elbowBend: -1,
          }),
          floorY: 86,
        },
        {
          labelHe: 'אגן צונח בירידה',
          joints: sideLineSag({
            ankle: pt(16, 84),
            wrist: pt(68, 84),
            bodyDeg: -14,
            hipDropY: 9,
            elbowBend: -1,
          }),
          floorY: 86,
        },
        {
          labelHe: 'נקודת הטעות — גב שוקע',
          joints: sideLineSag({
            ankle: pt(16, 84),
            wrist: pt(68, 84),
            bodyDeg: -7,
            hipDropY: 11.5,
            elbowBend: -1,
          }),
          focusJoint: 'hipL',
          targetAngleDeg: 152,
          floorY: 86,
        },
        {
          labelHe: 'דחיפה באגן שוקע',
          joints: sideLineSag({
            ankle: pt(16, 84),
            wrist: pt(68, 84),
            bodyDeg: -22,
            hipDropY: 7.5,
            elbowBend: -1,
          }),
          floorY: 86,
        },
      ],
    },
  },

  // ---- 4. Knee push-up ----
  kneepush: {
    kind: 'kneepush',
    titleHe: 'שכיבות סמיכה על הברכיים',
    view: 'side',
    phonePlacement: {
      height: 'floor',
      distanceM: '2 מ׳',
      angleHe: 'מהצד בגובה הרצפה, מהראש עד הברכיים',
    },
    primaryMuscles: ['חזה', 'יד אחורית', 'ליבה'],
    targetCue: 'קו ישר מהכתף לברך וירידה מתחת ל־90°',
    steps: [
      'לעמוד על הברכיים וכפות הידיים, וליישר קו אחיד מהכתפיים עד הברכיים.',
      'לשמור על בטן אסופה ולהוריד את החזה לכיוון הרצפה בשליטה.',
      'לדחוף למעלה עד יישור המרפקים בלי שהאגן בורח אחורה.',
    ],
    mistakes: ['sag', 'pike', 'shallowPush'],
    phases: [
      {
        labelHe: 'מוצא על הברכיים',
        joints: sideLine({
          ankle: pt(28, 84),
          wrist: pt(66, 84),
          bodyDeg: -28,
          elbowBend: -1,
          kneeOnFloor: true,
        }),
        floorY: 86,
      },
      {
        labelHe: 'ירידה חלקה',
        joints: sideLine({
          ankle: pt(28, 84),
          wrist: pt(66, 84),
          bodyDeg: -16,
          elbowBend: -1,
          kneeOnFloor: true,
        }),
        floorY: 86,
      },
      {
        labelHe: 'נקודה נמוכה',
        joints: sideLine({
          ankle: pt(28, 84),
          wrist: pt(66, 84),
          bodyDeg: -7,
          elbowBend: -1,
          kneeOnFloor: true,
        }),
        focusJoint: 'elbowL',
        targetAngleDeg: 90,
        floorY: 86,
      },
    ],
  },

  // ---- 5. RDL ----
  rdl: {
    kind: 'rdl',
    titleHe: 'דדליפט רומני',
    view: 'side',
    phonePlacement: {
      height: 'waist',
      distanceM: '2–3 מ׳',
      angleHe: 'מהצד, כל הגוף בתמונה',
    },
    primaryMuscles: ['ירך אחורית', 'ישבן', 'גב תחתון'],
    targetCue: 'קיפול מהירך ומוט צמוד לרגליים',
    steps: [
      'לעמוד זקוף עם משקל מול הירכיים, שכמות אסופות וכיפוף קל וקבוע בברכיים.',
      'לדחוף את האגן אחורה תוך החלקת המוט צמוד לירכיים ולשוקיים עד מתיחה.',
      'לכווץ את הישבן ולדחוף את האגן קדימה חזרה לעמידה זקופה.',
    ],
    mistakes: ['bar', 'squatty'],
    phases: [
      {
        labelHe: 'עמידת מוצא',
        joints: sideStand({
          shinDeg: -89,
          thighDeg: -91,
          torsoDeg: -90,
          upperArmDeg: 88,
          forearmDeg: 90,
        }),
        barLine: { x1: 44, y1: 54, x2: 58, y2: 54 },
        floorY: 90,
      },
      {
        labelHe: 'קיפול מהירך',
        joints: sideStand({
          shinDeg: -86,
          thighDeg: -108,
          torsoDeg: -42,
          upperArmDeg: 88,
          forearmDeg: 92,
        }),
        barLine: { x1: 48, y1: 64, x2: 62, y2: 64 },
        floorY: 90,
      },
      {
        labelHe: 'מתיחה מלאה',
        joints: sideStand({
          shinDeg: -85,
          thighDeg: -118,
          torsoDeg: -14,
          upperArmDeg: 90,
          forearmDeg: 92,
        }),
        focusJoint: 'hipL',
        targetAngleDeg: 80,
        barLine: { x1: 50, y1: 72, x2: 64, y2: 72 },
        floorY: 90,
      },
      {
        labelHe: 'נעילת אגן',
        joints: sideStand({
          shinDeg: -89,
          thighDeg: -91,
          torsoDeg: -90,
          upperArmDeg: 88,
          forearmDeg: 90,
        }),
        barLine: { x1: 44, y1: 54, x2: 58, y2: 54 },
        floorY: 90,
      },
    ],
  },

  // ---- 6. Deadlift ----
  deadlift: {
    kind: 'deadlift',
    titleHe: 'דדליפט',
    view: 'side',
    phonePlacement: {
      height: 'waist',
      distanceM: '2–3 מ׳',
      angleHe: 'מהצד, מהמוט עד הראש',
    },
    primaryMuscles: ['ירך אחורית', 'ישבן', 'גב תחתון'],
    targetCue: 'מוט צמוד לשוקיים וגב ניטרלי לכל אורך המשיכה',
    steps: [
      'לעמוד כשהמוט מעל אמצע כף הרגל, לאחוז בו ולהדק את הגב הרחב.',
      'לדחוף את הרצפה עם הרגליים ולהרים את המוט צמוד לשוקיים ולירכיים.',
      'לנעול ברכיים וירכיים יחד למעלה, ולהוריד בשליטה באותו מסלול.',
    ],
    mistakes: ['bar'],
    phases: [
      {
        labelHe: 'התארגנות על המוט',
        joints: sideStand({
          shinDeg: -74,
          thighDeg: -142,
          torsoDeg: -34,
          upperArmDeg: 88,
          forearmDeg: 92,
        }),
        focusJoint: 'hipL',
        targetAngleDeg: 75,
        barLine: { x1: 46, y1: 78, x2: 64, y2: 78 },
        floorY: 90,
      },
      {
        labelHe: 'מעבר הברכיים',
        joints: sideStand({
          shinDeg: -84,
          thighDeg: -116,
          torsoDeg: -56,
          upperArmDeg: 88,
          forearmDeg: 92,
        }),
        barLine: { x1: 46, y1: 65, x2: 64, y2: 65 },
        floorY: 90,
      },
      {
        labelHe: 'נעילה זקופה',
        joints: sideStand({
          shinDeg: -89,
          thighDeg: -91,
          torsoDeg: -90,
          upperArmDeg: 88,
          forearmDeg: 90,
        }),
        barLine: { x1: 44, y1: 54, x2: 60, y2: 54 },
        floorY: 90,
      },
    ],
    mistakeDemo: {
      ruleId: 'bar',
      labelHe: 'המוט רחוק מהגוף',
      phases: [
        {
          labelHe: 'נקודת הטעות — מוט רחוק',
          joints: sideStand({
            shinDeg: -74,
            thighDeg: -142,
            torsoDeg: -28,
            upperArmDeg: 58,
            forearmDeg: 66,
          }),
          focusJoint: 'wristL',
          barLine: { x1: 58, y1: 78, x2: 74, y2: 78 },
          floorY: 90,
        },
        {
          labelHe: 'משיכה קדימה מדי',
          joints: sideStand({
            shinDeg: -84,
            thighDeg: -116,
            torsoDeg: -50,
            upperArmDeg: 62,
            forearmDeg: 70,
          }),
          focusJoint: 'wristL',
          barLine: { x1: 57, y1: 65, x2: 73, y2: 65 },
          floorY: 90,
        },
        {
          labelHe: 'נעילה מאוחרת',
          joints: sideStand({
            shinDeg: -89,
            thighDeg: -91,
            torsoDeg: -90,
            upperArmDeg: 80,
            forearmDeg: 84,
          }),
          barLine: { x1: 48, y1: 54, x2: 64, y2: 54 },
          floorY: 90,
        },
      ],
    },
  },

  // ---- 7. Good morning ----
  goodmorning: {
    kind: 'goodmorning',
    titleHe: 'בוקר טוב',
    view: 'side',
    phonePlacement: {
      height: 'waist',
      distanceM: '2–3 מ׳',
      angleHe: 'מהצד, כל הגוף בתמונה',
    },
    primaryMuscles: ['ירך אחורית', 'ישבן', 'זוקפי גב'],
    targetCue: 'קיפול עמוק מהירך עם ברכיים רכות בלבד',
    steps: [
      'להניח מוט על הגב העליון, לכווץ בטן ולשמור על כיפוף קל וקבוע בברכיים.',
      'להטות את הגו קדימה תוך דחיפת האגן אחורה עד שהגו כמעט מקביל לרצפה.',
      'לדחוף את האגן קדימה בעוצמה מבוקרת חזרה לעמידה זקופה.',
    ],
    mistakes: ['squatty'],
    phases: [
      {
        labelHe: 'עמידת מוצא',
        joints: sideStand({
          shinDeg: -89,
          thighDeg: -91,
          torsoDeg: -90,
          upperArmDeg: 105,
          forearmDeg: -95,
        }),
        barLine: { x1: 42, y1: 27, x2: 58, y2: 27 },
        floorY: 90,
      },
      {
        labelHe: 'הטיה אחורית',
        joints: sideStand({
          shinDeg: -86,
          thighDeg: -108,
          torsoDeg: -42,
          upperArmDeg: 145,
          forearmDeg: -45,
        }),
        barLine: { x1: 49, y1: 37, x2: 65, y2: 37 },
        floorY: 90,
      },
      {
        labelHe: 'שיא הקיפול',
        joints: sideStand({
          shinDeg: -85,
          thighDeg: -116,
          torsoDeg: -10,
          upperArmDeg: 170,
          forearmDeg: -10,
        }),
        focusJoint: 'hipL',
        targetAngleDeg: 75,
        barLine: { x1: 53, y1: 50, x2: 69, y2: 50 },
        floorY: 90,
      },
    ],
  },

  // ---- 8. Split squat / Lunge ----
  split: {
    kind: 'split',
    titleHe: 'מכרעים וסקוואט מפוצל',
    view: 'side',
    phonePlacement: {
      height: 'waist',
      distanceM: '2–3 מ׳',
      angleHe: 'מהצד, שתי הרגליים בתמונה',
    },
    primaryMuscles: ['ארבע-ראשי', 'ישבן', 'ירך אחורית'],
    targetCue: 'ברך קדמית ב־90° וגו זקוף',
    steps: [
      'לעמוד בעמידה מפוצלת יציבה, משקל על הרגל הקדמית וגו זקוף.',
      'להוריד את הברך האחורית ישר למטה לכיוון הרצפה עד כ־90° בברך הקדמית.',
      'לדחוף דרך העקב הקדמי חזרה למעלה בלי ליפול קדימה.',
    ],
    mistakes: ['splitDepth', 'splitLean'],
    phases: [
      {
        labelHe: 'עמידה מפוצלת',
        joints: sideStand({
          ankleX: 60,
          shinDeg: -92,
          thighDeg: -102,
          torsoDeg: -90,
          upperArmDeg: 88,
          forearmDeg: 90,
          backLeg: { thighDownDeg: 118, shinDownDeg: 108 },
        }),
        floorY: 90,
      },
      {
        labelHe: 'ירידה ישרה',
        joints: sideStand({
          ankleX: 60,
          shinDeg: -84,
          thighDeg: -136,
          torsoDeg: -82,
          upperArmDeg: 88,
          forearmDeg: 90,
          backLeg: { thighDownDeg: 118, shinDownDeg: 145 },
        }),
        floorY: 90,
      },
      {
        labelHe: 'ברך ב־90°',
        joints: sideStand({
          ankleX: 60,
          shinDeg: -82,
          thighDeg: -172,
          torsoDeg: -80,
          upperArmDeg: 88,
          forearmDeg: 90,
          backLeg: { thighDownDeg: 104, shinDownDeg: 174 },
        }),
        focusJoint: 'kneeL',
        targetAngleDeg: 90,
        floorY: 90,
      },
      {
        labelHe: 'דחיפה דרך העקב',
        joints: sideStand({
          ankleX: 60,
          shinDeg: -92,
          thighDeg: -102,
          torsoDeg: -90,
          upperArmDeg: 88,
          forearmDeg: 90,
          backLeg: { thighDownDeg: 118, shinDownDeg: 108 },
        }),
        floorY: 90,
      },
    ],
  },

  // ---- 9. Glute bridge / Hip thrust ----
  bridge: {
    kind: 'bridge',
    titleHe: 'גשר ישבן והיפ ת׳ראסט',
    view: 'side',
    phonePlacement: {
      height: 'floor',
      distanceM: '2 מ׳',
      angleHe: 'מהצד בגובה הרצפה',
    },
    primaryMuscles: ['ישבן', 'ירך אחורית', 'ליבה'],
    targetCue: 'אגן בקו ישר עם הכתפיים והברכיים (170° ומעלה)',
    steps: [
      'לשכב על הגב עם ברכיים כפופות וכפות רגליים יציבות קרוב לאגן.',
      'לדחוף דרך העקבים ולהרים את האגן עד קו ישר מהכתף ועד הברך.',
      'לעצור לשנייה בכיווץ ישבן מלא ולהוריד בשליטה חזרה למטה.',
    ],
    mistakes: ['bridgeTop'],
    phases: [
      {
        labelHe: 'מוצא בשכיבה',
        joints: sideLying({
          shoulder: pt(24, 82),
          hip: pt(48, 83),
          knee: pt(64, 66),
          ankle: pt(76, 84),
          elbow: pt(34, 84),
          wrist: pt(46, 84),
        }),
        floorY: 86,
      },
      {
        labelHe: 'דחיפת אגן',
        joints: sideLying({
          shoulder: pt(24, 82),
          hip: pt(48, 72),
          knee: pt(66, 62),
          ankle: pt(76, 84),
          elbow: pt(34, 84),
          wrist: pt(46, 84),
        }),
        floorY: 86,
      },
      {
        labelHe: 'נעילה למעלה',
        joints: sideLying({
          shoulder: pt(24, 82),
          hip: pt(47, 68),
          knee: pt(68, 56),
          ankle: pt(76, 84),
          elbow: pt(34, 84),
          wrist: pt(46, 84),
        }),
        focusJoint: 'hipL',
        targetAngleDeg: 175,
        floorY: 86,
      },
    ],
  },

  // ---- 10. Plank ----
  plank: {
    kind: 'plank',
    titleHe: 'פלאנק',
    view: 'side',
    phonePlacement: {
      height: 'floor',
      distanceM: '2 מ׳',
      angleHe: 'מהצד בגובה הרצפה, מהראש עד כפות הרגליים',
    },
    primaryMuscles: ['ליבה', 'כתפיים', 'ישבן'],
    targetCue: 'קו גוף ישר (180°) בלי שקיעת גב או הרמת אגן',
    steps: [
      'להניח מרפקים בדיוק מתחת לכתפיים וליישר את הרגליים לאחור על הבהונות.',
      'לכווץ בטן וישבן ולמשוך את הצלעות פנימה ליצירת קו ישר מהכתף לקרסול.',
      'לנשום רגוע ולהחזיק את הקו היציב בלי לתת לגב התחתון לשקוע.',
    ],
    mistakes: ['sag', 'pike'],
    phases: [
      {
        labelHe: 'כניסה למנח',
        joints: sideLine({
          ankle: pt(16, 82),
          wrist: pt(74, 82),
          bodyDeg: -10,
          elbowBend: 1,
        }),
        floorY: 84,
      },
      {
        labelHe: 'החזקה יציבה',
        joints: sideLine({
          ankle: pt(16, 82),
          wrist: pt(74, 82),
          bodyDeg: -11,
          elbowBend: 1,
        }),
        focusJoint: 'hipL',
        targetAngleDeg: 180,
        floorY: 84,
      },
      {
        labelHe: 'שמירה על בטן אסופה',
        joints: sideLine({
          ankle: pt(16, 82),
          wrist: pt(74, 82),
          bodyDeg: -10,
          elbowBend: 1,
        }),
        focusJoint: 'hipL',
        targetAngleDeg: 180,
        floorY: 84,
      },
    ],
    mistakeDemo: {
      ruleId: 'sag',
      labelHe: 'גב תחתון שוקע',
      phases: [
        {
          labelHe: 'תחילת עייפות בליבה',
          joints: sideLineSag({
            ankle: pt(16, 82),
            wrist: pt(74, 82),
            bodyDeg: -10,
            hipDropY: 4,
            elbowBend: 1,
          }),
          floorY: 84,
        },
        {
          labelHe: 'נקודת הטעות — גב שוקע',
          joints: sideLineSag({
            ankle: pt(16, 82),
            wrist: pt(74, 82),
            bodyDeg: -10,
            hipDropY: 11,
            elbowBend: 1,
          }),
          focusJoint: 'hipL',
          targetAngleDeg: 150,
          floorY: 84,
        },
        {
          labelHe: 'עומס על הגב התחתון',
          joints: sideLineSag({
            ankle: pt(16, 82),
            wrist: pt(74, 82),
            bodyDeg: -10,
            hipDropY: 9.5,
            elbowBend: 1,
          }),
          focusJoint: 'hipL',
          targetAngleDeg: 155,
          floorY: 84,
        },
      ],
    },
  },

  // ---- 11. Side plank ----
  sideplank: {
    kind: 'sideplank',
    titleHe: 'פלאנק צד',
    view: 'any',
    phonePlacement: {
      height: 'floor',
      distanceM: '2 מ׳',
      angleHe: 'מלפנים בגובה הרצפה, כל הגוף בתמונה',
    },
    primaryMuscles: ['אלכסונים', 'ליבה', 'ישבן צידי'],
    targetCue: 'אגן מורם בקו ישר (180°) בלי לשקוע לרצפה',
    steps: [
      'להניח אמה על הרצפה בדיוק מתחת לכתף וליישר את הרגליים זו מעל זו.',
      'להרים את האגן עד שהגוף יוצר קו ישר אחד מהכתף ועד הקרסול.',
      'להחזיק את האגן גבוה ויציב בנשימה סדירה ואז להחליף צד.',
    ],
    mistakes: ['hipDrop'],
    phases: [
      {
        labelHe: 'הרמת אגן',
        joints: {
          head: pt(18, 56),
          neck: pt(23, 59),
          shoulderL: pt(28, 62),
          shoulderR: pt(28, 53),
          elbowL: pt(28, 79),
          wristL: pt(40, 82),
          elbowR: pt(28, 41),
          wristR: pt(28, 30),
          hipL: pt(52, 71),
          hipR: pt(52, 65),
          kneeL: pt(67, 77),
          kneeR: pt(67, 72),
          ankleL: pt(82, 82),
          ankleR: pt(82, 78),
        },
        floorY: 84,
      },
      {
        labelHe: 'קו צד ישר',
        joints: {
          head: pt(17, 54),
          neck: pt(22, 57),
          shoulderL: pt(27, 60),
          shoulderR: pt(27, 51),
          elbowL: pt(27, 79),
          wristL: pt(39, 82),
          elbowR: pt(27, 39),
          wristR: pt(27, 27),
          hipL: pt(52, 69),
          hipR: pt(52, 63),
          kneeL: pt(67, 76),
          kneeR: pt(67, 71),
          ankleL: pt(82, 82),
          ankleR: pt(82, 78),
        },
        focusJoint: 'hipL',
        targetAngleDeg: 180,
        floorY: 84,
      },
      {
        labelHe: 'ייצוב מלא',
        joints: {
          head: pt(17, 54),
          neck: pt(22, 57),
          shoulderL: pt(27, 60),
          shoulderR: pt(27, 51),
          elbowL: pt(27, 79),
          wristL: pt(39, 82),
          elbowR: pt(27, 39),
          wristR: pt(27, 27),
          hipL: pt(52, 69),
          hipR: pt(52, 63),
          kneeL: pt(67, 76),
          kneeR: pt(67, 71),
          ankleL: pt(82, 82),
          ankleR: pt(82, 78),
        },
        focusJoint: 'hipL',
        targetAngleDeg: 180,
        floorY: 84,
      },
    ],
  },

  // ---- 12. Overhead press ----
  press: {
    kind: 'press',
    titleHe: 'לחיצת כתפיים מעל הראש',
    view: 'side',
    phonePlacement: {
      height: 'waist',
      distanceM: '2–3 מ׳',
      angleHe: 'מהצד, מהרגליים עד הידיים מעל הראש',
    },
    primaryMuscles: ['כתפיים', 'יד אחורית', 'ליבה'],
    targetCue: 'נעילת מרפקים מעל הראש (160° ומעלה) בלי קשת בגב',
    steps: [
      'לעמוד יציב עם בטן וישבן מכווצים, והמשקל בגובה הכתפיים ומרפקים מעט קדימה.',
      'לדחוף את המשקל בקו ישר מעל הראש עד יישור מלא של הידיים.',
      'להוריד בשליטה חזרה לגובה הכתפיים בלי להישען אחורה.',
    ],
    mistakes: ['arch', 'lockout'],
    phases: [
      {
        labelHe: 'מוצא בגובה כתפיים',
        joints: sideStand({
          scale: 0.82,
          shinDeg: -89,
          thighDeg: -91,
          torsoDeg: -90,
          upperArmDeg: 78,
          forearmDeg: -65,
        }),
        barLine: { x1: 48, y1: 35, x2: 64, y2: 35 },
        floorY: 90,
      },
      {
        labelHe: 'דחיפה למעלה',
        joints: sideStand({
          scale: 0.82,
          shinDeg: -89,
          thighDeg: -91,
          torsoDeg: -90,
          upperArmDeg: -35,
          forearmDeg: -85,
        }),
        barLine: { x1: 46, y1: 24, x2: 62, y2: 24 },
        floorY: 90,
      },
      {
        labelHe: 'נעילה מעל הראש',
        joints: sideStand({
          scale: 0.82,
          shinDeg: -89,
          thighDeg: -91,
          torsoDeg: -90,
          upperArmDeg: -88,
          forearmDeg: -90,
        }),
        focusJoint: 'elbowL',
        targetAngleDeg: 175,
        barLine: { x1: 42, y1: 16, x2: 58, y2: 16 },
        floorY: 90,
      },
    ],
    mistakeDemo: {
      ruleId: 'arch',
      labelHe: 'קשת בגב התחתון',
      phases: [
        {
          labelHe: 'מוצא בגובה כתפיים',
          joints: sideStand({
            scale: 0.82,
            shinDeg: -89,
            thighDeg: -91,
            torsoDeg: -94,
            upperArmDeg: 78,
            forearmDeg: -65,
          }),
          barLine: { x1: 46, y1: 35, x2: 62, y2: 35 },
          floorY: 90,
        },
        {
          labelHe: 'הישענות לאחור בדחיפה',
          joints: sideStand({
            scale: 0.82,
            shinDeg: -89,
            thighDeg: -91,
            torsoDeg: -112,
            upperArmDeg: -50,
            forearmDeg: -86,
          }),
          barLine: { x1: 38, y1: 25, x2: 54, y2: 25 },
          floorY: 90,
        },
        {
          labelHe: 'נקודת הטעות — קשת בגב',
          joints: sideStand({
            scale: 0.82,
            shinDeg: -89,
            thighDeg: -91,
            torsoDeg: -120,
            upperArmDeg: -86,
            forearmDeg: -90,
          }),
          focusJoint: 'shoulderL',
          targetAngleDeg: 150,
          barLine: { x1: 32, y1: 17, x2: 48, y2: 17 },
          floorY: 90,
        },
      ],
    },
  },

  // ---- 13. Lateral / Front raise ----
  raise: {
    kind: 'raise',
    titleHe: 'הרחקה לצדדים ולפנים',
    view: 'front',
    phonePlacement: {
      height: 'chest',
      distanceM: '2 מ׳',
      angleHe: 'מלפנים בגובה החזה, ראש וזרועות בתמונה',
    },
    primaryMuscles: ['כתף צידית', 'כתף קדמית'],
    targetCue: 'הרמה עד גובה הכתף כשהכתפיים נשארות למטה',
    steps: [
      'לעמוד זקוף עם משקולות בצדי הגוף, כתפיים רפויות ומרפקים רכים.',
      'להרים את הידיים לצדדים עד גובה הכתף בלי למשוך את הכתפיים לאוזניים.',
      'להוריד לאט ובשליטה חזרה לנקודת ההתחלה בלי תנופה.',
    ],
    mistakes: ['shrug'],
    phases: [
      {
        labelHe: 'ידיים רפויות למטה',
        joints: frontStand({
          armUpperDeg: 82,
          armForearmDeg: 88,
        }),
        floorY: 90,
      },
      {
        labelHe: 'עלייה בשליטה',
        joints: frontStand({
          armUpperDeg: 36,
          armForearmDeg: 42,
        }),
        floorY: 90,
      },
      {
        labelHe: 'שיא בגובה הכתף',
        joints: frontStand({
          armUpperDeg: 2,
          armForearmDeg: 8,
        }),
        focusJoint: 'shoulderR',
        targetAngleDeg: 90,
        floorY: 90,
      },
      {
        labelHe: 'ירידה איטית',
        joints: frontStand({
          armUpperDeg: 80,
          armForearmDeg: 86,
        }),
        floorY: 90,
      },
    ],
  },

  // ---- 14. Shrugs ----
  shrugs: {
    kind: 'shrugs',
    titleHe: 'שרוגים',
    view: 'front',
    phonePlacement: {
      height: 'chest',
      distanceM: '2 מ׳',
      angleHe: 'מלפנים בגובה החזה, אוזניים וכתפיים ברורות',
    },
    primaryMuscles: ['טרפז עליון', 'גב עליון'],
    targetCue: 'הרמת כתפיים גבוהה לכיוון האוזניים ועצירה בשיא',
    steps: [
      'לעמוד זקוף בידיים ישרות ואחיזה נוחה, כתפיים רפויות לגמרי.',
      'להרים את הכתפיים ישר למעלה לכיוון האוזניים בלי לכופף מרפקים.',
      'לעצור לשנייה בכיווץ עליון ולהוריד לאט למתיחה מלאה.',
    ],
    mistakes: ['shrugLow'],
    phases: [
      {
        labelHe: 'כתפיים רפויות',
        joints: frontStand({
          armUpperDeg: 86,
          armForearmDeg: 90,
          shoulderDropY: 2.5,
        }),
        floorY: 90,
      },
      {
        labelHe: 'הרמה למעלה',
        joints: frontStand({
          armUpperDeg: 86,
          armForearmDeg: 90,
          shoulderDropY: -3.5,
        }),
        focusJoint: 'shoulderR',
        targetAngleDeg: 70,
        floorY: 90,
      },
      {
        labelHe: 'שחרור מבוקר',
        joints: frontStand({
          armUpperDeg: 86,
          armForearmDeg: 90,
          shoulderDropY: 2.5,
        }),
        floorY: 90,
      },
    ],
  },

  // ---- 15. Curls ----
  curl: {
    kind: 'curl',
    titleHe: 'כפיפות מרפקים',
    view: 'side',
    phonePlacement: {
      height: 'waist',
      distanceM: '2 מ׳',
      angleHe: 'מהצד לבדיקת תנופה ומרפקים',
    },
    primaryMuscles: ['יד קדמית', 'אמות'],
    targetCue: 'מרפקים צמודים לגוף וגו יציב בלי נדנוד',
    steps: [
      'לעמוד זקוף עם בטן אסופה, ידיים ישרות ומרפקים צמודים לצדי הגוף.',
      'לכופף את המרפקים ולהרים את המשקל לכיוון הכתפיים בלי להניף את הגב.',
      'להוריד לאט ובשליטה עד יישור מלא של הידיים.',
    ],
    mistakes: ['elbowDrift', 'swing'],
    phases: [
      {
        labelHe: 'ידיים ישרות',
        joints: sideStand({
          shinDeg: -89,
          thighDeg: -91,
          torsoDeg: -90,
          upperArmDeg: 88,
          forearmDeg: 88,
        }),
        floorY: 90,
      },
      {
        labelHe: 'אמצע כפיפה',
        joints: sideStand({
          shinDeg: -89,
          thighDeg: -91,
          torsoDeg: -90,
          upperArmDeg: 88,
          forearmDeg: 0,
        }),
        floorY: 90,
      },
      {
        labelHe: 'כיווץ עליון',
        joints: sideStand({
          shinDeg: -89,
          thighDeg: -91,
          torsoDeg: -90,
          upperArmDeg: 84,
          forearmDeg: -52,
        }),
        focusJoint: 'elbowL',
        targetAngleDeg: 45,
        floorY: 90,
      },
      {
        labelHe: 'הורדה איטית',
        joints: sideStand({
          shinDeg: -89,
          thighDeg: -91,
          torsoDeg: -90,
          upperArmDeg: 88,
          forearmDeg: 88,
        }),
        floorY: 90,
      },
    ],
    mistakeDemo: {
      ruleId: 'elbowDrift',
      labelHe: 'מרפקים בורחים קדימה',
      phases: [
        {
          labelHe: 'מוצא',
          joints: sideStand({
            shinDeg: -89,
            thighDeg: -91,
            torsoDeg: -90,
            upperArmDeg: 84,
            forearmDeg: 86,
          }),
          floorY: 90,
        },
        {
          labelHe: 'זרוע עולה קדימה',
          joints: sideStand({
            shinDeg: -89,
            thighDeg: -91,
            torsoDeg: -95,
            upperArmDeg: 46,
            forearmDeg: -18,
          }),
          floorY: 90,
        },
        {
          labelHe: 'נקודת הטעות — מרפקים קדימה',
          joints: sideStand({
            shinDeg: -89,
            thighDeg: -91,
            torsoDeg: -98,
            upperArmDeg: 30,
            forearmDeg: -65,
          }),
          focusJoint: 'elbowL',
          targetAngleDeg: 55,
          floorY: 90,
        },
        {
          labelHe: 'הורדה לא יציבה',
          joints: sideStand({
            shinDeg: -89,
            thighDeg: -91,
            torsoDeg: -90,
            upperArmDeg: 78,
            forearmDeg: 82,
          }),
          floorY: 90,
        },
      ],
    },
  },

  // ---- 16. Dips ----
  dip: {
    kind: 'dip',
    titleHe: 'מקבילים',
    view: 'side',
    phonePlacement: {
      height: 'waist',
      distanceM: '2–3 מ׳',
      angleHe: 'מהצד, כתפיים מרפקים ואגן בתמונה',
    },
    primaryMuscles: ['יד אחורית', 'חזה תחתון', 'כתף קדמית'],
    targetCue: 'ירידה עד כ־90° במרפק בלי שהכתף צונחת מדי',
    steps: [
      'להתייצב מעל המקבילים בידיים ישרות וכתפיים דחופות למטה.',
      'לכופף מרפקים ולרדת בשליטה עד זווית ישרה בלי להעמיס על קדמת הכתף.',
      'לדחוף בחזרה למעלה עד יישור מלא של המרפקים.',
    ],
    mistakes: ['dipDeep'],
    phases: [
      {
        labelHe: 'תמיכה עליונה',
        joints: sideDip(32, -84),
        barLine: { x1: 38, y1: 56, x2: 64, y2: 56 },
      },
      {
        labelHe: 'ירידה מבוקרת',
        joints: sideDip(40, -76),
        barLine: { x1: 38, y1: 56, x2: 64, y2: 56 },
      },
      {
        labelHe: 'עומק בטוח (90°)',
        joints: sideDip(46, -72),
        focusJoint: 'elbowL',
        targetAngleDeg: 90,
        barLine: { x1: 38, y1: 56, x2: 64, y2: 56 },
      },
    ],
  },

  // ---- 17. Overhead triceps extension ----
  overhead: {
    kind: 'overhead',
    titleHe: 'פשיטת מרפקים מעל הראש',
    view: 'side',
    phonePlacement: {
      height: 'waist',
      distanceM: '2 מ׳',
      angleHe: 'מהצד, מרפקים וגב בתמונה',
    },
    primaryMuscles: ['יד אחורית', 'ליבה'],
    targetCue: 'זרועות עליונות קרובות לאוזניים וגב ניטרלי',
    steps: [
      'להחזיק משקל מעל הראש בידיים ישרות, מרפקים קרובים לאוזניים ובטן אסופה.',
      'לכופף את המרפקים ולהוריד את המשקל מאחורי הראש בלי להפיל זרועות קדימה.',
      'ליישר את המרפקים חזרה למעלה בלי לקמר את הגב התחתון.',
    ],
    mistakes: ['arch', 'armFwd'],
    phases: [
      {
        labelHe: 'יישור מעל הראש',
        joints: sideStand({
          scale: 0.82,
          shinDeg: -89,
          thighDeg: -91,
          torsoDeg: -90,
          upperArmDeg: -90,
          forearmDeg: -90,
        }),
        floorY: 90,
      },
      {
        labelHe: 'מתיחה מאחורי הראש',
        joints: sideStand({
          scale: 0.82,
          shinDeg: -89,
          thighDeg: -91,
          torsoDeg: -90,
          upperArmDeg: -92,
          forearmDeg: 130,
        }),
        focusJoint: 'elbowL',
        targetAngleDeg: 60,
        floorY: 90,
      },
      {
        labelHe: 'פשיטה מלאה',
        joints: sideStand({
          scale: 0.82,
          shinDeg: -89,
          thighDeg: -91,
          torsoDeg: -90,
          upperArmDeg: -90,
          forearmDeg: -90,
        }),
        floorY: 90,
      },
    ],
  },

  // ---- 18. Pull-up ----
  pullup: {
    kind: 'pullup',
    titleHe: 'מתח',
    view: 'front',
    phonePlacement: {
      height: 'waist',
      distanceM: '2–3 מ׳',
      angleHe: 'מלפנים מוטה מעט למעלה, הידיים על המוט והראש בתמונה',
    },
    primaryMuscles: ['גב רחב', 'יד קדמית', 'גב עליון'],
    targetCue: 'סנטר מעל המוט ויישור מלא למטה (150° ומעלה)',
    steps: [
      'להיתלות מתלייה מלאה בידיים ישרות ולאסוף שכמות מעט למטה.',
      'למשוך מרפקים כלפי מטה עד שהסנטר עובר את גובה המוט.',
      'לרדת לאט ובשליטה עד יישור מלא של המרפקים לפני החזרה הבאה.',
    ],
    mistakes: ['chinUp', 'hangLow'],
    phases: [
      {
        labelHe: 'תלייה מלאה',
        joints: frontPullup(14, 38),
        barLine: { x1: 24, y1: 14, x2: 76, y2: 14 },
      },
      {
        labelHe: 'משיכה למעלה',
        joints: frontPullup(14, 28),
        barLine: { x1: 24, y1: 14, x2: 76, y2: 14 },
      },
      {
        labelHe: 'סנטר מעל המוט',
        joints: frontPullup(14, 20),
        focusJoint: 'elbowR',
        targetAngleDeg: 65,
        barLine: { x1: 24, y1: 14, x2: 76, y2: 14 },
      },
      {
        labelHe: 'חזרה לתלייה',
        joints: frontPullup(14, 38),
        barLine: { x1: 24, y1: 14, x2: 76, y2: 14 },
      },
    ],
    mistakeDemo: {
      ruleId: 'chinUp',
      labelHe: 'חצי תנועה',
      phases: [
        {
          labelHe: 'תלייה מלאה',
          joints: frontPullup(14, 38),
          barLine: { x1: 24, y1: 14, x2: 76, y2: 14 },
        },
        {
          labelHe: 'משיכה קצרה',
          joints: frontPullup(14, 32),
          barLine: { x1: 24, y1: 14, x2: 76, y2: 14 },
        },
        {
          labelHe: 'נקודת הטעות — סנטר מתחת למוט',
          joints: frontPullup(14, 29),
          focusJoint: 'elbowR',
          targetAngleDeg: 115,
          barLine: { x1: 24, y1: 14, x2: 76, y2: 14 },
        },
        {
          labelHe: 'חזרה לתלייה',
          joints: frontPullup(14, 38),
          barLine: { x1: 24, y1: 14, x2: 76, y2: 14 },
        },
      ],
    },
  },

  // ---- 19. Inverted row ----
  row: {
    kind: 'row',
    titleHe: 'חתירה הפוכה',
    view: 'side',
    phonePlacement: {
      height: 'floor',
      distanceM: '2 מ׳',
      angleHe: 'מהצד בגובה נמוך, מהראש עד העקבים',
    },
    primaryMuscles: ['גב אמצעי', 'גב רחב', 'יד קדמית'],
    targetCue: 'חזה אל המוט (מרפק ב־90° ומטה) בגוף ישר',
    steps: [
      'להיתלות מתחת למוט בידיים ישרות, עקבים על הרצפה וגוף ישר ומתוח.',
      'למשוך את החזה אל המוט תוך הצמדת השכמות בלי להפיל את האגן.',
      'להוריד את הגוף לאט עד יישור מלא של הידיים.',
    ],
    mistakes: ['sag', 'rowTop'],
    phases: [
      {
        labelHe: 'תלייה תחת המוט',
        joints: sideLine({
          ankle: pt(16, 84),
          wrist: pt(66, 46),
          bodyDeg: -14,
          elbowBend: 1,
        }),
        barLine: { x1: 58, y1: 46, x2: 74, y2: 46 },
        floorY: 86,
      },
      {
        labelHe: 'משיכה למוט',
        joints: sideLine({
          ankle: pt(16, 84),
          wrist: pt(66, 46),
          bodyDeg: -26,
          elbowBend: 1,
        }),
        barLine: { x1: 58, y1: 46, x2: 74, y2: 46 },
        floorY: 86,
      },
      {
        labelHe: 'חזה נוגע במוט',
        joints: sideLine({
          ankle: pt(16, 84),
          wrist: pt(66, 46),
          bodyDeg: -36,
          elbowBend: 1,
        }),
        focusJoint: 'elbowL',
        targetAngleDeg: 80,
        barLine: { x1: 58, y1: 46, x2: 74, y2: 46 },
        floorY: 86,
      },
    ],
  },

  // ---- 20. Jumping jacks ----
  jacks: {
    kind: 'jacks',
    titleHe: 'קפיצות ג׳ק',
    view: 'front',
    phonePlacement: {
      height: 'waist',
      distanceM: '2–3 מ׳',
      angleHe: 'מלפנים, כל הגוף והידיים מעל הראש בתמונה',
    },
    primaryMuscles: ['לב-ריאה', 'כתפיים', 'תאומים'],
    targetCue: 'פתיחת רגליים רחבה וידיים גבוה מעל הראש',
    steps: [
      'לעמוד זקוף ברגליים צמודות וידיים בצדי הגוף.',
      'לקפוץ לפיסוק רחב מרוחב הכתפיים תוך הרמת הידיים ישר מעל הראש.',
      'לחזור בקפיצה רכה לרגליים צמודות וידיים למטה בקצב רצוף.',
    ],
    mistakes: ['feetOut', 'armsUp'],
    phases: [
      {
        labelHe: 'עמידה סגורה',
        joints: frontStand({
          scale: 0.82,
          hipY: 54,
          ankleSpread: 5,
          kneeSpread: 5,
          armUpperDeg: 85,
          armForearmDeg: 90,
        }),
        floorY: 90,
      },
      {
        labelHe: 'פתיחה חלקית',
        joints: frontStand({
          scale: 0.82,
          hipY: 52,
          ankleSpread: 13,
          kneeSpread: 12,
          armUpperDeg: 8,
          armForearmDeg: 2,
        }),
        floorY: 90,
      },
      {
        labelHe: 'פתיחה מלאה',
        joints: frontStand({
          scale: 0.82,
          hipY: 54,
          ankleSpread: 19,
          kneeSpread: 16,
          armUpperDeg: -65,
          armForearmDeg: -105,
        }),
        focusJoint: 'shoulderR',
        targetAngleDeg: 155,
        floorY: 90,
      },
    ],
  },

  // ---- 21. Calf raise ----
  calf: {
    kind: 'calf',
    titleHe: 'הרמת עקבים',
    view: 'side',
    phonePlacement: {
      height: 'floor',
      distanceM: '2 מ׳',
      angleHe: 'מהצד בגובה נמוך, הרגליים והעקבים ברורים',
    },
    primaryMuscles: ['תאומים', 'סולאוס'],
    targetCue: 'עלייה גבוהה על כריות האצבעות ועצירה בשיא',
    steps: [
      'לעמוד זקוף ברגליים ישרות, משקל מאוזן על כריות כפות הרגליים.',
      'להרים את העקבים גבוה ככל האפשר תוך כיווץ התאומים.',
      'לעצור לשנייה למעלה ולרדת לאט עד מתיחה מלאה.',
    ],
    mistakes: ['calfLow'],
    phases: [
      {
        labelHe: 'עקבים למטה',
        joints: sideStand({
          ankleY: 88,
          shinDeg: -89,
          thighDeg: -91,
          torsoDeg: -90,
          upperArmDeg: 88,
          forearmDeg: 90,
        }),
        floorY: 90,
      },
      {
        labelHe: 'שיא על כריות כף הרגל',
        joints: sideStand({
          ankleY: 81,
          shinDeg: -89,
          thighDeg: -91,
          torsoDeg: -90,
          upperArmDeg: 88,
          forearmDeg: 90,
        }),
        focusJoint: 'ankleL',
        targetAngleDeg: 145,
        floorY: 90,
      },
      {
        labelHe: 'ירידה איטית',
        joints: sideStand({
          ankleY: 88,
          shinDeg: -89,
          thighDeg: -91,
          torsoDeg: -90,
          upperArmDeg: 88,
          forearmDeg: 90,
        }),
        floorY: 90,
      },
    ],
  },

  // ---- 22. Lateral lunge / Cossack ----
  lateral: {
    kind: 'lateral',
    titleHe: 'מכרע צידי וסקוואט קוזאק',
    view: 'front',
    phonePlacement: {
      height: 'waist',
      distanceM: '2–3 מ׳',
      angleHe: 'מלפנים, כל הפיסוק והגו בתמונה',
    },
    primaryMuscles: ['מקרבי ירך', 'ארבע-ראשי', 'ישבן'],
    targetCue: 'ברך כפופה בקו כף הרגל וחזה מורם',
    steps: [
      'לעמוד בפיסוק רחב עם בהונות פתוחות מעט החוצה וחזה מורם.',
      'להעביר משקל לרגל אחת, לכופף אותה ולשלוח אגן אחורה כשהשנייה נשארת ישרה.',
      'לדחוף דרך העקב של הרגל הכפופה חזרה למרכז בלי שהברך תקרוס פנימה.',
    ],
    mistakes: ['sideKnee', 'sideLean'],
    phases: [
      {
        labelHe: 'פיסוק רחב',
        joints: frontStand({
          hipY: 53,
          ankleSpread: 22,
          kneeSpread: 16,
          armUpperDeg: 78,
          armForearmDeg: 105,
        }),
        floorY: 90,
      },
      {
        labelHe: 'מעבר הצידה',
        joints: {
          head: pt(62, 34),
          neck: pt(62, 40),
          shoulderL: pt(53, 44),
          shoulderR: pt(71, 44),
          elbowL: pt(52, 54),
          elbowR: pt(72, 54),
          wristL: pt(58, 52),
          wristR: pt(66, 52),
          hipL: pt(56, 64),
          hipR: pt(68, 64),
          kneeL: pt(42, 76),
          kneeR: pt(73, 74),
          ankleL: pt(26, 88),
          ankleR: pt(72, 88),
        },
        floorY: 90,
      },
      {
        labelHe: 'שיא הירידה הצידית',
        joints: {
          head: pt(64, 42),
          neck: pt(64, 48),
          shoulderL: pt(55, 52),
          shoulderR: pt(73, 52),
          elbowL: pt(54, 62),
          elbowR: pt(74, 62),
          wristL: pt(60, 60),
          wristR: pt(68, 60),
          hipL: pt(58, 72),
          hipR: pt(70, 72),
          kneeL: pt(42, 80),
          kneeR: pt(74, 72),
          ankleL: pt(26, 88),
          ankleR: pt(72, 88),
        },
        focusJoint: 'kneeR',
        targetAngleDeg: 85,
        floorY: 90,
      },
    ],
  },

  // ---- 23. Lying leg raise ----
  legraise: {
    kind: 'legraise',
    titleHe: 'הרמת רגליים בשכיבה',
    view: 'side',
    phonePlacement: {
      height: 'floor',
      distanceM: '2 מ׳',
      angleHe: 'מהצד בגובה הרצפה, מהראש עד כפות הרגליים',
    },
    primaryMuscles: ['בטן תחתונה', 'כופפי ירך'],
    targetCue: 'רגליים ישרות למעלה (זווית ירך 110° ומטה)',
    steps: [
      'לשכב על הגב, להצמיד את הגב התחתון לרצפה וליישר את הרגליים.',
      'להרים את הרגליים הישרות יחד עד לזווית ישרה כמעט מעל האגן.',
      'להוריד לאט ובשליטה בלי שהגב התחתון מתנתק מהרצפה.',
    ],
    mistakes: ['legLow', 'legBend'],
    phases: [
      {
        labelHe: 'שכיבה ישרה',
        joints: sideLying({
          shoulder: pt(22, 82),
          hip: pt(44, 82),
          knee: pt(62, 82),
          ankle: pt(80, 82),
          elbow: pt(33, 83),
          wrist: pt(44, 83),
        }),
        floorY: 85,
      },
      {
        labelHe: 'עלייה ברגליים ישרות',
        joints: sideLying({
          shoulder: pt(22, 82),
          hip: pt(44, 82),
          knee: pt(58, 70),
          ankle: pt(72, 58),
          elbow: pt(33, 83),
          wrist: pt(44, 83),
        }),
        floorY: 85,
      },
      {
        labelHe: 'שיא למעלה (90°)',
        joints: sideLying({
          shoulder: pt(22, 82),
          hip: pt(44, 82),
          knee: pt(45, 64),
          ankle: pt(46, 46),
          elbow: pt(33, 83),
          wrist: pt(44, 83),
        }),
        focusJoint: 'hipL',
        targetAngleDeg: 90,
        floorY: 85,
      },
    ],
  },

  // ---- 24. Bench press ----
  bench: {
    kind: 'bench',
    titleHe: 'לחיצת חזה',
    view: 'side',
    phonePlacement: {
      height: 'waist',
      distanceM: '2 מ׳',
      angleHe: 'מהצד בגובה הספסל, כתפיים ידיים ואגן בתמונה',
    },
    primaryMuscles: ['חזה', 'יד אחורית', 'כתף קדמית'],
    targetCue: 'הורדה איטית ומבוקרת וישבן צמוד לספסל',
    steps: [
      'לשכב על הספסל עם שכמות אסופות, ישבן צמוד וכפות רגליים יציבות ברצפה.',
      'להוריד את המוט או המשקולות לאט אל מרכז החזה בלי להקפיץ.',
      'לדחוף חזרה למעלה בקו אחיד בלי להרים את הישבן מהספסל.',
    ],
    mistakes: ['dropFast', 'hipUp'],
    phases: [
      {
        labelHe: 'יישור מעל החזה',
        joints: benchPose(pt(33, 36), 1),
        barLine: { x1: 27, y1: 36, x2: 39, y2: 36 },
        benchRect: BENCH_RECT,
        floorY: 88,
      },
      {
        labelHe: 'הורדה מבוקרת',
        joints: benchPose(pt(35, 48), 1),
        barLine: { x1: 29, y1: 48, x2: 41, y2: 48 },
        benchRect: BENCH_RECT,
        floorY: 88,
      },
      {
        labelHe: 'מגע מבוקר בחזה',
        joints: benchPose(pt(36, 56), 1),
        focusJoint: 'elbowL',
        targetAngleDeg: 85,
        barLine: { x1: 30, y1: 56, x2: 42, y2: 56 },
        benchRect: BENCH_RECT,
        floorY: 88,
      },
      {
        labelHe: 'דחיפה למעלה',
        joints: benchPose(pt(33, 36), 1),
        barLine: { x1: 27, y1: 36, x2: 39, y2: 36 },
        benchRect: BENCH_RECT,
        floorY: 88,
      },
    ],
    mistakeDemo: {
      ruleId: 'dropFast',
      labelHe: 'הורדה מהירה מדי',
      phases: [
        {
          labelHe: 'מוצא מעל החזה',
          joints: benchPose(pt(33, 36), 1, 0),
          barLine: { x1: 27, y1: 36, x2: 39, y2: 36 },
          benchRect: BENCH_RECT,
          floorY: 88,
        },
        {
          labelHe: 'נפילה מהירה בלי שליטה',
          joints: benchPose(pt(37, 57), 1, 3),
          barLine: { x1: 31, y1: 57, x2: 43, y2: 57 },
          benchRect: BENCH_RECT,
          floorY: 88,
        },
        {
          labelHe: 'נקודת הטעות — הקפצה מהחזה',
          joints: benchPose(pt(38, 62), 1, 7),
          focusJoint: 'elbowL',
          targetAngleDeg: 68,
          barLine: { x1: 32, y1: 62, x2: 44, y2: 62 },
          benchRect: BENCH_RECT,
          floorY: 88,
        },
        {
          labelHe: 'דחיפה מתנופה',
          joints: benchPose(pt(33, 36), 1, 2),
          barLine: { x1: 27, y1: 36, x2: 39, y2: 36 },
          benchRect: BENCH_RECT,
          floorY: 88,
        },
      ],
    },
  },

  // ---- 25. Bent-over row ----
  bentrow: {
    kind: 'bentrow',
    titleHe: 'חתירה בהטיה',
    view: 'side',
    phonePlacement: {
      height: 'waist',
      distanceM: '2–3 מ׳',
      angleHe: 'מהצד; בחתירה ביד אחת — היד העובדת מול הטלפון',
    },
    primaryMuscles: ['גב רחב', 'גב אמצעי', 'יד קדמית'],
    targetCue: 'גב יציב בהטיה ומשיכת מרפקים לאחור (100° ומטה)',
    steps: [
      'להטות את הגו קדימה מהירך בגב ישר, ברכיים רכות וידיים תלויות למטה.',
      'למשוך את המרפקים אחורה לכיוון האגן ולכווץ שכמות בלי להרים את הגו.',
      'להוריד את המשקל בשליטה עד מתיחה מלאה של הידיים.',
    ],
    mistakes: ['torsoRise', 'rowShort'],
    phases: [
      {
        labelHe: 'ידיים תלויות בהטיה',
        joints: sideStand({
          shinDeg: -82,
          thighDeg: -116,
          torsoDeg: -26,
          upperArmDeg: 88,
          forearmDeg: 90,
        }),
        barLine: { x1: 49, y1: 68, x2: 65, y2: 68 },
        floorY: 90,
      },
      {
        labelHe: 'משיכה לאחור',
        joints: sideStand({
          shinDeg: -82,
          thighDeg: -116,
          torsoDeg: -26,
          upperArmDeg: 132,
          forearmDeg: 78,
        }),
        barLine: { x1: 46, y1: 61, x2: 62, y2: 61 },
        floorY: 90,
      },
      {
        labelHe: 'כיווץ שכמות בשיא',
        joints: sideStand({
          shinDeg: -82,
          thighDeg: -116,
          torsoDeg: -26,
          upperArmDeg: 162,
          forearmDeg: 74,
        }),
        focusJoint: 'elbowL',
        targetAngleDeg: 88,
        barLine: { x1: 42, y1: 56, x2: 58, y2: 56 },
        floorY: 90,
      },
    ],
    mistakeDemo: {
      ruleId: 'torsoRise',
      labelHe: 'תנופה מפלג הגוף העליון',
      phases: [
        {
          labelHe: 'הטיה נכונה בהתחלה',
          joints: sideStand({
            shinDeg: -82,
            thighDeg: -116,
            torsoDeg: -26,
            upperArmDeg: 88,
            forearmDeg: 90,
          }),
          barLine: { x1: 49, y1: 68, x2: 65, y2: 68 },
          floorY: 90,
        },
        {
          labelHe: 'הזדקפות תוך כדי משיכה',
          joints: sideStand({
            shinDeg: -86,
            thighDeg: -102,
            torsoDeg: -56,
            upperArmDeg: 120,
            forearmDeg: 82,
          }),
          barLine: { x1: 45, y1: 58, x2: 61, y2: 58 },
          floorY: 90,
        },
        {
          labelHe: 'נקודת הטעות — גב זז',
          joints: sideStand({
            shinDeg: -88,
            thighDeg: -96,
            torsoDeg: -72,
            upperArmDeg: 138,
            forearmDeg: 76,
          }),
          focusJoint: 'shoulderL',
          targetAngleDeg: 155,
          barLine: { x1: 42, y1: 50, x2: 58, y2: 50 },
          floorY: 90,
        },
      ],
    },
  },

  // ---- 26. Kettlebell swing ----
  kb: {
    kind: 'kb',
    titleHe: 'סווינג קטלבל',
    view: 'side',
    phonePlacement: {
      height: 'waist',
      distanceM: '2–3 מ׳',
      angleHe: 'מהצד, כל הגוף ומסלול הקטלבל בתמונה',
    },
    primaryMuscles: ['ישבן', 'ירך אחורית', 'ליבה'],
    targetCue: 'דחיפה חדה מהאגן עד יישור מלא (160° ומעלה)',
    steps: [
      'לדחוף את האגן אחורה בגב ישר ולהעביר את הקטלבל גבוה בין הירכיים.',
      'ליישר את האגן בכיווץ ישבן חד כך שהקטלבל מרחף קדימה לגובה החזה.',
      'לתת לקטלבל ליפול חזרה ולחכות לרגע האחרון לפני קיפול הירך הבא.',
    ],
    mistakes: ['squatty', 'kbArms'],
    phases: [
      {
        labelHe: 'טעינה מהירך',
        joints: sideStand({
          shinDeg: -82,
          thighDeg: -122,
          torsoDeg: -30,
          upperArmDeg: 122,
          forearmDeg: 126,
        }),
        floorY: 90,
      },
      {
        labelHe: 'דחיפת אגן קדימה',
        joints: sideStand({
          shinDeg: -88,
          thighDeg: -96,
          torsoDeg: -82,
          upperArmDeg: 38,
          forearmDeg: 36,
        }),
        floorY: 90,
      },
      {
        labelHe: 'שיא בגובה החזה',
        joints: sideStand({
          shinDeg: -89,
          thighDeg: -91,
          torsoDeg: -90,
          upperArmDeg: 2,
          forearmDeg: 0,
        }),
        focusJoint: 'hipL',
        targetAngleDeg: 175,
        floorY: 90,
      },
    ],
  },

  // ---- 27. Single-leg RDL ----
  slrdl: {
    kind: 'slrdl',
    titleHe: 'דדליפט רומני ברגל אחת',
    view: 'side',
    phonePlacement: {
      height: 'waist',
      distanceM: '2–3 מ׳',
      angleHe: 'מהצד, כל הגוף והרגל האחורית בתמונה',
    },
    primaryMuscles: ['ירך אחורית', 'ישבן', 'ליבה'],
    targetCue: 'אגן מאוזן ורגל אחורית בקו ישר עם הגב (150° ומעלה)',
    steps: [
      'לעמוד על רגל אחת עם ברך רכה, בטן אסופה ואגן ישר קדימה.',
      'לשלוח את הרגל החופשית אחורה ולמעלה תוך הורדת הגו כנדנדה אחת.',
      'לדחוף את האגן קדימה חזרה לעמידה זקופה בלי לפתוח את האגן הצידה.',
    ],
    mistakes: ['hipOpen', 'seesaw'],
    phases: [
      {
        labelHe: 'איזון על רגל אחת',
        joints: sideStand({
          shinDeg: -89,
          thighDeg: -91,
          torsoDeg: -90,
          upperArmDeg: 88,
          forearmDeg: 90,
          backLeg: { thighDownDeg: 105, shinDownDeg: 105 },
        }),
        floorY: 90,
      },
      {
        labelHe: 'תנועת נדנדה',
        joints: sideStand({
          shinDeg: -85,
          thighDeg: -102,
          torsoDeg: -42,
          upperArmDeg: 88,
          forearmDeg: 90,
          backLeg: { thighDownDeg: 138, shinDownDeg: 140 },
        }),
        floorY: 90,
      },
      {
        labelHe: 'קו מקביל לרצפה',
        joints: sideStand({
          shinDeg: -84,
          thighDeg: -108,
          torsoDeg: -6,
          upperArmDeg: 88,
          forearmDeg: 90,
          backLeg: { thighDownDeg: 174, shinDownDeg: 176 },
        }),
        focusJoint: 'hipL',
        targetAngleDeg: 175,
        floorY: 90,
      },
    ],
  },

  // ---- 28. Hanging leg raise ----
  hangraise: {
    kind: 'hangraise',
    titleHe: 'הרמת רגליים בתלייה',
    view: 'side',
    phonePlacement: {
      height: 'waist',
      distanceM: '2–3 מ׳',
      angleHe: 'מהצד, מהידיים על המוט ועד כפות הרגליים',
    },
    primaryMuscles: ['בטן', 'כופפי ירך', 'אחיזה'],
    targetCue: 'ירכיים לפחות לקו מקביל (100° ומטה) בלי נדנוד',
    steps: [
      'להיתלות במוט בגוף יציב ולעצור כל תנודה לפני תחילת התנועה.',
      'להרים רגליים או ברכיים גבוה בעזרת גלגול קל של האגן וכיווץ בטן.',
      'להוריד לאט ובשליטה כדי למנוע נדנוד של הגוף.',
    ],
    mistakes: ['hangHalf', 'hangSwing'],
    phases: [
      {
        labelHe: 'תלייה יציבה',
        joints: sideHanging(0),
        barLine: { x1: 38, y1: 12, x2: 56, y2: 12 },
      },
      {
        labelHe: 'הרמה בשליטה',
        joints: sideHanging(45),
        barLine: { x1: 38, y1: 12, x2: 56, y2: 12 },
      },
      {
        labelHe: 'שיא (ירכיים מקבילות)',
        joints: sideHanging(92),
        focusJoint: 'hipL',
        targetAngleDeg: 88,
        barLine: { x1: 38, y1: 12, x2: 56, y2: 12 },
      },
    ],
  },

  // ---- 29. Upright row ----
  upright: {
    kind: 'upright',
    titleHe: 'חתירה אנכית',
    view: 'front',
    phonePlacement: {
      height: 'chest',
      distanceM: '2 מ׳',
      angleHe: 'מלפנים, כתפיים ומרפקים בתמונה',
    },
    primaryMuscles: ['כתף צידית', 'טרפז עליון'],
    targetCue: 'משיכה צמודה לגוף עם מרפקים עד גובה הכתף בלבד',
    steps: [
      'לעמוד זקוף באחיזה ברוחב כתפיים, משקל צמוד לקדמת הירכיים.',
      'למשוך את המרפקים לצדדים ולמעלה עד גובה הכתף, בלי לעבור אותו.',
      'להוריד לאט ובשליטה לאורך הגוף חזרה לנקודת המוצא.',
    ],
    mistakes: ['elbowHigh'],
    phases: [
      {
        labelHe: 'ידיים למטה',
        joints: frontStand({
          armUpperDeg: 88,
          armForearmDeg: 95,
        }),
        barLine: { x1: 38, y1: 54, x2: 62, y2: 54 },
        floorY: 90,
      },
      {
        labelHe: 'משיכה לאורך הגוף',
        joints: frontStand({
          armUpperDeg: 45,
          armForearmDeg: 135,
        }),
        barLine: { x1: 38, y1: 45, x2: 62, y2: 45 },
        floorY: 90,
      },
      {
        labelHe: 'מרפקים בגובה הכתף',
        joints: frontStand({
          armUpperDeg: 4,
          armForearmDeg: 148,
        }),
        focusJoint: 'elbowR',
        targetAngleDeg: 75,
        barLine: { x1: 38, y1: 37, x2: 62, y2: 37 },
        floorY: 90,
      },
    ],
  },

  // ---- 30. Rear-delt fly ----
  fly: {
    kind: 'fly',
    titleHe: 'הרחקה אחורית בהטיה',
    view: 'side',
    phonePlacement: {
      height: 'waist',
      distanceM: '2–3 מ׳',
      angleHe: 'מהצד, הגו והזרועות בתמונה',
    },
    primaryMuscles: ['כתף אחורית', 'גב עליון'],
    targetCue: 'פתיחה עד גובה הכתף עם גו יציב לגמרי',
    steps: [
      'להטות את הגו קדימה בגב ישר עד קרוב למקביל לרצפה, ידיים תלויות.',
      'לפתוח את הידיים רחב לצדדים עד גובה הכתף במרפקים רכים בלי להניף גב.',
      'להוריד לאט ובשליטה חזרה מתחת לכתפיים.',
    ],
    mistakes: ['torsoRise', 'flyLow'],
    phases: [
      {
        labelHe: 'ידיים תלויות בהטיה',
        joints: sideStand({
          shinDeg: -84,
          thighDeg: -116,
          torsoDeg: -16,
          upperArmDeg: 90,
          forearmDeg: 92,
        }),
        floorY: 90,
      },
      {
        labelHe: 'פתיחה לצדדים',
        joints: sideStand({
          shinDeg: -84,
          thighDeg: -116,
          torsoDeg: -16,
          upperArmDeg: 138,
          forearmDeg: 144,
        }),
        floorY: 90,
      },
      {
        labelHe: 'שיא בגובה הכתף',
        joints: sideStand({
          shinDeg: -84,
          thighDeg: -116,
          torsoDeg: -16,
          upperArmDeg: 175,
          forearmDeg: 178,
        }),
        focusJoint: 'shoulderL',
        targetAngleDeg: 90,
        floorY: 90,
      },
    ],
  },

  // ---- 31. Tricep kickback ----
  kickback: {
    kind: 'kickback',
    titleHe: 'קיק-בק ליד אחורית',
    view: 'side',
    phonePlacement: {
      height: 'waist',
      distanceM: '2 מ׳',
      angleHe: 'מהצד של היד העובדת',
    },
    primaryMuscles: ['יד אחורית'],
    targetCue: 'זרוע עליונה צמודה ויישור מלא של המרפק (155° ומעלה)',
    steps: [
      'להטות את הגו קדימה בגב ישר ולהצמיד את הזרוע העליונה מקביל לגוף.',
      'ליישר את המרפק לאחור עד כיווץ מלא של היד האחורית בלי להזיז את הכתף.',
      'להחזיר את האמה בשליטה ל־90° בלי לנדנד את הזרוע העליונה.',
    ],
    mistakes: ['armSwing', 'kickShort'],
    phases: [
      {
        labelHe: 'מוצא ב־90°',
        joints: sideStand({
          shinDeg: -82,
          thighDeg: -114,
          torsoDeg: -22,
          upperArmDeg: 162,
          forearmDeg: 74,
        }),
        floorY: 90,
      },
      {
        labelHe: 'פשיטה לאחור',
        joints: sideStand({
          shinDeg: -82,
          thighDeg: -114,
          torsoDeg: -22,
          upperArmDeg: 162,
          forearmDeg: 120,
        }),
        floorY: 90,
      },
      {
        labelHe: 'יישור מלא בשיא',
        joints: sideStand({
          shinDeg: -82,
          thighDeg: -114,
          torsoDeg: -22,
          upperArmDeg: 162,
          forearmDeg: 164,
        }),
        focusJoint: 'elbowL',
        targetAngleDeg: 170,
        floorY: 90,
      },
    ],
  },

  // ---- 32. Skullcrusher ----
  skull: {
    kind: 'skull',
    titleHe: 'לחיצה צרפתית',
    view: 'side',
    phonePlacement: {
      height: 'waist',
      distanceM: '2 מ׳',
      angleHe: 'מהצד בגובה הספסל, הראש והידיים בתמונה',
    },
    primaryMuscles: ['יד אחורית'],
    targetCue: 'זרועות עליונות קבועות והורדה איטית לכיוון המצח',
    steps: [
      'לשכב על הספסל ולהרים את המוט בידיים ישרות מעל הכתפיים.',
      'לכופף רק את המרפקים ולהוריד לאט לכיוון המצח בזרוע עליונה יציבה.',
      'ליישר את המרפקים בחזרה למעלה בלי להניף את הכתפיים.',
    ],
    mistakes: ['armSwing', 'dropFast'],
    phases: [
      {
        labelHe: 'ידיים ישרות למעלה',
        joints: benchPose(pt(29, 36), -1),
        barLine: { x1: 24, y1: 36, x2: 34, y2: 36 },
        benchRect: BENCH_RECT,
        floorY: 88,
      },
      {
        labelHe: 'הורדה איטית למצח',
        joints: benchPose(pt(24, 46), -1),
        barLine: { x1: 19, y1: 46, x2: 29, y2: 46 },
        benchRect: BENCH_RECT,
        floorY: 88,
      },
      {
        labelHe: 'מתיחה במרפק (70°)',
        joints: benchPose(pt(20, 56), -1),
        focusJoint: 'elbowL',
        targetAngleDeg: 70,
        barLine: { x1: 15, y1: 56, x2: 25, y2: 56 },
        benchRect: BENCH_RECT,
        floorY: 88,
      },
      {
        labelHe: 'פשיטה בחזרה למעלה',
        joints: benchPose(pt(29, 36), -1),
        barLine: { x1: 24, y1: 36, x2: 34, y2: 36 },
        benchRect: BENCH_RECT,
        floorY: 88,
      },
    ],
  },

  // ---- 33. Lat pulldown ----
  pulldown: {
    kind: 'pulldown',
    titleHe: 'משיכת פולי עליון',
    view: 'side',
    phonePlacement: {
      height: 'chest',
      distanceM: '1.5–2 מ׳',
      angleHe: 'מהצד בגובה הכתפיים, פלג גוף עליון וידיים בתמונה',
    },
    primaryMuscles: ['גב רחב', 'גב עליון', 'יד קדמית'],
    targetCue: 'משיכת מרפקים למטה לקו הצלעות בגו יציב',
    steps: [
      'לשבת עם הירכיים מקובעות מתחת לכרית ולאחוז במוט מעל הראש בידיים ישרות.',
      'להישען מעט לאחור, להוריד שכמות ולמשוך את המרפקים למטה עד קו החזה העליון.',
      'לעצור לשנייה בכיווץ הגב ולהחזיר את המוט לאט מעלה עד מתיחה מלאה.',
    ],
    mistakes: ['pullLean', 'pullShort'],
    phases: [
      {
        labelHe: 'מתיחה מלאה למעלה',
        joints: PULLDOWN_TOP,
        barLine: barAt(PULLDOWN_TOP.wristL, 8),
        benchRect: PULLDOWN_SEAT,
        floorY: 90,
      },
      {
        labelHe: 'משיכת מרפקים למטה',
        joints: PULLDOWN_MID,
        barLine: barAt(PULLDOWN_MID.wristL, 8),
        benchRect: PULLDOWN_SEAT,
        floorY: 90,
      },
      {
        labelHe: 'שיא מול החזה העליון',
        joints: PULLDOWN_BOT,
        focusJoint: 'elbowL',
        targetAngleDeg: 85,
        barLine: barAt(PULLDOWN_BOT.wristL, 8),
        benchRect: PULLDOWN_SEAT,
        floorY: 90,
      },
      {
        labelHe: 'החזרה מבוקרת למעלה',
        joints: PULLDOWN_TOP,
        barLine: barAt(PULLDOWN_TOP.wristL, 8),
        benchRect: PULLDOWN_SEAT,
        floorY: 90,
      },
    ],
    mistakeDemo: {
      ruleId: 'pullLean',
      labelHe: 'נטייה אחורה מוגזמת',
      phases: [
        {
          labelHe: 'מוצא ישר',
          joints: PULLDOWN_TOP,
          barLine: barAt(PULLDOWN_TOP.wristL, 8),
          benchRect: PULLDOWN_SEAT,
          floorY: 90,
        },
        {
          labelHe: 'הישענות מוגזמת לאחור',
          joints: PULLDOWN_BAD_MID,
          barLine: barAt(PULLDOWN_BAD_MID.wristL, 8),
          benchRect: PULLDOWN_SEAT,
          floorY: 90,
        },
        {
          labelHe: 'נקודת הטעות — נטייה אחורה',
          joints: PULLDOWN_BAD_BOT,
          focusJoint: 'shoulderL',
          targetAngleDeg: 135,
          barLine: barAt(PULLDOWN_BAD_BOT.wristL, 8),
          benchRect: PULLDOWN_SEAT,
          floorY: 90,
        },
        {
          labelHe: 'חזרה מתנופה',
          joints: PULLDOWN_TOP,
          barLine: barAt(PULLDOWN_TOP.wristL, 8),
          benchRect: PULLDOWN_SEAT,
          floorY: 90,
        },
      ],
    },
  },

  // ---- 34. Seated cable row ----
  cablerow: {
    kind: 'cablerow',
    titleHe: 'חתירה בכבל בישיבה',
    view: 'side',
    phonePlacement: {
      height: 'waist',
      distanceM: '1.5–2 מ׳',
      angleHe: 'מהצד בגובה המושב, פלג הגוף העליון והזרועות בתמונה',
    },
    primaryMuscles: ['גב אמצעי', 'גב רחב', 'יד קדמית'],
    targetCue: 'גו זקוף ויציב ומשיכת מרפקים לאחור עד הצלעות',
    steps: [
      'לשבת זקוף עם ברכיים כפופות קלות, כפות רגליים יציבות וזרועות ישרות קדימה.',
      'למשוך את המרפקים לאחור צמוד לצלעות ולקרב את השכמות בלי להתנדנד אחורה.',
      'להחזיר את הידיות קדימה בשליטה עד מתיחה מלאה של השכמות.',
    ],
    mistakes: ['rowLean', 'cableRowShort'],
    phases: [
      {
        labelHe: 'מתיחה קדימה',
        joints: CABLEROW_EXT,
        barLine: cableTo(CABLEROW_EXT.wristL, CABLEROW_PULLEY),
        benchRect: CABLEROW_BENCH,
        floorY: 90,
      },
      {
        labelHe: 'משיכה מהשכמות',
        joints: CABLEROW_MID,
        barLine: cableTo(CABLEROW_MID.wristL, CABLEROW_PULLEY),
        benchRect: CABLEROW_BENCH,
        floorY: 90,
      },
      {
        labelHe: 'כיווץ בשיא מול הצלעות',
        joints: CABLEROW_PEAK,
        focusJoint: 'elbowL',
        targetAngleDeg: 85,
        barLine: cableTo(CABLEROW_PEAK.wristL, CABLEROW_PULLEY),
        benchRect: CABLEROW_BENCH,
        floorY: 90,
      },
      {
        labelHe: 'החזרה איטית קדימה',
        joints: CABLEROW_EXT,
        barLine: cableTo(CABLEROW_EXT.wristL, CABLEROW_PULLEY),
        benchRect: CABLEROW_BENCH,
        floorY: 90,
      },
    ],
  },

  // ---- 35. Tricep pushdown ----
  pushdown: {
    kind: 'pushdown',
    titleHe: 'פשיטת מרפקים בכבל',
    view: 'side',
    phonePlacement: {
      height: 'chest',
      distanceM: '1.5 מ׳',
      angleHe: 'מהצד בגובה המרפקים, פלג גוף עליון וזרועות בתמונה',
    },
    primaryMuscles: ['יד אחורית', 'אמות'],
    targetCue: 'מרפקים צמודים לצלעות ופשיטה מלאה למטה (155° ומעלה)',
    steps: [
      'לעמוד בהטיה קלה קדימה עם בטן אסופה ולהצמיד את המרפקים לצדי הגוף.',
      'לדחוף את הידיות כלפי מטה עד יישור מלא של המרפקים בלי להזיז את הכתפיים.',
      'להחזיר את האמות בשליטה מעלה עד כ־90° תוך שמירה על מרפקים מקובעים.',
    ],
    mistakes: ['pushElbow', 'pushShort'],
    phases: [
      {
        labelHe: 'מוצא ב־90° במרפק',
        joints: PUSHDOWN_TOP,
        barLine: cableTo(PUSHDOWN_TOP.wristL, PUSHDOWN_PULLEY),
        floorY: 90,
      },
      {
        labelHe: 'דחיפה מבוקרת למטה',
        joints: PUSHDOWN_MID,
        barLine: cableTo(PUSHDOWN_MID.wristL, PUSHDOWN_PULLEY),
        floorY: 90,
      },
      {
        labelHe: 'נעילה מלאה בתחתית',
        joints: PUSHDOWN_BOT,
        focusJoint: 'elbowL',
        targetAngleDeg: 172,
        barLine: cableTo(PUSHDOWN_BOT.wristL, PUSHDOWN_PULLEY),
        floorY: 90,
      },
      {
        labelHe: 'עלייה איטית ל־90°',
        joints: PUSHDOWN_TOP,
        barLine: cableTo(PUSHDOWN_TOP.wristL, PUSHDOWN_PULLEY),
        floorY: 90,
      },
    ],
    mistakeDemo: {
      ruleId: 'pushElbow',
      labelHe: 'מרפקים זזים קדימה',
      phases: [
        {
          labelHe: 'מוצא',
          joints: PUSHDOWN_TOP,
          barLine: cableTo(PUSHDOWN_TOP.wristL, PUSHDOWN_PULLEY),
          floorY: 90,
        },
        {
          labelHe: 'מרפקים בורחים לפנים',
          joints: PUSHDOWN_BAD_MID,
          barLine: cableTo(PUSHDOWN_BAD_MID.wristL, PUSHDOWN_PULLEY),
          floorY: 90,
        },
        {
          labelHe: 'נקודת הטעות — מרפקים קדימה',
          joints: PUSHDOWN_BAD_BOT,
          focusJoint: 'elbowL',
          targetAngleDeg: 138,
          barLine: cableTo(PUSHDOWN_BAD_BOT.wristL, PUSHDOWN_PULLEY),
          floorY: 90,
        },
        {
          labelHe: 'עלייה לא יציבה',
          joints: PUSHDOWN_TOP,
          barLine: cableTo(PUSHDOWN_TOP.wristL, PUSHDOWN_PULLEY),
          floorY: 90,
        },
      ],
    },
  },

  // ---- 36. Face pull ----
  facepull: {
    kind: 'facepull',
    titleHe: 'פייס פול בכבל',
    view: 'side',
    phonePlacement: {
      height: 'chest',
      distanceM: '1.5 מ׳',
      angleHe: 'מהצד בגובה הכתפיים, כתפיים מרפקים וידיים בתמונה',
    },
    primaryMuscles: ['כתף אחורית', 'מסובבי כתף', 'גב עליון'],
    targetCue: 'מרפקים בגובה הכתפיים ומשיכת החבל אל צדי האוזניים',
    steps: [
      'לעמוד יציב מול הכבל בגובה הפנים, לאחוז בחבל וליישר את הידיים קדימה.',
      'למשוך את החבל אל המצח והאוזניים כשהמרפקים נשארים גבוהים בקו הכתפיים.',
      'לסובב את כפות הידיים מעט לאחור בשיא ולהחזיר קדימה בשליטה.',
    ],
    mistakes: ['faceLow', 'faceShort'],
    phases: [
      {
        labelHe: 'ידיים ישרות קדימה',
        joints: FACEPULL_START,
        barLine: cableTo(FACEPULL_START.wristL, FACEPULL_PULLEY),
        floorY: 90,
      },
      {
        labelHe: 'משיכה במרפקים גבוהים',
        joints: FACEPULL_MID,
        barLine: cableTo(FACEPULL_MID.wristL, FACEPULL_PULLEY),
        floorY: 90,
      },
      {
        labelHe: 'שיא מול האוזניים',
        joints: FACEPULL_PEAK,
        focusJoint: 'elbowL',
        targetAngleDeg: 82,
        barLine: cableTo(FACEPULL_PEAK.wristL, FACEPULL_PULLEY),
        floorY: 90,
      },
      {
        labelHe: 'חזרה מבוקרת קדימה',
        joints: FACEPULL_START,
        barLine: cableTo(FACEPULL_START.wristL, FACEPULL_PULLEY),
        floorY: 90,
      },
    ],
  },

  // ---- 37. Chest fly ----
  chestfly: {
    kind: 'chestfly',
    titleHe: 'פרפר חזה בכבל או מכונה',
    view: 'front',
    phonePlacement: {
      height: 'chest',
      distanceM: '2 מ׳',
      angleHe: 'מלפנים בגובה החזה, שתי הזרועות הפתוחות בתמונה',
    },
    primaryMuscles: ['חזה', 'כתף קדמית'],
    targetCue: 'כיפוף קל וקבוע במרפקים וסגירה מלאה מול מרכז החזה',
    steps: [
      'לעמוד או לשבת זקוף מול המצלמה עם בית חזה מורם וזרועות פתוחות לצדדים.',
      'לשמור על מרפקים רכים וקבועים ולקרב את הידיים בקשת רחבה אל מול מרכז החזה.',
      'להחזיק כיווץ חזה לשנייה ולפתוח חזרה בשליטה בלי לכופף את המרפקים פנימה.',
    ],
    mistakes: ['flyBend', 'flyShort'],
    phases: [
      {
        labelHe: 'פתיחה רחבה',
        joints: frontChestFly(0),
        floorY: 90,
      },
      {
        labelHe: 'סגירה בקשת רחבה',
        joints: frontChestFly(0.5),
        floorY: 90,
      },
      {
        labelHe: 'כיווץ מול מרכז החזה',
        joints: frontChestFly(1),
        focusJoint: 'shoulderR',
        targetAngleDeg: 135,
        floorY: 90,
      },
      {
        labelHe: 'פתיחה מבוקרת',
        joints: frontChestFly(0),
        floorY: 90,
      },
    ],
  },

  // ---- 38. Leg press ----
  legpress: {
    kind: 'legpress',
    titleHe: 'לחיצת רגליים במכונה',
    view: 'side',
    phonePlacement: {
      height: 'floor',
      distanceM: '1.5–2 מ׳',
      angleHe: 'מהצד בגובה נמוך, האגן הברך והקרסול בתמונה',
    },
    primaryMuscles: ['ארבע-ראשי', 'ישבן', 'ירך אחורית'],
    targetCue: 'ירידה מבוקרת ל־90° בברך בלי לנעול ברכיים למעלה',
    steps: [
      'להצמיד את הגב התחתון והישבן למושב ולהניח כפות רגליים יציבות על המשטח.',
      'להוריד את המשטח בשליטה עד שהברכיים מגיעות לכ־90° בלי להרים את האגן.',
      'לדחוף דרך כל כף הרגל מעלה ולעצור מעט לפני נעילה מלאה של הברכיים.',
    ],
    mistakes: ['legShallow', 'legLock'],
    phases: [
      {
        labelHe: 'מוצא בברכיים רכות',
        joints: sideLegPress(pt(74, 42)),
        barLine: sledPlate(pt(74, 42)),
        benchRect: LEGPRESS_SEAT,
        floorY: 90,
      },
      {
        labelHe: 'ירידה בשליטה',
        joints: sideLegPress(pt(68, 48)),
        barLine: sledPlate(pt(68, 48)),
        benchRect: LEGPRESS_SEAT,
        floorY: 90,
      },
      {
        labelHe: 'עומק מלא (90°)',
        joints: sideLegPress(pt(64, 52)),
        focusJoint: 'kneeL',
        targetAngleDeg: 90,
        barLine: sledPlate(pt(64, 52)),
        benchRect: LEGPRESS_SEAT,
        floorY: 90,
      },
      {
        labelHe: 'דחיפה בלי נעילה',
        joints: sideLegPress(pt(74, 42)),
        barLine: sledPlate(pt(74, 42)),
        benchRect: LEGPRESS_SEAT,
        floorY: 90,
      },
    ],
    mistakeDemo: {
      ruleId: 'legShallow',
      labelHe: 'ירידה חלקית מדי',
      phases: [
        {
          labelHe: 'מוצא',
          joints: sideLegPress(pt(74, 42)),
          barLine: sledPlate(pt(74, 42)),
          benchRect: LEGPRESS_SEAT,
          floorY: 90,
        },
        {
          labelHe: 'ירידה קצרה מדי',
          joints: sideLegPress(pt(71, 45)),
          barLine: sledPlate(pt(71, 45)),
          benchRect: LEGPRESS_SEAT,
          floorY: 90,
        },
        {
          labelHe: 'נקודת הטעות — ירידה חלקית',
          joints: sideLegPress(pt(70, 46)),
          focusJoint: 'kneeL',
          targetAngleDeg: 128,
          barLine: sledPlate(pt(70, 46)),
          benchRect: LEGPRESS_SEAT,
          floorY: 90,
        },
        {
          labelHe: 'דחיפה מחצי טווח',
          joints: sideLegPress(pt(74, 42)),
          barLine: sledPlate(pt(74, 42)),
          benchRect: LEGPRESS_SEAT,
          floorY: 90,
        },
      ],
    },
  },

  // ---- 39. Leg extension ----
  legext: {
    kind: 'legext',
    titleHe: 'פשיטת ברכיים במכונה',
    view: 'side',
    phonePlacement: {
      height: 'floor',
      distanceM: '1.5–2 מ׳',
      angleHe: 'מהצד בגובה המושב, הירך הברך והקרסול בתמונה',
    },
    primaryMuscles: ['ארבע-ראשי'],
    targetCue: 'פשיטת ברך מלאה למעלה (155° ומעלה) והורדה איטית',
    steps: [
      'לשבת צמוד למשענת, ליישר את ציר הברך עם ציר המכונה ולאחוז בידיות הצד.',
      'ליישר את השוקיים למעלה בשליטה עד כיווץ מלא של שריר הארבע־ראשי.',
      'לעצור לשנייה בראש התנועה ולהוריד לאט בחזרה ל־90° בלי להפיל את המשקל.',
    ],
    mistakes: ['extShort'],
    phases: [
      {
        labelHe: 'מוצא ב־90°',
        joints: sideLegExt(90),
        benchRect: LEGEXT_SEAT,
        floorY: 90,
      },
      {
        labelHe: 'עלייה בשליטה',
        joints: sideLegExt(45),
        benchRect: LEGEXT_SEAT,
        floorY: 90,
      },
      {
        labelHe: 'יישור מלא למעלה',
        joints: sideLegExt(6),
        focusJoint: 'kneeL',
        targetAngleDeg: 170,
        benchRect: LEGEXT_SEAT,
        floorY: 90,
      },
      {
        labelHe: 'הורדה איטית',
        joints: sideLegExt(90),
        benchRect: LEGEXT_SEAT,
        floorY: 90,
      },
    ],
  },

  // ---- 40. Leg curl ----
  legcurl: {
    kind: 'legcurl',
    titleHe: 'כפיפת ברכיים במכונה',
    view: 'side',
    phonePlacement: {
      height: 'waist',
      distanceM: '1.5–2 מ׳',
      angleHe: 'מהצד בגובה המיטה או המושב, האגן הברך והקרסול בתמונה',
    },
    primaryMuscles: ['ירך אחורית', 'תאומים'],
    targetCue: 'אגן צמוד לכרית וכפיפת עקבים מעבר ל־90°',
    steps: [
      'לשכב על הבטן על הכרית, להצמיד את האגן למשטח ולאחוז בידיות היטב.',
      'לכופף את הברכיים ולהביא את העקבים לכיוון הישבן בלי להרים את האגן.',
      'לעצור לרגע בשיא הכיווץ ולהחזיר את השוקיים לאט עד כמעט יישור מלא.',
    ],
    mistakes: ['curlHip', 'curlShort'],
    phases: [
      {
        labelHe: 'רגליים ישרות',
        joints: sideLegCurl(12),
        benchRect: LEGCURL_PAD,
        floorY: 88,
      },
      {
        labelHe: 'כפיפה בשליטה',
        joints: sideLegCurl(-45),
        benchRect: LEGCURL_PAD,
        floorY: 88,
      },
      {
        labelHe: 'עקבים לכיוון הישבן',
        joints: sideLegCurl(-105),
        focusJoint: 'kneeL',
        targetAngleDeg: 78,
        benchRect: LEGCURL_PAD,
        floorY: 88,
      },
      {
        labelHe: 'הורדה מבוקרת',
        joints: sideLegCurl(12),
        benchRect: LEGCURL_PAD,
        floorY: 88,
      },
    ],
  },

  // ---- 41. Crunch ----
  crunch: {
    kind: 'crunch',
    titleHe: 'כפיפות בטן',
    view: 'side',
    phonePlacement: {
      height: 'floor',
      distanceM: '2 מ׳',
      angleHe: 'מהצד בגובה הרצפה, הגב האגן והברכיים בתמונה',
    },
    primaryMuscles: ['בטן ישרה', 'ליבה'],
    targetCue: 'ניתוק השכמות מהמזרן בשליטה והורדה איטית',
    steps: [
      'לשכב על הגב עם ברכיים כפופות, כפות רגליים על הרצפה וידיים מאחורי האוזניים.',
      'לנשוף, לנתק את השכמות מהמזרן ולקרב את הצלעות לכיוון האגן בלי למשוך את הצוואר.',
      'לעצור לרגע בשיא הכיווץ ולרדת לאט חוליה אחר חוליה חזרה למזרן.',
    ],
    mistakes: ['crunchShort', 'crunchFast'],
    phases: [
      {
        labelHe: 'שכיבה על המזרן',
        joints: sideCrunch(-176),
        floorY: 86,
      },
      {
        labelHe: 'ניתוק שכמות',
        joints: sideCrunch(-152),
        floorY: 86,
      },
      {
        labelHe: 'שיא הכיווץ בבטן',
        joints: sideCrunch(-128),
        focusJoint: 'hipL',
        targetAngleDeg: 95,
        floorY: 86,
      },
      {
        labelHe: 'ירידה איטית למזרן',
        joints: sideCrunch(-176),
        floorY: 86,
      },
    ],
  },

  // ---- 42. Wall sit ----
  wallsit: {
    kind: 'wallsit',
    titleHe: 'ישיבת קיר איזומטרית',
    view: 'side',
    phonePlacement: {
      height: 'floor',
      distanceM: '2 מ׳',
      angleHe: 'מהצד בגובה נמוך, הקיר האגן הברכיים והקרסוליים בתמונה',
    },
    primaryMuscles: ['ארבע-ראשי', 'ישבן', 'ליבה'],
    targetCue: 'ירכיים מקבילות לרצפה (90° בברך) וגב צמוד לקיר',
    steps: [
      'להישען בגב ישר מול קיר ולצעוד עם כפות הרגליים קדימה כחצי מטר.',
      'להחליק למטה עד שהירכיים מקבילות לרצפה והברכיים בדיוק מעל הקרסוליים.',
      'להחזיק את הזווית בנשימה רגועה עם בטן אסופה בלי להישען בידיים על הירכיים.',
    ],
    mistakes: ['wallHigh'],
    phases: [
      {
        labelHe: 'כניסה למנח מול הקיר',
        joints: sideWallSit(56),
        barLine: { x1: 30, y1: 12, x2: 30, y2: 90 },
        floorY: 90,
      },
      {
        labelHe: 'החזקה ב־90°',
        joints: sideWallSit(67),
        focusJoint: 'kneeL',
        targetAngleDeg: 90,
        barLine: { x1: 30, y1: 12, x2: 30, y2: 90 },
        floorY: 90,
      },
      {
        labelHe: 'שמירה על ירכיים מקבילות',
        joints: sideWallSit(66.5),
        focusJoint: 'kneeL',
        targetAngleDeg: 90,
        barLine: { x1: 30, y1: 12, x2: 30, y2: 90 },
        floorY: 90,
      },
    ],
  },

  // ---- 43. Hollow body hold ----
  hollowhold: {
    kind: 'hollowhold',
    titleHe: 'החזקת סירה איזומטרית',
    view: 'side',
    phonePlacement: {
      height: 'floor',
      distanceM: '2 מ׳',
      angleHe: 'מהצד בגובה הרצפה, מהידיים המתוחות ועד כפות הרגליים',
    },
    primaryMuscles: ['ליבה', 'בטן ישרה', 'כופפי ירך'],
    targetCue: 'גב תחתון צמוד למזרן עם שכמות ורגליים מורמות קלות',
    steps: [
      'לשכב על הגב, לאסוף את הבטן פנימה ולהצמיד את הגב התחתון בחוזקה למזרן.',
      'לנתק את השכמות והרגליים הישרות מעט מעל הרצפה ולהאריך ידיים מעבר לראש.',
      'להחזיק את קשת הגוף בנשימה יציבה בלי לאפשר לגב התחתון להתקשת.',
    ],
    mistakes: ['hollowArch'],
    phases: [
      {
        labelHe: 'הצמדת גב תחתון',
        joints: sideHollowHold(10, 18),
        floorY: 86,
      },
      {
        labelHe: 'החזקת סירה יציבה',
        joints: sideHollowHold(8, 14),
        focusJoint: 'hipL',
        targetAngleDeg: 145,
        floorY: 86,
      },
      {
        labelHe: 'שמירה על בטן אסופה',
        joints: sideHollowHold(8.5, 14.5),
        focusJoint: 'hipL',
        targetAngleDeg: 145,
        floorY: 86,
      },
    ],
  },
};
