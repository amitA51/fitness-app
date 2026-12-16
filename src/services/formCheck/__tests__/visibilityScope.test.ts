import { describe, expect, it } from 'vitest';
import { type Landmark, P, SIDE_INDEX } from '../geometry';
import { FAULT_JOINTS } from '../rules';
import {
  COVERAGE_BADGE_HE,
  COVERAGE_DETAIL_HE,
  type CoverageMode,
  canEvaluateJoints,
  canEvaluateRuleJoints,
  createScopeStabilizer,
  evaluateVisibilityScope,
  isLandmarkInFrame,
} from '../visibilityScope';

function makeHiddenLandmarks(): Landmark[] {
  return Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility: 0.05 }));
}

function makeVisiblePose(indices: readonly number[], vis = 0.9): Landmark[] {
  const lm = makeHiddenLandmarks();
  for (const idx of indices) {
    lm[idx] = { x: 0.5, y: 0.5, visibility: vis };
  }
  return lm;
}

const LEFT_FULL = [P.ls, SIDE_INDEX.l.e, SIDE_INDEX.l.w, P.lh, P.lk, P.la] as const;

const RIGHT_FULL = [P.rs, SIDE_INDEX.r.e, SIDE_INDEX.r.w, P.rh, P.rk, P.ra] as const;

const FULL_CORE = [...LEFT_FULL, ...RIGHT_FULL] as const;

const UPPER_ONLY_WITH_HIPS = [
  P.ls,
  P.rs,
  SIDE_INDEX.l.e,
  SIDE_INDEX.r.e,
  SIDE_INDEX.l.w,
  SIDE_INDEX.r.w,
  P.lh,
  P.rh,
] as const;

const LOWER_ONLY = [P.lh, P.rh, P.lk, P.rk, P.la, P.ra] as const;

describe('formCheck/visibilityScope — isLandmarkInFrame', () => {
  it('accepts landmarks inside [0.01, 0.99] x [0.01, 1.05] with sufficient visibility', () => {
    expect(isLandmarkInFrame({ x: 0.5, y: 0.5, visibility: 0.9 })).toBe(true);
    expect(isLandmarkInFrame({ x: 0.01, y: 0.01, visibility: 0.45 })).toBe(true);
    expect(isLandmarkInFrame({ x: 0.99, y: 1.05, visibility: 0.45 })).toBe(true);
  });

  it('rejects out-of-frame, low-visibility, undefined, and non-finite landmarks', () => {
    expect(isLandmarkInFrame(undefined)).toBe(false);
    expect(isLandmarkInFrame({ x: 0.009, y: 0.5, visibility: 0.95 })).toBe(false);
    expect(isLandmarkInFrame({ x: 0.991, y: 0.5, visibility: 0.95 })).toBe(false);
    expect(isLandmarkInFrame({ x: 0.5, y: 0.009, visibility: 0.95 })).toBe(false);
    expect(isLandmarkInFrame({ x: 0.5, y: 1.051, visibility: 0.95 })).toBe(false);
    expect(isLandmarkInFrame({ x: 0.5, y: 0.5, visibility: 0.44 })).toBe(false);
    expect(isLandmarkInFrame({ x: Number.NaN, y: 0.5, visibility: 0.95 })).toBe(false);
    expect(isLandmarkInFrame({ x: 0.5, y: Number.POSITIVE_INFINITY, visibility: 0.95 })).toBe(
      false
    );
    expect(isLandmarkInFrame({ x: 0.5, y: 0.5, visibility: 0.6 }, 0.7)).toBe(false);
    expect(isLandmarkInFrame({ x: 0.5, y: 0.5, visibility: 0.7 }, 0.7)).toBe(true);
  });
});

describe('formCheck/visibilityScope — evaluateVisibilityScope', () => {
  it('classifies full body coverage accurately across all exercise preferences', () => {
    const lm = makeVisiblePose(FULL_CORE);

    const fullPref = evaluateVisibilityScope(lm, 'full');
    expect(fullPref.mode).toBe('full');
    expect(fullPref.hasUpper).toBe(true);
    expect(fullPref.hasTorso).toBe(true);
    expect(fullPref.hasLower).toBe(true);
    expect(fullPref.hasLeftSide).toBe(true);
    expect(fullPref.hasRightSide).toBe(true);
    expect(fullPref.hasAnkles).toBe(true);
    expect(fullPref.visibleJointRatio).toBe(1);
    expect(fullPref.labelHe).toBe('גוף מלא');
    expect(fullPref.detailHe).toBe(COVERAGE_DETAIL_HE.full);
    expect(fullPref.hasFullCoverage).toBe(true);
    expect(fullPref.adequateForExercise).toBe(true);
    expect(fullPref.canPartialFallback).toBe(true);

    expect(evaluateVisibilityScope(lm, 'upper').adequateForExercise).toBe(true);
    expect(evaluateVisibilityScope(lm, 'lower').adequateForExercise).toBe(true);
  });

  it('keeps full mode when both shoulders, hips, and knees are visible even if one wrist is hidden', () => {
    const lm = makeVisiblePose(FULL_CORE);
    lm[SIDE_INDEX.l.w] = { x: 0.5, y: 0.5, visibility: 0.1 }; // barbell plate blocks left wrist

    const scope = evaluateVisibilityScope(lm, 'full');
    expect(scope.mode).toBe('full');
    expect(scope.hasUpper).toBe(true);
    expect(scope.hasLower).toBe(true);
    expect(scope.adequateForExercise).toBe(true);
  });

  it('classifies upper-body only when legs are cropped below the hips', () => {
    const lm = makeVisiblePose(UPPER_ONLY_WITH_HIPS);
    // Simulate cropped knees/ankles pushed off the bottom of the frame
    lm[P.lk] = { x: 0.45, y: 1.2, visibility: 0.8 };
    lm[P.rk] = { x: 0.55, y: 1.2, visibility: 0.8 };

    const upperPref = evaluateVisibilityScope(lm, 'upper');
    expect(upperPref.mode).toBe('upper_only');
    expect(upperPref.hasUpper).toBe(true);
    expect(upperPref.hasTorso).toBe(true);
    expect(upperPref.hasLower).toBe(false);
    expect(upperPref.hasAnkles).toBe(false);
    expect(upperPref.visibleJointRatio).toBeCloseTo(8 / 12, 5);
    expect(upperPref.labelHe).toBe('פלג עליון');
    expect(upperPref.hasFullCoverage).toBe(false);
    expect(upperPref.adequateForExercise).toBe(true);
    expect(upperPref.canPartialFallback).toBe(true);

    expect(evaluateVisibilityScope(lm, 'lower').adequateForExercise).toBe(false);
    const fullPref = evaluateVisibilityScope(lm, 'full');
    expect(fullPref.adequateForExercise).toBe(false);
    expect(fullPref.canPartialFallback).toBe(true);
  });

  it('classifies lower-body only when head and arms are cropped out', () => {
    const lm = makeVisiblePose(LOWER_ONLY);

    const lowerPref = evaluateVisibilityScope(lm, 'lower');
    expect(lowerPref.mode).toBe('lower_only');
    expect(lowerPref.hasLower).toBe(true);
    expect(lowerPref.hasAnkles).toBe(true);
    expect(lowerPref.hasUpper).toBe(false);
    expect(lowerPref.hasTorso).toBe(false);
    expect(lowerPref.visibleJointRatio).toBeCloseTo(6 / 12, 5);
    expect(lowerPref.labelHe).toBe('פלג תחתון');
    expect(lowerPref.hasFullCoverage).toBe(false);
    expect(lowerPref.adequateForExercise).toBe(true);
    expect(lowerPref.canPartialFallback).toBe(false);

    expect(evaluateVisibilityScope(lm, 'upper').adequateForExercise).toBe(false);
    expect(evaluateVisibilityScope(lm, 'full').adequateForExercise).toBe(false);
  });

  it('classifies clean left-side profile and satisfies full/upper/lower exercise preferences', () => {
    const lm = makeVisiblePose(LEFT_FULL);

    const scope = evaluateVisibilityScope(lm, 'full');
    expect(scope.mode).toBe('single_side_left');
    expect(scope.hasLeftSide).toBe(true);
    expect(scope.hasRightSide).toBe(false);
    expect(scope.hasAnkles).toBe(true);
    expect(scope.visibleJointRatio).toBeCloseTo(0.5, 5);
    expect(scope.labelHe).toBe('פרופיל צד');
    expect(scope.hasFullCoverage).toBe(true);
    expect(scope.adequateForExercise).toBe(true);
    expect(scope.canPartialFallback).toBe(true);

    expect(evaluateVisibilityScope(lm, 'upper').adequateForExercise).toBe(true);
    expect(evaluateVisibilityScope(lm, 'lower').adequateForExercise).toBe(true);

    // Opposite shoulder peeking slightly still stays single_side_left
    lm[P.rs] = { x: 0.5, y: 0.3, visibility: 0.7 };
    expect(evaluateVisibilityScope(lm, 'full').mode).toBe('single_side_left');
  });

  it('classifies clean right-side profile and satisfies all preferences', () => {
    const lm = makeVisiblePose(RIGHT_FULL);

    const scope = evaluateVisibilityScope(lm, 'full');
    expect(scope.mode).toBe('single_side_right');
    expect(scope.hasRightSide).toBe(true);
    expect(scope.hasLeftSide).toBe(false);
    expect(scope.hasAnkles).toBe(true);
    expect(scope.labelHe).toBe('פרופיל צד');
    expect(scope.hasFullCoverage).toBe(true);
    expect(scope.adequateForExercise).toBe(true);
    expect(evaluateVisibilityScope(lm, 'upper').adequateForExercise).toBe(true);
    expect(evaluateVisibilityScope(lm, 'lower').adequateForExercise).toBe(true);
  });

  it('returns minimal scope for null, undefined, empty, or sparse frames', () => {
    for (const input of [null, undefined, [] as Landmark[], makeHiddenLandmarks()]) {
      const scope = evaluateVisibilityScope(input, 'full');
      expect(scope.mode).toBe('minimal');
      expect(scope.visibleJointRatio).toBe(0);
      expect(scope.hasUpper).toBe(false);
      expect(scope.hasTorso).toBe(false);
      expect(scope.hasLower).toBe(false);
      expect(scope.hasFullCoverage).toBe(false);
      expect(scope.adequateForExercise).toBe(false);
      expect(scope.canPartialFallback).toBe(false);
      expect(scope.labelHe).toBe('מזהה גוף');
    }

    // Only shoulders visible (no elbows/wrists/hips/knees)
    const shouldersOnly = makeVisiblePose([P.ls, P.rs]);
    const sparse = evaluateVisibilityScope(shouldersOnly, 'upper');
    expect(sparse.mode).toBe('minimal');
    expect(sparse.visibleJointRatio).toBeCloseTo(2 / 12, 5);
    expect(sparse.adequateForExercise).toBe(false);
  });

  it('provides clean, emoji-free Hebrew badges and details for every coverage mode', () => {
    const modes: readonly CoverageMode[] = [
      'full',
      'upper_only',
      'lower_only',
      'single_side_left',
      'single_side_right',
      'minimal',
    ];
    const emojiRe = /\p{Extended_Pictographic}/u;
    for (const mode of modes) {
      expect(COVERAGE_BADGE_HE[mode].length).toBeGreaterThan(0);
      expect(COVERAGE_DETAIL_HE[mode].length).toBeGreaterThan(0);
      expect(emojiRe.test(COVERAGE_BADGE_HE[mode])).toBe(false);
      expect(emojiRe.test(COVERAGE_DETAIL_HE[mode])).toBe(false);
    }
  });
});

describe('formCheck/visibilityScope — canEvaluateJoints & canEvaluateRuleJoints', () => {
  it('allows single-side visibility for side-view and any-view rules', () => {
    const leftProfile = makeVisiblePose(LEFT_FULL);
    const rightProfile = makeVisiblePose(RIGHT_FULL);

    expect(canEvaluateRuleJoints(leftProfile, FAULT_JOINTS.depth, 'side')).toBe(true);
    expect(canEvaluateRuleJoints(rightProfile, FAULT_JOINTS.depth, 'side')).toBe(true);
    expect(canEvaluateRuleJoints(leftProfile, FAULT_JOINTS.sag, 'side')).toBe(true);
    expect(canEvaluateRuleJoints(rightProfile, FAULT_JOINTS.hipDrop, 'any')).toBe(true);
  });

  it('requires both sides for front-view rules like valgus and shrug', () => {
    const full = makeVisiblePose([...FULL_CORE, SIDE_INDEX.l.ear, SIDE_INDEX.r.ear]);
    const leftOnly = makeVisiblePose([...LEFT_FULL, SIDE_INDEX.l.ear]);
    const rightOnly = makeVisiblePose([...RIGHT_FULL, SIDE_INDEX.r.ear]);

    expect(canEvaluateRuleJoints(full, FAULT_JOINTS.valgus, 'front')).toBe(true);
    expect(canEvaluateRuleJoints(leftOnly, FAULT_JOINTS.valgus, 'front')).toBe(false);
    expect(canEvaluateRuleJoints(rightOnly, FAULT_JOINTS.valgus, 'front')).toBe(false);

    expect(canEvaluateRuleJoints(full, FAULT_JOINTS.shrug, 'front')).toBe(true);
    expect(canEvaluateRuleJoints(leftOnly, FAULT_JOINTS.shrug, 'front')).toBe(false);
  });

  it('rejects diagonal partial occlusion where neither full side is complete', () => {
    // Left hip (23) + right knee (26) visible, while right hip (24) & left knee (25) are missing
    const broken = makeVisiblePose([P.lh, P.rk]);
    expect(canEvaluateRuleJoints(broken, FAULT_JOINTS.depth, 'side')).toBe(false);
  });

  it('handles single-sided joint lists, midline nose, and empty inputs safely', () => {
    const leftArm = makeVisiblePose([P.ls, SIDE_INDEX.l.e, SIDE_INDEX.l.w]);
    expect(canEvaluateJoints(leftArm, [P.ls, SIDE_INDEX.l.e, SIDE_INDEX.l.w])).toBe(true);

    // Missing wrist on a single-sided list must not vacuously pass on the empty opposite side
    const missingWrist = makeVisiblePose([P.ls, SIDE_INDEX.l.e]);
    expect(canEvaluateJoints(missingWrist, [P.ls, SIDE_INDEX.l.e, SIDE_INDEX.l.w])).toBe(false);

    // Center landmark (nose = 0) must be visible regardless of bilateral side
    const noNose = makeVisiblePose([P.ls, P.rs]);
    expect(canEvaluateJoints(noNose, [0, P.ls, P.rs])).toBe(false);
    noNose[0] = { x: 0.5, y: 0.2, visibility: 0.9 };
    expect(canEvaluateJoints(noNose, [0, P.ls, P.rs])).toBe(true);

    expect(canEvaluateJoints(null, FAULT_JOINTS.depth)).toBe(false);
    expect(canEvaluateJoints(leftArm, [])).toBe(false);
  });
});

describe('formCheck/visibilityScope — createScopeStabilizer', () => {
  it('commits the first scope immediately, filters brief flickers, and switches after holdMs', () => {
    const stab = createScopeStabilizer(500);
    const full = evaluateVisibilityScope(makeVisiblePose(FULL_CORE), 'full');
    const upper = evaluateVisibilityScope(makeVisiblePose(UPPER_ONLY_WITH_HIPS), 'full');
    const minimal = evaluateVisibilityScope(null, 'full');

    expect(stab.current).toBeNull();

    // First reading commits immediately
    expect(stab.update(full, 0).mode).toBe('full');
    expect(stab.current?.mode).toBe('full');

    // Transient 300 ms flicker to upper_only is ignored
    expect(stab.update(upper, 100).mode).toBe('full');
    expect(stab.update(upper, 400).mode).toBe('full');
    // Flicker back to full cancels the pending transition
    expect(stab.update(full, 450).mode).toBe('full');

    // Sustained upper_only starts fresh at t = 600
    expect(stab.update(upper, 600).mode).toBe('full');
    expect(stab.update(upper, 900).mode).toBe('full');
    expect(stab.update(upper, 1099).mode).toBe('full');
    // At t = 1100 (500 ms held) -> commits upper_only
    expect(stab.update(upper, 1100).mode).toBe('upper_only');
    expect(stab.current?.mode).toBe('upper_only');

    // Switching candidate mid-hold resets timer
    expect(stab.update(minimal, 1200).mode).toBe('upper_only');
    expect(stab.update(full, 1500).mode).toBe('upper_only');
    expect(stab.update(full, 1800).mode).toBe('upper_only');
    expect(stab.update(full, 2000).mode).toBe('full');

    // Reset clears committed scope
    stab.reset();
    expect(stab.current).toBeNull();
  });

  it('handles non-monotonic timestamps safely without premature switching', () => {
    const stab = createScopeStabilizer(500);
    const full = evaluateVisibilityScope(makeVisiblePose(FULL_CORE), 'full');
    const upper = evaluateVisibilityScope(makeVisiblePose(UPPER_ONLY_WITH_HIPS), 'full');

    expect(stab.update(full, 1000).mode).toBe('full');
    expect(stab.update(upper, 1200).mode).toBe('full');
    // Clock steps backwards -> restarts candidate anchor cleanly
    expect(stab.update(upper, 100).mode).toBe('full');
    expect(stab.update(upper, 599).mode).toBe('full');
    expect(stab.update(upper, 600).mode).toBe('upper_only');
  });
});
