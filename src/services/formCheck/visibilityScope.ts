// ============================================================================
// formCheck/visibilityScope — partial-body framing & bilateral joint gating.
// ----------------------------------------------------------------------------
// Classifies which body regions are reliably inside the camera frame so live
// exercises can run seamlessly in full-body, upper-only, lower-only, or clean
// single-side profile setups without falsely flagging occluded joints.
//
// Zero-allocation hot helpers & debounced HUD mode stabilization.
// ============================================================================

import { type Landmark, P, SIDE_INDEX } from './geometry';
import type { CameraView } from './rules';

export type PartialBodyPreference = 'upper' | 'lower' | 'full';
export type BodyRegion = 'upper' | 'torso' | 'lower';
export type CoverageMode =
  | 'full'
  | 'upper_only'
  | 'lower_only'
  | 'single_side_left'
  | 'single_side_right'
  | 'minimal';

/** Default landmark visibility threshold matching geometry/framing conventions. */
export const DEFAULT_MIN_VIS = 0.45;
/** Default HUD pill stabilization hold time (ms) to suppress single-frame flicker. */
export const DEFAULT_SCOPE_HOLD_MS = 500;

const FRAME_MIN_X = 0.01;
const FRAME_MAX_X = 0.99;
const FRAME_MIN_Y = 0.01;
/** Bottom slack (0.05) matches analyser.ts so ankles near the lower frame edge count as seen. */
const FRAME_MAX_Y = 1.05;

/** Core 12 body landmarks (shoulders, elbows, wrists, hips, knees, ankles). */
export const CORE_BODY_LANDMARKS = [
  P.ls,
  P.rs,
  SIDE_INDEX.l.e,
  SIDE_INDEX.r.e,
  SIDE_INDEX.l.w,
  SIDE_INDEX.r.w,
  P.lh,
  P.rh,
  P.lk,
  P.rk,
  P.la,
  P.ra,
] as const;

export const COVERAGE_BADGE_HE: Readonly<Record<CoverageMode, string>> = Object.freeze({
  full: 'גוף מלא',
  upper_only: 'פלג עליון',
  lower_only: 'פלג תחתון',
  single_side_left: 'פרופיל צד',
  single_side_right: 'פרופיל צד',
  minimal: 'מזהה גוף',
});

export const COVERAGE_DETAIL_HE: Readonly<Record<CoverageMode, string>> = Object.freeze({
  full: 'כל הגוף בתמונה — מעקב מלא אחר כל המפרקים',
  upper_only: 'עוקב אחרי פלג הגוף העליון — ידיים, כתפיים וגב',
  lower_only: 'עוקב אחרי פלג הגוף התחתון — ירכיים וברכיים',
  single_side_left: 'פרופיל צד נקי — מודד זוויות מהצד הגלוי',
  single_side_right: 'פרופיל צד נקי — מודד זוויות מהצד הגלוי',
  minimal: 'מזהה חלק מהגוף — מומלץ להתרחק מעט למדידה מלאה',
});

export interface VisibilityScope {
  readonly mode: CoverageMode;
  readonly hasUpper: boolean;
  readonly hasTorso: boolean;
  readonly hasLower: boolean;
  readonly hasLeftSide: boolean;
  readonly hasRightSide: boolean;
  readonly hasAnkles: boolean;
  /** Fraction (0..1) of the 12 core body landmarks currently inside the frame. */
  readonly visibleJointRatio: number;
  readonly labelHe: string;
  readonly detailHe: string;
  /** True when the frame covers full body or a clean single-side full profile. */
  readonly hasFullCoverage: boolean;
  /** True when the visible body region satisfies an exercise's partialBody preference. */
  readonly adequateForExercise: boolean;
  /** True when torso plus either upper or lower body is visible for partial fallback tracking. */
  readonly canPartialFallback: boolean;
}

const EMPTY_SCOPE: VisibilityScope = Object.freeze({
  mode: 'minimal',
  hasUpper: false,
  hasTorso: false,
  hasLower: false,
  hasLeftSide: false,
  hasRightSide: false,
  hasAnkles: false,
  visibleJointRatio: 0,
  labelHe: COVERAGE_BADGE_HE.minimal,
  detailHe: COVERAGE_DETAIL_HE.minimal,
  hasFullCoverage: false,
  adequateForExercise: false,
  canPartialFallback: false,
});

/**
 * True when a 2D MediaPipe landmark has finite coordinates inside the usable
 * frame (`x in [0.01, 0.99]`, `y in [0.01, 1.05]`) and meets `minVis`.
 */
export function isLandmarkInFrame(
  p: Landmark | undefined,
  minVis: number = DEFAULT_MIN_VIS
): boolean {
  return (
    p != null &&
    Number.isFinite(p.x) &&
    Number.isFinite(p.y) &&
    Number.isFinite(p.visibility) &&
    p.visibility >= minVis &&
    p.x >= FRAME_MIN_X &&
    p.x <= FRAME_MAX_X &&
    p.y >= FRAME_MIN_Y &&
    p.y <= FRAME_MAX_Y
  );
}

/**
 * Anatomical side of a MediaPipe Pose landmark index (0..32):
 * - 0 (nose): midline ('center')
 * - 1..3 (left eye), and odd indices >= 7 (7, 9, 11, 13, 15, ..., 31): 'left'
 * - 4..6 (right eye), and even indices >= 8 (8, 10, 12, 14, 16, ..., 32): 'right'
 */
function landmarkSide(idx: number): 'left' | 'right' | 'center' {
  if (idx === 0) return 'center';
  if (idx >= 1 && idx <= 3) return 'left';
  if (idx >= 4 && idx <= 6) return 'right';
  return (idx & 1) === 1 ? 'left' : 'right';
}

/**
 * Bilateral-aware joint visibility check (zero heap allocations).
 *
 * For paired joint lists such as `FAULT_JOINTS[ruleId]` (e.g. `[23, 24, 25, 26]`):
 * - When `requireBothSides` is `false` (default): passes if all center joints
 *   are visible AND at least one complete anatomical side (all left joints in
 *   the list OR all right joints in the list) is inside the frame.
 * - When `requireBothSides` is `true`: every joint in `jointIndices` must be
 *   inside the frame.
 */
export function canEvaluateJoints(
  lm: readonly Landmark[] | null | undefined,
  jointIndices: readonly number[],
  minVis: number = DEFAULT_MIN_VIS,
  requireBothSides = false
): boolean {
  if (!lm || lm.length === 0 || jointIndices.length === 0) return false;

  let hasLeft = false;
  let leftAllOk = true;
  let hasRight = false;
  let rightAllOk = true;

  for (let i = 0; i < jointIndices.length; i++) {
    const idx = jointIndices[i] as number;
    const ok = isLandmarkInFrame(lm[idx], minVis);
    const side = landmarkSide(idx);

    if (side === 'center') {
      if (!ok) return false;
    } else if (side === 'left') {
      hasLeft = true;
      if (!ok) leftAllOk = false;
    } else {
      hasRight = true;
      if (!ok) rightAllOk = false;
    }
  }

  if (requireBothSides) {
    return (!hasLeft || leftAllOk) && (!hasRight || rightAllOk);
  }
  if (hasLeft && hasRight) return leftAllOk || rightAllOk;
  if (hasLeft) return leftAllOk;
  if (hasRight) return rightAllOk;
  return true;
}

/**
 * View-aware wrapper over `canEvaluateJoints` for rule gating:
 * - `'front'` rules (e.g. `valgus`, `shrug`, `feetOut`) require both sides visible.
 * - `'side'` and `'any'` rules succeed as soon as at least one full side is visible.
 */
export function canEvaluateRuleJoints(
  lm: readonly Landmark[] | null | undefined,
  jointIndices: readonly number[],
  view: CameraView,
  minVis: number = DEFAULT_MIN_VIS
): boolean {
  return canEvaluateJoints(lm, jointIndices, minVis, view === 'front');
}

/**
 * Classify body coverage in the current pose frame and evaluate whether it
 * satisfies the active exercise's partial-body filming preference.
 */
export function evaluateVisibilityScope(
  lm: readonly Landmark[] | null | undefined,
  preference: PartialBodyPreference = 'full',
  minVis: number = DEFAULT_MIN_VIS
): VisibilityScope {
  if (!lm || lm.length === 0) return EMPTY_SCOPE;

  const ls = isLandmarkInFrame(lm[P.ls], minVis);
  const rs = isLandmarkInFrame(lm[P.rs], minVis);
  const le = isLandmarkInFrame(lm[SIDE_INDEX.l.e], minVis);
  const re = isLandmarkInFrame(lm[SIDE_INDEX.r.e], minVis);
  const lw = isLandmarkInFrame(lm[SIDE_INDEX.l.w], minVis);
  const rw = isLandmarkInFrame(lm[SIDE_INDEX.r.w], minVis);
  const lh = isLandmarkInFrame(lm[P.lh], minVis);
  const rh = isLandmarkInFrame(lm[P.rh], minVis);
  const lk = isLandmarkInFrame(lm[P.lk], minVis);
  const rk = isLandmarkInFrame(lm[P.rk], minVis);
  const la = isLandmarkInFrame(lm[P.la], minVis);
  const ra = isLandmarkInFrame(lm[P.ra], minVis);

  const visibleCount =
    (ls ? 1 : 0) +
    (rs ? 1 : 0) +
    (le ? 1 : 0) +
    (re ? 1 : 0) +
    (lw ? 1 : 0) +
    (rw ? 1 : 0) +
    (lh ? 1 : 0) +
    (rh ? 1 : 0) +
    (lk ? 1 : 0) +
    (rk ? 1 : 0) +
    (la ? 1 : 0) +
    (ra ? 1 : 0);

  const leftUpper = ls && le && lw;
  const rightUpper = rs && re && rw;
  const hasUpper = leftUpper || rightUpper;

  const hasTorso = (ls && lh) || (rs && rh);

  const leftLower = lh && lk;
  const rightLower = rh && rk;
  const hasLower = leftLower || rightLower;
  const hasAnkles = la || ra;

  const hasLeftSide = leftUpper && lh && lk;
  const hasRightSide = rightUpper && rh && rk;

  const bothCoreColumns = ls && rs && lh && rh && lk && rk;

  let mode: CoverageMode;
  if (hasUpper && hasLower && hasTorso) {
    if ((hasLeftSide && hasRightSide) || bothCoreColumns) {
      mode = 'full';
    } else if (hasLeftSide && !hasRightSide) {
      mode = 'single_side_left';
    } else if (hasRightSide && !hasLeftSide) {
      mode = 'single_side_right';
    } else {
      mode = 'minimal';
    }
  } else if (hasUpper && !hasLower) {
    mode = 'upper_only';
  } else if (hasLower && !hasUpper) {
    mode = 'lower_only';
  } else if (hasLeftSide) {
    mode = 'single_side_left';
  } else if (hasRightSide) {
    mode = 'single_side_right';
  } else {
    mode = 'minimal';
  }

  const hasFullCoverage =
    mode === 'full' || mode === 'single_side_left' || mode === 'single_side_right';
  const canPartialFallback = hasTorso && (hasUpper || hasLower);

  const adequateForExercise =
    preference === 'upper' ? hasUpper : preference === 'lower' ? hasLower : hasFullCoverage;

  return {
    mode,
    hasUpper,
    hasTorso,
    hasLower,
    hasLeftSide,
    hasRightSide,
    hasAnkles,
    visibleJointRatio: visibleCount / CORE_BODY_LANDMARKS.length,
    labelHe: COVERAGE_BADGE_HE[mode],
    detailHe: COVERAGE_DETAIL_HE[mode],
    hasFullCoverage,
    adequateForExercise,
    canPartialFallback,
  };
}

export interface ScopeStabilizer {
  /**
   * Feed a raw frame scope and monotonic timestamp (ms).
   * Commits the first reading immediately; mode transitions must hold for
   * `holdMs` before switching so live HUD coverage badges stay calm.
   */
  update(raw: VisibilityScope, nowMs: number): VisibilityScope;
  /** Currently committed scope, or null before the first update / after reset. */
  readonly current: VisibilityScope | null;
  /** Clear all debouncer state (call on exercise switch, camera flip, or stop). */
  reset(): void;
}

/**
 * Debounces rapid frame-to-frame `CoverageMode` flickering in live video.
 * Zero heap allocations per call.
 */
export function createScopeStabilizer(holdMs: number = DEFAULT_SCOPE_HOLD_MS): ScopeStabilizer {
  const effectiveHoldMs = holdMs > 0 ? holdMs : 0;
  let committed: VisibilityScope | null = null;
  let candidateMode: CoverageMode | null = null;
  let candidateSince: number | null = null;

  return {
    get current() {
      return committed;
    },
    update(raw: VisibilityScope, nowMs: number): VisibilityScope {
      if (committed === null) {
        committed = raw;
        candidateMode = null;
        candidateSince = null;
        return committed;
      }

      if (raw.mode === committed.mode) {
        committed = raw;
        candidateMode = null;
        candidateSince = null;
        return committed;
      }

      if (effectiveHoldMs === 0) {
        committed = raw;
        candidateMode = null;
        candidateSince = null;
        return committed;
      }

      if (candidateMode !== raw.mode || candidateSince === null || nowMs < candidateSince) {
        candidateMode = raw.mode;
        candidateSince = nowMs;
        return committed;
      }

      if (nowMs - candidateSince >= effectiveHoldMs) {
        committed = raw;
        candidateMode = null;
        candidateSince = null;
      }

      return committed;
    },
    reset() {
      committed = null;
      candidateMode = null;
      candidateSince = null;
    },
  };
}
