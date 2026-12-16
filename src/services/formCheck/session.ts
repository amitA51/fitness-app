// ============================================================================
// formCheck/session — run the analyser on the live camera or on a video file.
// ----------------------------------------------------------------------------
// Ported from IronM (github.com/thetahealth/ironm, Apache-2.0,
// ironm_agent/web/formcheck.js — startCoach / analyseVideo / painter). Frames
// are processed on the device and never stored or uploaded.
// ============================================================================

import { playBeep, unlockAudio } from '../../utils/audio';
import {
  DEPTH_MAX,
  DEPTH_REARM,
  type FormEvent,
  type RepEvent,
  type SetEvent,
  type ViewVote,
  createAnalyser,
} from './analyser';
import {
  type BarPathLiveRing,
  type RepBarPathSummary,
  type SetBarPathSummary,
  barPathAnchorMode,
  createBarPathTracer,
  drawLiveBarPath,
  summarizeSetBarPath,
} from './barPath';
import {
  EXERCISE_GUIDES,
  type Point2D,
  STICK_BONES,
  STICK_JOINT_KEYS,
  type StickJointKey,
} from './exerciseGuides';
import { type FramingReading, type FramingStatus, createFramingDetector } from './framing';
import { BONES, DOTS, type Landmark, P } from './geometry';
import {
  type LightingReading,
  type SignalBars,
  computePoseConfidence,
  createLightingSampler,
} from './lighting';
import { KIND_SETUP } from './moves';
import { createAngleSmoother, createLandmarkSmoother } from './oneEuroFilter';
import {
  type PersonalCalibration,
  type SetCalibrationSample,
  readPersonalCalibration,
  recordSetCalibration,
} from './personalCalibration';
import { type PoseModel, type PoseModelQuality, loadPoseModel } from './poseModel';
import {
  FAULT_BONES,
  FAULT_JOINTS,
  FAULT_VECTOR,
  type FaultVector,
  type MoveKind,
  PRIMARY_ANGLE_JOINTS,
  type RuleId,
  byRank,
} from './rules';
import type { CoverageMode } from './visibilityScope';
import { type Voice, type VoiceMode, browserSpeaker, createVoice, unlockSpeech } from './voice';

/** Only the first 3 minutes of a clip are analysed. */
export const VIDEO_MAX_S = 180;
/** A clip that reports neither metadata nor an error within this long is refused. */
const METADATA_TIMEOUT_MS = 15_000;
/** No rep, hold or cue for this long = resting between sets. */
const IDLE_AFTER_MS = 10_000;
/**
 * While resting, look at most this often: every third frame of a 30 fps
 * camera (10 fps). A hair under 100 ms, or rounding makes it every fourth.
 */
const IDLE_FRAME_MS = 90;
/** Throttle live telemetry callbacks to ~10 Hz so React HUD stays fast. */
const TELEMETRY_INTERVAL_MS = 100;
/** Fallback warning accent (matches --fs-warn in light mode) when CSS token is unavailable. */
const DEFAULT_WARN_COLOR = '#e26e3f';
/** Warm amber accent for live framing corner brackets while adjusting distance/centering. */
const FRAMING_AMBER_COLOR = '#f59e0b';
/** Upper-body-only families whose framing brackets check torso + arms instead of full legs. */
const UPPER_FRAMING_KINDS: ReadonlySet<MoveKind> = new Set([
  'raise',
  'shrugs',
  'pullup',
  'pulldown',
  'cablerow',
  'pushdown',
  'facepull',
  'chestfly',
]);
const FLOOR_GHOST_KINDS: ReadonlySet<MoveKind> = new Set([
  'pushup',
  'kneepush',
  'plank',
  'sideplank',
  'row',
  'crunch',
  'hollowhold',
  'legcurl',
]);
const HANGING_GHOST_KINDS: ReadonlySet<MoveKind> = new Set(['pullup', 'hangraise']);
/** Continuous aligned framing hold required before starting hands-free 3-2-1 countdown. */
export const HANDS_FREE_HOLD_MS = 1200;
/** Total hands-free countdown duration across 3 -> 2 -> 1 -> Go. */
export const HANDS_FREE_COUNTDOWN_MS = 3000;
/** Maximum number of live directional correction arrows rendered simultaneously. */
const MAX_CORRECTION_ARROWS = 2;
const ARROW_MIN_VIS = 0.45;
const GHOST_KEY_JOINTS: readonly StickJointKey[] = [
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

export interface ProjectedGhost {
  readonly joints: Readonly<Record<StickJointKey, Point2D>>;
  readonly focusJoint: StickJointKey | null;
  readonly anchor: Point2D;
  readonly scale: number;
}

const dist2 = (a: Point2D, b: Point2D): number => Math.hypot(a.x - b.x, a.y - b.y);
const mid2 = (a: Point2D, b: Point2D): Point2D => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

function visibleMidPx(
  lm: readonly Landmark[],
  leftIdx: number,
  rightIdx: number,
  W: number,
  H: number
): Point2D | null {
  const isSeen = (p: Landmark | undefined): p is Landmark =>
    !!p && p.visibility >= 0.4 && p.x > 0.01 && p.x < 0.99 && p.y > 0.01 && p.y < 1.05;
  const l = lm[leftIdx];
  const r = lm[rightIdx];
  const lOk = isSeen(l);
  const rOk = isSeen(r);
  if (lOk && rOk) {
    return { x: ((l.x + r.x) / 2) * W, y: ((l.y + r.y) / 2) * H };
  }
  if (lOk) return { x: l.x * W, y: l.y * H };
  if (rOk) return { x: r.x * W, y: r.y * H };
  return null;
}

/**
 * Project the target bottom/peak posture from `EXERCISE_GUIDES[kind]` into
 * canvas pixel space, scaled by invariant live limb lengths and anchored to
 * the trainee's stationary contact point (ankles, floor wrists/ankles, bar
 * wrists, or hip/shoulder center).
 */
export function projectTargetGhost(
  lm: readonly Landmark[],
  kind: MoveKind,
  W: number,
  H: number
): ProjectedGhost | null {
  if (lm.length < 33 || W <= 0 || H <= 0) return null;
  const guide = EXERCISE_GUIDES[kind];
  const targetPhase =
    guide.phases.find((p) => Boolean(p.focusJoint)) ??
    guide.phases[Math.floor(guide.phases.length / 2)] ??
    guide.phases[0];
  if (!targetPhase) return null;

  const g = targetPhase.joints;
  const gShoulder = mid2(g.shoulderL, g.shoulderR);
  const gHip = mid2(g.hipL, g.hipR);
  const gKnee = mid2(g.kneeL, g.kneeR);
  const gAnkle = mid2(g.ankleL, g.ankleR);
  const gWrist = mid2(g.wristL, g.wristR);

  const lShoulder = visibleMidPx(lm, P.ls, P.rs, W, H);
  const lHip = visibleMidPx(lm, P.lh, P.rh, W, H);
  const lKnee = visibleMidPx(lm, P.lk, P.rk, W, H);
  const lAnkle = visibleMidPx(lm, P.la, P.ra, W, H);
  const lWrist = visibleMidPx(lm, 15, 16, W, H);

  // Measure live body scale from invariant bone segment lengths so the target
  // ghost never shrinks as the trainee squats or hinges down.
  let liveSum = 0;
  let ghostSum = 0;
  const addSeg = (la: Point2D | null, lb: Point2D | null, ga: Point2D, gb: Point2D) => {
    if (!la || !lb) return;
    const gd = dist2(ga, gb);
    const ld = dist2(la, lb);
    if (gd > 2 && ld > 4) {
      liveSum += ld;
      ghostSum += gd;
    }
  };
  addSeg(lShoulder, lHip, gShoulder, gHip);
  if (!UPPER_FRAMING_KINDS.has(kind)) {
    addSeg(lHip, lKnee, gHip, gKnee);
    addSeg(lKnee, lAnkle, gKnee, gAnkle);
  }
  if (liveSum <= 0 || ghostSum <= 0) {
    // Fallback to shoulder width for front-facing upper-body framing.
    const ls = lm[P.ls];
    const rs = lm[P.rs];
    const gShW = dist2(g.shoulderL, g.shoulderR);
    if (ls && rs && ls.visibility >= 0.4 && rs.visibility >= 0.4 && gShW > 4) {
      liveSum = Math.hypot((ls.x - rs.x) * W, (ls.y - rs.y) * H);
      ghostSum = gShW;
    } else {
      return null;
    }
  }

  const minSide = Math.min(W, H);
  const scale = Math.min(minSide * 0.015, Math.max(minSide * 0.0025, liveSum / ghostSum));

  // Choose stationary anchor point matching the exercise's contact surface.
  let anchorLive: Point2D | null = null;
  let anchorGhost: Point2D = gAnkle;
  if (HANGING_GHOST_KINDS.has(kind) && lWrist) {
    anchorLive = lWrist;
    anchorGhost = gWrist;
  } else if (FLOOR_GHOST_KINDS.has(kind) && lWrist && lAnkle) {
    anchorLive = mid2(lWrist, lAnkle);
    anchorGhost = mid2(gWrist, gAnkle);
  } else if (!UPPER_FRAMING_KINDS.has(kind) && lAnkle) {
    anchorLive = lAnkle;
    anchorGhost = gAnkle;
  } else if (lHip) {
    anchorLive = lHip;
    anchorGhost = gHip;
  } else if (lShoulder) {
    anchorLive = lShoulder;
    anchorGhost = gShoulder;
  }
  if (!anchorLive) return null;

  // Match the trainee's left/right facing direction on side-view guides.
  const isBilateral = guide.view === 'front' || Math.abs(g.shoulderR.x - g.shoulderL.x) > 8;
  let flipX: 1 | -1 = 1;
  if (!isBilateral) {
    const ghostDir =
      FLOOR_GHOST_KINDS.has(kind) || Math.abs(gWrist.x - gAnkle.x) > 16
        ? Math.sign(gWrist.x - gAnkle.x) || 1
        : Math.sign(gShoulder.x - gHip.x) || 1;
    let liveDir = 0;
    if (FLOOR_GHOST_KINDS.has(kind) && lWrist && lAnkle) {
      liveDir = Math.sign(lWrist.x - lAnkle.x);
    } else {
      const nose = lm[0];
      const earL = lm[7];
      const earR = lm[8];
      const ear =
        earL && earR ? (earL.visibility >= earR.visibility ? earL : earR) : (earL ?? earR);
      if (nose && ear && nose.visibility >= 0.45 && ear.visibility >= 0.45) {
        const dx = (nose.x - ear.x) * W;
        if (Math.abs(dx) > 4) liveDir = Math.sign(dx);
      }
      if (!liveDir && lKnee && lHip) {
        const dx = lKnee.x - lHip.x;
        if (Math.abs(dx) > 8) liveDir = Math.sign(dx);
      }
    }
    if (liveDir !== 0 && liveDir !== ghostDir) flipX = -1;
  }

  const joints = {} as Record<StickJointKey, Point2D>;
  for (const key of STICK_JOINT_KEYS) {
    const pt = g[key];
    joints[key] = {
      x: anchorLive.x + (pt.x - anchorGhost.x) * scale * flipX,
      y: anchorLive.y + (pt.y - anchorGhost.y) * scale,
    };
  }

  return {
    joints,
    focusJoint: targetPhase.focusJoint ?? null,
    anchor: anchorLive,
    scale,
  };
}

/** Draw the translucent dashed target posture ghost onto the camera canvas. */
function drawTargetGhost(
  ctx: CanvasRenderingContext2D,
  W: number,
  ghost: ProjectedGhost,
  color: string
) {
  const baseWidth = Math.max(2.2, W / 240);
  const { joints, focusJoint } = ghost;

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  if (typeof ctx.setLineDash === 'function') {
    ctx.setLineDash([Math.max(6, baseWidth * 2.4), Math.max(5, baseWidth * 1.8)]);
  }

  // Soft outer halo so the ghost reads clearly over both bright and dark gym walls.
  ctx.strokeStyle = color;
  ctx.globalAlpha = 0.16;
  ctx.lineWidth = baseWidth * 2.5;
  for (const [a, b] of STICK_BONES) {
    const p = joints[a];
    const q = joints[b];
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    ctx.lineTo(q.x, q.y);
    ctx.stroke();
  }

  // Crisp translucent dashed alignment bones.
  ctx.globalAlpha = 0.56;
  ctx.lineWidth = baseWidth;
  for (const [a, b] of STICK_BONES) {
    const p = joints[a];
    const q = joints[b];
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    ctx.lineTo(q.x, q.y);
    ctx.stroke();
  }

  // Subtle head circle & joint alignment rings.
  if (typeof ctx.setLineDash === 'function') ctx.setLineDash([]);
  ctx.globalAlpha = 0.45;
  ctx.lineWidth = Math.max(1.5, baseWidth * 0.7);
  ctx.beginPath();
  ctx.arc(joints.head.x, joints.head.y, Math.max(6, ghost.scale * 3.4), 0, Math.PI * 2);
  ctx.stroke();

  const jointR = Math.max(2.5, baseWidth * 1.05);
  for (const key of GHOST_KEY_JOINTS) {
    const p = joints[key];
    ctx.beginPath();
    ctx.arc(p.x, p.y, jointR, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Target depth/alignment reticle at the exercise's focus joint.
  if (focusJoint) {
    const fp = joints[focusJoint];
    ctx.globalAlpha = 0.22;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(fp.x, fp.y, jointR * 2.9, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 0.82;
    ctx.strokeStyle = color;
    ctx.lineWidth = Math.max(1.8, baseWidth * 0.85);
    ctx.beginPath();
    ctx.arc(fp.x, fp.y, jointR * 2.2, 0, Math.PI * 2);
    ctx.stroke();
  }

  ctx.restore();
}

function resolveWarnColor(explicit?: string): string {
  if (explicit) return explicit;
  if (typeof document === 'undefined') return DEFAULT_WARN_COLOR;
  const v = getComputedStyle(document.documentElement).getPropertyValue('--fs-warn').trim();
  return v || DEFAULT_WARN_COLOR;
}

const boneKey = (a: number, b: number): number => (a < b ? (a << 6) | b : (b << 6) | a);
const FRAMING_CORNERS: ReadonlyArray<readonly [number, number, number, number]> = [
  [0, 0, 1, 1],
  [1, 0, -1, 1],
  [0, 1, 1, -1],
  [1, 1, -1, -1],
];

export type FormCheckErrorCode =
  | 'insecure'
  | 'no-camera-api'
  | 'permission'
  | 'camera-busy'
  | 'bad-video'
  | 'model';

export class FormCheckError extends Error {
  constructor(
    readonly code: FormCheckErrorCode,
    message: string
  ) {
    super(message);
    this.name = 'FormCheckError';
  }
}

function modelError(err: unknown): FormCheckError {
  return err instanceof FormCheckError
    ? err
    : new FormCheckError(
        'model',
        'לא הצלחנו לטעון את זיהוי התנועה. צריך חיבור לאינטרנט בפעם הראשונה.'
      );
}

/**
 * The live depth gauge: a bar at the edge of the picture that fills as the
 * trainee goes down, with a target line where the rep becomes deep enough, a
 * peak-depth tick showing the deepest point reached on the current/last rep,
 * and a subtle glow once past the target line.
 */
function drawDepth(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  depth: number,
  color: string,
  peakDepth: number | null = null,
  warnColor: string = DEFAULT_WARN_COLOR
) {
  // Sized by the short side: a portrait 360-pixel stream still gets a bar
  // that reads at arm's length.
  const w = Math.max(14, Math.min(W, H) / 18);
  const x = W - w - Math.max(12, W / 30);
  const top = H * 0.18;
  const h = H * 0.56;
  const bar = (bx: number, by: number, bw: number, bh: number, radius = bw / 2) => {
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(bx, by, bw, bh, radius);
    else ctx.rect(bx, by, bw, bh);
    ctx.fill();
  };
  // Dark track with a light rim: visible on a bright wall and in a dim gym.
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  bar(x, top, w, h);
  ctx.strokeStyle = 'rgba(255,255,255,0.6)';
  ctx.lineWidth = Math.max(1.5, w / 8);
  ctx.stroke();
  const filled = (Math.min(depth, DEPTH_MAX) / DEPTH_MAX) * h;
  if (filled > 1) {
    if (depth >= 1) {
      // Subtle glow halo when the trainee clears depth — avoids expensive shadowBlur on mobile GPUs.
      ctx.save();
      ctx.globalAlpha = 0.28;
      ctx.fillStyle = color;
      const pad = Math.max(3, w * 0.22);
      bar(x - pad, top - pad / 2, w + pad * 2, filled + pad, (w + pad * 2) / 2);
      ctx.restore();
    }
    ctx.fillStyle = depth >= 1 ? color : 'rgba(255,255,255,0.85)';
    bar(x, top, w, filled);
  }
  const lineY = top + h / DEPTH_MAX;
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = Math.max(2, W / 400);
  ctx.beginPath();
  ctx.moveTo(x - w * 0.6, lineY);
  ctx.lineTo(x + w * 1.6, lineY);
  ctx.stroke();

  // Peak-depth marker tick for the current or previous rep.
  if (peakDepth != null && peakDepth > 0.05) {
    const peakY = top + (Math.min(peakDepth, DEPTH_MAX) / DEPTH_MAX) * h;
    const peakColor = peakDepth >= 1 ? color : warnColor;
    ctx.save();
    ctx.strokeStyle = peakColor;
    ctx.lineWidth = Math.max(2.5, W / 340);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x - w * 0.45, peakY);
    ctx.lineTo(x + w * 1.45, peakY);
    ctx.stroke();
    ctx.fillStyle = peakColor;
    ctx.beginPath();
    ctx.arc(x - w * 0.55, peakY, Math.max(3, w * 0.22), 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

export function isBodyAlignedForFraming(
  lm: readonly Landmark[] | null,
  kind: MoveKind | null | undefined
): boolean {
  if (!lm || lm.length < 33) return false;
  const seen = (i: number) => {
    const p = lm[i];
    return !!p && p.visibility >= 0.45 && p.x > 0.02 && p.x < 0.98 && p.y > 0.02 && p.y < 1.05;
  };
  if (kind) {
    const setup = KIND_SETUP[kind];
    if (setup.partialBody === 'upper' || UPPER_FRAMING_KINDS.has(kind)) {
      if (setup.view === 'front') {
        return [11, 12, 13, 14, 15, 16].every(seen);
      }
      return [11, 13, 15].every(seen) || [12, 14, 16].every(seen);
    }
    if (setup.partialBody === 'lower') {
      return [23, 25, 27].every(seen) || [24, 26, 28].every(seen);
    }
  }
  const fullSide = [11, 23, 25, 27].every(seen) || [12, 24, 26, 28].every(seen);
  if (fullSide) return true;
  const upperTorso = [11, 13, 15, 23].every(seen) || [12, 14, 16, 24].every(seen);
  const lowerRegion = [23, 25, 27].every(seen) || [24, 26, 28].every(seen);
  return upperTorso || lowerRegion;
}

function isArrowLandmarkVisible(p: Landmark | undefined): p is Landmark {
  return (
    !!p &&
    Number.isFinite(p.x) &&
    Number.isFinite(p.y) &&
    p.visibility >= ARROW_MIN_VIS &&
    p.x > 0.01 &&
    p.x < 0.99 &&
    p.y > 0.01 &&
    p.y < 1.05
  );
}

const VECTOR_JOINT_PAIRS: Readonly<
  Record<Exclude<FaultVector['joint'], 'torso'>, readonly [number, number]>
> = {
  hip: [P.lh, P.rh],
  knee: [P.lk, P.rk],
  shoulder: [P.ls, P.rs],
  elbow: [13, 14],
  wrist: [15, 16],
  ankle: [P.la, P.ra],
};

interface ResolvedArrowAnchor {
  readonly x: number;
  readonly y: number;
  readonly dx: number;
  readonly dy: number;
}

function resolveArrowAnchors(
  lm: readonly Landmark[],
  vector: FaultVector,
  W: number,
  H: number
): ResolvedArrowAnchor[] {
  const mag = Math.hypot(vector.dx, vector.dy);
  if (mag < 1e-4) return [];
  const ux = vector.dx / mag;
  const uy = vector.dy / mag;

  if (vector.joint === 'torso') {
    const ls = lm[P.ls];
    const rs = lm[P.rs];
    const lh = lm[P.lh];
    const rh = lm[P.rh];
    const leftOk = isArrowLandmarkVisible(ls) && isArrowLandmarkVisible(lh);
    const rightOk = isArrowLandmarkVisible(rs) && isArrowLandmarkVisible(rh);
    if (leftOk && rightOk && ls && lh && rs && rh) {
      return [
        {
          x: ((ls.x + rs.x + lh.x + rh.x) / 4) * W,
          y: ((ls.y + rs.y + lh.y + rh.y) / 4) * H,
          dx: ux,
          dy: uy,
        },
      ];
    }
    if (leftOk && ls && lh) {
      return [{ x: ((ls.x + lh.x) / 2) * W, y: ((ls.y + lh.y) / 2) * H, dx: ux, dy: uy }];
    }
    if (rightOk && rs && rh) {
      return [{ x: ((rs.x + rh.x) / 2) * W, y: ((rs.y + rh.y) / 2) * H, dx: ux, dy: uy }];
    }
    return [];
  }

  const [leftIdx, rightIdx] = VECTOR_JOINT_PAIRS[vector.joint];
  const l = lm[leftIdx];
  const r = lm[rightIdx];
  const lVis = isArrowLandmarkVisible(l) ? l : null;
  const rVis = isArrowLandmarkVisible(r) ? r : null;
  if (!lVis && !rVis) return [];

  if (vector.bilateral) {
    const out: ResolvedArrowAnchor[] = [];
    const midX = lVis && rVis ? ((lVis.x + rVis.x) / 2) * W : W * 0.5;
    if (lVis) {
      const px = lVis.x * W;
      const sideSign = px >= midX ? 1 : -1;
      out.push({ x: px, y: lVis.y * H, dx: ux * sideSign, dy: uy });
    }
    if (rVis) {
      const px = rVis.x * W;
      const sideSign = px >= midX ? 1 : -1;
      out.push({ x: px, y: rVis.y * H, dx: ux * sideSign, dy: uy });
    }
    return out;
  }

  const best = lVis && rVis ? (lVis.visibility >= rVis.visibility ? lVis : rVis) : (lVis ?? rVis);
  if (!best) return [];
  return [{ x: best.x * W, y: best.y * H, dx: ux, dy: uy }];
}

/**
 * Draw crisp live on-canvas directional correction arrows for the top 2 ranked
 * active faults using `FAULT_VECTOR[faultId]`.
 *
 * Uses a subtle animated bobbing offset based on `nowMs` (zero animation when
 * `nowMs === 0`), with a high-contrast white outer halo underneath the warning
 * accent shaft and chevron head. Returns the number of arrows rendered.
 */
export function drawCorrectionArrows(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  lm: readonly Landmark[],
  activeFaults: readonly RuleId[],
  warnColor: string = DEFAULT_WARN_COLOR,
  nowMs = 0
): number {
  if (!activeFaults.length || lm.length < 33 || W <= 0 || H <= 0) return 0;

  const uniqueRanked: RuleId[] = [];
  for (const id of byRank(activeFaults)) {
    if (!uniqueRanked.includes(id)) uniqueRanked.push(id);
    if (uniqueRanked.length >= MAX_CORRECTION_ARROWS) break;
  }

  const minSide = Math.min(W, H);
  const arrowLen = Math.max(26, minSide * 0.078);
  const headLen = Math.max(10, arrowLen * 0.36);
  const shaftW = Math.max(3, minSide / 145);
  const baseOffset = Math.max(10, minSide * 0.022);
  const pulse =
    nowMs > 0 ? Math.sin((nowMs / 1000) * Math.PI * 2.5) * Math.max(3, minSide * 0.009) : 0;
  const wingAngle = (34 * Math.PI) / 180;

  let drawn = 0;
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  for (const faultId of uniqueRanked) {
    const vector = FAULT_VECTOR[faultId];
    if (!vector) continue;
    const anchors = resolveArrowAnchors(lm, vector, W, H);
    for (const anchor of anchors) {
      const startX = anchor.x + anchor.dx * (baseOffset + pulse);
      const startY = anchor.y + anchor.dy * (baseOffset + pulse);
      const tipX = Math.min(W - 8, Math.max(8, startX + anchor.dx * arrowLen));
      const tipY = Math.min(H - 8, Math.max(8, startY + anchor.dy * arrowLen));
      const angle = Math.atan2(tipY - startY, tipX - startX);
      const leftX = tipX - headLen * Math.cos(angle - wingAngle);
      const leftY = tipY - headLen * Math.sin(angle - wingAngle);
      const rightX = tipX - headLen * Math.cos(angle + wingAngle);
      const rightY = tipY - headLen * Math.sin(angle + wingAngle);

      // Crisp white outer halo for contrast over bright and dark gym backgrounds.
      ctx.strokeStyle = 'rgba(255,255,255,0.92)';
      ctx.lineWidth = shaftW + 3.5;
      ctx.beginPath();
      ctx.moveTo(startX, startY);
      ctx.lineTo(tipX, tipY);
      ctx.moveTo(leftX, leftY);
      ctx.lineTo(tipX, tipY);
      ctx.lineTo(rightX, rightY);
      ctx.stroke();

      // Primary warning-color shaft & chevron head.
      ctx.strokeStyle = warnColor;
      ctx.lineWidth = shaftW;
      ctx.beginPath();
      ctx.moveTo(startX, startY);
      ctx.lineTo(tipX, tipY);
      ctx.moveTo(leftX, leftY);
      ctx.lineTo(tipX, tipY);
      ctx.lineTo(rightX, rightY);
      ctx.stroke();

      drawn += 1;
    }
  }

  ctx.restore();
  return drawn;
}

export interface HandsFreeGateOptions {
  /** Whether hands-free countdown gating is active (default false = bypass immediately). */
  readonly enabled?: boolean;
  /** Continuous aligned hold required before starting the 3-2-1 countdown (default 1200 ms). */
  readonly holdMs?: number;
  /** Total countdown duration from 3 -> 2 -> 1 -> armed (default 3000 ms). */
  readonly countdownMs?: number;
  /** Invoked once per integer step (3, 2, 1, then 0 when armed). */
  readonly onTick?: (n: 3 | 2 | 1 | 0) => void;
}

export interface HandsFreeGateState {
  readonly armed: boolean;
  readonly countdownSec: 3 | 2 | 1 | null;
  /** 0..1 progress across the 3-second countdown (0 while waiting, 1 once armed). */
  readonly progress: number;
}

export interface HandsFreeGate {
  step(ready: boolean, nowMs: number): HandsFreeGateState;
  setEnabled(enabled: boolean): void;
  reset(): void;
  readonly state: HandsFreeGateState;
}

const ARMED_GATE_STATE: HandsFreeGateState = Object.freeze({
  armed: true,
  countdownSec: null,
  progress: 1,
});
const WAITING_GATE_STATE: HandsFreeGateState = Object.freeze({
  armed: false,
  countdownSec: null,
  progress: 0,
});

/**
 * Pure state machine gating rep counting behind steady framing + a 3-2-1
 * spoken countdown so walking away from the phone never triggers false reps.
 */
export function createHandsFreeGate(opts: HandsFreeGateOptions = {}): HandsFreeGate {
  let enabled = Boolean(opts.enabled);
  const holdMs = Math.max(0, opts.holdMs ?? HANDS_FREE_HOLD_MS);
  const countdownMs = Math.max(1, opts.countdownMs ?? HANDS_FREE_COUNTDOWN_MS);
  const onTick = opts.onTick;

  let armed = !enabled;
  let steadySince: number | null = null;
  let countdownStartedAt: number | null = null;
  let lastTick: 3 | 2 | 1 | 0 | null = null;
  let current: HandsFreeGateState = armed ? ARMED_GATE_STATE : WAITING_GATE_STATE;

  const fireTick = (n: 3 | 2 | 1 | 0) => {
    if (lastTick === n) return;
    lastTick = n;
    onTick?.(n);
  };

  const resetInternal = () => {
    armed = !enabled;
    steadySince = null;
    countdownStartedAt = null;
    lastTick = null;
    current = armed ? ARMED_GATE_STATE : WAITING_GATE_STATE;
  };

  return {
    get state() {
      return current;
    },
    setEnabled(next: boolean) {
      if (next === enabled) return;
      enabled = next;
      resetInternal();
    },
    reset() {
      resetInternal();
    },
    step(ready: boolean, nowMs: number): HandsFreeGateState {
      if (!enabled || armed) {
        current = ARMED_GATE_STATE;
        return current;
      }

      if (countdownStartedAt === null) {
        if (!ready) {
          steadySince = null;
          current = WAITING_GATE_STATE;
          return current;
        }
        if (steadySince === null || nowMs < steadySince) {
          steadySince = nowMs;
        }
        if (nowMs - steadySince < holdMs) {
          current = WAITING_GATE_STATE;
          return current;
        }
        countdownStartedAt = nowMs;
        fireTick(3);
        current = { armed: false, countdownSec: 3, progress: 0 };
        return current;
      }

      const elapsed = Math.max(0, nowMs - countdownStartedAt);
      if (elapsed >= countdownMs) {
        armed = true;
        steadySince = null;
        countdownStartedAt = null;
        fireTick(0);
        current = ARMED_GATE_STATE;
        return current;
      }

      const progress = Math.min(1, elapsed / countdownMs);
      const stepNum = Math.min(
        3,
        Math.max(1, Math.ceil(((countdownMs - elapsed) / countdownMs) * 3))
      ) as 3 | 2 | 1;
      fireTick(stepNum);
      current = { armed: false, countdownSec: stepNum, progress };
      return current;
    },
  };
}

/** Sleek centered circular countdown ring + big digit (counter-flipped when mirrored). */
function drawHandsFreeCountdown(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  sec: 3 | 2 | 1,
  progress: number,
  color: string,
  mirror: boolean
) {
  const minSide = Math.min(W, H);
  const cx = W * 0.5;
  const cy = H * 0.5;
  const radius = Math.max(38, minSide * 0.13);
  const ringW = Math.max(5, radius * 0.14);
  const clampedProgress = Math.min(1, Math.max(0, progress));

  ctx.save();
  // Frosted dark circle backdrop for high legibility on any background.
  ctx.fillStyle = 'rgba(15, 23, 42, 0.62)';
  ctx.beginPath();
  ctx.arc(cx, cy, radius + ringW, 0, Math.PI * 2);
  ctx.fill();

  // Base track ring.
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.24)';
  ctx.lineWidth = ringW;
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.stroke();

  // Active sweep arc.
  ctx.strokeStyle = color;
  ctx.lineWidth = ringW;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(cx, cy, radius, -Math.PI / 2, -Math.PI / 2 + clampedProgress * Math.PI * 2);
  ctx.stroke();

  // Large centered digit, counter-flipped horizontally when front camera mirrors CSS.
  const fontSize = Math.round(radius * 1.18);
  ctx.translate(cx, cy);
  if (mirror) ctx.scale(-1, 1);
  ctx.fillStyle = '#ffffff';
  ctx.font = `800 ${fontSize}px system-ui, -apple-system, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(sec), 0, 2);
  ctx.restore();
}

/** Pre-set viewfinder corner brackets: amber while adjusting, mint green when optimal. */
function drawFramingBrackets(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  aligned: boolean,
  color: string,
  framingStatus?: FramingStatus | null
) {
  const padX = Math.max(18, W * 0.08);
  const padY = Math.max(18, H * 0.07);
  const arm = Math.max(24, Math.min(W, H) * 0.085);
  let strokeColor: string;
  if (framingStatus === 'optimal') {
    strokeColor = color;
  } else if (framingStatus != null) {
    strokeColor = FRAMING_AMBER_COLOR;
  } else {
    strokeColor = aligned ? color : 'rgba(255,255,255,0.45)';
  }
  ctx.save();
  ctx.strokeStyle = strokeColor;
  ctx.lineWidth = Math.max(2.5, Math.min(W, H) / 160);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const [rx, ry, dx, dy] of FRAMING_CORNERS) {
    const cx = rx === 0 ? padX : W - padX;
    const cy = ry === 0 ? padY : H - padY;
    ctx.beginPath();
    ctx.moveTo(cx + dx * arm, cy);
    ctx.lineTo(cx, cy);
    ctx.lineTo(cx, cy + dy * arm);
    ctx.stroke();
  }
  ctx.restore();
}

/** Pick the better-seen [a, vertex, c] triple for the exercise's primary joint. */
function pickPrimaryTriple(
  lm: readonly Landmark[],
  kind: MoveKind
): readonly [number, number, number] | null {
  const spec = PRIMARY_ANGLE_JOINTS[kind];
  const score = (ids: readonly [number, number, number]): number => {
    const a = lm[ids[0]];
    const b = lm[ids[1]];
    const c = lm[ids[2]];
    if (!a || !b || !c) return -1;
    if (a.visibility < 0.4 || b.visibility < 0.4 || c.visibility < 0.4) return -1;
    return (a.visibility + b.visibility + c.visibility) / 3;
  };
  const ls = score(spec.left);
  const rs = score(spec.right);
  if (ls < 0 && rs < 0) return null;
  return ls >= rs ? spec.left : spec.right;
}

/**
 * Live joint-angle protractor wedge + arc + degree pill at the primary joint.
 * Counter-flips text horizontally when `mirror` is true so CSS `scaleX(-1)` on
 * front cameras never renders backwards digits.
 */
function drawPrimaryAngle(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  lm: readonly Landmark[],
  kind: MoveKind,
  angleDeg: number,
  arcColor: string,
  mirror: boolean
) {
  const triple = pickPrimaryTriple(lm, kind);
  if (!triple) return;
  const a = lm[triple[0]];
  const b = lm[triple[1]];
  const c = lm[triple[2]];
  if (!a || !b || !c) return;
  const ax = a.x * W;
  const ay = a.y * H;
  const bx = b.x * W;
  const by = b.y * H;
  const cx = c.x * W;
  const cy = c.y * H;
  const lenBA = Math.hypot(ax - bx, ay - by);
  const lenBC = Math.hypot(cx - bx, cy - by);
  if (lenBA < 6 || lenBC < 6) return;

  const angA = Math.atan2(ay - by, ax - bx);
  const angC = Math.atan2(cy - by, cx - bx);
  let delta = angC - angA;
  while (delta > Math.PI) delta -= Math.PI * 2;
  while (delta < -Math.PI) delta += Math.PI * 2;
  const anticlockwise = delta < 0;
  const radius = Math.min(Math.max(18, Math.min(W, H) * 0.06), Math.min(lenBA, lenBC) * 0.55);

  ctx.save();
  // Translucent pie wedge
  ctx.globalAlpha = 0.22;
  ctx.fillStyle = arcColor;
  ctx.beginPath();
  ctx.moveTo(bx, by);
  ctx.arc(bx, by, radius, angA, angA + delta, anticlockwise);
  ctx.closePath();
  ctx.fill();
  // Crisp outer arc
  ctx.globalAlpha = 0.95;
  ctx.strokeStyle = arcColor;
  ctx.lineWidth = Math.max(2, W / 300);
  ctx.beginPath();
  ctx.arc(bx, by, radius, angA, angA + delta, anticlockwise);
  ctx.stroke();

  // Degree pill along the bisector, clamped safely inside canvas edges.
  const fontSize = Math.max(13, Math.round(Math.min(W, H) * 0.032));
  const label = `${Math.round(angleDeg)}°`;
  const midAng = angA + delta / 2;
  const labelDist = radius + Math.max(18, fontSize * 0.95);
  const padX = Math.round(fontSize * 0.48);
  const pillH = Math.round(fontSize * 1.48);
  ctx.font = `700 ${fontSize}px system-ui, -apple-system, sans-serif`;
  const textW =
    typeof ctx.measureText === 'function'
      ? ctx.measureText(label).width
      : label.length * fontSize * 0.62;
  const pillW = Math.max(pillH, textW + padX * 2);
  const tx = Math.min(
    W - pillW / 2 - 8,
    Math.max(pillW / 2 + 8, bx + Math.cos(midAng) * labelDist)
  );
  const ty = Math.min(
    H - pillH / 2 - 8,
    Math.max(pillH / 2 + 8, by + Math.sin(midAng) * labelDist)
  );

  ctx.translate(tx, ty);
  if (mirror) ctx.scale(-1, 1);
  ctx.fillStyle = 'rgba(0,0,0,0.7)';
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(-pillW / 2, -pillH / 2, pillW, pillH, pillH / 2);
  else ctx.rect(-pillW / 2, -pillH / 2, pillW, pillH);
  ctx.fill();
  ctx.strokeStyle = arcColor;
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, 0, 0);
  ctx.restore();
}

/**
 * Dev server only: every frame the live camera analysed (landmarks, 3D
 * skeleton, events) collects on `window.__formCheckTrace`, so a live run can
 * be replayed offline through the analyser. Stripped from production builds.
 */
function devTrace(
  t: number,
  lm: readonly Landmark[] | null,
  world: readonly { x: number; y: number; z: number }[] | null,
  events: readonly FormEvent[]
) {
  const w = window as unknown as { __formCheckTrace?: unknown[] };
  if (!w.__formCheckTrace) return; // switched on by setting it to []
  const r = (v: number) => Math.round(v * 1000) / 1000;
  w.__formCheckTrace.push({
    t: Math.round(t),
    lm: lm?.map((p) => [r(p.x), r(p.y), r(p.visibility)]) ?? null,
    w: world?.map((p) => [r(p.x), r(p.y), r(p.z)]) ?? null,
    ev: events.filter((e) => e.type !== 'status').map((e) => e.type),
  });
}

export interface PainterFrameState {
  readonly kind?: MoveKind | null;
  readonly activeFaults?: readonly RuleId[];
  readonly peakDepth?: number | null;
  readonly primaryAngleDeg?: number | null;
  readonly framingReady?: boolean;
  /** Debounced smart framing status for dynamic amber -> mint corner brackets. */
  readonly framingStatus?: FramingStatus | null;
  readonly showSkeleton?: boolean;
  readonly showAngles?: boolean;
  /** Project translucent dashed target-posture alignment ghost on canvas. */
  readonly showGhost?: boolean;
  /** Draw glowing live bar-path / joint trajectory trail on canvas. */
  readonly showBarPath?: boolean;
  /** Pre-allocated zero-GC ring buffer view for bar-path trail rendering. */
  readonly barPathRing?: BarPathLiveRing | null;
  /** Current frame timestamp (ms) used to fade the live bar-path trail and pulse arrows. */
  readonly nowMs?: number;
  readonly mirror?: boolean;
  readonly warnColor?: string;
  /** Active hands-free countdown second (3, 2, 1) when gating start of set. */
  readonly handsFreeCountdownSec?: 3 | 2 | 1 | null;
  /** Normalized 0..1 progress through the hands-free countdown ring. */
  readonly handsFreeProgress?: number;
}

export type PainterFn = (
  lm: readonly Landmark[] | null,
  depth?: number | null,
  state?: PainterFrameState
) => void;

/**
 * Draw the biomechanical overlay over the video: optional target-posture ghost,
 * skeleton with fault-highlighted bones/joints, live primary joint protractor
 * arc, pre-set framing brackets, and the depth gauge with peak-depth marker.
 */
export function createPainter(canvas: HTMLCanvasElement, color: string): PainterFn {
  const ctx = canvas.getContext('2d');
  let smoothGhostAnchor: { x: number; y: number } | null = null;
  let smoothGhostScale: number | null = null;
  let lastGhostKind: MoveKind | null = null;
  // Reusable per-painter sets and ghost buffer eliminate per-frame heap churn at 60 fps.
  const faultBones = new Set<number>();
  const faultJoints = new Set<number>();
  const smoothedGhostJoints = {} as Record<StickJointKey, { x: number; y: number }>;
  for (const key of STICK_JOINT_KEYS) {
    smoothedGhostJoints[key] = { x: 0, y: 0 };
  }
  const smoothedGhostObj: {
    joints: Record<StickJointKey, { x: number; y: number }>;
    focusJoint: StickJointKey | null;
    anchor: { x: number; y: number };
    scale: number;
  } = {
    joints: smoothedGhostJoints,
    focusJoint: null,
    anchor: { x: 0, y: 0 },
    scale: 1,
  };

  return (lm, depth, state) => {
    if (!ctx) return;
    const W = canvas.width;
    const H = canvas.height;
    ctx.clearRect(0, 0, W, H);
    if (!W || !H) return;

    const warnColor = state?.warnColor ?? DEFAULT_WARN_COLOR;
    const showBrackets =
      state?.framingReady === false ||
      (state?.framingStatus != null && state.framingStatus !== 'optimal');
    if (showBrackets) {
      drawFramingBrackets(
        ctx,
        W,
        H,
        isBodyAlignedForFraming(lm, state?.kind),
        color,
        state?.framingStatus
      );
    }
    if (!lm) {
      smoothGhostAnchor = null;
      smoothGhostScale = null;
      if (state?.handsFreeCountdownSec != null) {
        drawHandsFreeCountdown(
          ctx,
          W,
          H,
          state.handsFreeCountdownSec,
          state.handsFreeProgress ?? 0,
          color,
          Boolean(state.mirror)
        );
      }
      return;
    }

    if (state?.showGhost && state?.kind) {
      if (lastGhostKind !== state.kind) {
        smoothGhostAnchor = null;
        smoothGhostScale = null;
        lastGhostKind = state.kind;
      }
      const rawGhost = projectTargetGhost(lm, state.kind, W, H);
      if (rawGhost) {
        const a = 0.22;
        if (smoothGhostAnchor && smoothGhostScale != null) {
          const ax = smoothGhostAnchor.x + (rawGhost.anchor.x - smoothGhostAnchor.x) * a;
          const ay = smoothGhostAnchor.y + (rawGhost.anchor.y - smoothGhostAnchor.y) * a;
          const sc = smoothGhostScale + (rawGhost.scale - smoothGhostScale) * a;
          const ratio = rawGhost.scale > 0 ? sc / rawGhost.scale : 1;
          for (const key of STICK_JOINT_KEYS) {
            const pt = rawGhost.joints[key];
            const dst = smoothedGhostJoints[key];
            dst.x = ax + (pt.x - rawGhost.anchor.x) * ratio;
            dst.y = ay + (pt.y - rawGhost.anchor.y) * ratio;
          }
          smoothGhostAnchor.x = ax;
          smoothGhostAnchor.y = ay;
          smoothGhostScale = sc;
          smoothedGhostObj.focusJoint = rawGhost.focusJoint;
          smoothedGhostObj.anchor = smoothGhostAnchor;
          smoothedGhostObj.scale = sc;
          drawTargetGhost(ctx, W, smoothedGhostObj, color);
        } else {
          smoothGhostAnchor = { x: rawGhost.anchor.x, y: rawGhost.anchor.y };
          smoothGhostScale = rawGhost.scale;
          drawTargetGhost(ctx, W, rawGhost, color);
        }
      }
    } else {
      smoothGhostAnchor = null;
      smoothGhostScale = null;
    }

    if (depth != null) {
      drawDepth(ctx, W, H, depth, color, state?.peakDepth ?? null, warnColor);
    }

    if (faultBones.size > 0) faultBones.clear();
    if (faultJoints.size > 0) faultJoints.clear();
    if (state?.activeFaults?.length) {
      for (const id of state.activeFaults) {
        for (const [a, b] of FAULT_BONES[id]) faultBones.add(boneKey(a, b));
        for (const j of FAULT_JOINTS[id]) faultJoints.add(j);
      }
    }

    if (state?.showSkeleton !== false) {
      const baseWidth = Math.max(3, W / 200);
      ctx.lineCap = 'round';

      // Normal bones first, then offending bones on top so faults stay unmistakable.
      ctx.lineWidth = baseWidth;
      ctx.strokeStyle = color;
      for (const [a, b] of BONES) {
        if (faultBones.has(boneKey(a, b))) continue;
        const p = lm[a];
        const q = lm[b];
        if (!p || !q || p.visibility < 0.4 || q.visibility < 0.4) continue;
        ctx.beginPath();
        ctx.moveTo(p.x * W, p.y * H);
        ctx.lineTo(q.x * W, q.y * H);
        ctx.stroke();
      }

      if (faultBones.size > 0) {
        for (const [a, b] of BONES) {
          if (!faultBones.has(boneKey(a, b))) continue;
          const p = lm[a];
          const q = lm[b];
          if (!p || !q || p.visibility < 0.4 || q.visibility < 0.4) continue;
          ctx.save();
          ctx.globalAlpha = 0.3;
          ctx.strokeStyle = warnColor;
          ctx.lineWidth = baseWidth * 2.4;
          ctx.beginPath();
          ctx.moveTo(p.x * W, p.y * H);
          ctx.lineTo(q.x * W, q.y * H);
          ctx.stroke();
          ctx.globalAlpha = 1;
          ctx.lineWidth = baseWidth * 1.25;
          ctx.beginPath();
          ctx.moveTo(p.x * W, p.y * H);
          ctx.lineTo(q.x * W, q.y * H);
          ctx.stroke();
          ctx.restore();
        }
      }

      const dotR = baseWidth * 1.3;
      ctx.fillStyle = '#ffffff';
      for (const i of DOTS) {
        if (faultJoints.has(i)) continue;
        const p = lm[i];
        if (!p || p.visibility < 0.4) continue;
        ctx.beginPath();
        ctx.arc(p.x * W, p.y * H, dotR, 0, Math.PI * 2);
        ctx.fill();
      }

      if (faultJoints.size > 0) {
        for (const i of faultJoints) {
          const p = lm[i];
          if (!p || p.visibility < 0.4) continue;
          const px = p.x * W;
          const py = p.y * H;
          ctx.save();
          // Outer glow ring on offending joints.
          ctx.globalAlpha = 0.32;
          ctx.fillStyle = warnColor;
          ctx.beginPath();
          ctx.arc(px, py, dotR * 2.3, 0, Math.PI * 2);
          ctx.fill();
          ctx.globalAlpha = 0.95;
          ctx.strokeStyle = warnColor;
          ctx.lineWidth = Math.max(2, baseWidth * 0.7);
          ctx.beginPath();
          ctx.arc(px, py, dotR * 1.85, 0, Math.PI * 2);
          ctx.stroke();
          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.arc(px, py, dotR * 1.05, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      }
    }

    if (state?.showBarPath && state.barPathRing && state.barPathRing.count >= 2) {
      drawLiveBarPath(
        ctx,
        W,
        H,
        state.barPathRing,
        state.nowMs ?? state.barPathRing.lastTimestampMs,
        color
      );
    }

    if (state?.activeFaults?.length) {
      drawCorrectionArrows(ctx, W, H, lm, state.activeFaults, warnColor, state.nowMs ?? 0);
    }

    if (state?.showAngles !== false && state?.primaryAngleDeg != null && state?.kind) {
      const triple = pickPrimaryTriple(lm, state.kind);
      const arcColor = triple && faultJoints.has(triple[1]) ? warnColor : color;
      drawPrimaryAngle(
        ctx,
        W,
        H,
        lm,
        state.kind,
        state.primaryAngleDeg,
        arcColor,
        Boolean(state.mirror)
      );
    }

    if (state?.handsFreeCountdownSec != null) {
      drawHandsFreeCountdown(
        ctx,
        W,
        H,
        state.handsFreeCountdownSec,
        state.handsFreeProgress ?? 0,
        color,
        Boolean(state.mirror)
      );
    }
  };
}

export interface LiveTelemetry {
  readonly depth: number | null;
  readonly peakDepth: number | null;
  readonly primaryAngleDeg: number | null;
  readonly primaryJointHe: string | null;
  readonly activeFaults: readonly RuleId[];
  readonly view: ViewVote | null;
  readonly framingReady: boolean;
  readonly rear: boolean;
  /** Front-view bilateral shoulder/hip levelness (0–100%), or null when not in front view. */
  readonly symmetryPct?: number | null;
  /** Real-time pose tracking confidence (0..1) from required exercise landmarks. */
  readonly poseConfidence?: number;
  /** Discrete 0..3 HUD signal bars derived from poseConfidence. */
  readonly signalBars?: SignalBars;
  /** Zero-cost ~2 Hz ambient lighting assessment from the live video feed. */
  readonly lighting?: LightingReading | null;
  /** Debounced (~600 ms) real-time smart framing & distance reading (~4 Hz). */
  readonly framing?: FramingReading | null;
  /** Active body-region coverage mode from the pose visibility scope. */
  readonly coverageMode?: CoverageMode | null;
  /** True when 3D oblique tracking is actively coaching at an angled camera setup. */
  readonly oblique3d?: boolean;
  /** Current hands-free countdown second (3 | 2 | 1), or null when not counting down. */
  readonly handsFreeCountdownSec?: 3 | 2 | 1 | null;
  /** Live concentric/eccentric movement phase from the analyser, or null when inactive/hold. */
  readonly movementPhase?: 'idle' | 'eccentric' | 'concentric' | null;
}

type LiveMovementPhase = 'idle' | 'eccentric' | 'concentric';

type AnalyserV6Options = Parameters<typeof createAnalyser>[0] & {
  calibration?: PersonalCalibration | null;
};

type AnalyserV6 = ReturnType<typeof createAnalyser> & {
  readonly coverageMode?: CoverageMode | null;
  readonly oblique3d?: boolean;
  readonly movementPhase?: LiveMovementPhase | null;
  readonly lastSetCalibration?: SetCalibrationSample | null;
};

function createCalibratedAnalyser(width: number, height: number, kind: MoveKind): AnalyserV6 {
  const calibration = readPersonalCalibration(kind);
  const factory = createAnalyser as (opts: AnalyserV6Options) => AnalyserV6;
  return factory({ width, height, kind, calibration });
}

function recordCalibrationIfRepSet(
  events: readonly FormEvent[],
  activeKind: MoveKind | null,
  analyser: AnalyserV6 | null
): void {
  if (!activeKind || !analyser) return;
  const sample = analyser.lastSetCalibration ?? null;
  if (!sample) return;
  if (events.some((e) => e.type === 'set' && e.mode === 'reps')) {
    recordSetCalibration(activeKind, sample);
  }
}

export interface CoachVisualOptions {
  readonly showSkeleton?: boolean;
  readonly showAngles?: boolean;
  readonly showGhost?: boolean;
  readonly showBarPath?: boolean;
  readonly mirror?: boolean;
  readonly handsFree?: boolean;
}

export interface CoachCallbacks {
  onStatus?(text: string): void;
  onEvent?(e: FormEvent): void;
  onFps?(fps: number): void;
  onTelemetry?(t: LiveTelemetry): void;
}

export interface LiveCoach {
  readonly voice: Voice;
  readonly reps: number;
  /** End the set now: speaks the summary, returns reps (or seconds for holds). */
  finishSet(): SetEvent | null;
  /**
   * The workout moved on: watch another exercise with the camera still open.
   * null = an exercise the camera can't count — it only shows the picture.
   */
  switchKind(next: MoveKind | null): void;
  /** Flip between front and rear camera mid-session without restarting or losing set counts. */
  flipCamera(rear: boolean): Promise<void>;
  /** Update live overlay visual toggles without restarting the camera or analyser. */
  setVisuals(opts: CoachVisualOptions): void;
  stop(): void;
}

/**
 * Open the front camera and watch `kind`. Must be called from a tap (iOS
 * unlocks speech only inside a user gesture).
 */
export async function startLiveCoach(opts: {
  video: HTMLVideoElement;
  canvas: HTMLCanvasElement;
  /** null = only show the picture (an exercise the camera can't count). */
  kind: MoveKind | null;
  color: string;
  voiceMode: VoiceMode;
  /** Use the rear camera (someone else films). */
  rear?: boolean;
  /** Initial visual overlay toggles (all default on except showGhost/showBarPath/handsFree; mirror defaults to `!rear`). */
  showSkeleton?: boolean;
  showAngles?: boolean;
  showGhost?: boolean;
  showBarPath?: boolean;
  handsFree?: boolean;
  /** Pose detector tier ('accurate' full model or 'fast' lite model). Defaults to 'accurate'. */
  poseQuality?: PoseModelQuality;
  warnColor?: string;
  callbacks?: CoachCallbacks;
  /** True once the caller no longer wants the camera (screen closed mid-load). */
  isCancelled?: () => boolean;
}): Promise<LiveCoach> {
  const { video, canvas, kind, callbacks: on = {} } = opts;
  unlockSpeech();
  unlockAudio(); // the "deep enough" beep comes from a camera frame, not a tap
  on.onStatus?.('טוען את זיהוי התנועה…');
  let model: PoseModel;
  try {
    model = await loadPoseModel(opts.poseQuality);
  } catch (err) {
    throw modelError(err);
  }
  if (!navigator.mediaDevices?.getUserMedia) {
    throw window.isSecureContext
      ? new FormCheckError('no-camera-api', 'הדפדפן הזה לא תומך במצלמה.')
      : new FormCheckError('insecure', 'המצלמה עובדת רק בכתובת מאובטחת (https).');
  }
  let isRear = Boolean(opts.rear);
  const buildConstraints = (rear: boolean): MediaStreamConstraints => ({
    // The model looks at a 256-pixel crop: a 540p stream is plenty, and
    // half the pixels of 720p to copy to the GPU on every frame.
    video: {
      facingMode: rear ? 'environment' : 'user',
      width: { ideal: 960 },
      height: { ideal: 540 },
      frameRate: { ideal: 30 },
    },
    audio: false,
  });
  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia(buildConstraints(isRear));
  } catch (err) {
    const name = (err as { name?: string })?.name;
    throw name === 'NotAllowedError' || name === 'SecurityError'
      ? new FormCheckError(
          'permission',
          'אין הרשאה למצלמה. אפשר לאשר אותה בהגדרות הדפדפן או הטלפון ולנסות שוב.'
        )
      : new FormCheckError('camera-busy', 'המצלמה לא נפתחה — אולי אפליקציה אחרת משתמשת בה.');
  }
  const stopTracks = (s: MediaStream) => {
    for (const track of s.getTracks()) {
      track.onended = null;
      track.stop();
    }
  };
  const releaseStream = () => {
    stopTracks(stream);
    video.srcObject = null;
  };
  if (opts.isCancelled?.()) {
    releaseStream();
    throw new FormCheckError('camera-busy', 'המצלמה נסגרה.');
  }
  video.srcObject = stream;
  video.muted = true;
  video.playsInline = true;
  try {
    await video.play();
  } catch {
    releaseStream();
    throw new FormCheckError('camera-busy', 'המצלמה לא נפתחה. אפשר לנסות שוב.');
  }
  if (opts.isCancelled?.()) {
    video.pause();
    releaseStream();
    throw new FormCheckError('camera-busy', 'המצלמה נסגרה.');
  }
  // The first detection compiles the GPU shaders — seconds on a phone. Do it
  // now, while "loading" is on screen, not on the first frame of the set: in
  // a live run it cost the first rep and a half.
  if (video.readyState >= 2) {
    try {
      model.detect(video, performance.now());
    } catch {
      // A broken GPU path falls back to the CPU inside the model.
    }
  }

  // Keep the screen on during the set; the lock drops when the app goes to
  // the background, so take it again when it comes back.
  let wake: WakeLockSentinel | null = null;
  const releaseWake = () => {
    const sentinel = wake;
    wake = null;
    sentinel?.release().catch(() => undefined);
  };
  const lockScreen = async () => {
    try {
      wake = (await navigator.wakeLock?.request('screen')) ?? null;
    } catch {
      // Wake lock unsupported or denied — the screen may dim on long sets.
    }
  };
  await lockScreen();
  if (opts.isCancelled?.()) {
    releaseWake();
    video.pause();
    releaseStream();
    throw new FormCheckError('camera-busy', 'המצלמה נסגרה.');
  }
  const onVisible = () => {
    if (document.visibilityState === 'hidden') {
      cancelAnimationFrame(raf);
      if (hasRvfc) video.cancelVideoFrameCallback(vfc);
      wake = null;
      return;
    }
    if (document.visibilityState !== 'visible') return;
    void lockScreen();
    void resume();
  };
  document.addEventListener('visibilitychange', onVisible);

  const voice = createVoice(browserSpeaker(), opts.voiceMode);
  const draw = createPainter(canvas, opts.color);
  const warnColor = resolveWarnColor(opts.warnColor);
  const landmarkSmoother = createLandmarkSmoother();
  const angleSmoother = createAngleSmoother();
  const lightingSampler = createLightingSampler();
  const barPathTracer = createBarPathTracer();
  const framingDetector = createFramingDetector();
  const handsFreeGate = createHandsFreeGate({
    enabled: Boolean(opts.handsFree),
    onTick: (n) => voice.countdown(n),
  });
  let lastLighting: LightingReading | null = null;
  let lastFraming: FramingReading | null = null;
  let lastHandsFreeCountdownSec: 3 | 2 | 1 | null = null;
  let wasHandsFreeArmed = handsFreeGate.state.armed;
  let setRepPaths: Array<RepBarPathSummary | null> = [];
  let lastPoseConfidence = 0;
  let lastSignalBars: SignalBars = 0;
  let visuals = {
    showSkeleton: opts.showSkeleton ?? true,
    showAngles: opts.showAngles ?? true,
    showGhost: opts.showGhost ?? false,
    showBarPath: opts.showBarPath ?? false,
    mirror: !isRear,
    handsFree: Boolean(opts.handsFree),
  };
  let analyser: AnalyserV6 | null = null;
  let lastMovementPhase: LiveMovementPhase | null = null;
  let watching: MoveKind | null = kind;
  let running = true;
  let flipping = false;
  let pendingFlipRear: boolean | null = null;
  let lastTime = -1;
  // Reusable mutable frame state avoids allocating a fresh options object on every rAF tick.
  const painterState: {
    kind: MoveKind | null;
    activeFaults: readonly RuleId[] | undefined;
    peakDepth: number | null;
    primaryAngleDeg: number | null;
    framingReady: boolean;
    framingStatus: FramingStatus | null;
    showSkeleton: boolean;
    showAngles: boolean;
    showGhost: boolean;
    showBarPath: boolean;
    barPathRing: BarPathLiveRing | null;
    nowMs: number;
    mirror: boolean;
    warnColor: string;
    handsFreeCountdownSec: 3 | 2 | 1 | null;
    handsFreeProgress: number;
  } = {
    kind: kind,
    activeFaults: undefined,
    peakDepth: null,
    primaryAngleDeg: null,
    framingReady: false,
    framingStatus: null,
    showSkeleton: visuals.showSkeleton,
    showAngles: visuals.showAngles,
    showGhost: visuals.showGhost,
    showBarPath: visuals.showBarPath,
    barPathRing: null,
    nowMs: 0,
    mirror: visuals.mirror,
    warnColor,
    handsFreeCountdownSec: null,
    handsFreeProgress: 0,
  };
  let frames = 0;
  let fpsAt = performance.now();
  let raf = 0;
  let vfc = 0;
  let lastTelemetryAt = 0;
  // Between sets nothing happens for minutes: run the model at 10 fps then
  // (counting holds at 10 fps on the test clips) to keep the phone cool.
  let lastActive = performance.now();
  let lastDetect = 0;
  // One short beep per rep when it gets deep enough (with the voice on).
  let deepBeeped = false;
  const depthBeep = (depth: number | null) => {
    if (depth == null) return;
    if (depth < DEPTH_REARM) deepBeeped = false;
    else if (depth >= 1 && !deepBeeped) {
      deepBeeped = true;
      if (voice.mode !== 'mute') playBeep(1320, 70);
    }
  };
  // One callback per frame the camera actually delivered. requestAnimationFrame
  // with a currentTime check ran the model twice on some frames and skipped
  // others on a live stream.
  const hasRvfc = typeof video.requestVideoFrameCallback === 'function';
  const schedule = () => {
    if (!running) return;
    if (hasRvfc) vfc = video.requestVideoFrameCallback(loop);
    else raf = requestAnimationFrame(loop);
  };

  const enrichBarPathEvents = (
    events: readonly FormEvent[],
    activeKind: MoveKind | null
  ): FormEvent[] => {
    if (!activeKind || events.length === 0) return [...events];
    const aspect = canvas.height > 0 && canvas.width > 0 ? canvas.width / canvas.height : 1;
    const out: FormEvent[] = [];
    for (const e of events) {
      if (e.type === 'rep') {
        const repPath = barPathTracer.extractRep(e.startedAt, e.startedAt + e.durationMs, aspect);
        setRepPaths.push(repPath);
        out.push(repPath ? { ...e, barPath: repPath } : e);
      } else if (e.type === 'set' && e.mode === 'reps') {
        const droppedSet = new Set(e.dropped ?? []);
        const kept: RepBarPathSummary[] = [];
        for (let i = 0; i < setRepPaths.length; i++) {
          if (droppedSet.has(i + 1)) continue;
          const rp = setRepPaths[i];
          if (rp) kept.push(rp);
        }
        setRepPaths = [];
        const setBarPath = summarizeSetBarPath(kept, barPathAnchorMode(activeKind));
        out.push(setBarPath ? { ...e, barPath: setBarPath } : e);
      } else {
        if (e.type === 'set') setRepPaths = [];
        out.push(e);
      }
    }
    return out;
  };

  const emit = (events: readonly FormEvent[]) => {
    voice.hear(events);
    for (const e of events) {
      if (e.type !== 'status' && e.type !== 'set') lastActive = performance.now();
      if (e.type === 'status') on.onStatus?.(e.text);
      else on.onEvent?.(e);
    }
  };

  // Back from the background (a message, a call): the phone pauses the video
  // and may end the camera track. Without this the picture froze and nothing
  // was counted for the rest of the workout.
  let resuming = false;
  const watchTrack = () => {
    const track = stream.getVideoTracks()[0];
    if (!track) return;
    track.onended = () => {
      if (document.visibilityState === 'visible') void resume();
    };
  };
  const resume = async () => {
    if (!running || resuming || flipping) return;
    resuming = true;
    try {
      if (stream.getVideoTracks()[0]?.readyState === 'ended') {
        const next = await navigator.mediaDevices.getUserMedia(buildConstraints(isRear));
        if (!running) {
          stopTracks(next);
          return;
        }
        stopTracks(stream);
        stream = next;
        video.srcObject = next;
        watchTrack();
      }
      if (video.paused) await video.play();
      if (!running) {
        video.pause();
        return;
      }
      // A frame callback asked for while the video was stopped may never come.
      if (hasRvfc) video.cancelVideoFrameCallback(vfc);
      cancelAnimationFrame(raf);
      schedule();
    } catch {
      on.onStatus?.('המצלמה נעצרה. אפשר לסגור את המצלמה ולפתוח אותה שוב.');
    } finally {
      resuming = false;
    }
  };
  watchTrack();

  const emitTelemetry = (now: number, angleDeg: number | null, force = false) => {
    if (!on.onTelemetry) return;
    if (!force && now - lastTelemetryAt < TELEMETRY_INTERVAL_MS) return;
    lastTelemetryAt = now;
    const current = watching;
    on.onTelemetry({
      depth: analyser?.depth ?? null,
      peakDepth: analyser?.peakDepth ?? null,
      primaryAngleDeg: angleDeg,
      primaryJointHe: current ? PRIMARY_ANGLE_JOINTS[current].nameHe : null,
      activeFaults: analyser?.activeFaults ?? [],
      view: analyser?.view ?? null,
      framingReady: analyser?.framingReady ?? false,
      rear: isRear,
      symmetryPct: analyser?.symmetryPct ?? null,
      poseConfidence: lastPoseConfidence,
      signalBars: lastSignalBars,
      lighting: lastLighting,
      framing: lastFraming,
      coverageMode: analyser?.coverageMode ?? null,
      oblique3d: Boolean(analyser?.oblique3d),
      handsFreeCountdownSec: lastHandsFreeCountdownSec,
      movementPhase: analyser?.movementPhase ?? null,
    });
  };

  const loop = (_now?: number, meta?: VideoFrameCallbackMetadata) => {
    if (!running) return;
    const frameTime = meta?.mediaTime ?? video.currentTime;
    const at = performance.now();
    const resting = at - lastActive > IDLE_AFTER_MS && at - lastDetect < IDLE_FRAME_MS;
    const current = watching;
    if (current && video.readyState >= 2 && frameTime !== lastTime && !resting) {
      lastDetect = at;
      lastTime = frameTime;
      if (canvas.width !== video.videoWidth || canvas.height !== video.videoHeight) {
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
        // Preserve in-progress reps/set across mid-session camera flips or resizes.
        if (!analyser || (analyser.reps === 0 && !analyser.framingReady)) {
          analyser = null;
        }
      }
      if (!analyser && canvas.width && canvas.height) {
        analyser = createCalibratedAnalyser(canvas.width, canvas.height, current);
      }
      const now = performance.now();
      let lm: readonly Landmark[] | null;
      try {
        lm = model.detect(video, now);
      } catch {
        running = false;
        on.onStatus?.('זיהוי התנועה נעצר. אפשר לסגור ולנסות שוב.');
        return;
      }
      lastLighting = lightingSampler.sample(video, now);
      lastFraming = framingDetector.update(lm, current, now);
      const framingAligned =
        lastFraming?.isOptimal === true || isBodyAlignedForFraming(lm, current);
      const prevCountdownSec = lastHandsFreeCountdownSec;
      const gateState = handsFreeGate.step(framingAligned, now);
      lastHandsFreeCountdownSec = gateState.countdownSec;
      if (gateState.countdownSec != null && prevCountdownSec == null) {
        on.onStatus?.('להיכנס למנח מוצא — מתחילים בעוד רגע');
      } else if (!wasHandsFreeArmed && gateState.armed) {
        on.onStatus?.('מתחילים — המצלמה סופרת');
      }
      wasHandsFreeArmed = gateState.armed;
      if (!gateState.armed && (framingAligned || gateState.countdownSec != null)) {
        lastActive = now;
      }
      const rawEvents = gateState.armed && analyser ? analyser.step(lm, now, model.world) : [];
      if (import.meta.env.DEV) devTrace(now, lm, model.world, rawEvents);
      const signal = computePoseConfidence(lm, current);
      lastPoseConfidence = signal.confidence;
      lastSignalBars = signal.bars;
      const visualLm = lm ? landmarkSmoother.smooth(lm, now) : null;
      if (gateState.armed) {
        barPathTracer.push(visualLm ?? lm, current, now);
      }
      const events = enrichBarPathEvents(rawEvents, current);
      recordCalibrationIfRepSet(events, current, analyser);
      const curMovementPhase = analyser?.movementPhase ?? null;
      const phaseChanged = curMovementPhase !== lastMovementPhase;
      lastMovementPhase = curMovementPhase;
      const rawAngle = gateState.armed ? (analyser?.primaryAngleDeg ?? null) : null;
      let smoothAngleDeg: number | null = null;
      if (rawAngle != null) {
        smoothAngleDeg = Math.round(angleSmoother.filter(rawAngle, now));
      } else {
        angleSmoother.reset();
      }
      const depth = gateState.armed ? (analyser?.depth ?? null) : null;
      painterState.kind = current;
      painterState.activeFaults = gateState.armed ? analyser?.activeFaults : undefined;
      painterState.peakDepth = gateState.armed ? (analyser?.peakDepth ?? null) : null;
      painterState.primaryAngleDeg = smoothAngleDeg;
      painterState.framingReady = gateState.armed ? (analyser?.framingReady ?? false) : false;
      painterState.framingStatus = lastFraming?.status ?? null;
      painterState.showSkeleton = visuals.showSkeleton;
      painterState.showAngles = visuals.showAngles;
      painterState.showGhost = visuals.showGhost;
      painterState.showBarPath = visuals.showBarPath;
      painterState.barPathRing =
        gateState.armed && visuals.showBarPath ? barPathTracer.liveRing : null;
      painterState.nowMs = now;
      painterState.mirror = visuals.mirror;
      painterState.handsFreeCountdownSec = gateState.countdownSec;
      painterState.handsFreeProgress = gateState.progress;
      draw(visualLm, depth, painterState);
      depthBeep(depth);
      emit(events);
      emitTelemetry(
        now,
        smoothAngleDeg,
        lastHandsFreeCountdownSec !== prevCountdownSec || phaseChanged
      );
      frames += 1;
      if (now - fpsAt >= 1000) {
        on.onFps?.(Math.round((frames * 1000) / (now - fpsAt)));
        frames = 0;
        fpsAt = now;
      }
    }
    schedule();
  };
  on.onStatus?.(
    visuals.handsFree ? 'להיכנס למסגרת — הספירה לאחור תתחיל אוטומטית' : 'המצלמה מוכנה — אפשר להתחיל'
  );
  schedule();

  return {
    voice,
    get reps() {
      return analyser?.reps ?? 0;
    },
    finishSet() {
      const rawEvents = analyser ? analyser.endSet() : [];
      const events = enrichBarPathEvents(rawEvents, watching);
      recordCalibrationIfRepSet(events, watching, analyser);
      lastMovementPhase = analyser?.movementPhase ?? null;
      handsFreeGate.reset();
      lastHandsFreeCountdownSec = null;
      wasHandsFreeArmed = handsFreeGate.state.armed;
      emit(events);
      return (events.find((e) => e.type === 'set') as SetEvent | undefined) ?? null;
    },
    switchKind(next) {
      // A fresh analyser: the new exercise starts from its own start position.
      watching = next;
      analyser = null;
      lastMovementPhase = null;
      deepBeeped = false;
      voice.offset = 0;
      landmarkSmoother.reset();
      angleSmoother.reset();
      barPathTracer.reset();
      framingDetector.reset();
      handsFreeGate.reset();
      lastFraming = null;
      lastHandsFreeCountdownSec = null;
      wasHandsFreeArmed = handsFreeGate.state.armed;
      setRepPaths = [];
      lastTelemetryAt = 0;
      lastActive = performance.now();
      draw(null);
      emitTelemetry(performance.now(), null, true);
    },
    async flipCamera(nextRear) {
      if (!running) return;
      if (flipping) {
        pendingFlipRear = nextRear;
        return;
      }
      flipping = true;
      let targetRear = nextRear;
      try {
        while (running) {
          pendingFlipRear = null;
          let stoppedOld = false;
          let nextStream: MediaStream;
          try {
            nextStream = await navigator.mediaDevices.getUserMedia(buildConstraints(targetRear));
          } catch {
            // Many phones allow only one active camera at a time: release current tracks and retry once.
            stopTracks(stream);
            stoppedOld = true;
            try {
              nextStream = await navigator.mediaDevices.getUserMedia(buildConstraints(targetRear));
            } catch {
              // Best-effort recovery back to the previous camera so the session stays alive.
              try {
                const recovered = await navigator.mediaDevices.getUserMedia(
                  buildConstraints(isRear)
                );
                if (running) {
                  stream = recovered;
                  video.srcObject = recovered;
                  watchTrack();
                  await video.play().catch(() => undefined);
                } else {
                  stopTracks(recovered);
                }
              } catch {
                // Ignore recovery failure and surface camera-busy error below.
              }
              throw new FormCheckError('camera-busy', 'לא הצלחנו להחליף מצלמה — אפשר לנסות שוב.');
            }
          }
          if (!running) {
            stopTracks(nextStream);
            return;
          }
          if (!stoppedOld) stopTracks(stream);
          stream = nextStream;
          isRear = targetRear;
          visuals = { ...visuals, mirror: !targetRear };
          video.srcObject = nextStream;
          watchTrack();
          try {
            await video.play();
          } catch {
            if (!running) {
              stopTracks(nextStream);
              return;
            }
            throw new FormCheckError('camera-busy', 'לא הצלחנו להפעיל את המצלמה — אפשר לנסות שוב.');
          }
          if (!running) {
            video.pause();
            releaseStream();
            return;
          }
          lastTime = -1;
          landmarkSmoother.reset();
          angleSmoother.reset();
          lightingSampler.reset();
          barPathTracer.reset();
          framingDetector.reset();
          lastLighting = null;
          lastFraming = null;
          lastTelemetryAt = 0;
          lastActive = performance.now();
          if (hasRvfc) video.cancelVideoFrameCallback(vfc);
          cancelAnimationFrame(raf);
          schedule();
          emitTelemetry(performance.now(), null, true);
          if (pendingFlipRear !== null && pendingFlipRear !== isRear) {
            targetRear = pendingFlipRear;
            continue;
          }
          break;
        }
      } finally {
        flipping = false;
        pendingFlipRear = null;
      }
    },
    setVisuals(next) {
      visuals = {
        showSkeleton: next.showSkeleton ?? visuals.showSkeleton,
        showAngles: next.showAngles ?? visuals.showAngles,
        showGhost: next.showGhost ?? visuals.showGhost,
        showBarPath: next.showBarPath ?? visuals.showBarPath,
        mirror: next.mirror ?? visuals.mirror,
        handsFree: next.handsFree ?? visuals.handsFree,
      };
      if (next.handsFree !== undefined) {
        handsFreeGate.setEnabled(next.handsFree);
        lastHandsFreeCountdownSec = handsFreeGate.state.countdownSec;
        wasHandsFreeArmed = handsFreeGate.state.armed;
        emitTelemetry(performance.now(), null, true);
      }
    },
    stop() {
      running = false;
      pendingFlipRear = null;
      lastTime = -1;
      lastMovementPhase = null;
      lightingSampler.reset();
      barPathTracer.reset();
      framingDetector.reset();
      handsFreeGate.reset();
      lastFraming = null;
      lastHandsFreeCountdownSec = null;
      wasHandsFreeArmed = handsFreeGate.state.armed;
      setRepPaths = [];
      cancelAnimationFrame(raf);
      if (hasRvfc) video.cancelVideoFrameCallback(vfc);
      document.removeEventListener('visibilitychange', onVisible);
      video.pause();
      releaseStream();
      draw(null);
      releaseWake();
      if ('speechSynthesis' in window) window.speechSynthesis.cancel();
    },
  };
}

// ---- Video file analysis ----------------------------------------------------

export interface RecordedRep {
  readonly n: number;
  /** Seconds into the clip where the rep finished. */
  readonly at: number;
  /** Seconds into the clip where the rep started. */
  readonly startAt: number;
  readonly durationS: number;
  /** Optional eccentric phase duration (ms) from rep start to turnaround. */
  readonly eccentricMs?: number;
  /** Optional concentric phase duration (ms) from turnaround back to lockout. */
  readonly concentricMs?: number;
  readonly faults: RuleId[];
  readonly detail: string;
  readonly unclear: boolean;
  /** False for count-only reps (technique not checked). */
  readonly judged: boolean;
  /** Optional downsampled bar-path / joint trajectory summary for this rep. */
  readonly barPath?: RepBarPathSummary;
}

export interface VideoResult {
  readonly kind: MoveKind;
  readonly view: ViewVote | null;
  readonly started: boolean;
  readonly reps: RecordedRep[];
  readonly cues: { id: RuleId; at: number }[];
  readonly sets: (SetEvent & { at: number })[];
  readonly frames: number;
  readonly seen: number;
  readonly seconds: number;
  readonly lastStatus: string;
  /** The counted signal over time (for the movement timeline). */
  readonly trace: { t: number; v: number }[];
  /** Optional compact bar-path summary (Rep 1 vs Final Rep) for the analysed clip. */
  readonly barPath?: SetBarPathSummary;
}

/** Accumulates analyser events into a per-clip result (pure, testable). */
export function createRecorder(kind: MoveKind) {
  const r = {
    kind,
    view: null as ViewVote | null,
    started: false,
    reps: [] as RecordedRep[],
    cues: [] as { id: RuleId; at: number }[],
    sets: [] as (SetEvent & { at: number })[],
    frames: 0,
    seen: 0,
    seconds: 0,
    lastStatus: '',
    trace: [] as { t: number; v: number }[],
  };
  const add = (events: readonly FormEvent[], at: number) => {
    for (const e of events) {
      if (e.type === 'status') r.lastStatus = e.text;
      else if (e.type === 'start') {
        r.started = true;
        r.view = e.view;
      } else if (e.type === 'rep') r.reps.push(toRecorded(e, r.reps.length + 1, at));
      else if (e.type === 'cue') r.cues.push({ id: e.id, at });
      else if (e.type === 'set') {
        // Reps the set end trimmed (picking the weight up / putting it down)
        // were already listed: take them out and renumber the set's reps.
        if (e.mode === 'reps' && e.dropped?.length) {
          const first = r.reps.length - e.reps - e.dropped.length;
          const gone = new Set(e.dropped.map((n) => first + n - 1));
          r.reps = r.reps.filter((_, i) => !gone.has(i)).map((x, i) => ({ ...x, n: i + 1 }));
        }
        r.sets.push({ ...e, at });
      }
    }
  };
  return {
    frame(
      lm: readonly Landmark[] | null,
      events: readonly FormEvent[],
      at: number,
      metric: number | null
    ) {
      r.frames += 1;
      if (lm) r.seen += 1;
      r.seconds = Math.max(r.seconds, at);
      if (metric != null && Number.isFinite(metric)) r.trace.push({ t: at, v: metric });
      add(events, at);
    },
    add,
    result: (): VideoResult => {
      const repPaths = r.reps
        .map((rep) => rep.barPath)
        .filter((bp): bp is RepBarPathSummary => bp != null);
      const barPath = summarizeSetBarPath(repPaths, barPathAnchorMode(kind));
      return {
        ...r,
        reps: [...r.reps],
        cues: [...r.cues],
        sets: [...r.sets],
        trace: [...r.trace],
        ...(barPath ? { barPath } : {}),
      };
    },
  };
}

function toRecorded(e: RepEvent, n: number, at: number): RecordedRep {
  const durationS = e.durationMs / 1000;
  return {
    n,
    at,
    startAt: Math.max(0, at - durationS),
    durationS,
    ...(e.eccentricMs != null ? { eccentricMs: e.eccentricMs } : {}),
    ...(e.concentricMs != null ? { concentricMs: e.concentricMs } : {}),
    ...(e.barPath ? { barPath: e.barPath } : {}),
    faults: e.faults,
    detail: e.detail,
    unclear: e.unclear,
    judged: e.judged,
  };
}

export interface VideoRun {
  readonly done: Promise<VideoResult>;
  /** Stop analysing now; the result so far resolves `done`. */
  stop(): void;
  /** Free the clip's object URL (call when the screen closes). */
  release(): void;
}

/** Walk a chosen clip frame by frame with the same rules as the live camera. */
export async function analyseVideo(opts: {
  file: Blob;
  kind: MoveKind;
  video: HTMLVideoElement;
  canvas: HTMLCanvasElement;
  color: string;
  /** Pose detector tier ('accurate' full model or 'fast' lite model). Defaults to 'accurate'. */
  poseQuality?: PoseModelQuality;
  onStatus?(text: string): void;
  onEvent?(e: FormEvent, at: number): void;
  onProgress?(fraction: number): void;
  /** True once the caller left (screen closed while the model was loading). */
  isCancelled?: () => boolean;
}): Promise<VideoRun> {
  const { video, canvas, kind } = opts;
  const cancelled = () => new FormCheckError('bad-video', 'הניתוח בוטל.');
  opts.onStatus?.('טוען את זיהוי התנועה…');
  let model: PoseModel;
  try {
    model = await loadPoseModel(opts.poseQuality);
  } catch (err) {
    throw modelError(err);
  }
  if (opts.isCancelled?.()) throw cancelled();
  const url = URL.createObjectURL(opts.file);
  video.muted = true;
  video.playsInline = true;
  video.loop = false;
  video.src = url;
  try {
    await new Promise<void>((resolve, reject) => {
      const bad = () =>
        reject(new FormCheckError('bad-video', 'אי אפשר לנגן את הסרטון הזה. כדאי לנסות קובץ MP4.'));
      // Some files fire neither event: don't leave the screen on "running" forever.
      const timer = setTimeout(bad, METADATA_TIMEOUT_MS);
      video.onloadedmetadata = () => {
        clearTimeout(timer);
        resolve();
      };
      video.onerror = () => {
        clearTimeout(timer);
        bad();
      };
    });
    if (opts.isCancelled?.()) throw cancelled();
  } catch (err) {
    video.removeAttribute('src');
    URL.revokeObjectURL(url);
    throw err;
  }
  const end = Math.min(Number.isFinite(video.duration) ? video.duration : VIDEO_MAX_S, VIDEO_MAX_S);
  canvas.width = video.videoWidth;
  canvas.height = video.videoHeight;
  const analyser = createCalibratedAnalyser(video.videoWidth, video.videoHeight, kind);
  const rec = createRecorder(kind);
  const draw = createPainter(canvas, opts.color);
  const warnColor = resolveWarnColor();
  const landmarkSmoother = createLandmarkSmoother();
  const angleSmoother = createAngleSmoother();
  const barPathTracer = createBarPathTracer();
  const aspect =
    video.videoHeight > 0 && video.videoWidth > 0 ? video.videoWidth / video.videoHeight : 1;
  const t0 = performance.now();
  let finished = false;
  let last = -1;
  let rafId = 0;
  let vfcId = 0;
  let resolveDone: (r: VideoResult) => void = () => undefined;
  const done = new Promise<VideoResult>((resolve) => {
    resolveDone = resolve;
  });

  const hasRvfc = 'requestVideoFrameCallback' in HTMLVideoElement.prototype;
  const finish = () => {
    if (finished) return;
    finished = true;
    cancelAnimationFrame(rafId);
    if (hasRvfc && typeof video.cancelVideoFrameCallback === 'function') {
      video.cancelVideoFrameCallback(vfcId);
    }
    video.pause();
    video.onended = null;
    video.onloadedmetadata = null;
    video.onerror = null;
    const endEvents = analyser.endSet();
    recordCalibrationIfRepSet(endEvents, kind, analyser);
    rec.add(endEvents, Math.max(last, 0));
    // Clear the last skeleton: the clip is replayed rep by rep afterwards.
    draw(null);
    resolveDone(rec.result());
  };

  const next = () => {
    if (finished) return;
    if (hasRvfc) vfcId = video.requestVideoFrameCallback((_now, meta) => step(meta.mediaTime));
    else rafId = requestAnimationFrame(() => step(video.currentTime));
  };
  function step(mediaTime: number) {
    if (finished) return;
    const at = mediaTime;
    if (at > last) {
      last = at;
      let lm: readonly Landmark[] | null;
      try {
        lm = model.detect(video, t0 + at * 1000);
      } catch {
        opts.onStatus?.('זיהוי התנועה נעצר. התוצאה עד כאן:');
        finish();
        return;
      }
      const rawEvents = analyser.step(lm, at * 1000, model.world);
      const visualLm = lm ? landmarkSmoother.smooth(lm, at * 1000) : null;
      barPathTracer.push(visualLm ?? lm, kind, at * 1000);
      const events = rawEvents.map((e) => {
        if (e.type !== 'rep') return e;
        const repPath = barPathTracer.extractRep(e.startedAt, e.startedAt + e.durationMs, aspect);
        return repPath ? { ...e, barPath: repPath } : e;
      });
      recordCalibrationIfRepSet(events, kind, analyser);
      const rawAngle = analyser.primaryAngleDeg;
      const smoothAngleDeg =
        rawAngle != null ? Math.round(angleSmoother.filter(rawAngle, at * 1000)) : null;
      if (rawAngle == null) angleSmoother.reset();
      draw(visualLm, analyser.depth, {
        kind,
        activeFaults: analyser.activeFaults,
        peakDepth: analyser.peakDepth,
        primaryAngleDeg: smoothAngleDeg,
        framingReady: analyser.framingReady,
        showSkeleton: true,
        showAngles: true,
        mirror: false,
        warnColor,
      });
      rec.frame(lm, events, at, analyser.metric);
      for (const e of events) {
        if (e.type === 'status') opts.onStatus?.(e.text);
        else opts.onEvent?.(e, at);
      }
      opts.onProgress?.(Math.min(1, at / (end || 1)));
    }
    if (video.ended || video.currentTime >= end) finish();
    else next();
  }
  video.onended = finish;
  try {
    await video.play();
  } catch {
    video.onended = null;
    video.onloadedmetadata = null;
    video.onerror = null;
    video.removeAttribute('src');
    URL.revokeObjectURL(url);
    throw new FormCheckError('bad-video', 'אי אפשר לנגן את הסרטון הזה. כדאי לנסות קובץ MP4.');
  }
  if (opts.isCancelled?.()) {
    video.pause();
    video.onended = null;
    video.onloadedmetadata = null;
    video.onerror = null;
    video.removeAttribute('src');
    URL.revokeObjectURL(url);
    throw cancelled();
  }
  next();
  return {
    done,
    stop: finish,
    release: () => {
      finish();
      video.removeAttribute('src');
      video.load();
      URL.revokeObjectURL(url);
    },
  };
}
