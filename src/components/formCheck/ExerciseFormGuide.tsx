// ExerciseFormGuide — interactive biomechanical movement demonstrator for all
// 32 MoveKind families. Renders a 60 fps SVG kinematic figure with prime-mover
// highlights, target joint angle arcs, phone-placement guidance, and a compact
// floating Picture-in-Picture mode for live camera sets.
import { AlertTriangle, Camera, Pause, Play, Smartphone, X } from 'lucide-react';
import { memo, useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import {
  type BarLine,
  EXERCISE_GUIDES,
  type ExerciseGuide,
  type ExercisePhase,
  type Point2D,
  STICK_BONES,
  STICK_JOINT_KEYS,
  type StickJointKey,
  type StickJoints,
  interpolatePhase,
} from '../../services/formCheck/exerciseGuides';
import { type CameraView, type MoveKind, RULE } from '../../services/formCheck/rules';
import { INK } from './formCheckUi';

export interface ExerciseFormGuideProps {
  kind: MoveKind;
  /** 'full' for pre-camera setup, Exercise Library, & Form Lab; 'pip' for live filming. */
  mode?: 'full' | 'pip';
  /** Compact variant in 'full' mode (fits above the start button inside LiveCameraPanel). */
  compact?: boolean;
  /** Omit duplicate title + primary-muscles header when an outer card already renders them (keeps targetCue pill). */
  hideHeader?: boolean;
  /** Surface styling: 'stage' for dark camera stage, 'card' for light/dark page cards. */
  surface?: 'stage' | 'card';
  /** Close/collapse callback in PiP mode. */
  onClose?: () => void;
  className?: string;
}

const HEIGHT_LABEL_HE: Record<'floor' | 'waist' | 'chest', string> = {
  floor: 'גובה רצפה',
  waist: 'גובה מותניים',
  chest: 'גובה חזה',
};

const VIEW_BADGE_HE: Record<CameraView, string> = {
  side: 'צילום מהצד',
  front: 'צילום מלפנים',
  any: 'צד או חזית',
};

/** Render Hebrew distance like "2–3 מ׳" with LTR-isolated numerals so RTL never flips it to "מ׳ 2–3". */
function DistanceHe({ distanceM, color }: { distanceM: string; color?: string }) {
  const match = /^([0-9.,–-]+)\s*(.+)$/.exec(distanceM.trim());
  if (!match) {
    return (
      <span dir="rtl" style={{ unicodeBidi: 'isolate', whiteSpace: 'nowrap', color }}>
        {distanceM}
      </span>
    );
  }
  const [, digits, unit] = match;
  return (
    <span dir="rtl" style={{ unicodeBidi: 'isolate', whiteSpace: 'nowrap', color }}>
      <span dir="ltr" className="kinetic-number">
        {digits}
      </span>{' '}
      {unit}
    </span>
  );
}

const PHASE_MOVE_MS = 920;
const PHASE_DWELL_MS = 380;
const PHASE_WRAP_SHORT_MS = 260;

const easeInOut = (u: number): number => (u < 0.5 ? 2 * u * u : 1 - (-2 * u + 2) ** 2 / 2);

const boneKey = (a: StickJointKey, b: StickJointKey): string => `${a}-${b}`;

const RIGHT_SIDE_BONES = new Set<string>([
  boneKey('neck', 'shoulderR'),
  boneKey('shoulderR', 'hipR'),
  boneKey('shoulderR', 'elbowR'),
  boneKey('elbowR', 'wristR'),
  boneKey('hipR', 'kneeR'),
  boneKey('kneeR', 'ankleR'),
]);

const ANGLE_NEIGHBORS: Partial<Record<StickJointKey, readonly [StickJointKey, StickJointKey]>> = {
  kneeL: ['hipL', 'ankleL'],
  kneeR: ['hipR', 'ankleR'],
  elbowL: ['shoulderL', 'wristL'],
  elbowR: ['shoulderR', 'wristR'],
  hipL: ['shoulderL', 'kneeL'],
  hipR: ['shoulderR', 'kneeR'],
  shoulderL: ['hipL', 'elbowL'],
  shoulderR: ['hipR', 'elbowR'],
};

const MIRROR_JOINT: Partial<Record<StickJointKey, StickJointKey>> = {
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

function isBilateralPose(guide: ExerciseGuide, joints: StickJoints): boolean {
  return guide.view === 'front' || Math.abs(joints.shoulderR.x - joints.shoulderL.x) > 8;
}

function getPrimeBones(focusJoint: StickJointKey | undefined, bilateral: boolean): Set<string> {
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

interface CycleSegment {
  readonly fromIdx: number;
  readonly toIdx: number;
  readonly dwellMs: number;
  readonly moveMs: number;
  readonly startMs: number;
  readonly endMs: number;
}

function buildCycleTimeline(phases: readonly ExercisePhase[]): {
  readonly segments: readonly CycleSegment[];
  readonly totalMs: number;
} {
  const n = phases.length;
  const segments: CycleSegment[] = [];
  let cursor = 0;
  for (let i = 0; i < n; i++) {
    const from = phases[i]!;
    const toIdx = (i + 1) % n;
    const to = phases[toIdx]!;
    const isNearDuplicate = toIdx === 0 && maxJointShift(from.joints, to.joints) < 3.5;
    const dwellMs = from.focusJoint ? PHASE_DWELL_MS : 180;
    const moveMs = isNearDuplicate ? PHASE_WRAP_SHORT_MS : PHASE_MOVE_MS;
    const startMs = cursor;
    cursor += dwellMs + moveMs;
    segments.push({ fromIdx: i, toIdx, dwellMs, moveMs, startMs, endMs: cursor });
  }
  return { segments, totalMs: Math.max(1, cursor) };
}

interface FramePose {
  readonly joints: StickJoints;
  readonly barLine: BarLine | undefined;
  readonly activeIdx: number;
  readonly focusPhase: ExercisePhase | null;
  readonly focusOpacity: number;
}

function sampleTimeline(
  phases: readonly ExercisePhase[],
  timeline: { readonly segments: readonly CycleSegment[]; readonly totalMs: number },
  elapsedMs: number
): FramePose {
  const t = ((elapsedMs % timeline.totalMs) + timeline.totalMs) % timeline.totalMs;
  const seg = timeline.segments.find((s) => t >= s.startMs && t < s.endMs) ?? timeline.segments[0]!;
  const from = phases[seg.fromIdx]!;
  const to = phases[seg.toIdx]!;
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

function computeAngleArc(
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
function pickTrailJoint(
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

function buildMotionTrailPath(
  phases: readonly ExercisePhase[],
  timeline: { readonly segments: readonly CycleSegment[]; readonly totalMs: number },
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

function buildRecentTailPath(
  phases: readonly ExercisePhase[],
  timeline: { readonly segments: readonly CycleSegment[]; readonly totalMs: number },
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

function computeFloorShadow(
  joints: StickJoints,
  floorY: number
): { readonly cx: number; readonly rx: number; readonly opacity: number } {
  const xs: number[] = [];
  let lowestY = 0;
  for (const key of STICK_JOINT_KEYS) {
    const p = joints[key];
    xs.push(p.x);
    if (p.y > lowestY) lowestY = p.y;
  }
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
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

interface KinematicFigureProps {
  guide: ExerciseGuide;
  joints: StickJoints;
  barLine?: BarLine;
  floorY?: number;
  benchRect?: ExercisePhase['benchRect'];
  guideFocusJoint?: StickJointKey;
  activeFocusPhase: ExercisePhase | null;
  focusOpacity: number;
  trailTrackPath?: string | null;
  trailTailPath?: string | null;
  mini?: boolean;
}

const KinematicFigure = memo<KinematicFigureProps>(
  ({
    guide,
    joints,
    barLine,
    floorY,
    benchRect,
    guideFocusJoint,
    activeFocusPhase,
    focusOpacity,
    trailTrackPath = null,
    trailTailPath = null,
    mini = false,
  }) => {
    const uid = useId().replace(/:/g, '');
    const glowId = `efg-glow-${uid}`;
    const shadowGradId = `efg-shadow-${uid}`;
    const bilateral = isBilateralPose(guide, joints);
    const floorShadow = useMemo(
      () => (floorY !== undefined ? computeFloorShadow(joints, floorY) : null),
      [joints, floorY]
    );
    const primeBones = useMemo(
      () => getPrimeBones(activeFocusPhase?.focusJoint ?? guideFocusJoint, bilateral),
      [activeFocusPhase?.focusJoint, guideFocusJoint, bilateral]
    );

    const activeFocusJoint = activeFocusPhase?.focusJoint;
    const angleArc = useMemo(() => {
      if (mini || !activeFocusJoint || !activeFocusPhase?.targetAngleDeg || focusOpacity < 0.08) {
        return null;
      }
      const vertex = joints[activeFocusJoint];
      const pair = ANGLE_NEIGHBORS[activeFocusJoint];
      let pA: Point2D;
      let pB: Point2D;
      if (pair) {
        pA = joints[pair[0]];
        pB = joints[pair[1]];
      } else if (activeFocusJoint === 'ankleL' || activeFocusJoint === 'ankleR') {
        const kneeKey = activeFocusJoint === 'ankleL' ? 'kneeL' : 'kneeR';
        pA = joints[kneeKey];
        pB = { x: Math.min(95, vertex.x + 8), y: floorY ?? 90 };
      } else {
        return null;
      }
      return computeAngleArc(vertex, pA, pB, 9.2);
    }, [mini, activeFocusJoint, activeFocusPhase?.targetAngleDeg, focusOpacity, joints, floorY]);

    const farBones: Array<readonly [StickJointKey, StickJointKey]> = [];
    const midBones: Array<readonly [StickJointKey, StickJointKey]> = [];
    const hotBones: Array<readonly [StickJointKey, StickJointKey]> = [];

    for (const pair of STICK_BONES) {
      const key = boneKey(pair[0], pair[1]);
      if (primeBones.has(key)) {
        hotBones.push(pair);
      } else if (!bilateral && RIGHT_SIDE_BONES.has(key)) {
        farBones.push(pair);
      } else {
        midBones.push(pair);
      }
    }

    const head = joints.head;
    const strokeScale = mini ? 1.25 : 1;

    return (
      <svg
        viewBox="0 0 100 100"
        width="100%"
        height="100%"
        role="img"
        aria-label={`הדגמת תנועה של ${guide.titleHe}`}
        style={{ display: 'block', overflow: 'visible' }}
      >
        <defs>
          <filter id={glowId} x="-30%" y="-30%" width="160%" height="160%">
            <feGaussianBlur stdDeviation={mini ? '1.3' : '1.8'} result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
          <radialGradient id={shadowGradId} cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#000000" stopOpacity="0.85" />
            <stop offset="62%" stopColor="#000000" stopOpacity="0.32" />
            <stop offset="100%" stopColor="#000000" stopOpacity="0" />
          </radialGradient>
        </defs>

        {/* Reference floor line & grounded contact shadow */}
        {floorY !== undefined && (
          <g aria-hidden>
            {floorShadow && (
              <ellipse
                cx={floorShadow.cx}
                cy={floorY + 0.8}
                rx={floorShadow.rx}
                ry={mini ? 2.4 : 3.2}
                fill={`url(#${shadowGradId})`}
                opacity={floorShadow.opacity}
              />
            )}
            <line
              x1={8}
              y1={floorY}
              x2={92}
              y2={floorY}
              stroke="rgba(255,255,255,0.22)"
              strokeWidth={1.1 * strokeScale}
              strokeLinecap="round"
            />
            {!mini && (
              <line
                x1={22}
                y1={floorY}
                x2={78}
                y2={floorY}
                stroke="var(--fs-accent)"
                strokeOpacity={0.34}
                strokeWidth={1.15}
                strokeLinecap="round"
              />
            )}
          </g>
        )}

        {/* Biomechanical joint motion-trail arc */}
        {trailTrackPath && !mini && (
          <g aria-hidden>
            <path
              d={trailTrackPath}
              fill="none"
              stroke="var(--fs-accent)"
              strokeOpacity={0.26}
              strokeWidth={1.15}
              strokeDasharray="1.8 2.1"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            {trailTailPath && (
              <path
                d={trailTailPath}
                fill="none"
                stroke="var(--fs-accent)"
                strokeOpacity={0.74}
                strokeWidth={1.8}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            )}
          </g>
        )}

        {/* Reference bench */}
        {benchRect && (
          <g aria-hidden>
            <rect
              x={benchRect.x}
              y={benchRect.y}
              width={benchRect.width}
              height={benchRect.height}
              rx={1.8}
              fill="rgba(255,255,255,0.14)"
              stroke="rgba(255,255,255,0.34)"
              strokeWidth={0.9}
            />
            <line
              x1={benchRect.x + 5}
              y1={benchRect.y + benchRect.height}
              x2={benchRect.x + 5}
              y2={88}
              stroke="rgba(255,255,255,0.22)"
              strokeWidth={1.6}
              strokeLinecap="round"
            />
            <line
              x1={benchRect.x + benchRect.width - 5}
              y1={benchRect.y + benchRect.height}
              x2={benchRect.x + benchRect.width - 5}
              y2={88}
              stroke="rgba(255,255,255,0.22)"
              strokeWidth={1.6}
              strokeLinecap="round"
            />
          </g>
        )}

        {/* Reference barbell / pull-up bar */}
        {barLine && (
          <g aria-hidden>
            <line
              x1={barLine.x1}
              y1={barLine.y1}
              x2={barLine.x2}
              y2={barLine.y2}
              stroke="rgba(255,255,255,0.68)"
              strokeWidth={2 * strokeScale}
              strokeLinecap="round"
            />
            <circle
              cx={barLine.x1}
              cy={barLine.y1}
              r={1.6 * strokeScale}
              fill="rgba(255,255,255,0.8)"
            />
            <circle
              cx={barLine.x2}
              cy={barLine.y2}
              r={1.6 * strokeScale}
              fill="rgba(255,255,255,0.8)"
            />
          </g>
        )}

        {/* Target joint angle arc + degree callout */}
        {angleArc && activeFocusPhase?.targetAngleDeg && (
          <g aria-hidden opacity={focusOpacity}>
            <path d={angleArc.wedgePath} fill="var(--fs-accent)" fillOpacity={0.18} />
            <path
              d={angleArc.arcPath}
              fill="none"
              stroke="var(--fs-accent)"
              strokeWidth={1.35}
              strokeDasharray="2.2 1.6"
              strokeLinecap="round"
            />
            <rect
              x={angleArc.label.x - 10.5}
              y={angleArc.label.y - 5.2}
              width={21}
              height={10.4}
              rx={5.2}
              fill="rgba(7, 20, 18, 0.88)"
              stroke="var(--fs-accent)"
              strokeWidth={0.7}
            />
            <text
              x={angleArc.label.x}
              y={angleArc.label.y + 0.6}
              textAnchor="middle"
              dominantBaseline="central"
              fill="var(--fs-accent)"
              fontSize={5.8}
              fontWeight={700}
              fontFamily="var(--font-mono)"
            >
              {activeFocusPhase.targetAngleDeg}°
            </text>
          </g>
        )}

        {/* Layer 1: Far-side bones (2.5D depth) */}
        <g
          aria-hidden
          stroke="rgba(255,255,255,0.34)"
          strokeWidth={2.2 * strokeScale}
          strokeLinecap="round"
        >
          {farBones.map(([a, b]) => (
            <line
              key={boneKey(a, b)}
              x1={joints[a].x}
              y1={joints[a].y}
              x2={joints[b].x}
              y2={joints[b].y}
            />
          ))}
        </g>

        {/* Layer 2: Primary structural bones */}
        <g
          aria-hidden
          stroke="rgba(255,255,255,0.86)"
          strokeWidth={2.6 * strokeScale}
          strokeLinecap="round"
        >
          {midBones.map(([a, b]) => (
            <line
              key={boneKey(a, b)}
              x1={joints[a].x}
              y1={joints[a].y}
              x2={joints[b].x}
              y2={joints[b].y}
            />
          ))}
        </g>

        {/* Layer 3: Glowing prime-mover bones */}
        <g
          aria-hidden
          stroke="var(--fs-accent)"
          strokeWidth={3.1 * strokeScale}
          strokeLinecap="round"
          filter={`url(#${glowId})`}
        >
          {hotBones.map(([a, b]) => (
            <line
              key={boneKey(a, b)}
              x1={joints[a].x}
              y1={joints[a].y}
              x2={joints[b].x}
              y2={joints[b].y}
            />
          ))}
        </g>

        {/* Athletic head with subtle studio specular rim */}
        <g aria-hidden>
          <circle
            cx={head.x}
            cy={head.y}
            r={3.5 * strokeScale}
            fill="var(--fs-rubber)"
            stroke="rgba(255,255,255,0.92)"
            strokeWidth={1.5 * strokeScale}
          />
          {!mini && (
            <circle cx={head.x - 1.1} cy={head.y - 1.1} r={0.85} fill="rgba(255,255,255,0.45)" />
          )}
        </g>

        {/* Machined joint nodes with specular highlights */}
        {STICK_JOINT_KEYS.map((key) => {
          if (key === 'head' || key === 'neck') return null;
          const p = joints[key];
          const isFocus =
            key === activeFocusJoint ||
            (bilateral && activeFocusJoint != null && key === MIRROR_JOINT[activeFocusJoint]);
          const isFar =
            !bilateral &&
            (key === 'shoulderR' ||
              key === 'elbowR' ||
              key === 'wristR' ||
              key === 'hipR' ||
              key === 'kneeR' ||
              key === 'ankleR');
          if (isFar && mini) return null;
          return (
            <g key={key} aria-hidden>
              {isFocus && focusOpacity > 0.1 && (
                <circle
                  cx={p.x}
                  cy={p.y}
                  r={4.4 * strokeScale}
                  fill="var(--fs-accent)"
                  fillOpacity={0.26 * focusOpacity}
                />
              )}
              <circle
                cx={p.x}
                cy={p.y}
                r={(isFocus ? 2.35 : 1.6) * strokeScale}
                fill={isFocus ? 'var(--fs-accent)' : 'var(--fs-rubber)'}
                stroke={
                  isFocus
                    ? 'var(--color-ink-on-dark)'
                    : isFar
                      ? 'rgba(255,255,255,0.45)'
                      : 'rgba(255,255,255,0.94)'
                }
                strokeWidth={(isFocus ? 1.15 : 0.95) * strokeScale}
              />
              {!mini && !isFar && (
                <circle
                  cx={p.x - 0.5}
                  cy={p.y - 0.5}
                  r={isFocus ? 0.65 : 0.45}
                  fill="rgba(255,255,255,0.72)"
                />
              )}
            </g>
          );
        })}
      </svg>
    );
  }
);

KinematicFigure.displayName = 'KinematicFigure';

export const ExerciseFormGuide = memo<ExerciseFormGuideProps>(
  ({ kind, mode = 'full', compact = false, hideHeader = false, surface, onClose, className }) => {
    const guide = EXERCISE_GUIDES[kind];
    const reducedMotion = useReducedMotion();
    const timeline = useMemo(() => buildCycleTimeline(guide.phases), [guide.phases]);

    const firstFocusIdx = useMemo(() => {
      const idx = guide.phases.findIndex((p) => Boolean(p.focusJoint));
      return idx >= 0 ? idx : 0;
    }, [guide.phases]);

    const guideFocusJoint = guide.phases[firstFocusIdx]?.focusJoint;
    const floorY = useMemo(
      () => guide.phases.find((p) => p.floorY !== undefined)?.floorY,
      [guide.phases]
    );
    const benchRect = useMemo(
      () => guide.phases.find((p) => p.benchRect !== undefined)?.benchRect,
      [guide.phases]
    );

    const [playing, setPlaying] = useState<boolean>(() => !reducedMotion);
    const [playbackRate, setPlaybackRate] = useState<0.5 | 1>(1);
    const [manualPhaseIdx, setManualPhaseIdx] = useState<number>(() =>
      reducedMotion ? firstFocusIdx : 0
    );
    const [elapsedMs, setElapsedMs] = useState<number>(0);

    const trailJoint = useMemo(
      () => pickTrailJoint(guide.phases, guideFocusJoint),
      [guide.phases, guideFocusJoint]
    );
    const trailTrackPath = useMemo(
      () => (trailJoint ? buildMotionTrailPath(guide.phases, timeline, trailJoint) : null),
      [guide.phases, timeline, trailJoint]
    );

    // Sync playing state with reduced motion changes.
    useEffect(() => {
      if (reducedMotion) {
        setPlaying(false);
        setManualPhaseIdx(firstFocusIdx);
      }
    }, [reducedMotion, firstFocusIdx]);

    // Reset phase cleanly when the exercise kind changes.
    const prevKind = useRef(kind);
    useEffect(() => {
      if (prevKind.current === kind) return;
      prevKind.current = kind;
      setElapsedMs(0);
      setManualPhaseIdx(reducedMotion ? firstFocusIdx : 0);
      setPlaying(!reducedMotion);
    }, [kind, reducedMotion, firstFocusIdx]);

    // 60 fps requestAnimationFrame loop (strictly skipped under reduced motion or pause).
    useEffect(() => {
      if (!playing || reducedMotion) return;
      let rafId = 0;
      let lastTs: number | null = null;
      const tick = (now: number) => {
        if (lastTs != null) {
          const dt = Math.min(80, Math.max(0, now - lastTs)) * playbackRate;
          setElapsedMs((prev) => (prev + dt) % timeline.totalMs);
        }
        lastTs = now;
        rafId = requestAnimationFrame(tick);
      };
      rafId = requestAnimationFrame(tick);
      return () => cancelAnimationFrame(rafId);
    }, [playing, reducedMotion, playbackRate, timeline.totalMs]);

    const toggleSpeed = useCallback(() => {
      setPlaybackRate((prev) => (prev === 1 ? 0.5 : 1));
    }, []);

    const trailTailPath = useMemo(() => {
      if (!trailJoint || !playing || reducedMotion || mode === 'pip') return null;
      return buildRecentTailPath(guide.phases, timeline, trailJoint, elapsedMs);
    }, [trailJoint, playing, reducedMotion, mode, guide.phases, timeline, elapsedMs]);

    const pose: FramePose = useMemo(() => {
      if (playing && !reducedMotion) {
        return sampleTimeline(guide.phases, timeline, elapsedMs);
      }
      const safeIdx = Math.min(manualPhaseIdx, guide.phases.length - 1);
      const p = guide.phases[safeIdx] ?? guide.phases[0]!;
      return {
        joints: p.joints,
        barLine: p.barLine,
        activeIdx: safeIdx,
        focusPhase: p.focusJoint ? p : null,
        focusOpacity: p.focusJoint ? 1 : 0,
      };
    }, [playing, reducedMotion, guide.phases, timeline, elapsedMs, manualPhaseIdx]);

    const currentPhase = guide.phases[pose.activeIdx] ?? guide.phases[0]!;

    const selectPhase = useCallback(
      (idx: number) => {
        setPlaying(false);
        setManualPhaseIdx(idx);
        const seg = timeline.segments[idx];
        if (seg) setElapsedMs(seg.startMs);
      },
      [timeline.segments]
    );

    const togglePlay = useCallback(() => {
      if (reducedMotion) {
        setManualPhaseIdx((prev) => (prev + 1) % guide.phases.length);
        return;
      }
      setPlaying((prev) => {
        if (!prev) {
          const seg = timeline.segments[manualPhaseIdx];
          if (seg) setElapsedMs(seg.startMs);
        } else {
          setManualPhaseIdx(pose.activeIdx);
        }
        return !prev;
      });
    }, [reducedMotion, guide.phases.length, manualPhaseIdx, pose.activeIdx, timeline.segments]);

    // ---- Picture-in-Picture mini-guide mode ----
    if (mode === 'pip') {
      return (
        <aside
          aria-label={`הדגמת תנועה: ${guide.titleHe}`}
          className={className}
          style={{
            position: 'relative',
            width: 108,
            minHeight: 126,
            padding: '10px 8px 8px',
            borderRadius: 'var(--radius-xl)',
            background: 'rgba(10, 14, 15, 0.72)',
            backdropFilter: 'saturate(180%) blur(18px)',
            WebkitBackdropFilter: 'saturate(180%) blur(18px)',
            border: '1px solid rgba(255, 255, 255, 0.16)',
            boxShadow: '0 10px 28px rgba(0, 0, 0, 0.45)',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: 4,
            color: INK,
            overflow: 'hidden',
          }}
        >
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="סגירת תצוגת ההדגמה"
              className="active:scale-[0.98] transition-ui focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fs-accent)]"
              style={{
                position: 'absolute',
                top: 0,
                insetInlineEnd: 0,
                width: 44,
                height: 44,
                display: 'inline-flex',
                alignItems: 'flex-start',
                justifyContent: 'flex-end',
                padding: 5,
                background: 'transparent',
                border: 'none',
                color: INK,
                zIndex: 2,
              }}
            >
              <span
                aria-hidden
                style={{
                  width: 22,
                  height: 22,
                  borderRadius: 'var(--radius-full)',
                  background: 'rgba(0, 0, 0, 0.58)',
                  border: '1px solid rgba(255, 255, 255, 0.22)',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <X size={13} strokeWidth={2.5} />
              </span>
            </button>
          )}

          {reducedMotion ? (
            <button
              type="button"
              onClick={togglePlay}
              aria-label={`לשלב הבא בהדגמת ${guide.titleHe}`}
              className="active:scale-[0.98] transition-ui focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fs-accent)]"
              style={{
                width: 84,
                height: 84,
                flexShrink: 0,
                padding: 0,
                background: 'transparent',
                border: 'none',
                borderRadius: 'var(--radius-md)',
              }}
            >
              <KinematicFigure
                guide={guide}
                joints={pose.joints}
                barLine={pose.barLine}
                floorY={floorY}
                benchRect={benchRect}
                guideFocusJoint={guideFocusJoint}
                activeFocusPhase={pose.focusPhase}
                focusOpacity={pose.focusOpacity}
                mini
              />
            </button>
          ) : (
            <div style={{ width: 84, height: 84, flexShrink: 0 }}>
              <KinematicFigure
                guide={guide}
                joints={pose.joints}
                barLine={pose.barLine}
                floorY={floorY}
                benchRect={benchRect}
                guideFocusJoint={guideFocusJoint}
                activeFocusPhase={pose.focusPhase}
                focusOpacity={pose.focusOpacity}
                mini
              />
            </div>
          )}

          <span
            style={{
              maxWidth: '100%',
              fontSize: 10.5,
              fontWeight: 700,
              lineHeight: 1.2,
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              color: pose.focusPhase ? 'var(--fs-accent)' : INK,
              paddingInline: 4,
            }}
          >
            {currentPhase.labelHe}
          </span>
        </aside>
      );
    }

    // ---- Full / Compact mode ----
    const resolvedSurface = surface ?? (compact ? 'stage' : 'card');
    const isStage = resolvedSurface === 'stage';

    const cardBg = isStage ? 'rgba(255, 255, 255, 0.05)' : 'var(--fs-surface)';
    const cardBorder = isStage ? 'rgba(255, 255, 255, 0.12)' : 'var(--color-border)';
    const inkPrimary = isStage ? INK : 'var(--fs-ink)';
    const inkMuted = isStage ? 'rgba(255, 255, 255, 0.74)' : 'var(--fs-muted)';
    const accentText = isStage ? 'var(--fs-accent)' : 'var(--fs-accent-text)';
    const chipBg = isStage ? 'rgba(255, 255, 255, 0.08)' : 'var(--fs-surface-2)';

    return (
      <section
        dir="rtl"
        aria-label={`מדריך ביצוע: ${guide.titleHe}`}
        className={className}
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: compact ? 8 : hideHeader ? 12 : 14,
          padding: compact ? 10 : 16,
          borderRadius: 'var(--radius-xl)',
          background: cardBg,
          border: `1px solid ${cardBorder}`,
          boxShadow: isStage ? 'none' : 'var(--elevation-1)',
          color: inkPrimary,
          textAlign: 'start',
        }}
      >
        {/* Header (full mode only): when hideHeader is set, keep only the concise targetCue pill */}
        {!compact &&
          (hideHeader ? (
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-start' }}>
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  padding: '5px 12px',
                  borderRadius: 'var(--radius-full)',
                  background: isStage
                    ? 'color-mix(in srgb, var(--fs-accent) 16%, transparent)'
                    : 'color-mix(in srgb, var(--fs-accent) 12%, var(--fs-surface-2))',
                  border: '1px solid color-mix(in srgb, var(--fs-accent) 30%, transparent)',
                  fontSize: 13,
                  fontWeight: 700,
                  lineHeight: 1.35,
                  color: accentText,
                }}
              >
                {guide.targetCue}
              </span>
            </div>
          ) : (
            <div
              style={{
                display: 'flex',
                alignItems: 'flex-start',
                justifyContent: 'space-between',
                gap: 10,
                flexWrap: 'wrap',
              }}
            >
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4, minWidth: 0 }}>
                <h3
                  style={{
                    margin: 0,
                    fontFamily: 'var(--font-display)',
                    fontWeight: 700,
                    fontSize: 18,
                    lineHeight: 1.2,
                    color: inkPrimary,
                  }}
                >
                  {guide.titleHe}
                </h3>
                <p
                  style={{
                    margin: 0,
                    fontSize: 13.5,
                    fontWeight: 600,
                    color: accentText,
                  }}
                >
                  {guide.targetCue}
                </p>
              </div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {guide.primaryMuscles.map((muscle) => (
                  <span
                    key={muscle}
                    style={{
                      padding: '4px 10px',
                      borderRadius: 'var(--radius-full)',
                      background: chipBg,
                      color: inkPrimary,
                      fontSize: 12,
                      fontWeight: 600,
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {muscle}
                  </span>
                ))}
              </div>
            </div>
          ))}

        {/* Main studio body: 2-column split on desktop (animation + phases | placement + steps + checks) */}
        <div
          className={
            compact
              ? 'flex flex-col gap-2'
              : 'grid grid-cols-1 lg:grid-cols-[minmax(300px,360px)_1fr] lg:items-start gap-3.5 lg:gap-5'
          }
        >
          <div
            style={{ display: 'flex', flexDirection: 'column', gap: compact ? 8 : 10, minWidth: 0 }}
          >
            {/* Machined dark kinematic viewport */}
            <div
              className={compact ? undefined : 'lg:h-[264px]'}
              style={{
                position: 'relative',
                height: compact ? 132 : 216,
                borderRadius: 'var(--radius-lg)',
                background:
                  'radial-gradient(circle at 50% 36%, color-mix(in srgb, var(--fs-accent) 16%, var(--fs-rubber)) 0%, var(--fs-rubber) 78%)',
                border: '1px solid rgba(255, 255, 255, 0.12)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                overflow: 'hidden',
              }}
            >
              {/* Top-start camera view badge (omitted when outer card header already renders it via hideHeader) */}
              {!hideHeader && (
                <span
                  style={{
                    position: 'absolute',
                    top: 10,
                    insetInlineStart: 10,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 5,
                    padding: '4px 10px',
                    borderRadius: 'var(--radius-full)',
                    background: 'rgba(0, 0, 0, 0.56)',
                    border: '1px solid rgba(255, 255, 255, 0.14)',
                    color: INK,
                    fontSize: 11.5,
                    fontWeight: 600,
                    whiteSpace: 'nowrap',
                  }}
                >
                  <Camera size={12} aria-hidden style={{ color: 'var(--fs-accent)' }} />
                  {VIEW_BADGE_HE[guide.view]}
                </span>
              )}

              {/* Top-end playback speed (0.5x / 1x) + Play / Pause controls (>= 44x44 touch targets) */}
              {!reducedMotion && (
                <div
                  style={{
                    position: 'absolute',
                    top: 6,
                    insetInlineEnd: 6,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    zIndex: 2,
                  }}
                >
                  <button
                    type="button"
                    onClick={toggleSpeed}
                    aria-label={playbackRate === 0.5 ? 'מהירות הדגמה רגילה' : 'הילוך איטי להדגמה'}
                    aria-pressed={playbackRate === 0.5}
                    className="active:scale-[0.97] motion-reduce:active:scale-100 transition-transform duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fs-accent)]"
                    style={{
                      minWidth: 44,
                      height: 44,
                      padding: '0 10px',
                      borderRadius: 'var(--radius-full)',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      background:
                        playbackRate === 0.5
                          ? 'color-mix(in srgb, var(--fs-accent) 22%, rgba(0, 0, 0, 0.72))'
                          : 'rgba(0, 0, 0, 0.56)',
                      border:
                        playbackRate === 0.5
                          ? '1px solid var(--fs-accent)'
                          : '1px solid rgba(255, 255, 255, 0.18)',
                      color: playbackRate === 0.5 ? 'var(--fs-accent)' : INK,
                      fontSize: 12.5,
                      fontWeight: 700,
                    }}
                  >
                    <span dir="ltr" className="kinetic-number">
                      {playbackRate === 0.5 ? '0.5×' : '1×'}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={togglePlay}
                    aria-label={playing ? 'השהיית ההדגמה' : 'הפעלת ההדגמה'}
                    aria-pressed={playing}
                    className="active:scale-[0.97] motion-reduce:active:scale-100 transition-transform duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fs-accent)]"
                    style={{
                      width: 44,
                      height: 44,
                      borderRadius: 'var(--radius-full)',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      background: 'rgba(0, 0, 0, 0.56)',
                      border: '1px solid rgba(255, 255, 255, 0.18)',
                      color: INK,
                    }}
                  >
                    {playing ? <Pause size={17} aria-hidden /> : <Play size={17} aria-hidden />}
                  </button>
                </div>
              )}

              {/* Centered SVG kinematic skeleton */}
              <div
                className={compact ? undefined : 'lg:w-[206px] lg:h-[206px]'}
                style={{
                  width: compact ? 108 : 178,
                  height: compact ? 108 : 178,
                  marginBottom: compact ? 12 : 14,
                }}
              >
                <KinematicFigure
                  guide={guide}
                  joints={pose.joints}
                  barLine={pose.barLine}
                  floorY={floorY}
                  benchRect={benchRect}
                  guideFocusJoint={guideFocusJoint}
                  activeFocusPhase={pose.focusPhase}
                  focusOpacity={pose.focusOpacity}
                  trailTrackPath={trailTrackPath}
                  trailTailPath={trailTailPath}
                />
              </div>

              {/* Live phase pill */}
              <div
                style={{
                  position: 'absolute',
                  bottom: 8,
                  insetInline: 10,
                  display: 'flex',
                  justifyContent: 'center',
                  pointerEvents: 'none',
                }}
              >
                <span
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    padding: '4px 12px',
                    borderRadius: 'var(--radius-full)',
                    background: 'rgba(0, 0, 0, 0.68)',
                    border: `1px solid ${
                      pose.focusPhase
                        ? 'color-mix(in srgb, var(--fs-accent) 55%, transparent)'
                        : 'rgba(255, 255, 255, 0.14)'
                    }`,
                    color: INK,
                    fontSize: 12,
                    fontWeight: 700,
                    whiteSpace: 'nowrap',
                  }}
                >
                  <span>{currentPhase.labelHe}</span>
                  {currentPhase.targetAngleDeg !== undefined && (
                    <span
                      dir="ltr"
                      className="kinetic-number"
                      style={{ color: 'var(--fs-accent)', fontWeight: 700 }}
                    >
                      {currentPhase.targetAngleDeg}°
                    </span>
                  )}
                </span>
              </div>
            </div>

            {/* Interactive phase step pills (>= 44px touch target) with soft inline-end fade mask */}
            <div
              role="group"
              aria-label="שלבי התנועה"
              style={{
                display: 'flex',
                gap: 6,
                overflowX: 'auto',
                scrollbarWidth: 'none',
                paddingBlock: 1,
                paddingInlineEnd: 18,
                maskImage: 'linear-gradient(to right, transparent 0px, black 20px, black 100%)',
                WebkitMaskImage:
                  'linear-gradient(to right, transparent 0px, black 20px, black 100%)',
              }}
            >
              {guide.phases.map((phase, idx) => {
                const active = idx === pose.activeIdx;
                return (
                  <button
                    key={`${phase.labelHe}-${idx}`}
                    type="button"
                    onClick={() => selectPhase(idx)}
                    aria-pressed={active}
                    className="active:scale-[0.97] motion-reduce:active:scale-100 transition-transform duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fs-accent)]"
                    style={{
                      flex: '1 0 auto',
                      minHeight: 44,
                      padding: '0 12px',
                      borderRadius: 'var(--radius-full)',
                      fontSize: 12.5,
                      fontWeight: active ? 700 : 500,
                      whiteSpace: 'nowrap',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 6,
                      color: active ? 'var(--color-ink-on-accent)' : inkPrimary,
                      background: active ? 'var(--fs-accent)' : chipBg,
                      border: active ? '1px solid var(--fs-accent)' : `1px solid ${cardBorder}`,
                    }}
                  >
                    <span
                      dir="ltr"
                      className="kinetic-number"
                      style={{ fontSize: 11, opacity: active ? 0.85 : 0.7 }}
                    >
                      {idx + 1}
                    </span>
                    <span>{phase.labelHe}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Compact footer OR full cues column (adjacent to animation on desktop) */}
          {compact ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
              <p
                style={{
                  margin: 0,
                  fontSize: 12.5,
                  lineHeight: 1.3,
                  fontWeight: 700,
                  color: accentText,
                  textAlign: 'center',
                }}
              >
                {guide.targetCue}
              </p>
              <p
                style={{
                  margin: 0,
                  fontSize: 11.5,
                  lineHeight: 1.3,
                  color: inkMuted,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 6,
                  flexWrap: 'wrap',
                }}
              >
                <Smartphone size={13} aria-hidden />
                <span>{HEIGHT_LABEL_HE[guide.phonePlacement.height]}</span>
                <span aria-hidden>·</span>
                <DistanceHe distanceM={guide.phonePlacement.distanceM} />
                <span aria-hidden>·</span>
                <span>{VIEW_BADGE_HE[guide.view]}</span>
              </p>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14, minWidth: 0 }}>
              {/* Phone placement block */}
              <div
                style={{
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: 10,
                  padding: '10px 12px',
                  borderRadius: 'var(--radius-md)',
                  background: chipBg,
                }}
              >
                <Smartphone
                  size={17}
                  aria-hidden
                  style={{ color: accentText, flexShrink: 0, marginTop: 2 }}
                />
                <div style={{ display: 'flex', flexDirection: 'column', gap: 3, minWidth: 0 }}>
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 8,
                      flexWrap: 'wrap',
                      fontSize: 12.5,
                      fontWeight: 700,
                      color: inkPrimary,
                    }}
                  >
                    <span>{VIEW_BADGE_HE[guide.view]}</span>
                    <span aria-hidden style={{ color: inkMuted }}>
                      ·
                    </span>
                    <span>{HEIGHT_LABEL_HE[guide.phonePlacement.height]}</span>
                    <span aria-hidden style={{ color: inkMuted }}>
                      ·
                    </span>
                    <DistanceHe distanceM={guide.phonePlacement.distanceM} color={accentText} />
                  </div>
                  <p style={{ margin: 0, fontSize: 13, lineHeight: 1.45, color: inkMuted }}>
                    {guide.phonePlacement.angleHe}
                  </p>
                </div>
              </div>

              {/* 3-step checklist */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <h4
                  style={{
                    margin: 0,
                    fontFamily: 'var(--font-body)',
                    fontSize: 12.5,
                    fontWeight: 700,
                    color: inkMuted,
                  }}
                >
                  איך לבצע נכון
                </h4>
                <ol
                  style={{
                    margin: 0,
                    padding: 0,
                    listStyle: 'none',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 8,
                  }}
                >
                  {guide.steps.map((step, i) => (
                    <li
                      key={step}
                      style={{
                        display: 'flex',
                        alignItems: 'flex-start',
                        gap: 10,
                        fontSize: 13.5,
                        lineHeight: 1.5,
                        color: inkPrimary,
                      }}
                    >
                      <span
                        dir="ltr"
                        className="kinetic-number"
                        aria-hidden
                        style={{
                          width: 22,
                          height: 22,
                          flexShrink: 0,
                          marginTop: 1,
                          borderRadius: 'var(--radius-full)',
                          background: chipBg,
                          color: accentText,
                          fontSize: 12,
                          fontWeight: 700,
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}
                      >
                        {i + 1}
                      </span>
                      <span>{step}</span>
                    </li>
                  ))}
                </ol>
              </div>

              {/* What the camera checks (mistake badges from RULE) */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <h4
                  style={{
                    margin: 0,
                    fontFamily: 'var(--font-body)',
                    fontSize: 12.5,
                    fontWeight: 700,
                    color: inkMuted,
                  }}
                >
                  מה המצלמה בודקת
                </h4>
                <ul
                  style={{
                    margin: 0,
                    padding: 0,
                    listStyle: 'none',
                    display: 'flex',
                    flexWrap: 'wrap',
                    gap: 6,
                  }}
                >
                  {guide.mistakes.map((ruleId) => {
                    const rule = RULE[ruleId];
                    return (
                      <li
                        key={ruleId}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 6,
                          padding: '6px 10px',
                          borderRadius: 'var(--radius-full)',
                          background: 'color-mix(in srgb, var(--fs-warn) 12%, transparent)',
                          border: '1px solid color-mix(in srgb, var(--fs-warn) 32%, transparent)',
                          color: inkPrimary,
                          fontSize: 12.5,
                          fontWeight: 600,
                        }}
                      >
                        <AlertTriangle
                          size={13}
                          strokeWidth={2.3}
                          aria-hidden
                          style={{ color: 'var(--fs-warn)', flexShrink: 0 }}
                        />
                        <span>{rule.name}</span>
                      </li>
                    );
                  })}
                </ul>
              </div>
            </div>
          )}
        </div>
      </section>
    );
  }
);

ExerciseFormGuide.displayName = 'ExerciseFormGuide';
