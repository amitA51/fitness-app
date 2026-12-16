import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { FormEvent } from '../../../services/formCheck/analyser';
import type { Landmark } from '../../../services/formCheck/geometry';
import {
  clearPersonalCalibration,
  readPersonalCalibration,
  recordSetCalibration,
} from '../../../services/formCheck/personalCalibration';
import type { LiveTelemetry } from '../../../services/formCheck/session';

const mocks = vi.hoisted(() => ({
  createAnalyserOpts: [] as unknown[],
  movementPhase: null as 'idle' | 'eccentric' | 'concentric' | null,
  lastSetCalibration: null as {
    restAngle: number;
    bottomAngle: number;
    avgEccentricMs: number;
    avgConcentricMs: number;
    cleanReps: number;
  } | null,
  nextStepEvents: [] as FormEvent[],
  nextEndEvents: [] as FormEvent[],
}));

vi.mock('../../../utils/audio', () => ({ playBeep: vi.fn(), unlockAudio: vi.fn() }));

vi.mock('../../../services/formCheck/poseModel', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../services/formCheck/poseModel')>()),
  loadPoseModel: async () => ({
    onCpu: false,
    world: null,
    detect: (): Landmark[] =>
      Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility: 0.9 })),
  }),
}));

vi.mock('../../../services/formCheck/analyser', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../services/formCheck/analyser')>()),
  createAnalyser: (opts: unknown) => {
    mocks.createAnalyserOpts.push(opts);
    return {
      kind: (opts as { kind: string }).kind,
      step: () => {
        const out = mocks.nextStepEvents;
        mocks.nextStepEvents = [];
        return out;
      },
      endSet: () => {
        const out = mocks.nextEndEvents;
        mocks.nextEndEvents = [];
        return out;
      },
      reset: vi.fn(),
      get reps() {
        return 0;
      },
      get seconds() {
        return 0;
      },
      get metric() {
        return null;
      },
      get depth() {
        return null;
      },
      get activeFaults() {
        return [];
      },
      get view() {
        return 'side' as const;
      },
      get framingReady() {
        return true;
      },
      get peakDepth() {
        return null;
      },
      get primaryAngleDeg() {
        return 90;
      },
      get symmetryPct() {
        return null;
      },
      get coverageMode() {
        return 'full' as const;
      },
      get oblique3d() {
        return false;
      },
      get movementPhase() {
        return mocks.movementPhase;
      },
      get lastSetCalibration() {
        return mocks.lastSetCalibration;
      },
    };
  },
}));

import { startLiveCoach } from '../../../services/formCheck/session';

function makeStream() {
  const track = { readyState: 'live', onended: null as (() => void) | null, stop: vi.fn() };
  return { getTracks: () => [track], getVideoTracks: () => [track] };
}

beforeEach(() => {
  localStorage.clear();
  mocks.createAnalyserOpts = [];
  mocks.movementPhase = null;
  mocks.lastSetCalibration = null;
  mocks.nextStepEvents = [];
  mocks.nextEndEvents = [];
});

afterEach(() => {
  clearPersonalCalibration();
  vi.restoreAllMocks();
});

describe('session V6 personal calibration & movementPhase telemetry wiring', () => {
  it('passes stored calibration into createAnalyser, forwards movementPhase in telemetry, and persists clean set calibration', async () => {
    recordSetCalibration('bench', {
      restAngle: 168,
      bottomAngle: 48,
      avgEccentricMs: 1400,
      avgConcentricMs: 900,
      cleanReps: 5,
    });

    const frameCb: { current: ((now: number, meta: { mediaTime: number }) => void) | null } = {
      current: null,
    };
    const video = {
      readyState: 4,
      videoWidth: 640,
      videoHeight: 480,
      currentTime: 0,
      paused: false,
      srcObject: null as unknown,
      play: vi.fn(async () => undefined),
      pause: vi.fn(),
      requestVideoFrameCallback: (cb: (now: number, meta: { mediaTime: number }) => void) => {
        frameCb.current = cb;
        return 1;
      },
      cancelVideoFrameCallback: vi.fn(),
    };
    const canvas = { width: 0, height: 0, getContext: () => null } as unknown as HTMLCanvasElement;
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: { getUserMedia: vi.fn(async () => makeStream()) },
    });

    const telemetries: LiveTelemetry[] = [];
    const coach = await startLiveCoach({
      video: video as unknown as HTMLVideoElement,
      canvas,
      kind: 'bench',
      color: '#10b981',
      voiceMode: 'mute',
      callbacks: { onTelemetry: (t) => telemetries.push(t) },
    });

    // Frame 1: analyser created with stored personal calibration, movementPhase = 'eccentric'.
    mocks.movementPhase = 'eccentric';
    frameCb.current?.(1000, { mediaTime: 0.1 });

    expect(mocks.createAnalyserOpts).toHaveLength(1);
    expect(mocks.createAnalyserOpts[0]).toMatchObject({
      kind: 'bench',
      calibration: expect.objectContaining({
        kind: 'bench',
        restAngle: 168,
        bottomAngle: 48,
        samples: 1,
      }),
    });
    expect(telemetries[telemetries.length - 1]?.movementPhase).toBe('eccentric');

    // Frame 2: movementPhase transitions to 'concentric' and emits immediately.
    mocks.movementPhase = 'concentric';
    frameCb.current?.(1033, { mediaTime: 0.133 });
    expect(telemetries[telemetries.length - 1]?.movementPhase).toBe('concentric');

    // Finish set with a clean rep set -> records calibration (samples increments 1 -> 2).
    mocks.lastSetCalibration = {
      restAngle: 170,
      bottomAngle: 44,
      avgEccentricMs: 1200,
      avgConcentricMs: 1000,
      cleanReps: 6,
    };
    mocks.nextEndEvents = [
      {
        type: 'set',
        mode: 'reps',
        reps: 6,
        faults: [[], [], [], [], [], []],
        text: '6 חזרות, כולן טובות',
      },
    ];
    coach.finishSet();

    const updated = readPersonalCalibration('bench');
    expect(updated?.samples).toBe(2);
    expect(updated?.restAngle).toBeGreaterThan(168);

    coach.stop();
  });
});
