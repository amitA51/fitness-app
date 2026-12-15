// ============================================================================
// formCheck/oneEuroFilter — velocity-adaptive One-Euro Filter for pose streams.
// ----------------------------------------------------------------------------
// Based on Casiez, Roussel & Vogel (CHI 2012): adapts low-pass cutoff frequency
// with movement speed so resting landmarks stay rock-steady while fast reps
// track with minimal lag. Zero dependencies, safe on tracking gaps and occluded
// landmarks.
// ============================================================================

import type { Landmark } from './geometry';
import type { Point3 } from './jointCounter';

export interface OneEuroParams {
  /** Minimum cutoff frequency (Hz) at zero velocity — lower = smoother at rest. */
  readonly minCutoff: number;
  /** Speed coefficient — higher = less lag during fast motion. */
  readonly beta: number;
  /** Cutoff frequency (Hz) for the velocity derivative estimate. */
  readonly dCutoff: number;
  /** Reset filter state after a frame gap larger than this (ms). */
  readonly maxGapMs?: number;
}

export interface OneEuroScalar {
  filter(value: number, timestampMs: number): number;
  /** Re-enter smoothly after occlusion without polluting the velocity derivative. */
  reseedSmooth(value: number, timestampMs: number): number;
  reset(): void;
  readonly last: number | null;
}

export interface LandmarkSmootherOptions {
  readonly minCutoff?: number;
  readonly beta?: number;
  readonly dCutoff?: number;
  readonly maxGapMs?: number;
  /** Landmarks below this visibility do not update filter derivatives. */
  readonly minVisibility?: number;
}

export interface LandmarkSmoother {
  smooth(landmarks: readonly Landmark[], timestampMs: number): Landmark[];
  reset(): void;
}

export interface WorldSmootherOptions {
  readonly minCutoffXY?: number;
  readonly minCutoffZ?: number;
  readonly beta?: number;
  readonly dCutoff?: number;
  readonly maxGapMs?: number;
  readonly minVisibility?: number;
}

export interface WorldSmoother {
  smooth(
    world: readonly Point3[],
    timestampMs: number,
    image?: readonly Landmark[] | null
  ): Point3[];
  reset(): void;
}

/** Biomechanics-tuned defaults for ~30 fps 2D image landmarks. */
export const DEFAULT_LANDMARK_PARAMS = {
  minCutoff: 1.0,
  beta: 0.015,
  dCutoff: 1.0,
  maxGapMs: 350,
  minVisibility: 0.45,
} as const;

/** Biomechanics-tuned defaults for ~30 fps 3D world landmarks (stronger Z damping). */
export const DEFAULT_WORLD_PARAMS = {
  minCutoffXY: 1.0,
  minCutoffZ: 0.6,
  beta: 0.02,
  dCutoff: 1.0,
  maxGapMs: 350,
  minVisibility: 0.45,
} as const;

const TWO_PI = 2 * Math.PI;
const DEFAULT_MAX_GAP_MS = 350;
const DEFAULT_ANGLE_TAU_MS = 90;

/** Low-pass smoothing factor alpha in [0, 1) from dt (seconds) and cutoff (Hz). */
function smoothingFactor(dtSec: number, cutoffHz: number): number {
  if (cutoffHz <= 0 || dtSec <= 0) return 0;
  const r = TWO_PI * cutoffHz * dtSec;
  return r / (r + 1);
}

function lowPass(value: number, prev: number, alpha: number): number {
  return alpha * value + (1 - alpha) * prev;
}

/**
 * Create a scalar velocity-adaptive One-Euro Filter.
 * Automatically resets on non-positive `dt` or gaps exceeding `maxGapMs` (350 ms).
 */
export function createOneEuroScalar(params?: Partial<OneEuroParams>): OneEuroScalar {
  const minCutoff = params?.minCutoff ?? DEFAULT_LANDMARK_PARAMS.minCutoff;
  const beta = params?.beta ?? DEFAULT_LANDMARK_PARAMS.beta;
  const dCutoff = params?.dCutoff ?? DEFAULT_LANDMARK_PARAMS.dCutoff;
  const maxGapMs = params?.maxGapMs ?? DEFAULT_MAX_GAP_MS;

  let xHat: number | null = null;
  let dxHat = 0;
  let lastT: number | null = null;

  const seed = (value: number, timestampMs: number): number => {
    xHat = value;
    dxHat = 0;
    lastT = timestampMs;
    return value;
  };

  return {
    filter(value: number, timestampMs: number): number {
      if (!Number.isFinite(value)) return xHat ?? value;
      if (xHat === null || lastT === null || !Number.isFinite(timestampMs)) {
        return seed(value, timestampMs);
      }
      const dtMs = timestampMs - lastT;
      if (!Number.isFinite(dtMs) || dtMs <= 0 || dtMs > maxGapMs) {
        return seed(value, timestampMs);
      }
      const dtSec = dtMs / 1000;
      const dx = (value - xHat) / dtSec;
      dxHat = lowPass(dx, dxHat, smoothingFactor(dtSec, dCutoff));
      const cutoff = minCutoff + beta * Math.abs(dxHat);
      xHat = lowPass(value, xHat, smoothingFactor(dtSec, cutoff));
      lastT = timestampMs;
      return xHat;
    },

    reseedSmooth(value: number, timestampMs: number): number {
      if (!Number.isFinite(value)) return xHat ?? value;
      if (xHat === null || lastT === null || !Number.isFinite(timestampMs)) {
        return seed(value, timestampMs);
      }
      const dtMs = timestampMs - lastT;
      if (!Number.isFinite(dtMs) || dtMs <= 0 || dtMs > maxGapMs) {
        return seed(value, timestampMs);
      }
      // Returning from short occlusion: zero out velocity derivative and blend
      // cleanly with the base low-pass cutoff so there is no velocity spike.
      const dtSec = dtMs / 1000;
      dxHat = 0;
      xHat = lowPass(value, xHat, smoothingFactor(dtSec, minCutoff));
      lastT = timestampMs;
      return xHat;
    },

    reset(): void {
      xHat = null;
      dxHat = 0;
      lastT = null;
    },

    get last(): number | null {
      return xHat;
    },
  };
}

interface LandmarkChannel {
  readonly x: OneEuroScalar;
  readonly y: OneEuroScalar;
  occluded: boolean;
}

/**
 * Visibility-aware 2D MediaPipe landmark smoother.
 * - Preserves `visibility` untouched.
 * - Skips filter updates when `visibility < minVisibility` (0.45) so occluded
 *   jitter never poisons velocity derivatives.
 * - Re-seeds smoothly when visibility recovers.
 */
export function createLandmarkSmoother(options?: LandmarkSmootherOptions): LandmarkSmoother {
  const params: OneEuroParams = {
    minCutoff: options?.minCutoff ?? DEFAULT_LANDMARK_PARAMS.minCutoff,
    beta: options?.beta ?? DEFAULT_LANDMARK_PARAMS.beta,
    dCutoff: options?.dCutoff ?? DEFAULT_LANDMARK_PARAMS.dCutoff,
    maxGapMs: options?.maxGapMs ?? DEFAULT_LANDMARK_PARAMS.maxGapMs,
  };
  const minVisibility = options?.minVisibility ?? DEFAULT_LANDMARK_PARAMS.minVisibility;
  const channels: LandmarkChannel[] = [];

  const channelAt = (i: number): LandmarkChannel => {
    let ch = channels[i];
    if (!ch) {
      ch = {
        x: createOneEuroScalar(params),
        y: createOneEuroScalar(params),
        occluded: false,
      };
      channels[i] = ch;
    }
    return ch;
  };

  return {
    smooth(landmarks: readonly Landmark[], timestampMs: number): Landmark[] {
      const out = new Array<Landmark>(landmarks.length);
      for (let i = 0; i < landmarks.length; i++) {
        const lm = landmarks[i];
        if (!lm) continue;
        const ch = channelAt(i);
        if (lm.visibility < minVisibility) {
          ch.occluded = true;
          out[i] = { x: lm.x, y: lm.y, visibility: lm.visibility };
          continue;
        }
        if (ch.occluded) {
          ch.occluded = false;
          out[i] = {
            x: ch.x.reseedSmooth(lm.x, timestampMs),
            y: ch.y.reseedSmooth(lm.y, timestampMs),
            visibility: lm.visibility,
          };
          continue;
        }
        out[i] = {
          x: ch.x.filter(lm.x, timestampMs),
          y: ch.y.filter(lm.y, timestampMs),
          visibility: lm.visibility,
        };
      }
      return out;
    },

    reset(): void {
      for (const ch of channels) {
        ch.x.reset();
        ch.y.reset();
        ch.occluded = false;
      }
    },
  };
}

interface WorldChannel {
  readonly x: OneEuroScalar;
  readonly y: OneEuroScalar;
  readonly z: OneEuroScalar;
  occluded: boolean;
}

/**
 * 3D world-landmark smoother with independent Z-axis damping (monocular depth
 * is noisier than X/Y). Optionally accepts paired 2D image landmarks so occluded
 * joints pause velocity updates just like the 2D smoother.
 */
export function createWorldSmoother(options?: WorldSmootherOptions): WorldSmoother {
  const maxGapMs = options?.maxGapMs ?? DEFAULT_WORLD_PARAMS.maxGapMs;
  const xyParams: OneEuroParams = {
    minCutoff: options?.minCutoffXY ?? DEFAULT_WORLD_PARAMS.minCutoffXY,
    beta: options?.beta ?? DEFAULT_WORLD_PARAMS.beta,
    dCutoff: options?.dCutoff ?? DEFAULT_WORLD_PARAMS.dCutoff,
    maxGapMs,
  };
  const zParams: OneEuroParams = {
    minCutoff: options?.minCutoffZ ?? DEFAULT_WORLD_PARAMS.minCutoffZ,
    beta: options?.beta ?? DEFAULT_WORLD_PARAMS.beta,
    dCutoff: options?.dCutoff ?? DEFAULT_WORLD_PARAMS.dCutoff,
    maxGapMs,
  };
  const minVisibility = options?.minVisibility ?? DEFAULT_WORLD_PARAMS.minVisibility;
  const channels: WorldChannel[] = [];

  const channelAt = (i: number): WorldChannel => {
    let ch = channels[i];
    if (!ch) {
      ch = {
        x: createOneEuroScalar(xyParams),
        y: createOneEuroScalar(xyParams),
        z: createOneEuroScalar(zParams),
        occluded: false,
      };
      channels[i] = ch;
    }
    return ch;
  };

  return {
    smooth(
      world: readonly Point3[],
      timestampMs: number,
      image?: readonly Landmark[] | null
    ): Point3[] {
      const out = new Array<Point3>(world.length);
      for (let i = 0; i < world.length; i++) {
        const pt = world[i];
        if (!pt) continue;
        const ch = channelAt(i);
        const vis = image?.[i]?.visibility;
        if (vis !== undefined && vis < minVisibility) {
          ch.occluded = true;
          out[i] = { x: pt.x, y: pt.y, z: pt.z };
          continue;
        }
        if (ch.occluded) {
          ch.occluded = false;
          out[i] = {
            x: ch.x.reseedSmooth(pt.x, timestampMs),
            y: ch.y.reseedSmooth(pt.y, timestampMs),
            z: ch.z.reseedSmooth(pt.z, timestampMs),
          };
          continue;
        }
        out[i] = {
          x: ch.x.filter(pt.x, timestampMs),
          y: ch.y.filter(pt.y, timestampMs),
          z: ch.z.filter(pt.z, timestampMs),
        };
      }
      return out;
    },

    reset(): void {
      for (const ch of channels) {
        ch.x.reset();
        ch.y.reset();
        ch.z.reset();
        ch.occluded = false;
      }
    },
  };
}

/**
 * Frame-rate-independent exponential smoothing for live HUD joint angles (deg).
 * Resets cleanly when `prevDeg` is null or after a tracking gap (`dtMs <= 0` or `> maxGapMs`).
 */
export function smoothAngle(
  prevDeg: number | null,
  nextDeg: number,
  dtMs: number,
  tauMs = DEFAULT_ANGLE_TAU_MS,
  maxGapMs = DEFAULT_MAX_GAP_MS
): number {
  if (!Number.isFinite(nextDeg)) return prevDeg ?? 0;
  if (
    prevDeg === null ||
    !Number.isFinite(prevDeg) ||
    !Number.isFinite(dtMs) ||
    dtMs <= 0 ||
    dtMs > maxGapMs ||
    tauMs <= 0
  ) {
    return nextDeg;
  }
  const alpha = 1 - Math.exp(-dtMs / tauMs);
  return prevDeg + alpha * (nextDeg - prevDeg);
}

/** Stateful One-Euro smoother tuned for live joint-angle protractor readouts. */
export function createAngleSmoother(params?: Partial<OneEuroParams>): OneEuroScalar {
  return createOneEuroScalar({
    minCutoff: params?.minCutoff ?? 1.4,
    beta: params?.beta ?? 0.01,
    dCutoff: params?.dCutoff ?? 1.0,
    maxGapMs: params?.maxGapMs ?? DEFAULT_MAX_GAP_MS,
  });
}
