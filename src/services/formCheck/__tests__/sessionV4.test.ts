import { describe, expect, it, vi } from 'vitest';
import type { Landmark } from '../geometry';
import {
  HANDS_FREE_COUNTDOWN_MS,
  HANDS_FREE_HOLD_MS,
  createHandsFreeGate,
  createPainter,
  drawCorrectionArrows,
  isBodyAlignedForFraming,
} from '../session';
import { createVoice } from '../voice';
import { STAND, frontPose, plankPose, sidePose } from './syntheticPose';

interface RecordedStroke {
  readonly strokeStyle: string;
  readonly lineWidth: number;
  readonly moves: Array<readonly [number, number]>;
  readonly lines: Array<readonly [number, number]>;
}

function createMockCtx() {
  const strokes: RecordedStroke[] = [];
  let currentMoves: Array<readonly [number, number]> = [];
  let currentLines: Array<readonly [number, number]> = [];

  const ctx = {
    strokeStyle: '',
    fillStyle: '',
    lineWidth: 1,
    lineCap: 'butt',
    lineJoin: 'miter',
    globalAlpha: 1,
    font: '',
    textAlign: 'start',
    textBaseline: 'alphabetic',
    save: vi.fn(),
    restore: vi.fn(),
    clearRect: vi.fn(),
    beginPath: vi.fn(() => {
      currentMoves = [];
      currentLines = [];
    }),
    closePath: vi.fn(),
    moveTo: vi.fn((x: number, y: number) => {
      currentMoves.push([x, y]);
    }),
    lineTo: vi.fn((x: number, y: number) => {
      currentLines.push([x, y]);
    }),
    stroke: vi.fn(() => {
      strokes.push({
        strokeStyle: String(ctx.strokeStyle),
        lineWidth: ctx.lineWidth,
        moves: [...currentMoves],
        lines: [...currentLines],
      });
    }),
    fill: vi.fn(),
    arc: vi.fn(),
    rect: vi.fn(),
    roundRect: vi.fn(),
    translate: vi.fn(),
    scale: vi.fn(),
    fillText: vi.fn(),
    measureText: vi.fn(() => ({ width: 24 })),
    setLineDash: vi.fn(),
  };

  return {
    ctx: ctx as unknown as CanvasRenderingContext2D,
    spy: ctx,
    strokes,
  };
}

function occludedLandmarks(): Landmark[] {
  return Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility: 0.1 }));
}

describe('drawCorrectionArrows — live directional vector overlays', () => {
  it('draws white halo + warn-colored shaft and chevron head for depth, sag, and pushElbow', () => {
    const warn = '#e26e3f';

    for (const [faultId, lm] of [
      ['depth', sidePose(STAND)],
      ['sag', plankPose(0.08)],
      ['pushElbow', sidePose(STAND)],
    ] as const) {
      const { ctx, strokes } = createMockCtx();
      const count = drawCorrectionArrows(ctx, 960, 540, lm, [faultId], warn, 0);
      expect(count, `expected 1 arrow for ${faultId}`).toBe(1);
      // 2 strokes per arrow: white halo underneath + warning color on top.
      expect(strokes).toHaveLength(2);
      expect(strokes[0]?.strokeStyle).toBe('rgba(255,255,255,0.92)');
      expect(strokes[1]?.strokeStyle).toBe(warn);
      expect(strokes[0]?.lineWidth).toBeGreaterThan(strokes[1]?.lineWidth ?? 0);
      // Shaft (moveTo + lineTo) + chevron head (moveTo + 2x lineTo).
      expect(strokes[1]?.moves).toHaveLength(2);
      expect(strokes[1]?.lines).toHaveLength(3);
    }
  });

  it('draws bilateral outward arrows on both knees for valgus', () => {
    const { ctx, strokes } = createMockCtx();
    const lm = frontPose({ drop: 0.4, kneeW: 0.2, ankW: 0.3 });
    const count = drawCorrectionArrows(ctx, 800, 600, lm, ['valgus'], '#f97316', 0);

    expect(count).toBe(2);
    expect(strokes).toHaveLength(4);
    // Left knee arrow (index 1) points left (-x), right knee arrow (index 3) points right (+x).
    const leftStart = strokes[1]?.moves[0];
    const leftTip = strokes[1]?.lines[0];
    const rightStart = strokes[3]?.moves[0];
    const rightTip = strokes[3]?.lines[0];
    expect(leftStart && leftTip && leftTip[0] < leftStart[0]).toBe(true);
    expect(rightStart && rightTip && rightTip[0] > rightStart[0]).toBe(true);
  });

  it('caps simultaneous arrows to at most the top 2 ranked active faults', () => {
    const { ctx } = createMockCtx();
    const lm = sidePose(STAND);
    // 3 single-side faults -> only top 2 drawn.
    const count = drawCorrectionArrows(ctx, 800, 600, lm, ['heel', 'lean', 'depth'], '#e26e3f', 0);
    expect(count).toBe(2);
  });

  it('uses zero pulse offset when nowMs === 0 and pulses smoothly when nowMs > 0', () => {
    const lm = sidePose(STAND);
    const staticRun = createMockCtx();
    drawCorrectionArrows(staticRun.ctx, 800, 600, lm, ['depth'], '#e26e3f', 0);
    const staticStartY = staticRun.strokes[1]?.moves[0]?.[1] ?? 0;

    const pulseRun = createMockCtx();
    // sin(0.2 * 2.5 * pi) = sin(pi/2) = +1 -> positive vertical bob along dy = +1.
    drawCorrectionArrows(pulseRun.ctx, 800, 600, lm, ['depth'], '#e26e3f', 200);
    const pulsedStartY = pulseRun.strokes[1]?.moves[0]?.[1] ?? 0;

    expect(pulsedStartY).toBeGreaterThan(staticStartY);
  });

  it('skips occluded or out-of-frame target joints cleanly without drawing', () => {
    const { ctx, strokes } = createMockCtx();
    const count = drawCorrectionArrows(ctx, 800, 600, occludedLandmarks(), ['depth', 'pushElbow']);
    expect(count).toBe(0);
    expect(strokes).toHaveLength(0);
  });
});

describe('createHandsFreeGate — steady framing + 3-2-1 countdown state machine', () => {
  it('bypasses immediately when disabled', () => {
    const onTick = vi.fn();
    const gate = createHandsFreeGate({ enabled: false, onTick });
    expect(gate.state).toEqual({ armed: true, countdownSec: null, progress: 1 });
    expect(gate.step(false, 100)).toEqual({ armed: true, countdownSec: null, progress: 1 });
    expect(onTick).not.toHaveBeenCalled();
  });

  it('requires steady framing hold before entering 3 -> 2 -> 1 -> 0 countdown and firing onTick once per step', () => {
    const ticks: Array<3 | 2 | 1 | 0> = [];
    const gate = createHandsFreeGate({
      enabled: true,
      onTick: (n) => ticks.push(n),
    });

    expect(gate.state.armed).toBe(false);
    // Hold for 800 ms, then lose framing -> steady timer resets!
    expect(gate.step(true, 1000).countdownSec).toBeNull();
    expect(gate.step(true, 1800).countdownSec).toBeNull();
    expect(gate.step(false, 1900).countdownSec).toBeNull();
    expect(ticks).toEqual([]);

    // Hold steadily for the full 1200 ms hold window starting at t = 2000.
    expect(gate.step(true, 2000).countdownSec).toBeNull();
    expect(gate.step(true, 2000 + HANDS_FREE_HOLD_MS - 1).countdownSec).toBeNull();
    expect(ticks).toEqual([]);

    const t0 = 2000 + HANDS_FREE_HOLD_MS;
    const s3 = gate.step(true, t0);
    expect(s3.armed).toBe(false);
    expect(s3.countdownSec).toBe(3);
    expect(ticks).toEqual([3]);

    // Multiple frames inside second 3 must NOT re-fire onTick(3).
    expect(gate.step(true, t0 + 300).countdownSec).toBe(3);
    expect(gate.step(true, t0 + 950).countdownSec).toBe(3);
    expect(ticks).toEqual([3]);

    // Enter second 2.
    const s2 = gate.step(true, t0 + 1000);
    expect(s2.armed).toBe(false);
    expect(s2.countdownSec).toBe(2);
    expect(s2.progress).toBeCloseTo(1 / 3, 2);
    expect(gate.step(true, t0 + 1500).countdownSec).toBe(2);
    expect(ticks).toEqual([3, 2]);

    // Enter second 1.
    const s1 = gate.step(true, t0 + 2000);
    expect(s1.armed).toBe(false);
    expect(s1.countdownSec).toBe(1);
    expect(s1.progress).toBeCloseTo(2 / 3, 2);
    expect(gate.step(true, t0 + 2900).countdownSec).toBe(1);
    expect(ticks).toEqual([3, 2, 1]);

    // Reach 3000 ms -> armed and fires 0 ("מתחילים") once.
    const armed = gate.step(true, t0 + HANDS_FREE_COUNTDOWN_MS);
    expect(armed).toEqual({ armed: true, countdownSec: null, progress: 1 });
    expect(ticks).toEqual([3, 2, 1, 0]);

    // Subsequent calls stay armed and never re-fire ticks.
    expect(gate.step(false, t0 + HANDS_FREE_COUNTDOWN_MS + 500).armed).toBe(true);
    expect(ticks).toEqual([3, 2, 1, 0]);
  });

  it('resets cleanly on reset() and supports dynamic setEnabled()', () => {
    const ticks: number[] = [];
    const gate = createHandsFreeGate({ enabled: true, onTick: (n) => ticks.push(n) });
    gate.step(true, 0);
    gate.step(true, HANDS_FREE_HOLD_MS);
    gate.step(true, HANDS_FREE_HOLD_MS + HANDS_FREE_COUNTDOWN_MS);
    expect(gate.state.armed).toBe(true);

    gate.reset();
    expect(gate.state).toEqual({ armed: false, countdownSec: null, progress: 0 });

    // Turning hands-free off arms immediately.
    gate.setEnabled(false);
    expect(gate.state).toEqual({ armed: true, countdownSec: null, progress: 1 });

    // Turning it back on disarms cleanly for the next set.
    gate.setEnabled(true);
    expect(gate.state).toEqual({ armed: false, countdownSec: null, progress: 0 });
  });
});

describe('isBodyAlignedForFraming & painter countdown overlay', () => {
  it('honors partialBody preference for upper, lower, and full-body V4 exercises', () => {
    // Upper-only frame: shoulders/elbows/wrists visible, hips/legs off-frame.
    const upperOnly = occludedLandmarks();
    for (const idx of [11, 13, 15, 12, 14, 16]) {
      upperOnly[idx] = { x: 0.5, y: 0.4, visibility: 0.9 };
    }
    expect(isBodyAlignedForFraming(upperOnly, 'pulldown')).toBe(true);
    expect(isBodyAlignedForFraming(upperOnly, 'pushdown')).toBe(true);
    expect(isBodyAlignedForFraming(upperOnly, 'chestfly')).toBe(true);
    expect(isBodyAlignedForFraming(upperOnly, 'legpress')).toBe(false);

    // Lower-only frame: hips/knees/ankles visible, upper body off-frame.
    const lowerOnly = occludedLandmarks();
    for (const idx of [23, 25, 27]) {
      lowerOnly[idx] = { x: 0.5, y: 0.6, visibility: 0.9 };
    }
    expect(isBodyAlignedForFraming(lowerOnly, 'legpress')).toBe(true);
    expect(isBodyAlignedForFraming(lowerOnly, 'wallsit')).toBe(true);
    expect(isBodyAlignedForFraming(lowerOnly, 'pulldown')).toBe(false);
    // Full-body exercises accept a visible partial lower region as aligned.
    expect(isBodyAlignedForFraming(lowerOnly, 'squat')).toBe(true);
  });

  it('draws centered hands-free countdown ring and counter-flips digit when mirrored', () => {
    const { ctx, spy } = createMockCtx();
    const canvas = {
      width: 960,
      height: 540,
      getContext: () => ctx,
    } as unknown as HTMLCanvasElement;
    const draw = createPainter(canvas, '#10b981');

    draw(sidePose(STAND), null, {
      kind: 'squat',
      mirror: true,
      handsFreeCountdownSec: 2,
      handsFreeProgress: 0.45,
    });

    expect(spy.scale).toHaveBeenCalledWith(-1, 1);
    expect(spy.fillText).toHaveBeenCalledWith('2', 0, 2);
  });
});

describe('voice.countdown — Hebrew hands-free speech', () => {
  it('speaks Hebrew countdown words with interrupt and respects mute mode', () => {
    const speak = vi.fn();
    const v = createVoice(speak, 'cue');
    v.countdown(3);
    v.countdown(2);
    v.countdown(1);
    v.countdown(0);

    expect(speak).toHaveBeenNthCalledWith(1, 'שלוש', true);
    expect(speak).toHaveBeenNthCalledWith(2, 'שתיים', true);
    expect(speak).toHaveBeenNthCalledWith(3, 'אחת', true);
    expect(speak).toHaveBeenNthCalledWith(4, 'מתחילים', true);

    // Also works in 'count' mode.
    v.mode = 'count';
    v.countdown(3);
    expect(speak).toHaveBeenCalledTimes(5);

    // Silent in 'mute' mode.
    v.mode = 'mute';
    v.countdown(2);
    v.countdown(1);
    v.countdown(0);
    expect(speak).toHaveBeenCalledTimes(5);
  });
});
