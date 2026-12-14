// The live loop slows the model to 10 fps while nothing happens (rest between
// sets) and goes back to every frame as soon as the trainee is in position.
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Landmark } from '../geometry';
import { STAND, type SidePose, sidePose, squatRep } from './syntheticPose';

const model = vi.hoisted(() => ({
  pose: null as Landmark[] | null,
  detect: vi.fn(),
}));

const beep = vi.hoisted(() => vi.fn());
vi.mock('../../../utils/audio', () => ({ playBeep: beep, unlockAudio: () => undefined }));

vi.mock('../poseModel', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../poseModel')>()),
  loadPoseModel: async () => ({
    onCpu: false,
    world: null,
    detect: (...args: unknown[]) => {
      model.detect(...args);
      return model.pose;
    },
  }),
}));

import { startLiveCoach } from '../session';

const FRAME_MS = 1000 / 30;

async function openLoop(voiceMode: 'mute' | 'cue' = 'mute') {
  let onFrame: ((now: number, meta: { mediaTime: number }) => void) | null = null;
  const video = {
    readyState: 4,
    videoWidth: 960,
    videoHeight: 540,
    currentTime: 0,
    play: async () => undefined,
    pause: () => undefined,
    requestVideoFrameCallback: (cb: typeof onFrame) => {
      onFrame = cb;
      return 1;
    },
    cancelVideoFrameCallback: () => undefined,
  } as unknown as HTMLVideoElement;
  const canvas = { width: 0, height: 0, getContext: () => null } as unknown as HTMLCanvasElement;
  Object.defineProperty(navigator, 'mediaDevices', {
    configurable: true,
    value: { getUserMedia: async () => ({ getTracks: () => [] }) },
  });
  const coach = await startLiveCoach({
    video,
    canvas,
    kind: 'squat',
    color: '#000',
    voiceMode,
  });
  let t = performance.now();
  let frame = 0;
  /** Play `ms` of 30 fps camera frames; returns how many reached the model. */
  const play = (ms: number) => {
    const before = model.detect.mock.calls.length;
    const end = t + ms;
    while (t < end) {
      t += FRAME_MS;
      frame += 1;
      vi.spyOn(performance, 'now').mockReturnValue(t);
      onFrame?.(t, { mediaTime: frame / 30 });
    }
    return model.detect.mock.calls.length - before;
  };
  return { coach, play };
}

describe('live camera loop — resting between sets', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    model.detect.mockClear();
    model.pose = null;
  });

  it('looks at every frame at first, then at 10 fps when nothing happens', async () => {
    const { coach, play } = await openLoop();
    expect(play(5000)).toBeGreaterThan(140);
    play(6000); // past the 10 s quiet spell
    const resting = play(5000);
    expect(resting).toBeGreaterThan(40);
    expect(resting).toBeLessThan(60);
    coach.stop();
  });

  it('goes back to every frame once the trainee gets into position', async () => {
    const { coach, play } = await openLoop();
    play(12000);
    model.pose = sidePose(STAND);
    play(1000); // the start position is seen at 10 fps and the set begins
    expect(play(2000)).toBeGreaterThan(55);
    coach.stop();
  });
});

describe('live camera loop — the workout moves on', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    model.detect.mockClear();
    model.pose = null;
  });

  it('stops running the model for an exercise it cannot count, and starts again on the next', async () => {
    const { coach, play } = await openLoop();
    expect(play(1000)).toBeGreaterThan(25);
    coach.switchKind(null);
    expect(play(3000)).toBe(0);
    coach.switchKind('bench');
    expect(play(1000)).toBeGreaterThan(25);
    coach.stop();
  });

  it('counts the next exercise from zero', async () => {
    const { coach, play } = await openLoop();
    const deep: SidePose = { shin: 40, thigh: 100, torso: 40 };
    for (const p of [...Array(20).fill(STAND), ...squatRep(deep), ...squatRep(deep)]) {
      model.pose = sidePose(p);
      play(FRAME_MS);
    }
    expect(coach.reps).toBe(2);
    coach.switchKind('squat');
    expect(coach.reps).toBe(0);
    // The two squats are not reported as a set of the next exercise.
    expect(coach.finishSet()).toBeNull();
    coach.stop();
  });
});

describe('live camera loop — "deep enough" beep', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    model.detect.mockClear();
    model.pose = null;
    beep.mockClear();
  });

  async function squats(voice: 'mute' | 'cue', ...bottoms: SidePose[]) {
    const { coach, play } = await openLoop(voice);
    const frames = [...Array(20).fill(STAND), ...bottoms.flatMap((b) => squatRep(b))];
    for (const p of frames) {
      model.pose = sidePose(p);
      play(FRAME_MS);
    }
    coach.stop();
  }

  it('beeps once per rep that gets deep enough — not on a shallow one', async () => {
    await squats(
      'cue',
      { shin: 40, thigh: 100, torso: 40 },
      { shin: 24, thigh: 60, torso: 30 },
      { shin: 40, thigh: 100, torso: 40 }
    );
    expect(beep).toHaveBeenCalledTimes(2);
  });

  it('stays quiet with the voice off', async () => {
    await squats('mute', { shin: 40, thigh: 100, torso: 40 });
    expect(beep).not.toHaveBeenCalled();
  });
});
