import { describe, expect, it, vi } from 'vitest';
import {
  BAR_PATH_MAX_REP_POINTS,
  type BarPathPoint,
  barPathAnchorMode,
  computeBarPathMetrics,
  createBarPathTracer,
  downsampleBarPath,
  drawLiveBarPath,
  extractBarPathAnchor,
  sanitizeSetBarPathSummary,
  summarizeSetBarPath,
} from '../barPath';
import type { Landmark } from '../geometry';

function makeLandmarks(overrides: Record<number, Partial<Landmark>> = {}): Landmark[] {
  const base: Landmark[] = Array.from({ length: 33 }, () => ({
    x: 0.5,
    y: 0.5,
    visibility: 0.9,
  }));
  // Standard upright posture defaults
  base[11] = { x: 0.44, y: 0.3, visibility: 0.95 }; // ls
  base[12] = { x: 0.56, y: 0.3, visibility: 0.95 }; // rs
  base[15] = { x: 0.4, y: 0.42, visibility: 0.95 }; // lw
  base[16] = { x: 0.6, y: 0.42, visibility: 0.95 }; // rw
  base[23] = { x: 0.46, y: 0.55, visibility: 0.95 }; // lh
  base[24] = { x: 0.54, y: 0.55, visibility: 0.95 }; // rh
  for (const [k, v] of Object.entries(overrides)) {
    const idx = Number(k);
    const prev = base[idx] ?? { x: 0.5, y: 0.5, visibility: 0.9 };
    base[idx] = { ...prev, ...v };
  }
  return base;
}

describe('formCheck/barPath — anchor selection & zero-GC extraction', () => {
  it('selects wrist midpoint for presses/curls/rows/bench/cables and torso midpoint for squats/deadlifts/hinges', () => {
    for (const kind of [
      'press',
      'bench',
      'curl',
      'bentrow',
      'row',
      'pulldown',
      'cablerow',
      'pushdown',
      'facepull',
      'chestfly',
    ] as const) {
      expect(barPathAnchorMode(kind)).toBe('wrist');
    }
    for (const kind of ['squat', 'jumpsquat', 'deadlift', 'rdl', 'goodmorning', 'slrdl'] as const) {
      expect(barPathAnchorMode(kind)).toBe('torso');
    }
  });

  it('extracts wrist midpoint and falls back to single visible wrist on side view', () => {
    const out = { x: 0, y: 0 };
    const both = makeLandmarks({
      15: { x: 0.3, y: 0.4, visibility: 0.9 },
      16: { x: 0.5, y: 0.44, visibility: 0.9 },
    });
    expect(extractBarPathAnchor(both, 'bench', out)).toBe(true);
    expect(out.x).toBeCloseTo(0.4, 5);
    expect(out.y).toBeCloseTo(0.42, 5);

    const onlyLeft = makeLandmarks({
      15: { x: 0.36, y: 0.48, visibility: 0.9 },
      16: { x: 0.6, y: 0.48, visibility: 0.1 },
    });
    expect(extractBarPathAnchor(onlyLeft, 'press', out)).toBe(true);
    expect(out.x).toBeCloseTo(0.36, 5);
    expect(out.y).toBeCloseTo(0.48, 5);
  });

  it('extracts shoulder-hip midpoint for squats/deadlifts and returns false when landmarks are hidden', () => {
    const out = { x: 0, y: 0 };
    const lm = makeLandmarks({
      11: { x: 0.4, y: 0.25, visibility: 0.9 },
      12: { x: 0.6, y: 0.25, visibility: 0.9 },
      23: { x: 0.4, y: 0.55, visibility: 0.9 },
      24: { x: 0.6, y: 0.55, visibility: 0.9 },
    });
    expect(extractBarPathAnchor(lm, 'squat', out)).toBe(true);
    expect(out.x).toBeCloseTo(0.5, 5);
    expect(out.y).toBeCloseTo(0.4, 5);

    const hidden = makeLandmarks({
      11: { visibility: 0.1 },
      12: { visibility: 0.1 },
      23: { visibility: 0.1 },
      24: { visibility: 0.1 },
    });
    expect(extractBarPathAnchor(hidden, 'deadlift', out)).toBe(false);
    expect(extractBarPathAnchor(null, 'squat', out)).toBe(false);
  });
});

describe('formCheck/barPath — downsampling & metrics', () => {
  it('downsamples dense trajectories to max 24 points while keeping start, end, and turnaround extreme', () => {
    const raw: BarPathPoint[] = [];
    for (let i = 0; i <= 60; i++) {
      const progress = i <= 30 ? i / 30 : (60 - i) / 30;
      raw.push({ x: 0.5 + Math.sin(progress * Math.PI) * 0.02, y: 0.3 + progress * 0.35 });
    }
    const down = downsampleBarPath(raw, BAR_PATH_MAX_REP_POINTS);
    expect(down.length).toBeLessThanOrEqual(BAR_PATH_MAX_REP_POINTS);
    expect(down[0]).toEqual({ x: 0.5, y: 0.3 });
    expect(down[down.length - 1]).toEqual({ x: 0.5, y: 0.3 });
    // Deepest point (y = 0.65 at i = 30) is preserved
    const deepestY = Math.max(...down.map((p) => p.y));
    expect(deepestY).toBeCloseTo(0.65, 3);
  });

  it('scores a dead-vertical path at 0% horizontal drift and 100 straightness', () => {
    const pts: BarPathPoint[] = [
      { x: 0.5, y: 0.3 },
      { x: 0.5, y: 0.45 },
      { x: 0.5, y: 0.6 },
      { x: 0.5, y: 0.45 },
      { x: 0.5, y: 0.3 },
    ];
    const metrics = computeBarPathMetrics(pts, 0.25, 1);
    expect(metrics.horizontalDriftPct).toBe(0);
    expect(metrics.straightnessScore).toBe(100);
  });

  it('measures horizontal drift as % of torso height and penalizes forward sway', () => {
    // Torso height = 0.25, horizontal drift = 0.05 -> 20% drift
    const pts: BarPathPoint[] = [
      { x: 0.5, y: 0.3 },
      { x: 0.525, y: 0.45 },
      { x: 0.55, y: 0.6 },
      { x: 0.525, y: 0.45 },
      { x: 0.5, y: 0.3 },
    ];
    const metrics = computeBarPathMetrics(pts, 0.25, 1);
    expect(metrics.horizontalDriftPct).toBeCloseTo(20, 1);
    expect(metrics.straightnessScore).toBeGreaterThan(70);
    expect(metrics.straightnessScore).toBeLessThan(85);

    // Wide aspect ratio (e.g. 16:9) scales horizontal x displacement properly
    const wide = computeBarPathMetrics(pts, 0.25, 16 / 9);
    expect(wide.horizontalDriftPct).toBeCloseTo(35.6, 1);
    expect(wide.straightnessScore).toBeLessThan(metrics.straightnessScore);
  });
});

describe('formCheck/barPath — ring buffer tracer, set summaries & canvas trail', () => {
  it('handles ring buffer wraparound, extracts per-rep summaries, and resets cleanly', () => {
    const tracer = createBarPathTracer({ capacity: 32, maxRepPoints: 16 });
    const ringRef = tracer.liveRing;

    // Push 50 frames (exceeds capacity 32 to exercise wraparound without reallocating liveRing)
    for (let i = 0; i < 50; i++) {
      const t = i * 50; // 0..2450ms
      const phase = Math.sin((i / 25) * Math.PI);
      const lm = makeLandmarks({
        11: { x: 0.45, y: 0.28 + phase * 0.18 },
        12: { x: 0.55, y: 0.28 + phase * 0.18 },
        23: { x: 0.46, y: 0.53 + phase * 0.18 },
        24: { x: 0.54, y: 0.53 + phase * 0.18 },
      });
      expect(tracer.push(lm, 'squat', t)).toBe(true);
    }

    // Same pre-allocated view object -> zero-GC contract
    expect(tracer.liveRing).toBe(ringRef);
    expect(tracer.liveRing.count).toBe(32);

    const repSummary = tracer.extractRep(1000, 2450, 1);
    expect(repSummary).not.toBeNull();
    expect(repSummary?.points.length).toBeLessThanOrEqual(16);
    expect(repSummary?.points.length).toBeGreaterThanOrEqual(2);
    expect(repSummary?.straightnessScore).toBeGreaterThanOrEqual(90);

    const setSummary = summarizeSetBarPath(
      [repSummary!, { ...repSummary!, straightnessScore: 76, horizontalDriftPct: 18 }],
      'torso'
    );
    expect(setSummary).not.toBeNull();
    expect(setSummary?.repCount).toBe(2);
    expect(setSummary?.lastRep?.straightnessScore).toBe(76);
    expect(setSummary?.avgStraightnessScore).toBeGreaterThan(80);

    // Sanitizes stored summaries cleanly and drops corrupt input
    expect(sanitizeSetBarPathSummary(setSummary)).toEqual(setSummary);
    expect(sanitizeSetBarPathSummary({ anchor: 'invalid' })).toBeUndefined();

    tracer.reset();
    expect(tracer.liveRing.count).toBe(0);
    expect(tracer.extractRep(1000, 2450)).toBeNull();
  });

  it('draws fading glowing bar-path segments and head reticle onto Canvas 2D', () => {
    const tracer = createBarPathTracer({ capacity: 32 });
    for (let i = 0; i < 6; i++) {
      const lm = makeLandmarks({
        15: { x: 0.48 + i * 0.005, y: 0.6 - i * 0.04 },
        16: { x: 0.52 + i * 0.005, y: 0.6 - i * 0.04 },
      });
      tracer.push(lm, 'press', 1000 + i * 40);
    }

    const ctx = {
      save: vi.fn(),
      restore: vi.fn(),
      beginPath: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      stroke: vi.fn(),
      arc: vi.fn(),
      fill: vi.fn(),
      lineCap: 'butt',
      lineJoin: 'miter',
      strokeStyle: '',
      fillStyle: '',
      globalAlpha: 1,
      lineWidth: 1,
    } as unknown as CanvasRenderingContext2D;

    drawLiveBarPath(ctx, 640, 480, tracer.liveRing, 1250, '#4ddcbb');
    expect(ctx.save).toHaveBeenCalledTimes(1);
    expect(ctx.restore).toHaveBeenCalledTimes(1);
    expect(ctx.lineTo).toHaveBeenCalled();
    expect(ctx.stroke).toHaveBeenCalled();
    expect(ctx.arc).toHaveBeenCalled();
  });
});
