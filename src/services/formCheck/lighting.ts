// ============================================================================
// formCheck/lighting — zero-cost frame luminance & pose signal quality meter.
// ----------------------------------------------------------------------------
// Samples the live video feed at ~2 Hz onto a tiny reusable 24×24 offscreen
// canvas (576 pixels = <0.1 ms) to detect under-exposed or harshly backlit
// gym lighting without touching GPU frame budgets, and computes a real-time
// 3-bar pose tracking confidence readout from the active exercise's key
// landmark visibilities.
// ============================================================================

import { type Landmark, P } from './geometry';
import { KIND_SETUP } from './moves';
import type { MoveKind } from './rules';

export type LightingQuality = 'good' | 'dim' | 'dark' | 'overexposed';

export interface LightingReading {
  /** Mean perceptual luminance (ITU-R BT.601 luma) on 0..255. */
  readonly luma: number;
  readonly quality: LightingQuality;
  /** Concise actionable Hebrew hint when lighting hurts tracking, else null. */
  readonly hintHe: string | null;
}

export type SignalBars = 0 | 1 | 2 | 3;

export interface PoseConfidenceReading {
  /** Mean visibility confidence (0..1) across the exercise's required landmarks. */
  readonly confidence: number;
  /** Quantized 0..3 bars for crisp HUD signal display. */
  readonly bars: SignalBars;
}

/** Tiny reusable sample buffer size (24×24 = 576 pixels). */
export const LIGHTING_SAMPLE_SIZE = 24;
/** Default sampling cadence (~2 Hz). */
export const LIGHTING_INTERVAL_MS = 500;
/** Below this perceptual luma the scene is too dark for reliable pose landmarks. */
export const LUMA_DARK_MAX = 48;
/** Below this luma the scene is dim (tracking works, more light improves accuracy). */
export const LUMA_DIM_MAX = 75;
/** Above this luma the scene is blown out / harshly backlit. */
export const LUMA_OVEREXPOSED_MIN = 232;

const LUMA_SMOOTH_ALPHA = 0.35;
const LANDMARK_COUNT = 33;

const LEFT_FULL_BODY = [P.ls, P.lh, P.lk, P.la] as const;
const RIGHT_FULL_BODY = [P.rs, P.rh, P.rk, P.ra] as const;
const LEFT_UPPER_BODY = [P.ls, 13, 15] as const;
const RIGHT_UPPER_BODY = [P.rs, 14, 16] as const;
const LEFT_LOWER_BODY = [P.lh, P.lk, P.la] as const;
const RIGHT_LOWER_BODY = [P.rh, P.rk, P.ra] as const;
const UPPER_FRONT_POINTS = [11, 12, 13, 14, 15, 16] as const;
const PULLUP_POINTS = [0, 11, 12, 13, 14, 15, 16] as const;
const FRONT_FULL_POINTS = [11, 12, 23, 24, 25, 26, 27, 28] as const;

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

/** Classify a 0..255 perceptual luminance value into quality band + Hebrew hint. */
export function classifyLuminance(rawLuma: number): LightingReading {
  const luma = Math.round(clamp(Number.isFinite(rawLuma) ? rawLuma : 0, 0, 255));
  if (luma < LUMA_DARK_MAX) {
    return {
      luma,
      quality: 'dark',
      hintHe: 'תאורה חלשה — הפנו מקור אור',
    };
  }
  if (luma < LUMA_DIM_MAX) {
    return {
      luma,
      quality: 'dim',
      hintHe: 'תאורה מעט חלשה — הוספת אור תשפר את הדיוק',
    };
  }
  if (luma >= LUMA_OVEREXPOSED_MIN) {
    return {
      luma,
      quality: 'overexposed',
      hintHe: 'אור ישיר חזק מדי — שנו מעט זווית',
    };
  }
  return {
    luma,
    quality: 'good',
    hintHe: null,
  };
}

/** Compute mean perceptual BT.601 luminance (0..255) from an RGBA pixel buffer. */
export function computeImageDataLuma(rgba: Uint8ClampedArray | readonly number[]): number {
  const pixelCount = Math.floor(rgba.length / 4);
  if (pixelCount <= 0) return 0;
  let sum = 0;
  for (let i = 0; i < pixelCount * 4; i += 4) {
    const r = rgba[i] ?? 0;
    const g = rgba[i + 1] ?? 0;
    const b = rgba[i + 2] ?? 0;
    sum += 0.299 * r + 0.587 * g + 0.114 * b;
  }
  return sum / pixelCount;
}

export interface VideoSampleSource {
  readonly readyState?: number;
  readonly videoWidth?: number;
  readonly videoHeight?: number;
}

export interface LightingSampler {
  /** Sample the video frame if the cadence interval has elapsed; returns cached reading between ticks. */
  sample(video: CanvasImageSource & VideoSampleSource, nowMs: number): LightingReading | null;
  /** Clear cached luminance state (call on camera switch / stop). */
  reset(): void;
}

interface SamplerContext2D {
  drawImage(image: CanvasImageSource, dx: number, dy: number, dw: number, dh: number): void;
  getImageData(
    sx: number,
    sy: number,
    sw: number,
    sh: number
  ): { readonly data: Uint8ClampedArray };
}

function createTiny2DContext(size: number): SamplerContext2D | null {
  try {
    if (typeof OffscreenCanvas !== 'undefined') {
      const oc = new OffscreenCanvas(size, size);
      const ctx = oc.getContext('2d', { willReadFrequently: true });
      if (ctx) return ctx as unknown as SamplerContext2D;
    }
  } catch {
    // Fall back to a detached HTMLCanvasElement when OffscreenCanvas 2D is unavailable.
  }
  if (typeof document === 'undefined') return null;
  // jsdom logs noisy "Not implemented" stderr on HTMLCanvasElement.getContext('2d').
  if (typeof navigator !== 'undefined' && /jsdom/i.test(navigator.userAgent)) return null;
  try {
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    return ctx as unknown as SamplerContext2D | null;
  } catch {
    return null;
  }
}

export interface LightingSamplerOptions {
  readonly intervalMs?: number;
  readonly size?: number;
  /** Injectable 2D context factory for deterministic unit tests. */
  readonly createContext?: (size: number) => SamplerContext2D | null;
}

/**
 * Create a zero-allocation-per-frame luminance sampler backed by one tiny
 * 24×24 offscreen canvas sampled at ~2 Hz.
 */
export function createLightingSampler(opts: LightingSamplerOptions = {}): LightingSampler {
  const intervalMs = opts.intervalMs ?? LIGHTING_INTERVAL_MS;
  const size = opts.size ?? LIGHTING_SAMPLE_SIZE;
  const makeCtx = opts.createContext ?? createTiny2DContext;

  let ctx: SamplerContext2D | null | undefined;
  let lastSampleAt: number | null = null;
  let smoothedLuma: number | null = null;
  let lastReading: LightingReading | null = null;

  return {
    sample(video, nowMs) {
      if (lastSampleAt !== null && nowMs >= lastSampleAt && nowMs - lastSampleAt < intervalMs) {
        return lastReading;
      }
      if (
        (video.readyState !== undefined && video.readyState < 2) ||
        (video.videoWidth !== undefined && video.videoWidth <= 0) ||
        (video.videoHeight !== undefined && video.videoHeight <= 0)
      ) {
        return lastReading;
      }
      if (ctx === undefined) {
        ctx = makeCtx(size);
      }
      if (!ctx) return null;
      try {
        ctx.drawImage(video, 0, 0, size, size);
        const { data } = ctx.getImageData(0, 0, size, size);
        const raw = computeImageDataLuma(data);
        smoothedLuma =
          smoothedLuma === null
            ? raw
            : smoothedLuma * (1 - LUMA_SMOOTH_ALPHA) + raw * LUMA_SMOOTH_ALPHA;
        lastSampleAt = nowMs;
        lastReading = classifyLuminance(smoothedLuma);
        return lastReading;
      } catch {
        // Cross-origin / unready frame / test stub: stay silent and never break pose loop.
        return lastReading;
      }
    },
    reset() {
      lastSampleAt = null;
      smoothedLuma = null;
      lastReading = null;
    },
  };
}

/** Quantize normalized pose confidence (0..1) into 0–3 discrete signal bars. */
export function signalBarsFor(confidence: number): SignalBars {
  const c = Number.isFinite(confidence) ? confidence : 0;
  if (c >= 0.8) return 3;
  if (c >= 0.6) return 2;
  if (c >= 0.35) return 1;
  return 0;
}

function pointConfidence(p: Landmark | undefined): number {
  if (!p || !Number.isFinite(p.visibility)) return 0;
  // Landmarks outside frame edges are extrapolated by MediaPipe, not genuinely observed.
  if (p.x <= 0.01 || p.x >= 0.99 || p.y <= 0.01 || p.y >= 1.05) return 0;
  return clamp(p.visibility, 0, 1);
}

function meanConfidence(lm: readonly Landmark[], indices: readonly number[]): number {
  if (indices.length === 0) return 0;
  let sum = 0;
  for (const idx of indices) sum += pointConfidence(lm[idx]);
  return sum / indices.length;
}

/**
 * Compute real-time Pose Tracking Confidence (0..1) and 3-bar signal strength
 * tailored to the active exercise's partial-body filming scope (`upper`,
 * `lower`, or `full`).
 *
 * Side-view and partial-body exercises read the better-seen body side over
 * their active region so natural far-side occlusion or intentional upper/lower
 * framing never falsely penalizes signal strength; front-view exercises require
 * both sides of their active region cleanly in view.
 */
export function computePoseConfidence(
  lm: readonly Landmark[] | null,
  kind: MoveKind | null | undefined
): PoseConfidenceReading {
  if (!lm || lm.length < LANDMARK_COUNT) {
    return { confidence: 0, bars: 0 };
  }

  let confidence: number;
  if (kind === 'pullup') {
    confidence = meanConfidence(lm, PULLUP_POINTS);
  } else if (kind) {
    const setup = KIND_SETUP[kind];
    if (setup.partialBody === 'upper') {
      confidence =
        setup.view === 'front'
          ? meanConfidence(lm, UPPER_FRONT_POINTS)
          : Math.max(meanConfidence(lm, LEFT_UPPER_BODY), meanConfidence(lm, RIGHT_UPPER_BODY));
    } else if (setup.partialBody === 'lower') {
      confidence = Math.max(
        meanConfidence(lm, LEFT_LOWER_BODY),
        meanConfidence(lm, RIGHT_LOWER_BODY)
      );
    } else if (setup.view === 'front') {
      confidence = meanConfidence(lm, FRONT_FULL_POINTS);
    } else {
      confidence = Math.max(
        meanConfidence(lm, LEFT_FULL_BODY),
        meanConfidence(lm, RIGHT_FULL_BODY)
      );
    }
  } else {
    // Unknown exercise: read whichever full side faces the lens most clearly.
    confidence = Math.max(meanConfidence(lm, LEFT_FULL_BODY), meanConfidence(lm, RIGHT_FULL_BODY));
  }

  const rounded = Math.round(clamp(confidence, 0, 1) * 100) / 100;
  return {
    confidence: rounded,
    bars: signalBarsFor(rounded),
  };
}
