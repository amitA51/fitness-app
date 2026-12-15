import { describe, expect, it, vi } from 'vitest';
import type { Landmark } from '../geometry';
import {
  LIGHTING_INTERVAL_MS,
  LIGHTING_SAMPLE_SIZE,
  classifyLuminance,
  computeImageDataLuma,
  computePoseConfidence,
  createLightingSampler,
  signalBarsFor,
} from '../lighting';
import { STAND, frontPose, sidePose } from './syntheticPose';

function solidRgba(r: number, g: number, b: number, pixels = LIGHTING_SAMPLE_SIZE ** 2) {
  const data = new Uint8ClampedArray(pixels * 4);
  for (let i = 0; i < pixels * 4; i += 4) {
    data[i] = r;
    data[i + 1] = g;
    data[i + 2] = b;
    data[i + 3] = 255;
  }
  return data;
}

describe('formCheck/lighting — luminance classification & sampler', () => {
  it('classifies dark, dim, good, and overexposed luminance bands with Hebrew hints', () => {
    const dark = classifyLuminance(28);
    expect(dark).toEqual({
      luma: 28,
      quality: 'dark',
      hintHe: 'תאורה חלשה — הפנו מקור אור',
    });

    const dim = classifyLuminance(60);
    expect(dim.quality).toBe('dim');
    expect(dim.hintHe).toContain('תאורה');

    const good = classifyLuminance(138);
    expect(good).toEqual({ luma: 138, quality: 'good', hintHe: null });

    const bright = classifyLuminance(245);
    expect(bright.quality).toBe('overexposed');
    expect(bright.hintHe).toBeTruthy();
  });

  it('computes perceptual BT.601 luminance accurately from RGBA pixel buffers', () => {
    expect(computeImageDataLuma(new Uint8ClampedArray(0))).toBe(0);
    expect(computeImageDataLuma(solidRgba(0, 0, 0, 4))).toBe(0);
    expect(computeImageDataLuma(solidRgba(255, 255, 255, 4))).toBeCloseTo(255, 2);
    // Pure green contributes 0.587 * 200 = 117.4
    expect(computeImageDataLuma(solidRgba(0, 200, 0, 4))).toBeCloseTo(117.4, 2);
  });

  it('throttles canvas sampling to ~2 Hz, reuses one tiny 24x24 buffer, and resets cleanly', () => {
    let currentPixels = solidRgba(20, 20, 20);
    const drawImage = vi.fn();
    const getImageData = vi.fn(() => ({ data: currentPixels }));
    const createContext = vi.fn(() => ({ drawImage, getImageData }));

    const sampler = createLightingSampler({ createContext });
    const fakeVideo = {
      readyState: 4,
      videoWidth: 960,
      videoHeight: 540,
    } as unknown as HTMLVideoElement;

    const r1 = sampler.sample(fakeVideo, 1000);
    expect(r1?.quality).toBe('dark');
    expect(r1?.hintHe).toBe('תאורה חלשה — הפנו מקור אור');
    expect(createContext).toHaveBeenCalledTimes(1);
    expect(createContext).toHaveBeenCalledWith(LIGHTING_SAMPLE_SIZE);
    expect(drawImage).toHaveBeenCalledTimes(1);

    // Within 500 ms interval: returns cached reading without drawing again.
    currentPixels = solidRgba(160, 160, 160);
    const r2 = sampler.sample(fakeVideo, 1000 + LIGHTING_INTERVAL_MS - 50);
    expect(r2).toEqual(r1);
    expect(drawImage).toHaveBeenCalledTimes(1);

    // After interval elapses: samples again and smoothly moves toward bright scene.
    sampler.sample(fakeVideo, 1000 + LIGHTING_INTERVAL_MS);
    sampler.sample(fakeVideo, 1000 + LIGHTING_INTERVAL_MS * 2);
    const r4 = sampler.sample(fakeVideo, 1000 + LIGHTING_INTERVAL_MS * 3);
    expect(drawImage).toHaveBeenCalledTimes(4);
    expect(r4?.quality).toBe('good');
    expect(r4?.hintHe).toBeNull();

    // Reset clears cache and immediately samples fresh at the next timestamp.
    sampler.reset();
    currentPixels = solidRgba(250, 250, 250);
    const r5 = sampler.sample(fakeVideo, 1000 + LIGHTING_INTERVAL_MS * 3 + 10);
    expect(r5?.quality).toBe('overexposed');
  });

  it('handles unready video frames and missing 2D context safely', () => {
    const sampler = createLightingSampler({ createContext: () => null });
    const fakeVideo = { readyState: 4, videoWidth: 640, videoHeight: 480 } as HTMLVideoElement;
    expect(sampler.sample(fakeVideo, 0)).toBeNull();

    const drawImage = vi.fn();
    const sampler2 = createLightingSampler({
      createContext: () => ({
        drawImage,
        getImageData: () => ({ data: solidRgba(120, 120, 120) }),
      }),
    });
    const unready = { readyState: 1, videoWidth: 0, videoHeight: 0 } as HTMLVideoElement;
    expect(sampler2.sample(unready, 0)).toBeNull();
    expect(drawImage).not.toHaveBeenCalled();
  });
});

describe('formCheck/lighting — pose tracking confidence & 3-bar signal', () => {
  it('maps normalized confidence into 0..3 bars', () => {
    expect(signalBarsFor(0)).toBe(0);
    expect(signalBarsFor(0.34)).toBe(0);
    expect(signalBarsFor(0.35)).toBe(1);
    expect(signalBarsFor(0.6)).toBe(2);
    expect(signalBarsFor(0.8)).toBe(3);
    expect(signalBarsFor(0.99)).toBe(3);
  });

  it('scores side-view poses by the better-seen body side without penalizing occluded far side', () => {
    const LEFT = new Set([11, 23, 25, 27]);
    const oneSideClear: Landmark[] = sidePose(STAND).map((p, i) =>
      LEFT.has(i) ? { ...p, visibility: 0.95 } : { ...p, visibility: 0.15 }
    );
    const reading = computePoseConfidence(oneSideClear, 'squat');
    expect(reading.confidence).toBeGreaterThanOrEqual(0.9);
    expect(reading.bars).toBe(3);
  });

  it('requires both sides cleanly in view for front-view and upper-body exercises', () => {
    const cleanFront = frontPose({ drop: 0, kneeW: 0.25, ankW: 0.25 });
    expect(computePoseConfidence(cleanFront, 'raise').bars).toBe(3);

    // Hide right arm & shoulder in a front-view raise -> confidence drops.
    const occluded = cleanFront.map((p, i) =>
      i === 12 || i === 14 || i === 16 ? { ...p, visibility: 0.1 } : p
    );
    const reading = computePoseConfidence(occluded, 'raise');
    expect(reading.confidence).toBeLessThan(0.7);
    expect(reading.bars).toBeLessThan(3);

    // Out-of-frame landmarks count as 0 confidence.
    const offFrame = cleanFront.map((p) => ({ ...p, x: 1.02 }));
    expect(computePoseConfidence(offFrame, 'squat')).toEqual({ confidence: 0, bars: 0 });
    expect(computePoseConfidence(null, 'squat')).toEqual({ confidence: 0, bars: 0 });
  });
});
