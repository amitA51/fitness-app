// Pure kinematic interpolation, motion trail, and shadow math for ExerciseFormGuide.
import {
  type BarLine,
  type ExerciseGuide,
  type ExercisePhase,
  type Point2D,
  STICK_JOINT_KEYS,
  type StickJointKey,
  type StickJoints,
  interpolatePhase,
} from '../../services/formCheck/exerciseGuides';
import { type CameraView, type FormRule, RULE, type RuleId } from '../../services/formCheck/rules';

export const HEIGHT_LABEL_HE: Record<'floor' | 'waist' | 'chest', string> = {
  floor: 'גובה רצפה',
  waist: 'גובה מותניים',
  chest: 'גובה חזה',
};

export const VIEW_BADGE_HE: Record<CameraView, string> = {
  side: 'צילום מהצד',
  front: 'צילום מלפנים',
  any: 'צד או חזית',
};

const PHASE_MOVE_MS = 920;
const PHASE_DWELL_MS = 380;
const PHASE_WRAP_SHORT_MS = 260;

const easeInOut = (u: number): number => (u < 0.5 ? 2 * u * u : 1 - (-2 * u + 2) ** 2 / 2);

export const boneKey = (a: StickJointKey, b: StickJointKey): string => `${a}-${b}`;

export const RIGHT_SIDE_BONES = new Set<string>([
  boneKey('neck', 'shoulderR'),
  boneKey('shoulderR', 'hipR'),
  boneKey('shoulderR', 'elbowR'),
  boneKey('elbowR', 'wristR'),
  boneKey('hipR', 'kneeR'),
  boneKey('kneeR', 'ankleR'),
]);

export const ANGLE_NEIGHBORS: Partial<
  Record<StickJointKey, readonly [StickJointKey, StickJointKey]>
> = {
  kneeL: ['hipL', 'ankleL'],
  kneeR: ['hipR', 'ankleR'],
  elbowL: ['shoulderL', 'wristL'],
  elbowR: ['shoulderR', 'wristR'],
  hipL: ['shoulderL', 'kneeL'],
  hipR: ['shoulderR', 'kneeR'],
  shoulderL: ['hipL', 'elbowL'],
  shoulderR: ['hipR', 'elbowR'],
};

export const MIRROR_JOINT: Partial<Record<StickJointKey, StickJointKey>> = {
  shoulderL: 'shoulderR',
  shoulderR: 'shoulderL',
  elbowL: 'elbowR',
  elbowR: 'elbowL',
  wristL: 'wristR',
  wristR: 'wristL',
  hipL: 'hipR',
  hipR: 'hipL',
  kneeL: 'kneeR',
  kneeR: 'kneeL',
  ankleL: 'ankleR',
  ankleR: 'ankleL',
};

export function isBilateralPose(guide: ExerciseGuide, joints: StickJoints): boolean {
  return guide.view === 'front' || Math.abs(joints.shoulderR.x - joints.shoulderL.x) > 8;
}

export function getPrimeBones(
  focusJoint: StickJointKey | undefined,
  bilateral: boolean
): Set<string> {
  const active = new Set<string>();
  if (!focusJoint) return active;

  const addJointChain = (joint: StickJointKey) => {
    const pair = ANGLE_NEIGHBORS[joint];
    if (pair) {
      const [a, c] = pair;
      active.add(boneKey(a, joint));
      active.add(boneKey(joint, a));
      active.add(boneKey(joint, c));
      active.add(boneKey(c, joint));
      return;
    }
    if (joint === 'ankleL') {
      active.add(boneKey('kneeL', 'ankleL'));
      active.add(boneKey('ankleL', 'kneeL'));
    } else if (joint === 'ankleR') {
      active.add(boneKey('kneeR', 'ankleR'));
      active.add(boneKey('ankleR', 'kneeR'));
    } else if (joint === 'wristL') {
      active.add(boneKey('elbowL', 'wristL'));
      active.add(boneKey('wristL', 'elbowL'));
    } else if (joint === 'wristR') {
      active.add(boneKey('elbowR', 'wristR'));
      active.add(boneKey('wristR', 'elbowR'));
    }
  };

  addJointChain(focusJoint);
  if (bilateral) {
    const mirror = MIRROR_JOINT[focusJoint];
    if (mirror) addJointChain(mirror);
  }
  return active;
}

function maxJointShift(a: StickJoints, b: StickJoints): number {
  let max = 0;
  for (const k of STICK_JOINT_KEYS) {
    const dx = a[k].x - b[k].x;
    const dy = a[k].y - b[k].y;
    const d = Math.hypot(dx, dy);
    if (d > max) max = d;
  }
  return max;
}

function lerpBarLine(
  a: BarLine | undefined,
  b: BarLine | undefined,
  u: number
): BarLine | undefined {
  if (a && b) {
    return {
      x1: a.x1 + (b.x1 - a.x1) * u,
      y1: a.y1 + (b.y1 - a.y1) * u,
      x2: a.x2 + (b.x2 - a.x2) * u,
      y2: a.y2 + (b.y2 - a.y2) * u,
    };
  }
  return u < 0.5 ? a : b;
}

export interface CycleSegment {
  readonly fromIdx: number;
  readonly toIdx: number;
  readonly dwellMs: number;
  readonly moveMs: number;
  readonly startMs: number;
  readonly endMs: number;
}

export interface CycleTimeline {
  readonly segments: readonly CycleSegment[];
  readonly totalMs: number;
}

export function buildCycleTimeline(phases: readonly ExercisePhase[]): CycleTimeline {
  const n = phases.length;
  const segments: CycleSegment[] = [];
  let cursor = 0;
  for (let i = 0; i < n; i++) {
    const from = phases[i];
    const toIdx = (i + 1) % n;
    const to = phases[toIdx];
    if (!from || !to) continue;
    const isNearDuplicate = toIdx === 0 && maxJointShift(from.joints, to.joints) < 3.5;
    const dwellMs = from.focusJoint ? PHASE_DWELL_MS : 180;
    const moveMs = isNearDuplicate ? PHASE_WRAP_SHORT_MS : PHASE_MOVE_MS;
    const startMs = cursor;
    cursor += dwellMs + moveMs;
    segments.push({ fromIdx: i, toIdx, dwellMs, moveMs, startMs, endMs: cursor });
  }
  return { segments, totalMs: Math.max(1, cursor) };
}

export interface FramePose {
  readonly joints: StickJoints;
  readonly barLine: BarLine | undefined;
  readonly activeIdx: number;
  readonly focusPhase: ExercisePhase | null;
  readonly focusOpacity: number;
}

export function sampleTimeline(
  phases: readonly ExercisePhase[],
  timeline: CycleTimeline,
  elapsedMs: number
): FramePose {
  const t = ((elapsedMs % timeline.totalMs) + timeline.totalMs) % timeline.totalMs;
  const seg = timeline.segments.find((s) => t >= s.startMs && t < s.endMs) ?? timeline.segments[0];
  const fallback = phases[0];
  if (!seg || !fallback) {
    throw new Error('ExerciseGuide requires at least one phase');
  }
  const from = phases[seg.fromIdx] ?? fallback;
  const to = phases[seg.toIdx] ?? fallback;
  const local = t - seg.startMs;

  if (local <= seg.dwellMs) {
    return {
      joints: from.joints,
      barLine: from.barLine,
      activeIdx: seg.fromIdx,
      focusPhase: from.focusJoint ? from : null,
      focusOpacity: from.focusJoint ? 1 : 0,
    };
  }

  const rawU = (local - seg.dwellMs) / seg.moveMs;
  const u = easeInOut(Math.min(1, Math.max(0, rawU)));
  const joints = interpolatePhase(from, to, u);
  const barLine = lerpBarLine(from.barLine, to.barLine, u);
  const activeIdx = u < 0.55 ? seg.fromIdx : seg.toIdx;

  let focusPhase: ExercisePhase | null = null;
  let focusOpacity = 0;
  if (from.focusJoint && u < 0.45) {
    focusPhase = from;
    focusOpacity = Math.max(0, 1 - u / 0.45);
  } else if (to.focusJoint && u > 0.55) {
    focusPhase = to;
    focusOpacity = Math.min(1, (u - 0.55) / 0.45);
  }

  return { joints, barLine, activeIdx, focusPhase, focusOpacity };
}

export function computeAngleArc(
  vertex: Point2D,
  pA: Point2D,
  pB: Point2D,
  radius: number
): {
  readonly arcPath: string;
  readonly wedgePath: string;
  readonly label: Point2D;
} {
  const a1 = Math.atan2(pA.y - vertex.y, pA.x - vertex.x);
  const a2 = Math.atan2(pB.y - vertex.y, pB.x - vertex.x);
  let delta = a2 - a1;
  while (delta > Math.PI) delta -= Math.PI * 2;
  while (delta < -Math.PI) delta += Math.PI * 2;

  const endAngle = a1 + delta;
  const sx = vertex.x + radius * Math.cos(a1);
  const sy = vertex.y + radius * Math.sin(a1);
  const ex = vertex.x + radius * Math.cos(endAngle);
  const ey = vertex.y + radius * Math.sin(endAngle);
  const sweep = delta >= 0 ? 1 : 0;

  const midAngle = a1 + delta / 2;
  const labelDist = radius + 8.5;
  const lx = Math.min(84, Math.max(16, vertex.x + labelDist * Math.cos(midAngle)));
  const ly = Math.min(86, Math.max(13, vertex.y + labelDist * Math.sin(midAngle)));

  return {
    arcPath: `M ${sx.toFixed(1)} ${sy.toFixed(1)} A ${radius} ${radius} 0 0 ${sweep} ${ex.toFixed(1)} ${ey.toFixed(1)}`,
    wedgePath: `M ${vertex.x.toFixed(1)} ${vertex.y.toFixed(1)} L ${sx.toFixed(1)} ${sy.toFixed(1)} A ${radius} ${radius} 0 0 ${sweep} ${ex.toFixed(1)} ${ey.toFixed(1)} Z`,
    label: { x: lx, y: ly },
  };
}

function jointTravel(phases: readonly ExercisePhase[], key: StickJointKey): number {
  let total = 0;
  for (let i = 0; i < phases.length; i++) {
    const a = phases[i]?.joints[key];
    const b = phases[(i + 1) % phases.length]?.joints[key];
    if (a && b) total += Math.hypot(b.x - a.x, b.y - a.y);
  }
  return total;
}

/** Pick the joint whose motion arc best visualizes the exercise's real bar/body path. */
export function pickTrailJoint(
  phases: readonly ExercisePhase[],
  focusJoint: StickJointKey | undefined
): StickJointKey | null {
  if (phases.length < 2) return null;
  if (focusJoint && jointTravel(phases, focusJoint) >= 10) return focusJoint;
  const candidates: readonly StickJointKey[] = ['hipL', 'wristL', 'shoulderL', 'kneeL', 'ankleL'];
  let best: StickJointKey | null = null;
  let bestDist = 4;
  for (const key of candidates) {
    const d = jointTravel(phases, key);
    if (d > bestDist) {
      bestDist = d;
      best = key;
    }
  }
  return best;
}

export function buildMotionTrailPath(
  phases: readonly ExercisePhase[],
  timeline: CycleTimeline,
  joint: StickJointKey,
  steps = 28
): string {
  const pts: string[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = (i / steps) * timeline.totalMs;
    const p = sampleTimeline(phases, timeline, t).joints[joint];
    pts.push(`${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`);
  }
  return pts.join(' ');
}

export function buildRecentTailPath(
  phases: readonly ExercisePhase[],
  timeline: CycleTimeline,
  joint: StickJointKey,
  elapsedMs: number,
  windowMs = 340,
  steps = 10
): string {
  const pts: string[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = elapsedMs - windowMs + (windowMs * i) / steps;
    const p = sampleTimeline(phases, timeline, t).joints[joint];
    pts.push(`${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`);
  }
  return pts.join(' ');
}

export function computeFloorShadow(
  joints: StickJoints,
  floorY: number
): { readonly cx: number; readonly rx: number; readonly opacity: number } {
  let minX = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let lowestY = 0;
  for (const key of STICK_JOINT_KEYS) {
    const p = joints[key];
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y > lowestY) lowestY = p.y;
  }
  const cx = (minX + maxX) / 2;
  const clearance = Math.max(0, floorY - lowestY);
  const closeness = Math.max(0.28, 1 - clearance / 30);
  const baseSpan = Math.max(12, Math.min(34, (maxX - minX) * 0.55 + 9));
  return {
    cx,
    rx: baseSpan * (0.78 + 0.22 * closeness),
    opacity: 0.42 * closeness,
  };
}

// ============================================================================
// Mistake-vs-Correct synthesis & actionable fix-tip resolution
// ============================================================================

export interface MistakeDemoSpec {
  readonly ruleId: RuleId;
  readonly labelHe: string;
  readonly phases: readonly ExercisePhase[];
}

type GuideWithOptionalMistakeDemo = ExerciseGuide & {
  readonly mistakeDemo?: MistakeDemoSpec;
};

type FormRuleWithOptionalFix = FormRule & {
  readonly fix?: string;
};

/**
 * Return the concise actionable fix drill for a rule. Uses the bespoke `fix`
 * field when present on `RULE[ruleId]`, falling back cleanly to `why`.
 */
export function fixTipForRule(ruleId: RuleId): string {
  const rule = RULE[ruleId] as FormRuleWithOptionalFix | undefined;
  if (!rule) return '';
  return rule.fix?.trim() || rule.why;
}

const DEG_TO_RAD = Math.PI / 180;
const UPPER_BODY_KEYS: readonly StickJointKey[] = [
  'head',
  'neck',
  'shoulderL',
  'shoulderR',
  'elbowL',
  'elbowR',
  'wristL',
  'wristR',
];

const SHALLOW_DEPTH_RULES: ReadonlySet<string> = new Set([
  'depth',
  'splitDepth',
  'shallowPush',
  'rowShort',
  'chinUp',
  'hangLow',
  'rowTop',
  'armsUp',
  'calfLow',
  'legLow',
  'hangHalf',
  'flyLow',
  'kickShort',
  'bridgeTop',
  'lockout',
  'shrugLow',
  'pullShort',
  'pushShort',
  'legShallow',
  'extShort',
  'curlShort',
  'crunchShort',
  'wallHigh',
]);

const FORWARD_LEAN_RULES: ReadonlySet<string> = new Set([
  'lean',
  'splitLean',
  'sideLean',
  'pullLean',
  'rowLean',
]);

const BACKWARD_TILT_RULES: ReadonlySet<string> = new Set([
  'arch',
  'swing',
  'torsoRise',
  'hangSwing',
  'hollowArch',
]);

const SAG_RULES: ReadonlySet<string> = new Set(['sag', 'hipDrop']);
const PIKE_RULES: ReadonlySet<string> = new Set(['pike', 'hipUp', 'curlHip']);
const VALGUS_RULES: ReadonlySet<string> = new Set(['valgus', 'sideKnee']);
const ELBOW_DRIFT_RULES: ReadonlySet<string> = new Set([
  'elbowDrift',
  'armFwd',
  'armSwing',
  'pushElbow',
  'elbowHigh',
  'bar',
  'flyBend',
]);
const SHRUG_RULES: ReadonlySet<string> = new Set(['shrug']);

function clampCoord(v: number): number {
  return Math.round(Math.min(96, Math.max(4, v)) * 10) / 10;
}

function clampPt(x: number, y: number): Point2D {
  return { x: clampCoord(x), y: clampCoord(y) };
}

function shiftPt(p: Point2D, dx: number, dy: number): Point2D {
  return clampPt(p.x + dx, p.y + dy);
}

function rotateAround(p: Point2D, pivot: Point2D, deg: number): Point2D {
  const rad = deg * DEG_TO_RAD;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const dx = p.x - pivot.x;
  const dy = p.y - pivot.y;
  return clampPt(pivot.x + dx * cos - dy * sin, pivot.y + dx * sin + dy * cos);
}

function cloneJoints(joints: StickJoints): Record<StickJointKey, Point2D> {
  const out = {} as Record<StickJointKey, Point2D>;
  for (const k of STICK_JOINT_KEYS) {
    out[k] = clampPt(joints[k].x, joints[k].y);
  }
  return out;
}

function hasStationaryBar(phases: readonly ExercisePhase[]): boolean {
  const first = phases[0]?.barLine;
  if (!first) return false;
  return phases.every(
    (p) =>
      p.barLine !== undefined &&
      Math.abs(p.barLine.x1 - first.x1) < 0.2 &&
      Math.abs(p.barLine.y1 - first.y1) < 0.2 &&
      Math.abs(p.barLine.x2 - first.x2) < 0.2 &&
      Math.abs(p.barLine.y2 - first.y2) < 0.2
  );
}

function shiftBarLine(bar: BarLine | undefined, dx: number, dy: number): BarLine | undefined {
  if (!bar) return undefined;
  return {
    x1: clampCoord(bar.x1 + dx),
    y1: clampCoord(bar.y1 + dy),
    x2: clampCoord(bar.x2 + dx),
    y2: clampCoord(bar.y2 + dy),
  };
}

function pickMistakeFocusJoint(ruleId: string, guide: ExerciseGuide): StickJointKey {
  const existing = guide.phases.find((p) => p.focusJoint)?.focusJoint;
  const rightSided = existing?.endsWith('R') || guide.view === 'front';

  if (
    VALGUS_RULES.has(ruleId) ||
    ruleId === 'depth' ||
    ruleId === 'splitDepth' ||
    ruleId === 'squatty' ||
    ruleId === 'legBend'
  ) {
    return rightSided ? 'kneeR' : 'kneeL';
  }
  if (
    SAG_RULES.has(ruleId) ||
    PIKE_RULES.has(ruleId) ||
    ruleId === 'bridgeTop' ||
    ruleId === 'hipOpen' ||
    ruleId === 'seesaw' ||
    ruleId === 'kbArms' ||
    ruleId === 'hangHalf' ||
    ruleId === 'legLow'
  ) {
    return 'hipL';
  }
  if (
    SHRUG_RULES.has(ruleId) ||
    ruleId === 'shrugLow' ||
    ruleId === 'armsUp' ||
    ruleId === 'flyLow'
  ) {
    return rightSided ? 'shoulderR' : 'shoulderL';
  }
  if (FORWARD_LEAN_RULES.has(ruleId) || BACKWARD_TILT_RULES.has(ruleId)) {
    return rightSided ? 'shoulderR' : 'shoulderL';
  }
  if (
    ELBOW_DRIFT_RULES.has(ruleId) ||
    ruleId === 'shallowPush' ||
    ruleId === 'dipDeep' ||
    ruleId === 'lockout' ||
    ruleId === 'rowShort' ||
    ruleId === 'rowTop' ||
    ruleId === 'chinUp' ||
    ruleId === 'hangLow' ||
    ruleId === 'kickShort' ||
    ruleId === 'dropFast'
  ) {
    return rightSided ? 'elbowR' : 'elbowL';
  }
  if (ruleId === 'heel' || ruleId === 'calfLow' || ruleId === 'feetOut') {
    return rightSided ? 'ankleR' : 'ankleL';
  }
  return existing ?? 'hipL';
}

function distortPose(
  guide: ExerciseGuide,
  ruleId: string,
  basePhase: ExercisePhase,
  phase: ExercisePhase,
  intensity: number,
  stationaryBar: boolean
): { readonly joints: StickJoints; readonly barLine: BarLine | undefined } {
  if (intensity <= 0.01) {
    return { joints: cloneJoints(phase.joints), barLine: phase.barLine };
  }

  const out = cloneJoints(phase.joints);
  let barLine = phase.barLine;
  const bilateral = isBilateralPose(guide, phase.joints);

  if (SHALLOW_DEPTH_RULES.has(ruleId)) {
    // Attenuate displacement from phase 0 by 50% (stops halfway through the rep).
    const factor = 1 - 0.5 * intensity;
    for (const k of STICK_JOINT_KEYS) {
      const p0 = basePhase.joints[k];
      const pi = phase.joints[k];
      out[k] = clampPt(p0.x + (pi.x - p0.x) * factor, p0.y + (pi.y - p0.y) * factor);
    }
    if (!stationaryBar && basePhase.barLine && phase.barLine) {
      barLine = {
        x1: clampCoord(basePhase.barLine.x1 + (phase.barLine.x1 - basePhase.barLine.x1) * factor),
        y1: clampCoord(basePhase.barLine.y1 + (phase.barLine.y1 - basePhase.barLine.y1) * factor),
        x2: clampCoord(basePhase.barLine.x2 + (phase.barLine.x2 - basePhase.barLine.x2) * factor),
        y2: clampCoord(basePhase.barLine.y2 + (phase.barLine.y2 - basePhase.barLine.y2) * factor),
      };
    }
    return { joints: out, barLine };
  }

  if (ruleId === 'dipDeep') {
    // Excessive depth: shoulders and torso sink well below parallel bars while hands stay pinned.
    const dropY = 10 * intensity;
    for (const k of STICK_JOINT_KEYS) {
      if (k === 'wristL' || k === 'wristR') continue;
      if (k === 'elbowL' || k === 'elbowR') {
        out[k] = shiftPt(out[k], -4 * intensity, -4 * intensity);
      } else {
        out[k] = shiftPt(out[k], 0, dropY);
      }
    }
    return { joints: out, barLine };
  }

  if (FORWARD_LEAN_RULES.has(ruleId) || BACKWARD_TILT_RULES.has(ruleId)) {
    const hipPivot = {
      x: (out.hipL.x + out.hipR.x) / 2,
      y: (out.hipL.y + out.hipR.y) / 2,
    };
    const isForward = FORWARD_LEAN_RULES.has(ruleId);
    const prevWrist = out.wristL;

    if (bilateral && isForward) {
      // Front-view forward collapse compresses vertical torso height toward the hips.
      for (const k of UPPER_BODY_KEYS) {
        const dy = k === 'head' ? 9.5 * intensity : 7 * intensity;
        out[k] = shiftPt(out[k], 2.5 * intensity, dy);
      }
    } else {
      const deg = (isForward ? 24 : -24) * intensity;
      for (const k of UPPER_BODY_KEYS) {
        if (stationaryBar && (k === 'wristL' || k === 'wristR')) continue;
        out[k] = rotateAround(out[k], hipPivot, deg);
      }
    }

    if (!stationaryBar && barLine) {
      barLine = shiftBarLine(barLine, out.wristL.x - prevWrist.x, out.wristL.y - prevWrist.y);
    }
    return { joints: out, barLine };
  }

  if (SAG_RULES.has(ruleId)) {
    const dy = 11.5 * intensity;
    out.hipL = shiftPt(out.hipL, 0, dy);
    out.hipR = shiftPt(out.hipR, 0, dy);
    out.kneeL = shiftPt(out.kneeL, 0, 4.5 * intensity);
    out.kneeR = shiftPt(out.kneeR, 0, 4.5 * intensity);
    return { joints: out, barLine };
  }

  if (PIKE_RULES.has(ruleId)) {
    const dy = -11 * intensity;
    out.hipL = shiftPt(out.hipL, 0, dy);
    out.hipR = shiftPt(out.hipR, 0, dy);
    out.kneeL = shiftPt(out.kneeL, 0, -4 * intensity);
    out.kneeR = shiftPt(out.kneeR, 0, -4 * intensity);
    return { joints: out, barLine };
  }

  if (VALGUS_RULES.has(ruleId)) {
    const kneeSpan = Math.abs(out.kneeR.x - out.kneeL.x);
    if (kneeSpan > 8) {
      const midX = (out.ankleL.x + out.ankleR.x) / 2;
      if (ruleId === 'sideKnee') {
        // Pull the loaded bent knee clearly inward past the ankle line.
        const target = out.kneeR.x > midX ? 'kneeR' : 'kneeL';
        const pull = (midX - out[target].x) * 0.58 * intensity;
        out[target] = shiftPt(out[target], pull, 2 * intensity);
      } else {
        const pullFactor = 0.64 * intensity;
        out.kneeL = shiftPt(out.kneeL, (midX - out.kneeL.x) * pullFactor, 1.5 * intensity);
        out.kneeR = shiftPt(out.kneeR, (midX - out.kneeR.x) * pullFactor, 1.5 * intensity);
      }
    } else {
      // Side-view valgus fallback: visibly split and cave knees asymmetrically.
      out.kneeL = shiftPt(out.kneeL, 7 * intensity, 2.5 * intensity);
      out.kneeR = shiftPt(out.kneeR, -5.5 * intensity, 3.5 * intensity);
      out.hipL = shiftPt(out.hipL, 1.5 * intensity, 2 * intensity);
      out.hipR = shiftPt(out.hipR, 1.5 * intensity, 2 * intensity);
    }
    return { joints: out, barLine };
  }

  if (ELBOW_DRIFT_RULES.has(ruleId)) {
    if (ruleId === 'bar') {
      const fwd = 9.5 * intensity;
      out.wristL = shiftPt(out.wristL, fwd, 0);
      out.wristR = shiftPt(out.wristR, fwd, 0);
      out.elbowL = shiftPt(out.elbowL, 5.5 * intensity, -1.5 * intensity);
      out.elbowR = shiftPt(out.elbowR, 5.5 * intensity, -1.5 * intensity);
      if (!stationaryBar && barLine) {
        barLine = shiftBarLine(barLine, fwd, 0);
      }
    } else if (ruleId === 'elbowHigh') {
      const lift = -10.5 * intensity;
      out.elbowL = shiftPt(out.elbowL, -2 * intensity, lift);
      out.elbowR = shiftPt(out.elbowR, 2 * intensity, lift);
      out.wristL = shiftPt(out.wristL, 0, -4.5 * intensity);
      out.wristR = shiftPt(out.wristR, 0, -4.5 * intensity);
      if (!stationaryBar && barLine) {
        barLine = shiftBarLine(barLine, 0, -4.5 * intensity);
      }
    } else if (bilateral) {
      const flare = 8.5 * intensity;
      out.elbowL = shiftPt(out.elbowL, -flare, -2 * intensity);
      out.elbowR = shiftPt(out.elbowR, flare, -2 * intensity);
    } else {
      const dx = 9.5 * intensity;
      const dy = (phase.benchRect ? -3 : 4) * intensity;
      out.elbowL = shiftPt(out.elbowL, dx, dy);
      out.elbowR = shiftPt(out.elbowR, dx, dy);
      out.wristL = shiftPt(out.wristL, 7 * intensity, dy * 0.6);
      out.wristR = shiftPt(out.wristR, 7 * intensity, dy * 0.6);
      if (!stationaryBar && barLine) {
        barLine = shiftBarLine(barLine, 7 * intensity, dy * 0.6);
      }
    }
    return { joints: out, barLine };
  }

  if (SHRUG_RULES.has(ruleId)) {
    const maxLift = Math.max(2, out.shoulderL.y - out.head.y - 3.2);
    const lift = -Math.min(7, maxLift) * intensity;
    out.shoulderL = shiftPt(out.shoulderL, 0, lift);
    out.shoulderR = shiftPt(out.shoulderR, 0, lift);
    out.neck = shiftPt(out.neck, 0, lift * 0.45);
    out.elbowL = shiftPt(out.elbowL, 0, lift * 0.55);
    out.elbowR = shiftPt(out.elbowR, 0, lift * 0.55);
    return { joints: out, barLine };
  }

  if (ruleId === 'squatty') {
    const hipPivot = {
      x: (out.hipL.x + out.hipR.x) / 2,
      y: (out.hipL.y + out.hipR.y) / 2,
    };
    const prevShoulder = out.shoulderL;
    for (const k of UPPER_BODY_KEYS) {
      out[k] = shiftPt(
        rotateAround(out[k], hipPivot, -16 * intensity),
        -2 * intensity,
        7 * intensity
      );
    }
    out.hipL = shiftPt(out.hipL, -2.5 * intensity, 9 * intensity);
    out.hipR = shiftPt(out.hipR, -2.5 * intensity, 9 * intensity);
    out.kneeL = shiftPt(out.kneeL, 8.5 * intensity, 2 * intensity);
    out.kneeR = shiftPt(out.kneeR, 8.5 * intensity, 2 * intensity);
    if (!stationaryBar && barLine) {
      barLine = shiftBarLine(
        barLine,
        out.shoulderL.x - prevShoulder.x,
        out.shoulderL.y - prevShoulder.y
      );
    }
    return { joints: out, barLine };
  }

  if (ruleId === 'feetOut') {
    // Arms still rise while feet barely open (keep lower body close to phase 0).
    const factor = 1 - 0.8 * intensity;
    for (const k of ['kneeL', 'kneeR', 'ankleL', 'ankleR'] as const) {
      const p0 = basePhase.joints[k];
      const pi = phase.joints[k];
      out[k] = clampPt(p0.x + (pi.x - p0.x) * factor, p0.y + (pi.y - p0.y) * factor);
    }
    return { joints: out, barLine };
  }

  if (ruleId === 'dropFast') {
    // Uncontrolled drop into chest bounce + slight hip heave off bench.
    const dropY = 5.5 * intensity;
    out.wristL = shiftPt(out.wristL, 1.5 * intensity, dropY);
    out.wristR = shiftPt(out.wristR, 1.5 * intensity, dropY);
    out.elbowL = shiftPt(out.elbowL, 2 * intensity, 6.5 * intensity);
    out.elbowR = shiftPt(out.elbowR, 2 * intensity, 6.5 * intensity);
    out.hipL = shiftPt(out.hipL, 0, -4.5 * intensity);
    out.hipR = shiftPt(out.hipR, 0, -4.5 * intensity);
    if (!stationaryBar && barLine) {
      barLine = shiftBarLine(barLine, 1.5 * intensity, dropY);
    }
    return { joints: out, barLine };
  }

  if (ruleId === 'hipOpen') {
    out.hipR = shiftPt(out.hipR, 0, -8.5 * intensity);
    out.hipL = shiftPt(out.hipL, 0, 3 * intensity);
    out.kneeR = shiftPt(out.kneeR, 1.5 * intensity, -9 * intensity);
    out.ankleR = shiftPt(out.ankleR, 2 * intensity, -9 * intensity);
    return { joints: out, barLine };
  }

  if (ruleId === 'seesaw') {
    out.kneeR = shiftPt(out.kneeR, 3 * intensity, 10 * intensity);
    out.ankleR = shiftPt(out.ankleR, 5 * intensity, 16 * intensity);
    return { joints: out, barLine };
  }

  if (ruleId === 'heel') {
    out.ankleL = shiftPt(out.ankleL, 0, -5.5 * intensity);
    out.ankleR = shiftPt(out.ankleR, 0, -5.5 * intensity);
    out.kneeL = shiftPt(out.kneeL, 5 * intensity, 0);
    out.kneeR = shiftPt(out.kneeR, 5 * intensity, 0);
    return { joints: out, barLine };
  }

  if (ruleId === 'legBend') {
    out.kneeL = shiftPt(out.kneeL, 7 * intensity, 6 * intensity);
    out.kneeR = shiftPt(out.kneeR, 7 * intensity, 6 * intensity);
    out.ankleL = shiftPt(out.ankleL, 6 * intensity, 14 * intensity);
    out.ankleR = shiftPt(out.ankleR, 6 * intensity, 14 * intensity);
    return { joints: out, barLine };
  }

  if (ruleId === 'kbArms') {
    out.hipL = shiftPt(out.hipL, -7 * intensity, 6 * intensity);
    out.hipR = shiftPt(out.hipR, -7 * intensity, 6 * intensity);
    out.wristL = shiftPt(out.wristL, 0, -7 * intensity);
    out.wristR = shiftPt(out.wristR, 0, -7 * intensity);
    return { joints: out, barLine };
  }

  // Generic deterministic fallback for any future unrecognized rule: slight shallow attenuation.
  const fallbackFactor = 1 - 0.45 * intensity;
  for (const k of STICK_JOINT_KEYS) {
    const p0 = basePhase.joints[k];
    const pi = phase.joints[k];
    out[k] = clampPt(p0.x + (pi.x - p0.x) * fallbackFactor, p0.y + (pi.y - p0.y) * fallbackFactor);
  }
  return { joints: out, barLine };
}

/**
 * Synthesize a deterministic, biomechanically faithful mistake demonstration
 * from `guide.phases` and a target `ruleId`.
 */
export function synthesizeMistakeDemo(
  guide: ExerciseGuide,
  ruleId: RuleId
): MistakeDemoSpec | null {
  const phases = guide.phases;
  if (phases.length === 0) return null;

  const focusIndices = phases.map((p, idx) => (p.focusJoint ? idx : -1)).filter((idx) => idx >= 0);
  const primaryFocusIdx =
    focusIndices[0] ?? Math.min(phases.length - 1, Math.floor(phases.length / 2));
  const basePhase =
    primaryFocusIdx === 0 && phases.length > 1 ? phases[phases.length - 1] : phases[0];
  if (!basePhase) return null;
  const focusSet = new Set<number>(focusIndices.length > 0 ? focusIndices : [primaryFocusIdx]);
  const stationaryBar = hasStationaryBar(phases);
  const mistakeFocusJoint = pickMistakeFocusJoint(ruleId, guide);
  const lastPhase = phases[phases.length - 1];
  const lastReturnsToStart =
    phases.length > 2 &&
    lastPhase !== undefined &&
    maxJointShift(basePhase.joints, lastPhase.joints) < 3.5;

  const distortedPhases: ExercisePhase[] = phases.map((phase, idx) => {
    const isFocus = focusSet.has(idx);
    let intensity: number;
    if (isFocus) {
      intensity = 1;
    } else if (idx === 0 || (idx === phases.length - 1 && lastReturnsToStart)) {
      intensity = 0;
    } else {
      intensity = 0.55;
    }

    const { joints, barLine } = distortPose(
      guide,
      ruleId,
      basePhase,
      phase,
      intensity,
      stationaryBar
    );
    const labelHe = isFocus
      ? idx === primaryFocusIdx
        ? 'נקודת הטעות'
        : 'המשך הטעות'
      : phase.labelHe;

    return {
      labelHe,
      joints,
      ...(isFocus ? { focusJoint: mistakeFocusJoint } : {}),
      ...(barLine ? { barLine } : {}),
      ...(phase.floorY !== undefined ? { floorY: phase.floorY } : {}),
      ...(phase.benchRect ? { benchRect: phase.benchRect } : {}),
    };
  });

  const rule = RULE[ruleId] as FormRule | undefined;
  return {
    ruleId,
    labelHe: rule?.name ?? 'טעות נפוצה',
    phases: distortedPhases,
  };
}

/**
 * Return the mistake demonstration spec for an exercise guide:
 * uses an explicit `guide.mistakeDemo` when authored, otherwise synthesizes
 * one deterministically from `guide.phases` and `guide.mistakes[0]`.
 */
export function getMistakeDemo(guide: ExerciseGuide): MistakeDemoSpec | null {
  const explicit = (guide as GuideWithOptionalMistakeDemo).mistakeDemo;
  if (explicit && explicit.phases.length > 0) {
    return explicit;
  }
  const primaryRule = guide.mistakes[0];
  if (!primaryRule) return null;
  return synthesizeMistakeDemo(guide, primaryRule);
}
