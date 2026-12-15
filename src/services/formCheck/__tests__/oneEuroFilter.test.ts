import { describe, expect, it } from 'vitest';
import type { Landmark } from '../geometry';
import type { Point3 } from '../jointCounter';
import {
  DEFAULT_LANDMARK_PARAMS,
  DEFAULT_WORLD_PARAMS,
  createAngleSmoother,
  createLandmarkSmoother,
  createOneEuroScalar,
  createWorldSmoother,
  smoothAngle,
} from '../oneEuroFilter';

const lm = (x: number, y: number, visibility = 0.95): Landmark => ({ x, y, visibility });
const p3 = (x: number, y: number, z: number): Point3 => ({ x, y, z });

describe('createOneEuroScalar', () => {
  it('damps high-frequency jitter around a stationary signal', () => {
    const f = createOneEuroScalar(DEFAULT_LANDMARK_PARAMS);
    const raw: number[] = [];
    const out: number[] = [];
    for (let i = 0; i < 60; i++) {
      const noise = i % 2 === 0 ? 0.02 : -0.02;
      const v = 0.5 + noise;
      raw.push(v);
      out.push(f.filter(v, i * 33));
    }
    const variance = (xs: number[]) => {
      const mean = xs.reduce((a, b) => a + b, 0) / xs.length;
      return xs.reduce((s, x) => s + (x - mean) ** 2, 0) / xs.length;
    };
    // Skip first sample (seed) and verify strong jitter reduction.
    expect(variance(out.slice(5))).toBeLessThan(variance(raw.slice(5)) * 0.15);
  });

  it('adapts cutoff upward during fast motion so lag stays lower than a fixed filter', () => {
    const fixed = createOneEuroScalar({ minCutoff: 1.0, beta: 0, dCutoff: 1.0 });
    const adaptive = createOneEuroScalar({ minCutoff: 1.0, beta: 0.5, dCutoff: 1.0 });
    let fixedErr = 0;
    let adaptiveErr = 0;
    for (let i = 0; i < 30; i++) {
      const t = i * 33;
      const target = i < 5 ? 0 : (i - 4) * 5;
      const a = fixed.filter(target, t);
      const b = adaptive.filter(target, t);
      if (i >= 10) {
        fixedErr += Math.abs(target - a);
        adaptiveErr += Math.abs(target - b);
      }
    }
    expect(adaptiveErr).toBeLessThan(fixedErr * 0.6);
  });

  it('resets state automatically on tracking gaps > 350ms or non-positive dt', () => {
    const f = createOneEuroScalar({ minCutoff: 0.5, beta: 0, dCutoff: 1.0, maxGapMs: 350 });
    expect(f.filter(0.2, 0)).toBe(0.2);
    expect(f.filter(0.2, 33)).toBeCloseTo(0.2, 5);
    // Gap > 350ms: snaps cleanly to new value with no carry-over lag.
    expect(f.filter(0.8, 450)).toBe(0.8);
    // Duplicate timestamp (dt === 0) resets cleanly.
    expect(f.filter(0.4, 450)).toBe(0.4);
    // Out-of-order timestamp (dt < 0) resets cleanly.
    expect(f.filter(0.9, 420)).toBe(0.9);
  });

  it('supports manual reset()', () => {
    const f = createOneEuroScalar();
    f.filter(0.1, 0);
    f.filter(0.2, 33);
    f.reset();
    expect(f.last).toBeNull();
    expect(f.filter(0.9, 66)).toBe(0.9);
  });
});

describe('createLandmarkSmoother', () => {
  it('preserves visibility untouched and prevents occluded spikes from corrupting derivatives', () => {
    const smoother = createLandmarkSmoother();
    const s0 = smoother.smooth([lm(0.5, 0.5, 0.92)], 0);
    expect(s0[0]).toEqual({ x: 0.5, y: 0.5, visibility: 0.92 });

    // Frame 1: low visibility (< 0.45) with wild outlier coordinates.
    const s1 = smoother.smooth([lm(0.99, 0.01, 0.2)], 33);
    expect(s1[0]?.visibility).toBe(0.2);

    // Frame 2: visibility recovers cleanly near 0.5 — must NOT be pulled toward 0.99.
    const s2 = smoother.smooth([lm(0.5, 0.5, 0.88)], 66);
    expect(s2[0]?.visibility).toBe(0.88);
    expect(s2[0]?.x).toBeCloseTo(0.5, 4);
    expect(s2[0]?.y).toBeCloseTo(0.5, 4);
  });

  it('re-seeds smoothly when returning from a short occlusion at a shifted position', () => {
    const smoother = createLandmarkSmoother();
    smoother.smooth([lm(0.5, 0.5, 0.9)], 0);
    smoother.smooth([lm(0.95, 0.95, 0.1)], 33); // occluded outlier
    const returned = smoother.smooth([lm(0.56, 0.5, 0.9)], 66);
    // Smooth re-entry lies strictly between last valid 0.50 and returning 0.56.
    expect(returned[0]?.x).toBeGreaterThan(0.5);
    expect(returned[0]?.x).toBeLessThan(0.56);

    // After a long gap (> 350ms), snaps straight to the new position.
    smoother.smooth([lm(0.1, 0.1, 0.1)], 100);
    const afterGap = smoother.smooth([lm(0.75, 0.3, 0.95)], 600);
    expect(afterGap[0]?.x).toBe(0.75);
    expect(afterGap[0]?.y).toBe(0.3);
  });
});

describe('createWorldSmoother', () => {
  it('damps noisy Z depth more strongly than X/Y using default biomechanics params', () => {
    expect(DEFAULT_WORLD_PARAMS.minCutoffZ).toBeLessThan(DEFAULT_WORLD_PARAMS.minCutoffXY);
    const smoother = createWorldSmoother();
    // Seed cleanly at the mean (0), then feed symmetric jitter so we measure AC damping.
    smoother.smooth([p3(0, 0, 0)], 0);
    const xOut: number[] = [];
    const zOut: number[] = [];
    for (let i = 1; i <= 60; i++) {
      const jitter = i % 2 === 0 ? 0.05 : -0.05;
      const res = smoother.smooth([p3(jitter, 0, jitter)], i * 33);
      xOut.push(res[0]?.x ?? 0);
      zOut.push(res[0]?.z ?? 0);
    }
    const rms = (xs: number[]) => Math.sqrt(xs.reduce((s, v) => s + v * v, 0) / (xs.length || 1));
    expect(rms(zOut.slice(15))).toBeLessThan(rms(xOut.slice(15)) * 0.75);
  });

  it('respects optional paired 2D image visibility to avoid occluded depth spikes', () => {
    const smoother = createWorldSmoother();
    smoother.smooth([p3(0.1, 0.2, -0.3)], 0, [lm(0.5, 0.5, 0.9)]);
    smoother.smooth([p3(5.0, 5.0, -5.0)], 33, [lm(0.5, 0.5, 0.1)]);
    const recovered = smoother.smooth([p3(0.1, 0.2, -0.3)], 66, [lm(0.5, 0.5, 0.9)]);
    expect(recovered[0]?.x).toBeCloseTo(0.1, 4);
    expect(recovered[0]?.z).toBeCloseTo(-0.3, 4);
  });
});

describe('smoothAngle and createAngleSmoother', () => {
  it('smooths frame-rate independently and resets across gaps', () => {
    // Null previous seeds directly.
    expect(smoothAngle(null, 90, 33)).toBe(90);
    // Two half-steps equal one full step under exact exponential decay.
    const oneStep = smoothAngle(90, 120, 40, 80);
    const half1 = smoothAngle(90, 120, 20, 80);
    const twoSteps = smoothAngle(half1, 120, 20, 80);
    expect(twoSteps).toBeCloseTo(oneStep, 6);
    // Gap > 350ms or dt <= 0 snaps to next angle.
    expect(smoothAngle(90, 150, 400)).toBe(150);
    expect(smoothAngle(90, 150, 0)).toBe(150);
  });

  it('provides a stateful One-Euro angle smoother for live protractors', () => {
    const s = createAngleSmoother();
    expect(s.filter(170, 0)).toBe(170);
    const next = s.filter(160, 33);
    expect(next).toBeLessThan(170);
    expect(next).toBeGreaterThan(160);
  });
});
