// ============================================================================
// formCheck/framing — real-time smart framing & distance detector (~4 Hz).
// ----------------------------------------------------------------------------
// Evaluates the pose bounding box inside the live camera frame with zero heap
// allocations per frame and ~600 ms stability debouncing so corner brackets
// and HUD framing pills transition smoothly without flickering.
// ============================================================================

import { type Landmark, P } from './geometry';
import { KIND_SETUP } from './moves';
import type { MoveKind } from './rules';

export type FramingStatus = 'too_close' | 'too_far' | 'off_center' | 'optimal';

export interface FramingReading {
  readonly status: FramingStatus;
  readonly labelHe: string;
  readonly isOptimal: boolean;
}

/** Evaluation cadence (~4 Hz). */
export const FRAMING_INTERVAL_MS = 250;
/** Stability debounce duration (~600 ms) so live feedback never flickers. */
export const FRAMING_DEBOUNCE_MS = 600;
/** Minimum pose height (or horizontal span for floor moves) before flagging `too_far`. */
export const FRAMING_MIN_SPAN = 0.35;
/** Border margin for head/feet near frame edges -> `too_close`. */
export const FRAMING_EDGE_MARGIN = 0.05;
/** Maximum allowed bounding-box vertical span before flagging `too_close`. */
export const FRAMING_MAX_SPAN = 0.92;
/** Acceptable horizontal center window for upright exercises. */
export const FRAMING_CENTER_MIN = 0.25;
export const FRAMING_CENTER_MAX = 0.75;

const MIN_VIS = 0.45;
const LANDMARK_COUNT = 33;

/** Pre-allocated frozen readings -> strictly zero allocations during the live loop. */
export const FRAMING_READINGS: Readonly<Record<FramingStatus, FramingReading>> = Object.freeze({
  too_close: Object.freeze({
    status: 'too_close' as const,
    labelHe: 'התרחקו צעד אחורה',
    isOptimal: false,
  }),
  too_far: Object.freeze({
    status: 'too_far' as const,
    labelHe: 'התקרבו מעט למצלמה',
    isOptimal: false,
  }),
  off_center: Object.freeze({
    status: 'off_center' as const,
    labelHe: 'עמדו במרכז המסגרת',
    isOptimal: false,
  }),
  optimal: Object.freeze({
    status: 'optimal' as const,
    labelHe: 'מיקום מושלם',
    isOptimal: true,
  }),
});

/** Exercises performed horizontally where body length runs along X as much as Y. */
const HORIZONTAL_KINDS: ReadonlySet<MoveKind> = new Set([
  'pushup',
  'kneepush',
  'plank',
  'sideplank',
  'bridge',
  'bench',
  'row',
  'legraise',
  'skull',
]);

const UPPER_BOX_INDICES = [0, 7, 8, 11, 12, 13, 14, 15, 16, 23, 24] as const;
const FLOOR_BOX_INDICES = [0, 11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28] as const;
const FULL_BOX_INDICES = [0, 7, 8, 11, 12, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32] as const;

function isVisible(p: Landmark | undefined): p is Landmark {
  return !!p && Number.isFinite(p.x) && Number.isFinite(p.y) && p.visibility >= MIN_VIS;
}

/**
 * Pure single-frame pose bounding-box evaluator (zero heap allocations).
 * Returns null when fewer than 3 key landmarks are visible.
 */
export function evaluateFramingRaw(
  lm: readonly Landmark[] | null,
  kind?: MoveKind | null
): FramingStatus | null {
  if (!lm || lm.length < LANDMARK_COUNT) return null;

  const isUpper = kind != null && KIND_SETUP[kind].upperOnly;
  const isHorizontal = kind != null && HORIZONTAL_KINDS.has(kind);
  const indices = isUpper ? UPPER_BOX_INDICES : isHorizontal ? FLOOR_BOX_INDICES : FULL_BOX_INDICES;

  let minX = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  let seen = 0;
  let lowerSeen = 0;

  for (let i = 0; i < indices.length; i++) {
    const idx = indices[i] as number;
    const p = lm[idx];
    if (!isVisible(p)) continue;
    seen += 1;
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
    if (idx >= 25 && p.y <= 0.98) lowerSeen += 1;
  }

  if (seen < 3) return null;

  const boxW = Math.max(0, maxX - minX);
  const boxH = Math.max(0, maxY - minY);
  const centerX = (minX + maxX) * 0.5;

  if (isHorizontal) {
    const span = Math.max(boxH, boxW);
    if (minY < 0.04 || maxY > 0.97 || minX < 0.03 || maxX > 0.97 || span > 0.94) {
      return 'too_close';
    }
    if (span < FRAMING_MIN_SPAN) return 'too_far';
    if (centerX < 0.22 || centerX > 0.78) return 'off_center';
    return 'optimal';
  }

  if (isUpper) {
    const topMargin = kind === 'pullup' ? 0.025 : FRAMING_EDGE_MARGIN;
    if (minY < topMargin || maxY > 0.97 || boxH > FRAMING_MAX_SPAN) {
      return 'too_close';
    }
    if (boxH < FRAMING_MIN_SPAN) return 'too_far';
    if (
      centerX < FRAMING_CENTER_MIN ||
      centerX > FRAMING_CENTER_MAX ||
      minX < 0.04 ||
      maxX > 0.96
    ) {
      return 'off_center';
    }
    return 'optimal';
  }

  // Upright full-body check: head near top border, ankles/feet near bottom border,
  // or full legs cropped out while the torso fills too much of the vertical frame.
  const head = lm[0];
  const headTooHigh = isVisible(head) && head.y < FRAMING_EDGE_MARGIN;
  const la = lm[P.la];
  const ra = lm[P.ra];
  const ankleTooLow =
    (isVisible(la) && la.y > 1 - FRAMING_EDGE_MARGIN) ||
    (isVisible(ra) && ra.y > 1 - FRAMING_EDGE_MARGIN);

  if (
    headTooHigh ||
    ankleTooLow ||
    minY < FRAMING_EDGE_MARGIN ||
    maxY > 1 - FRAMING_EDGE_MARGIN ||
    boxH > FRAMING_MAX_SPAN
  ) {
    return 'too_close';
  }

  // Legs cropped off the bottom while torso already dominates the frame -> too close.
  if (lowerSeen === 0) {
    const ls = lm[P.ls];
    const rs = lm[P.rs];
    const lh = lm[P.lh];
    const rh = lm[P.rh];
    const shY =
      isVisible(ls) && isVisible(rs)
        ? (ls.y + rs.y) * 0.5
        : isVisible(ls)
          ? ls.y
          : isVisible(rs)
            ? rs.y
            : null;
    const hipY =
      isVisible(lh) && isVisible(rh)
        ? (lh.y + rh.y) * 0.5
        : isVisible(lh)
          ? lh.y
          : isVisible(rh)
            ? rh.y
            : null;
    if (shY !== null && hipY !== null && Math.abs(hipY - shY) > 0.34) {
      return 'too_close';
    }
  }

  if (boxH < FRAMING_MIN_SPAN) return 'too_far';

  if (centerX < FRAMING_CENTER_MIN || centerX > FRAMING_CENTER_MAX || minX < 0.04 || maxX > 0.96) {
    return 'off_center';
  }

  return 'optimal';
}

export interface FramingDetectorOptions {
  /** Evaluation cadence in ms (default 250 ms ≈ 4 Hz). */
  readonly intervalMs?: number;
  /** Debounce window before switching visible framing status (default 600 ms). */
  readonly debounceMs?: number;
}

export interface FramingDetector {
  /**
   * Evaluate live framing at ~4 Hz with stability debouncing.
   * Returns a cached frozen `FramingReading` (zero heap allocations) or null.
   */
  update(
    lm: readonly Landmark[] | null,
    kind: MoveKind | null | undefined,
    nowMs: number
  ): FramingReading | null;
  /** Read the currently committed framing reading without advancing clocks. */
  readonly current: FramingReading | null;
  /** Reset all cached state (call on exercise switch, camera flip, or stop). */
  reset(): void;
}

/**
 * Create a throttled (~4 Hz), debounced (~600 ms), zero-allocation framing
 * detector for the live camera loop.
 */
export function createFramingDetector(opts: FramingDetectorOptions = {}): FramingDetector {
  const intervalMs = opts.intervalMs ?? FRAMING_INTERVAL_MS;
  const debounceMs = opts.debounceMs ?? FRAMING_DEBOUNCE_MS;

  let lastEvalAt: number | null = null;
  let committed: FramingStatus | null = null;
  let candidate: FramingStatus | null | undefined;
  let candidateSince: number | null = null;

  return {
    get current() {
      return committed ? FRAMING_READINGS[committed] : null;
    },
    update(lm, kind, nowMs) {
      if (lastEvalAt !== null && nowMs >= lastEvalAt && nowMs - lastEvalAt < intervalMs) {
        return committed ? FRAMING_READINGS[committed] : null;
      }
      lastEvalAt = nowMs;

      const raw = evaluateFramingRaw(lm, kind);

      // Commit the very first valid reading right away so setup feedback is immediate.
      if (committed === null && raw !== null) {
        committed = raw;
        candidate = undefined;
        candidateSince = null;
        return FRAMING_READINGS[committed];
      }

      if (raw === committed) {
        candidate = undefined;
        candidateSince = null;
        return committed ? FRAMING_READINGS[committed] : null;
      }

      if (candidate !== raw) {
        candidate = raw;
        candidateSince = nowMs;
      } else if (candidateSince !== null && nowMs - candidateSince >= debounceMs) {
        committed = raw;
        candidate = undefined;
        candidateSince = null;
      }

      return committed ? FRAMING_READINGS[committed] : null;
    },
    reset() {
      lastEvalAt = null;
      committed = null;
      candidate = undefined;
      candidateSince = null;
    },
  };
}
