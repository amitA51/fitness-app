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
import type { CameraView } from '../../services/formCheck/rules';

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
