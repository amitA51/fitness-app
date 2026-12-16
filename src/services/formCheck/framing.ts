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
import {
  type CoverageMode,
  createScopeStabilizer,
  evaluateVisibilityScope,
} from './visibilityScope';

export type FramingStatus = 'too_close' | 'too_far' | 'off_center' | 'optimal';

export interface FramingReading {
  readonly status: FramingStatus;
  readonly labelHe: string;
  readonly isOptimal: boolean;
  readonly coverageMode: CoverageMode;
}

/** Evaluation cadence (~4 Hz). */
export const FRAMING_INTERVAL_MS = 250;
/** Stability debounce duration (~600 ms) so live feedback never flickers. */
export const FRAMING_DEBOUNCE_MS = 600;
/** Minimum pose height (or horizontal span for floor moves) before flagging `too_far`. */
export const FRAMING_MIN_SPAN = 0.35;
/** Minimum span for partial-body upper/lower framing before flagging `too_far`. */
const PARTIAL_UPPER_MIN_SPAN = 0.25;
const PARTIAL_LOWER_MIN_SPAN = 0.22;
/** Border margin for head/feet near frame edges -> `too_close`. */
export const FRAMING_EDGE_MARGIN = 0.05;
/** Maximum allowed bounding-box vertical span before flagging `too_close`. */
export const FRAMING_MAX_SPAN = 0.92;
/** Acceptable horizontal center window for upright exercises. */
export const FRAMING_CENTER_MIN = 0.25;
export const FRAMING_CENTER_MAX = 0.75;

const MIN_VIS = 0.45;
const LANDMARK_COUNT = 33;

function buildReadingsForMode(
  coverageMode: CoverageMode
): Readonly<Record<FramingStatus, FramingReading>> {
  return Object.freeze({
    too_close: Object.freeze({
      status: 'too_close' as const,
      labelHe: 'התרחקו צעד אחורה',
      isOptimal: false,
      coverageMode,
    }),
    too_far: Object.freeze({
      status: 'too_far' as const,
      labelHe: 'התקרבו מעט למצלמה',
      isOptimal: false,
      coverageMode,
    }),
    off_center: Object.freeze({
      status: 'off_center' as const,
      labelHe: 'עמדו במרכז המסגרת',
      isOptimal: false,
      coverageMode,
    }),
    optimal: Object.freeze({
      status: 'optimal' as const,
      labelHe: 'מיקום מושלם',
      isOptimal: true,
      coverageMode,
    }),
  });
}

/** Pre-allocated frozen readings for full-body framing -> zero allocations during the live loop. */
export const FRAMING_READINGS: Readonly<Record<FramingStatus, FramingReading>> =
  buildReadingsForMode('full');

/** Pre-allocated frozen readings per CoverageMode -> strictly zero heap allocations at runtime. */
const READINGS_BY_MODE: Readonly<
  Record<CoverageMode, Readonly<Record<FramingStatus, FramingReading>>>
> = Object.freeze({
  full: FRAMING_READINGS,
  upper_only: buildReadingsForMode('upper_only'),
  lower_only: buildReadingsForMode('lower_only'),
  single_side_left: buildReadingsForMode('single_side_left'),
  single_side_right: buildReadingsForMode('single_side_right'),
  minimal: buildReadingsForMode('minimal'),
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
  'crunch',
  'hollowhold',
  'legcurl',
]);

const UPPER_CORE_INDICES = [0, 11, 12, 13, 14, 15, 16] as const;
const HIP_INDICES = [23, 24] as const;
const LOWER_BOX_INDICES = [23, 24, 25, 26, 27, 28] as const;
const LEFT_SIDE_INDICES = [11, 23, 25, 27] as const;
const RIGHT_SIDE_INDICES = [12, 24, 26, 28] as const;
const FLOOR_BOX_INDICES = [0, 11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28] as const;
const FULL_BOX_INDICES = [0, 7, 8, 11, 12, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32] as const;

function isVisible(p: Landmark | undefined): p is Landmark {
  return !!p && Number.isFinite(p.x) && Number.isFinite(p.y) && p.visibility >= MIN_VIS;
}

function isInFrame(p: Landmark | undefined): p is Landmark {
  return isVisible(p) && p.x >= 0.02 && p.x <= 0.98 && p.y >= 0.02 && p.y <= 0.96;
}

/**
 * Pure single-frame pose bounding-box evaluator (zero heap allocations).
 * Partial-body aware: upper-only exercises ignore legs/ankles, lower-only
 * exercises ignore head/arms, and clean single-side profiles pass full-body
 * framing when the visible side sits comfortably inside frame margins.
 * Returns null when fewer than 3 key landmarks are visible.
 */
export function evaluateFramingRaw(
  lm: readonly Landmark[] | null,
  kind?: MoveKind | null
): FramingStatus | null {
  if (!lm || lm.length < LANDMARK_COUNT) return null;

  const partialBody = kind ? KIND_SETUP[kind].partialBody : 'full';
  const isHorizontal = kind != null && HORIZONTAL_KINDS.has(kind);
  const scope = evaluateVisibilityScope(lm, partialBody);

  // ---- Upper-body partial framing (pulldown, pushdown, curl, bench, raise, etc.) ----
  if (partialBody === 'upper') {
    let minX = Number.POSITIVE_INFINITY;
    let maxX = Number.NEGATIVE_INFINITY;
    let minY = Number.POSITIVE_INFINITY;
    let maxY = Number.NEGATIVE_INFINITY;
    let seen = 0;

    for (let i = 0; i < UPPER_CORE_INDICES.length; i++) {
      const p = lm[UPPER_CORE_INDICES[i] as number];
      if (!isVisible(p)) continue;
      seen += 1;
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.y > maxY) maxY = p.y;
    }
    // Include hips only when clearly inside the frame so a waist-up crop never reads `too_close`.
    for (let i = 0; i < HIP_INDICES.length; i++) {
      const p = lm[HIP_INDICES[i] as number];
      if (!isInFrame(p)) continue;
      seen += 1;
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.y > maxY) maxY = p.y;
    }

    if (seen < 3) return null;

    const boxW = Math.max(0, maxX - minX);
    const boxH = Math.max(0, maxY - minY);
    const centerX = (minX + maxX) * 0.5;
    const span = Math.max(boxH, boxW);

    if (isHorizontal) {
      if (minY < 0.03 || maxY > 0.98 || minX < 0.03 || maxX > 0.97 || span > 0.94) {
        return 'too_close';
      }
      if (span < PARTIAL_UPPER_MIN_SPAN) return 'too_far';
      if (centerX < 0.22 || centerX > 0.78) return 'off_center';
      return 'optimal';
    }

    const topMargin = kind === 'pullup' || kind === 'pulldown' ? 0.025 : FRAMING_EDGE_MARGIN;
    if (minY < topMargin || maxY > 0.97 || boxH > FRAMING_MAX_SPAN) {
      return 'too_close';
    }
    if (span < PARTIAL_UPPER_MIN_SPAN) return 'too_far';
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

  // ---- Lower-body partial framing (legpress, legext, legcurl, calf, wallsit) ----
  if (partialBody === 'lower') {
    let minX = Number.POSITIVE_INFINITY;
    let maxX = Number.NEGATIVE_INFINITY;
    let minY = Number.POSITIVE_INFINITY;
    let maxY = Number.NEGATIVE_INFINITY;
    let seen = 0;

    for (let i = 0; i < LOWER_BOX_INDICES.length; i++) {
      const p = lm[LOWER_BOX_INDICES[i] as number];
      if (!isVisible(p)) continue;
      seen += 1;
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.y > maxY) maxY = p.y;
    }

    if (seen < 3) return null;

    const boxW = Math.max(0, maxX - minX);
    const boxH = Math.max(0, maxY - minY);
    const centerX = (minX + maxX) * 0.5;
    const span = Math.max(boxH, boxW);

    if (minY < 0.03 || maxY > 0.98 || minX < 0.03 || maxX > 0.97 || span > 0.94) {
      return 'too_close';
    }
    if (span < PARTIAL_LOWER_MIN_SPAN) return 'too_far';
    if (centerX < 0.22 || centerX > 0.78) return 'off_center';
    return 'optimal';
  }

  // ---- Horizontal full-body floor exercises (pushup, plank, crunch, hollowhold, etc.) ----
  if (isHorizontal) {
    let minX = Number.POSITIVE_INFINITY;
    let maxX = Number.NEGATIVE_INFINITY;
    let minY = Number.POSITIVE_INFINITY;
    let maxY = Number.NEGATIVE_INFINITY;
    let seen = 0;

    for (let i = 0; i < FLOOR_BOX_INDICES.length; i++) {
      const p = lm[FLOOR_BOX_INDICES[i] as number];
      if (!isVisible(p)) continue;
      seen += 1;
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.y > maxY) maxY = p.y;
    }

    if (seen < 3) return null;

    const boxW = Math.max(0, maxX - minX);
    const boxH = Math.max(0, maxY - minY);
    const centerX = (minX + maxX) * 0.5;
    const span = Math.max(boxH, boxW);

    if (minY < 0.04 || maxY > 0.97 || minX < 0.03 || maxX > 0.97 || span > 0.94) {
      return 'too_close';
    }
    if (span < FRAMING_MIN_SPAN) return 'too_far';
    if (centerX < 0.22 || centerX > 0.78) return 'off_center';
    return 'optimal';
  }

  // ---- Clean single-side full-body profile (shoulder, hip, knee, ankle on the visible side) ----
  if (scope.mode === 'single_side_left' || scope.mode === 'single_side_right') {
    const sideIndices = scope.mode === 'single_side_left' ? LEFT_SIDE_INDICES : RIGHT_SIDE_INDICES;
    let minX = Number.POSITIVE_INFINITY;
    let maxX = Number.NEGATIVE_INFINITY;
    let minY = Number.POSITIVE_INFINITY;
    let maxY = Number.NEGATIVE_INFINITY;
    let allFour = true;

    for (let i = 0; i < sideIndices.length; i++) {
      const p = lm[sideIndices[i] as number];
      if (!isVisible(p)) {
        allFour = false;
        break;
      }
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.y > maxY) maxY = p.y;
    }

    if (allFour) {
      const boxH = Math.max(0, maxY - minY);
      const centerX = (minX + maxX) * 0.5;
      if (minY < FRAMING_EDGE_MARGIN || maxY > 1 - FRAMING_EDGE_MARGIN || boxH > FRAMING_MAX_SPAN) {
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
  }

  // ---- Standard upright full-body check ----
  let minX = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  let seen = 0;
  let lowerSeen = 0;

  for (let i = 0; i < FULL_BOX_INDICES.length; i++) {
    const idx = FULL_BOX_INDICES[i] as number;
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

  const boxH = Math.max(0, maxY - minY);
  const centerX = (minX + maxX) * 0.5;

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
  const scopeStabilizer = createScopeStabilizer();

  let lastEvalAt: number | null = null;
  let committed: FramingStatus | null = null;
  let committedCoverage: CoverageMode = 'full';
  let candidate: FramingStatus | null | undefined;
  let candidateSince: number | null = null;

  const reading = (): FramingReading | null =>
    committed ? READINGS_BY_MODE[committedCoverage][committed] : null;

  return {
    get current() {
      return reading();
    },
    update(lm, kind, nowMs) {
      if (lastEvalAt !== null && nowMs >= lastEvalAt && nowMs - lastEvalAt < intervalMs) {
        return reading();
      }
      lastEvalAt = nowMs;

      const partialBody = kind ? KIND_SETUP[kind].partialBody : 'full';
      const scope = scopeStabilizer.update(evaluateVisibilityScope(lm, partialBody), nowMs);
      committedCoverage = scope.mode;

      const raw = evaluateFramingRaw(lm, kind);

      // Commit the very first valid reading right away so setup feedback is immediate.
      if (committed === null && raw !== null) {
        committed = raw;
        candidate = undefined;
        candidateSince = null;
        return reading();
      }

      if (raw === committed) {
        candidate = undefined;
        candidateSince = null;
        return reading();
      }

      if (candidate !== raw) {
        candidate = raw;
        candidateSince = nowMs;
      } else if (candidateSince !== null && nowMs - candidateSince >= debounceMs) {
        committed = raw;
        candidate = undefined;
        candidateSince = null;
      }

      return reading();
    },
    reset() {
      lastEvalAt = null;
      committed = null;
      committedCoverage = 'full';
      candidate = undefined;
      candidateSince = null;
      scopeStabilizer.reset();
    },
  };
}
