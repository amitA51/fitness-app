import { describe, expect, it } from 'vitest';
import {
  FRAMING_DEBOUNCE_MS,
  FRAMING_INTERVAL_MS,
  FRAMING_READINGS,
  createFramingDetector,
  evaluateFramingRaw,
} from '../framing';
import type { Landmark } from '../geometry';

function makeStandingPose(opts: {
  topY: number;
  bottomY: number;
  centerX?: number;
  halfWidth?: number;
  hideLower?: boolean;
}): Landmark[] {
  const cx = opts.centerX ?? 0.5;
  const hw = opts.halfWidth ?? 0.08;
  const h = opts.bottomY - opts.topY;
  const lm: Landmark[] = Array.from({ length: 33 }, () => ({
    x: cx,
    y: opts.topY + h * 0.5,
    visibility: 0.9,
  }));
  lm[0] = { x: cx, y: opts.topY, visibility: 0.95 }; // nose
  lm[7] = { x: cx - hw * 0.4, y: opts.topY + h * 0.02, visibility: 0.9 };
  lm[8] = { x: cx + hw * 0.4, y: opts.topY + h * 0.02, visibility: 0.9 };
  lm[11] = { x: cx - hw, y: opts.topY + h * 0.18, visibility: 0.95 };
  lm[12] = { x: cx + hw, y: opts.topY + h * 0.18, visibility: 0.95 };
  lm[13] = { x: cx - hw * 1.1, y: opts.topY + h * 0.34, visibility: 0.9 };
  lm[14] = { x: cx + hw * 1.1, y: opts.topY + h * 0.34, visibility: 0.9 };
  lm[15] = { x: cx - hw * 1.15, y: opts.topY + h * 0.48, visibility: 0.9 };
  lm[16] = { x: cx + hw * 1.15, y: opts.topY + h * 0.48, visibility: 0.9 };
  lm[23] = { x: cx - hw * 0.8, y: opts.topY + h * 0.52, visibility: 0.95 };
  lm[24] = { x: cx + hw * 0.8, y: opts.topY + h * 0.52, visibility: 0.95 };
  const lowerVis = opts.hideLower ? 0.1 : 0.95;
  lm[25] = { x: cx - hw * 0.75, y: opts.topY + h * 0.75, visibility: lowerVis };
  lm[26] = { x: cx + hw * 0.75, y: opts.topY + h * 0.75, visibility: lowerVis };
  lm[27] = { x: cx - hw * 0.75, y: opts.bottomY - h * 0.03, visibility: lowerVis };
  lm[28] = { x: cx + hw * 0.75, y: opts.bottomY - h * 0.03, visibility: lowerVis };
  lm[29] = { x: cx - hw * 0.8, y: opts.bottomY, visibility: lowerVis };
  lm[30] = { x: cx + hw * 0.8, y: opts.bottomY, visibility: lowerVis };
  lm[31] = { x: cx - hw * 0.6, y: opts.bottomY, visibility: lowerVis };
  lm[32] = { x: cx + hw * 0.6, y: opts.bottomY, visibility: lowerVis };
  return lm;
}

function makeHorizontalPose(opts: {
  leftX: number;
  rightX: number;
  y?: number;
}): Landmark[] {
  const y = opts.y ?? 0.62;
  const span = opts.rightX - opts.leftX;
  const lm: Landmark[] = Array.from({ length: 33 }, () => ({
    x: opts.leftX + span * 0.5,
    y,
    visibility: 0.9,
  }));
  lm[0] = { x: opts.leftX, y: y - 0.06, visibility: 0.95 };
  lm[11] = { x: opts.leftX + span * 0.15, y: y - 0.05, visibility: 0.95 };
  lm[12] = { x: opts.leftX + span * 0.15, y: y - 0.03, visibility: 0.95 };
  lm[13] = { x: opts.leftX + span * 0.18, y: y + 0.08, visibility: 0.95 };
  lm[14] = { x: opts.leftX + span * 0.18, y: y + 0.08, visibility: 0.95 };
  lm[15] = { x: opts.leftX + span * 0.18, y: y + 0.18, visibility: 0.95 };
  lm[16] = { x: opts.leftX + span * 0.18, y: y + 0.18, visibility: 0.95 };
  lm[23] = { x: opts.leftX + span * 0.52, y: y - 0.02, visibility: 0.95 };
  lm[24] = { x: opts.leftX + span * 0.52, y: y, visibility: 0.95 };
  lm[25] = { x: opts.leftX + span * 0.76, y: y + 0.06, visibility: 0.95 };
  lm[26] = { x: opts.leftX + span * 0.76, y: y + 0.06, visibility: 0.95 };
  lm[27] = { x: opts.rightX, y: y + 0.14, visibility: 0.95 };
  lm[28] = { x: opts.rightX, y: y + 0.14, visibility: 0.95 };
  return lm;
}

describe('formCheck/framing — raw pose bounding-box classification', () => {
  it('classifies optimal, too_close, too_far, and off_center poses cleanly', () => {
    const optimal = makeStandingPose({ topY: 0.14, bottomY: 0.86, centerX: 0.5 });
    expect(evaluateFramingRaw(optimal, 'squat')).toBe('optimal');

    // Head near top border -> too_close
    const headClipped = makeStandingPose({ topY: 0.02, bottomY: 0.88, centerX: 0.5 });
    expect(evaluateFramingRaw(headClipped, 'squat')).toBe('too_close');

    // Ankles near bottom border -> too_close
    const feetClipped = makeStandingPose({ topY: 0.12, bottomY: 0.98, centerX: 0.5 });
    expect(evaluateFramingRaw(feetClipped, 'deadlift')).toBe('too_close');

    // Body height < 35% of frame -> too_far
    const farPose = makeStandingPose({ topY: 0.4, bottomY: 0.68, centerX: 0.5 });
    expect(evaluateFramingRaw(farPose, 'squat')).toBe('too_far');

    // Shifted heavily to the side -> off_center
    const offCenter = makeStandingPose({ topY: 0.16, bottomY: 0.84, centerX: 0.18 });
    expect(evaluateFramingRaw(offCenter, 'squat')).toBe('off_center');

    // Null or missing pose -> null
    expect(evaluateFramingRaw(null, 'squat')).toBeNull();
  });

  it('flags cropped legs with oversized torso as too_close on full-body lifts', () => {
    const torsoOnlyClose = makeStandingPose({
      topY: 0.08,
      bottomY: 1.2,
      centerX: 0.5,
      hideLower: true,
    });
    expect(evaluateFramingRaw(torsoOnlyClose, 'squat')).toBe('too_close');
  });

  it('supports horizontal floor exercises (pushup/plank) using horizontal body span', () => {
    const goodPushup = makeHorizontalPose({ leftX: 0.18, rightX: 0.82 });
    expect(evaluateFramingRaw(goodPushup, 'pushup')).toBe('optimal');

    const farPushup = makeHorizontalPose({ leftX: 0.38, rightX: 0.64 });
    expect(evaluateFramingRaw(farPushup, 'plank')).toBe('too_far');

    const closePushup = makeHorizontalPose({ leftX: 0.01, rightX: 0.98 });
    expect(evaluateFramingRaw(closePushup, 'pushup')).toBe('too_close');
  });

  it('uses exact Hebrew framing labels for every status', () => {
    expect(FRAMING_READINGS.too_close.labelHe).toBe('התרחקו צעד אחורה');
    expect(FRAMING_READINGS.too_far.labelHe).toBe('התקרבו מעט למצלמה');
    expect(FRAMING_READINGS.off_center.labelHe).toBe('עמדו במרכז המסגרת');
    expect(FRAMING_READINGS.optimal.labelHe).toBe('מיקום מושלם');
    expect(FRAMING_READINGS.optimal.isOptimal).toBe(true);
    expect(FRAMING_READINGS.too_close.isOptimal).toBe(false);
  });
});

describe('formCheck/framing — ~4 Hz throttling & ~600 ms stability debounce', () => {
  it('commits the first reading immediately, ignores transient flickers, and transitions after ~600 ms', () => {
    const detector = createFramingDetector();
    const farPose = makeStandingPose({ topY: 0.4, bottomY: 0.65 });
    const optimalPose = makeStandingPose({ topY: 0.14, bottomY: 0.86 });

    // Immediate first reading at t = 0
    const r0 = detector.update(farPose, 'squat', 0);
    expect(r0).toBe(FRAMING_READINGS.too_far);

    // Within 250 ms throttle window: returns cached object without switching
    const rThrottled = detector.update(optimalPose, 'squat', FRAMING_INTERVAL_MS - 50);
    expect(rThrottled).toBe(FRAMING_READINGS.too_far);

    // At 250 ms: starts candidate timer for optimal, stays too_far
    expect(detector.update(optimalPose, 'squat', 250)).toBe(FRAMING_READINGS.too_far);
    // At 500 ms: brief flicker back to farPose cancels the candidate!
    expect(detector.update(farPose, 'squat', 500)).toBe(FRAMING_READINGS.too_far);
    // At 750 ms: optimal starts fresh
    expect(detector.update(optimalPose, 'squat', 750)).toBe(FRAMING_READINGS.too_far);
    // At 1000 ms (250 ms elapsed < 600 ms): still too_far
    expect(detector.update(optimalPose, 'squat', 1000)).toBe(FRAMING_READINGS.too_far);
    // At 1250 ms (500 ms elapsed < 600 ms): still too_far
    expect(detector.update(optimalPose, 'squat', 1250)).toBe(FRAMING_READINGS.too_far);
    // At 1350 ms (only 100 ms since 1250 ms tick): still throttled at ~4 Hz
    expect(detector.update(optimalPose, 'squat', 750 + FRAMING_DEBOUNCE_MS)).toBe(
      FRAMING_READINGS.too_far
    );
    // At 1500 ms (next 4 Hz tick, 750 ms >= FRAMING_DEBOUNCE_MS): commits optimal!
    const committed = detector.update(optimalPose, 'squat', 1250 + FRAMING_INTERVAL_MS);
    expect(committed).toBe(FRAMING_READINGS.optimal);
    expect(detector.current).toBe(FRAMING_READINGS.optimal);

    // Reset clears all cached state
    detector.reset();
    expect(detector.current).toBeNull();
  });

  it('supports upper-only, lower-only, and clean single-side profile framing with coverageMode', () => {
    // Upper-only pose: knees/ankles hidden & below frame -> optimal for pulldown/curl, never too_close
    const upperOnly = makeStandingPose({
      topY: 0.12,
      bottomY: 1.3,
      centerX: 0.5,
      hideLower: true,
    });
    expect(evaluateFramingRaw(upperOnly, 'pulldown')).toBe('optimal');
    expect(evaluateFramingRaw(upperOnly, 'curl')).toBe('optimal');
    const upperDetector = createFramingDetector();
    const upperReading = upperDetector.update(upperOnly, 'pulldown', 0);
    expect(upperReading?.status).toBe('optimal');
    expect(upperReading?.coverageMode).toBe('upper_only');

    // Lower-only pose: head/shoulders/wrists hidden & above frame -> optimal for legpress/wallsit
    const lowerOnly: Landmark[] = Array.from({ length: 33 }, () => ({
      x: 0.5,
      y: -0.1,
      visibility: 0,
    }));
    lowerOnly[23] = { x: 0.42, y: 0.25, visibility: 0.95 };
    lowerOnly[24] = { x: 0.45, y: 0.25, visibility: 0.95 };
    lowerOnly[25] = { x: 0.56, y: 0.55, visibility: 0.95 };
    lowerOnly[26] = { x: 0.58, y: 0.55, visibility: 0.95 };
    lowerOnly[27] = { x: 0.56, y: 0.85, visibility: 0.95 };
    lowerOnly[28] = { x: 0.58, y: 0.85, visibility: 0.95 };
    expect(evaluateFramingRaw(lowerOnly, 'legpress')).toBe('optimal');
    expect(evaluateFramingRaw(lowerOnly, 'wallsit')).toBe('optimal');
    const lowerDetector = createFramingDetector();
    const lowerReading = lowerDetector.update(lowerOnly, 'legpress', 0);
    expect(lowerReading?.status).toBe('optimal');
    expect(lowerReading?.coverageMode).toBe('lower_only');

    // Clean single-side profile on full-body squat (only left side visible inside margins)
    const leftSideOnly: Landmark[] = Array.from({ length: 33 }, () => ({
      x: 0.5,
      y: 0.5,
      visibility: 0,
    }));
    leftSideOnly[11] = { x: 0.5, y: 0.2, visibility: 0.95 };
    leftSideOnly[13] = { x: 0.52, y: 0.35, visibility: 0.95 };
    leftSideOnly[15] = { x: 0.54, y: 0.48, visibility: 0.95 };
    leftSideOnly[23] = { x: 0.5, y: 0.5, visibility: 0.95 };
    leftSideOnly[25] = { x: 0.51, y: 0.7, visibility: 0.95 };
    leftSideOnly[27] = { x: 0.5, y: 0.88, visibility: 0.95 };
    expect(evaluateFramingRaw(leftSideOnly, 'squat')).toBe('optimal');
    const sideDetector = createFramingDetector();
    const sideReading = sideDetector.update(leftSideOnly, 'squat', 0);
    expect(sideReading?.status).toBe('optimal');
    expect(sideReading?.coverageMode).toBe('single_side_left');

    // Horizontal V4 exercises (crunch, hollowhold) use horizontal span cleanly
    const horizPose = makeHorizontalPose({ leftX: 0.16, rightX: 0.84 });
    expect(evaluateFramingRaw(horizPose, 'crunch')).toBe('optimal');
    expect(evaluateFramingRaw(horizPose, 'hollowhold')).toBe('optimal');
  });
});
