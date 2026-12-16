// ============================================================================
// formCheck/barPath — live bar-path / joint trajectory tracer & metrics.
// ----------------------------------------------------------------------------
// Tracks the lift's primary motion anchor (wrist midpoint for upper-body
// presses, curls, rows & bench; shoulder-hip midpoint for squats, deadlifts &
// hinges) in normalized [0..1] image space using a zero-GC typed-array ring
// buffer at 60 fps. Renders a glowing fading path trail on the live canvas and
// emits compact downsampled per-rep & per-set summaries (horizontal drift as %
// of torso height + 0–100 vertical straightness score) for SetReplaySheet,
// CameraReviewCard, and shareable Form Report Cards.
// ============================================================================

import { type Landmark, P } from './geometry';
import type { MoveKind } from './rules';

export type BarPathAnchorMode = 'wrist' | 'torso';

export interface BarPathPoint {
  readonly x: number;
  readonly y: number;
}

export interface RepBarPathSummary {
  /** Compact downsampled trajectory points in normalized [0..1] space (max 24). */
  readonly points: readonly BarPathPoint[];
  /** Peak-to-peak horizontal drift as % of torso height (1 decimal). */
  readonly horizontalDriftPct: number;
  /** Vertical path straightness score (0–100; 100 = perfectly vertical). */
  readonly straightnessScore: number;
}

export interface SetBarPathSummary {
  readonly anchor: BarPathAnchorMode;
  /** Rep 1 baseline trajectory. */
  readonly firstRep: RepBarPathSummary;
  /** Final rep trajectory when >= 2 tracked reps exist. */
  readonly lastRep?: RepBarPathSummary;
  /** Mean horizontal drift (% of torso height) across tracked reps. */
  readonly avgHorizontalDriftPct: number;
  /** Mean vertical straightness score (0–100) across tracked reps. */
  readonly avgStraightnessScore: number;
  /** Number of tracked reps represented in this set summary. */
  readonly repCount: number;
}

/**
 * Read-only view over the tracer's pre-allocated typed-array ring buffer so
 * the 60 fps canvas painter reads coordinates with zero heap allocations.
 */
export interface BarPathLiveRing {
  readonly xs: Float32Array;
  readonly ys: Float32Array;
  readonly ts: Float64Array;
  readonly head: number;
  readonly count: number;
  readonly capacity: number;
  readonly lastTimestampMs: number;
}

export interface BarPathTracerOptions {
  /** Fixed typed-array ring capacity (default 360 = 12 s at 30 fps / 6 s at 60 fps). */
  readonly capacity?: number;
  /** Max downsampled points persisted per rep (default 24). */
  readonly maxRepPoints?: number;
}

export interface BarPathTracer {
  /** Push one pose frame into the zero-GC ring buffer. Returns true when an anchor was recorded. */
  push(lm: readonly Landmark[] | null, kind: MoveKind, nowMs: number): boolean;
  /** Zero-allocation read-only view for live canvas trail rendering. */
  readonly liveRing: BarPathLiveRing;
  /** Extract downsampled path & metrics for a completed rep time window [startMs, endMs]. */
  extractRep(startMs: number, endMs: number, aspect?: number): RepBarPathSummary | null;
  /** Clear ring contents (call on exercise switch, camera flip, or stop). */
  reset(): void;
}

/** Default ring capacity: 360 samples (~12 s at 30 fps). */
export const BAR_PATH_RING_CAPACITY = 360;
/** Max points kept per rep when persisted to history or rendered in SVG. */
export const BAR_PATH_MAX_REP_POINTS = 24;
/** Live trail fade window on the camera canvas (ms). */
export const BAR_PATH_TRAIL_MAX_AGE_MS = 2400;
/** Break the live trail polyline if consecutive samples are separated by more than this gap. */
const BAR_PATH_GAP_BREAK_MS = 450;
/** Minimum visibility required to trust a landmark for trajectory tracking. */
const ANCHOR_MIN_VIS = 0.4;
const LANDMARK_COUNT = 33;
const LEFT_WRIST = 15;
const RIGHT_WRIST = 16;

/** Exercises whose primary load path is tracked at the wrists (bar/dumbbells/handles). */
const WRIST_ANCHOR_KINDS: ReadonlySet<MoveKind> = new Set([
  'press',
  'bench',
  'curl',
  'bentrow',
  'row',
  'upright',
  'raise',
  'fly',
  'kickback',
  'skull',
  'overhead',
  'kb',
  'jacks',
  'pulldown',
  'cablerow',
  'pushdown',
  'facepull',
  'chestfly',
]);

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));
const round1 = (v: number): number => Math.round(v * 10) / 10;
const round3 = (v: number): number => Math.round(v * 1000) / 1000;

/** Determine whether a movement family tracks the wrist midpoint or shoulder-hip midpoint. */
export function barPathAnchorMode(kind: MoveKind): BarPathAnchorMode {
  return WRIST_ANCHOR_KINDS.has(kind) ? 'wrist' : 'torso';
}

function isLandmarkUsable(p: Landmark | undefined): p is Landmark {
  return (
    !!p &&
    Number.isFinite(p.x) &&
    Number.isFinite(p.y) &&
    p.visibility >= ANCHOR_MIN_VIS &&
    p.x > 0.01 &&
    p.x < 0.99 &&
    p.y > 0.01 &&
    p.y < 1.05
  );
}

/**
 * Write the exercise's primary trajectory anchor in normalized [0..1] space
 * into `out` without allocating. Returns false when key landmarks are hidden.
 */
export function extractBarPathAnchor(
  lm: readonly Landmark[] | null,
  kind: MoveKind,
  out: { x: number; y: number }
): boolean {
  if (!lm || lm.length < LANDMARK_COUNT) return false;

  if (barPathAnchorMode(kind) === 'wrist') {
    const lw = lm[LEFT_WRIST];
    const rw = lm[RIGHT_WRIST];
    const lOk = isLandmarkUsable(lw);
    const rOk = isLandmarkUsable(rw);
    if (lOk && rOk) {
      out.x = (lw.x + rw.x) * 0.5;
      out.y = (lw.y + rw.y) * 0.5;
      return true;
    }
    if (lOk) {
      out.x = lw.x;
      out.y = lw.y;
      return true;
    }
    if (rOk) {
      out.x = rw.x;
      out.y = rw.y;
      return true;
    }
    return false;
  }

  // Shoulder-hip midpoint for squats, deadlifts, hinges, splits, and torso-driven lifts.
  const ls = lm[P.ls];
  const rs = lm[P.rs];
  const lh = lm[P.lh];
  const rh = lm[P.rh];
  const lsOk = isLandmarkUsable(ls);
  const rsOk = isLandmarkUsable(rs);
  const lhOk = isLandmarkUsable(lh);
  const rhOk = isLandmarkUsable(rh);

  const hasSh = lsOk || rsOk;
  const hasHip = lhOk || rhOk;
  if (!hasSh && !hasHip) return false;

  let shX = 0;
  let shY = 0;
  if (lsOk && rsOk) {
    shX = (ls.x + rs.x) * 0.5;
    shY = (ls.y + rs.y) * 0.5;
  } else if (lsOk) {
    shX = ls.x;
    shY = ls.y;
  } else if (rsOk) {
    shX = rs.x;
    shY = rs.y;
  }

  let hipX = 0;
  let hipY = 0;
  if (lhOk && rhOk) {
    hipX = (lh.x + rh.x) * 0.5;
    hipY = (lh.y + rh.y) * 0.5;
  } else if (lhOk) {
    hipX = lh.x;
    hipY = lh.y;
  } else if (rhOk) {
    hipX = rh.x;
    hipY = rh.y;
  }

  if (hasSh && hasHip) {
    out.x = (shX + hipX) * 0.5;
    out.y = (shY + hipY) * 0.5;
    return true;
  }
  if (hasSh) {
    out.x = shX;
    out.y = shY;
    return true;
  }
  out.x = hipX;
  out.y = hipY;
  return true;
}

/** Write normalized shoulder-to-hip delta into `out` with zero allocations. */
function measureTorsoDelta(lm: readonly Landmark[], out: { dx: number; dy: number }): boolean {
  const ls = lm[P.ls];
  const rs = lm[P.rs];
  const lh = lm[P.lh];
  const rh = lm[P.rh];
  const lsOk = isLandmarkUsable(ls);
  const rsOk = isLandmarkUsable(rs);
  const lhOk = isLandmarkUsable(lh);
  const rhOk = isLandmarkUsable(rh);
  if ((!lsOk && !rsOk) || (!lhOk && !rhOk)) return false;

  const shX = lsOk && rsOk ? (ls.x + rs.x) * 0.5 : lsOk ? ls.x : (rs as Landmark).x;
  const shY = lsOk && rsOk ? (ls.y + rs.y) * 0.5 : lsOk ? ls.y : (rs as Landmark).y;
  const hipX = lhOk && rhOk ? (lh.x + rh.x) * 0.5 : lhOk ? lh.x : (rh as Landmark).x;
  const hipY = lhOk && rhOk ? (lh.y + rh.y) * 0.5 : lhOk ? lh.y : (rh as Landmark).y;

  out.dx = shX - hipX;
  out.dy = shY - hipY;
  return true;
}

/**
 * Downsample a trajectory to at most `maxPoints`, always preserving the start,
 * end, and peak vertical turnaround point so squat/press reversals stay crisp.
 */
export function downsampleBarPath(
  raw: readonly BarPathPoint[],
  maxPoints: number = BAR_PATH_MAX_REP_POINTS
): BarPathPoint[] {
  const n = raw.length;
  if (n === 0) return [];
  const cap = Math.max(2, Math.floor(maxPoints));
  if (n <= cap) {
    return raw.map((p) => ({ x: round3(p.x), y: round3(p.y) }));
  }

  // Locate the turnaround extreme (greatest vertical displacement from start).
  const y0 = raw[0]?.y ?? 0;
  let extremeIdx = 0;
  let maxDisp = -1;
  for (let i = 1; i < n - 1; i++) {
    const disp = Math.abs((raw[i]?.y ?? y0) - y0);
    if (disp > maxDisp) {
      maxDisp = disp;
      extremeIdx = i;
    }
  }

  const picked = new Set<number>([0, n - 1]);
  if (extremeIdx > 0 && extremeIdx < n - 1) picked.add(extremeIdx);

  const step = (n - 1) / (cap - 1);
  for (let k = 1; k < cap - 1 && picked.size < cap; k++) {
    const idx = Math.round(k * step);
    if (idx > 0 && idx < n - 1) picked.add(idx);
  }

  // If rounding collided with extremeIdx, fill any remaining budget evenly.
  if (picked.size > cap) {
    // Keep start, extremeIdx, end and drop the nearest non-extreme interior point.
    const arr = [...picked].sort((a, b) => a - b);
    let dropIdx = 1;
    let smallestGap = Number.POSITIVE_INFINITY;
    for (let i = 1; i < arr.length - 1; i++) {
      const idx = arr[i];
      if (idx === extremeIdx) continue;
      const gap = (arr[i + 1] ?? n - 1) - (arr[i - 1] ?? 0);
      if (gap < smallestGap) {
        smallestGap = gap;
        dropIdx = i;
      }
    }
    arr.splice(dropIdx, 1);
    return arr.map((idx) => {
      const p = raw[idx] as BarPathPoint;
      return { x: round3(p.x), y: round3(p.y) };
    });
  }

  const sorted = [...picked].sort((a, b) => a - b);
  return sorted.map((idx) => {
    const p = raw[idx] as BarPathPoint;
    return { x: round3(p.x), y: round3(p.y) };
  });
}

/**
 * Compute horizontal drift (% of torso height) and 0–100 vertical straightness
 * score for a rep's trajectory points.
 */
export function computeBarPathMetrics(
  points: readonly BarPathPoint[],
  torsoHeight: number,
  aspect = 1
): { readonly horizontalDriftPct: number; readonly straightnessScore: number } {
  const n = points.length;
  if (n < 2) {
    return { horizontalDriftPct: 0, straightnessScore: 100 };
  }
  const safeAspect = Number.isFinite(aspect) && aspect > 0 ? aspect : 1;

  let minX = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  let sumX = 0;

  for (let i = 0; i < n; i++) {
    const p = points[i] as BarPathPoint;
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
    sumX += p.x;
  }

  const meanX = sumX / n;
  let sqSum = 0;
  for (let i = 0; i < n; i++) {
    const dx = ((points[i] as BarPathPoint).x - meanX) * safeAspect;
    sqSum += dx * dx;
  }

  const dxSpan = (maxX - minX) * safeAspect;
  const dySpan = maxY - minY;
  const refTorso =
    Number.isFinite(torsoHeight) && torsoHeight > 0.02 ? torsoHeight : Math.max(dySpan, 0.2);

  const horizontalDriftPct = round1((dxSpan / refTorso) * 100);
  const rmsPct = (Math.sqrt(sqSum / n) / refTorso) * 100;
  const straightnessScore = Math.round(
    clamp(100 - horizontalDriftPct * 0.85 - rmsPct * 0.65, 0, 100)
  );

  return { horizontalDriftPct, straightnessScore };
}

/** Aggregate per-rep bar-path summaries into a compact set summary (Rep 1 vs Final Rep). */
export function summarizeSetBarPath(
  reps: readonly RepBarPathSummary[],
  anchor: BarPathAnchorMode
): SetBarPathSummary | null {
  if (reps.length === 0) return null;
  const firstRep = reps[0];
  if (!firstRep) return null;
  const lastRep = reps.length >= 2 ? reps[reps.length - 1] : undefined;

  let driftSum = 0;
  let straightSum = 0;
  for (const r of reps) {
    driftSum += r.horizontalDriftPct;
    straightSum += r.straightnessScore;
  }

  return {
    anchor,
    firstRep,
    ...(lastRep ? { lastRep } : {}),
    avgHorizontalDriftPct: round1(driftSum / reps.length),
    avgStraightnessScore: Math.round(straightSum / reps.length),
    repCount: reps.length,
  };
}

/**
 * Create a zero-GC bar-path ring buffer tracer suitable for the live 60 fps
 * MediaPipe pose loop.
 */
export function createBarPathTracer(opts: BarPathTracerOptions = {}): BarPathTracer {
  const capacity = Math.max(16, Math.floor(opts.capacity ?? BAR_PATH_RING_CAPACITY));
  const maxRepPoints = Math.max(4, Math.floor(opts.maxRepPoints ?? BAR_PATH_MAX_REP_POINTS));

  const xs = new Float32Array(capacity);
  const ys = new Float32Array(capacity);
  const ts = new Float64Array(capacity);
  const torsoDx = new Float32Array(capacity);
  const torsoDy = new Float32Array(capacity);
  const hasTorso = new Uint8Array(capacity);

  let head = 0;
  let count = 0;
  const scratchPt = { x: 0, y: 0 };
  const scratchTorso = { dx: 0, dy: 0 };

  const liveRing: {
    xs: Float32Array;
    ys: Float32Array;
    ts: Float64Array;
    head: number;
    count: number;
    capacity: number;
    lastTimestampMs: number;
  } = {
    xs,
    ys,
    ts,
    head: 0,
    count: 0,
    capacity,
    lastTimestampMs: 0,
  };

  return {
    liveRing,
    push(lm, kind, nowMs) {
      if (!lm || !extractBarPathAnchor(lm, kind, scratchPt)) return false;

      xs[head] = scratchPt.x;
      ys[head] = scratchPt.y;
      ts[head] = nowMs;

      if (measureTorsoDelta(lm, scratchTorso)) {
        torsoDx[head] = scratchTorso.dx;
        torsoDy[head] = scratchTorso.dy;
        hasTorso[head] = 1;
      } else {
        torsoDx[head] = 0;
        torsoDy[head] = 0;
        hasTorso[head] = 0;
      }

      head = (head + 1) % capacity;
      if (count < capacity) count += 1;

      liveRing.head = head;
      liveRing.count = count;
      liveRing.lastTimestampMs = nowMs;
      return true;
    },
    extractRep(startMs, endMs, aspect = 1) {
      if (count < 2) return null;
      const safeAspect = Number.isFinite(aspect) && aspect > 0 ? aspect : 1;
      const oldest = (head - count + capacity) % capacity;
      const raw: BarPathPoint[] = [];
      let torsoSum = 0;
      let torsoCount = 0;

      // Allow a small 60 ms boundary cushion for frame-timestamp rounding.
      const lo = startMs - 60;
      const hi = endMs + 60;

      for (let i = 0; i < count; i++) {
        const idx = (oldest + i) % capacity;
        const t = ts[idx] ?? 0;
        if (t < lo || t > hi) continue;
        raw.push({ x: xs[idx] ?? 0, y: ys[idx] ?? 0 });
        if (hasTorso[idx] === 1) {
          const td = Math.hypot((torsoDx[idx] ?? 0) * safeAspect, torsoDy[idx] ?? 0);
          if (td > 0.02) {
            torsoSum += td;
            torsoCount += 1;
          }
        }
      }

      if (raw.length < 2) return null;
      const meanTorsoH = torsoCount > 0 ? torsoSum / torsoCount : 0;
      const { horizontalDriftPct, straightnessScore } = computeBarPathMetrics(
        raw,
        meanTorsoH,
        safeAspect
      );
      const points = downsampleBarPath(raw, maxRepPoints);

      return {
        points,
        horizontalDriftPct,
        straightnessScore,
      };
    },
    reset() {
      head = 0;
      count = 0;
      liveRing.head = 0;
      liveRing.count = 0;
      liveRing.lastTimestampMs = 0;
    },
  };
}

/**
 * Draw the glowing, fading live bar-path trajectory directly from the zero-GC
 * ring buffer onto the camera overlay canvas (two-pass halo + core stroke —
 * avoids expensive GPU shadowBlur on mobile).
 */
export function drawLiveBarPath(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  ring: BarPathLiveRing,
  nowMs: number,
  color: string,
  maxAgeMs: number = BAR_PATH_TRAIL_MAX_AGE_MS
): void {
  const { xs, ys, ts, head, count, capacity } = ring;
  if (count < 2 || W <= 0 || H <= 0) return;

  const oldest = (head - count + capacity) % capacity;
  const baseWidth = Math.max(2.6, Math.min(W, H) / 170);

  // Locate first sample inside the active fade window without allocating.
  let firstVisible = -1;
  for (let i = 0; i < count; i++) {
    const idx = (oldest + i) % capacity;
    const age = nowMs - (ts[idx] ?? 0);
    if (age <= maxAgeMs && age >= -100) {
      firstVisible = i;
      break;
    }
  }
  if (firstVisible < 0 || count - firstVisible < 2) return;

  const spanCount = count - firstVisible;
  let lastX = 0;
  let lastY = 0;
  let hasHead = false;

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  for (let i = firstVisible + 1; i < count; i++) {
    const prevIdx = (oldest + i - 1) % capacity;
    const currIdx = (oldest + i) % capacity;
    const prevT = ts[prevIdx] ?? 0;
    const currT = ts[currIdx] ?? 0;
    if (currT - prevT > BAR_PATH_GAP_BREAK_MS || currT < prevT) continue;

    const age = Math.max(0, nowMs - currT);
    const ageFactor = clamp(1 - age / maxAgeMs, 0, 1);
    const orderFactor = (i - firstVisible) / Math.max(1, spanCount - 1);
    const alpha = clamp(ageFactor * 0.72 + orderFactor * 0.28, 0.06, 0.96);
    const segWidth = baseWidth * (0.55 + orderFactor * 0.9);

    const x0 = (xs[prevIdx] ?? 0) * W;
    const y0 = (ys[prevIdx] ?? 0) * H;
    const x1 = (xs[currIdx] ?? 0) * W;
    const y1 = (ys[currIdx] ?? 0) * H;

    // Soft luminous outer halo
    ctx.strokeStyle = color;
    ctx.globalAlpha = alpha * 0.26;
    ctx.lineWidth = segWidth * 2.6;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();

    // Crisp inner trajectory core
    ctx.globalAlpha = alpha;
    ctx.lineWidth = segWidth;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();

    // Bright highlight thread on the freshest 35% of the trail
    if (orderFactor > 0.65) {
      ctx.strokeStyle = '#ffffff';
      ctx.globalAlpha = (orderFactor - 0.65) * 1.9 * ageFactor;
      ctx.lineWidth = Math.max(1.2, segWidth * 0.42);
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x1, y1);
      ctx.stroke();
    }

    lastX = x1;
    lastY = y1;
    hasHead = true;
  }

  // Leading trajectory anchor marker
  if (hasHead) {
    const r = Math.max(4, baseWidth * 1.45);
    ctx.globalAlpha = 0.28;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(lastX, lastY, r * 2.2, 0, Math.PI * 2);
    ctx.fill();

    ctx.globalAlpha = 0.95;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(lastX, lastY, r * 0.9, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = color;
    ctx.lineWidth = Math.max(1.8, baseWidth * 0.65);
    ctx.beginPath();
    ctx.arc(lastX, lastY, r * 1.25, 0, Math.PI * 2);
    ctx.stroke();
  }

  ctx.restore();
}

function sanitizeRepBarPath(raw: unknown): RepBarPathSummary | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (
    !Array.isArray(r.points) ||
    typeof r.horizontalDriftPct !== 'number' ||
    !Number.isFinite(r.horizontalDriftPct) ||
    typeof r.straightnessScore !== 'number' ||
    !Number.isFinite(r.straightnessScore)
  ) {
    return null;
  }
  const points: BarPathPoint[] = [];
  for (const pt of r.points) {
    if (
      pt &&
      typeof pt === 'object' &&
      typeof (pt as BarPathPoint).x === 'number' &&
      typeof (pt as BarPathPoint).y === 'number' &&
      Number.isFinite((pt as BarPathPoint).x) &&
      Number.isFinite((pt as BarPathPoint).y)
    ) {
      points.push({ x: (pt as BarPathPoint).x, y: (pt as BarPathPoint).y });
    }
    if (points.length >= BAR_PATH_MAX_REP_POINTS) break;
  }
  if (points.length < 2) return null;
  return {
    points,
    horizontalDriftPct: round1(Math.max(0, r.horizontalDriftPct)),
    straightnessScore: Math.round(clamp(r.straightnessScore, 0, 100)),
  };
}

/** Validate and sanitize a stored `SetBarPathSummary` read from localStorage. */
export function sanitizeSetBarPathSummary(raw: unknown): SetBarPathSummary | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const s = raw as Record<string, unknown>;
  const anchor: BarPathAnchorMode | null =
    s.anchor === 'wrist' || s.anchor === 'torso' ? s.anchor : null;
  if (!anchor) return undefined;
  const firstRep = sanitizeRepBarPath(s.firstRep);
  if (!firstRep) return undefined;
  const lastRep =
    s.lastRep !== undefined ? (sanitizeRepBarPath(s.lastRep) ?? undefined) : undefined;
  const avgHorizontalDriftPct =
    typeof s.avgHorizontalDriftPct === 'number' && Number.isFinite(s.avgHorizontalDriftPct)
      ? round1(Math.max(0, s.avgHorizontalDriftPct))
      : firstRep.horizontalDriftPct;
  const avgStraightnessScore =
    typeof s.avgStraightnessScore === 'number' && Number.isFinite(s.avgStraightnessScore)
      ? Math.round(clamp(s.avgStraightnessScore, 0, 100))
      : firstRep.straightnessScore;
  const repCount =
    typeof s.repCount === 'number' && Number.isFinite(s.repCount) && s.repCount >= 1
      ? Math.round(s.repCount)
      : lastRep
        ? 2
        : 1;

  return {
    anchor,
    firstRep,
    ...(lastRep ? { lastRep } : {}),
    avgHorizontalDriftPct,
    avgStraightnessScore,
    repCount,
  };
}
