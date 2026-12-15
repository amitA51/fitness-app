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

interface FakeTrack {
  readyState: 'live' | 'ended';
  onended: (() => void) | null;
  stop(): void;
}

function fakeStream() {
  const track: FakeTrack = {
    readyState: 'live',
    onended: null,
    stop() {
      this.readyState = 'ended';
    },
  };
  return { track, getTracks: () => [track], getVideoTracks: () => [track] };
}

async function openLoop(voiceMode: 'mute' | 'cue' = 'mute', onStatus?: (text: string) => void) {
  let onFrame: ((now: number, meta: { mediaTime: number }) => void) | null = null;
  const video = {
    readyState: 4,
    videoWidth: 960,
    videoHeight: 540,
    currentTime: 0,
    paused: false,
    srcObject: null as ReturnType<typeof fakeStream> | null,
    play: vi.fn(async () => {
      video.paused = false;
    }),
    pause: () => {
      video.paused = true;
    },
    requestVideoFrameCallback: (cb: typeof onFrame) => {
      onFrame = cb;
      return 1;
    },
    cancelVideoFrameCallback: () => {
      onFrame = null;
    },
  };
  const canvas = { width: 0, height: 0, getContext: () => null } as unknown as HTMLCanvasElement;
  const getUserMedia = vi.fn(async () => fakeStream());
  Object.defineProperty(navigator, 'mediaDevices', {
    configurable: true,
    value: { getUserMedia },
  });
  const coach = await startLiveCoach({
    video: video as unknown as HTMLVideoElement,
    canvas,
    kind: 'squat',
    color: '#000',
    voiceMode,
    callbacks: { onStatus },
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
      // A paused video, or one whose camera track ended, delivers no frames.
      if (video.paused || video.srcObject?.track.readyState !== 'live') continue;
      onFrame?.(t, { mediaTime: frame / 30 });
    }
    return model.detect.mock.calls.length - before;
  };
  return { coach, play, video, getUserMedia };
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

describe('live camera loop — back from the background', () => {
  const comeBack = async () => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' });
    document.dispatchEvent(new Event('visibilitychange'));
    // resume() awaits getUserMedia and play(): let those settle.
    for (let i = 0; i < 5; i++) await Promise.resolve();
  };

  afterEach(() => {
    vi.restoreAllMocks();
    model.detect.mockClear();
    model.pose = null;
  });

  it('plays the video again when the phone paused it', async () => {
    const { coach, play, video, getUserMedia } = await openLoop();
    expect(play(1000)).toBeGreaterThan(25);
    video.pause(); // the app went to the background
    expect(play(1000)).toBe(0);
    await comeBack();
    expect(video.play).toHaveBeenCalled();
    expect(getUserMedia).toHaveBeenCalledTimes(1); // the camera itself was fine
    expect(play(1000)).toBeGreaterThan(25);
    coach.stop();
  });

  it('reopens the camera when the phone ended it, and keeps counting', async () => {
    const { coach, play, video, getUserMedia } = await openLoop();
    play(1000);
    const first = video.srcObject;
    first?.track.stop(); // e.g. iOS ends the camera track in the background
    video.pause();
    expect(play(1000)).toBe(0);
    await comeBack();
    expect(getUserMedia).toHaveBeenCalledTimes(2);
    expect(video.srcObject).not.toBe(first);
    expect(play(1000)).toBeGreaterThan(25);
    coach.stop();
  });

  it('says so when the camera cannot be reopened', async () => {
    const onStatus = vi.fn();
    const { coach, video, getUserMedia } = await openLoop('mute', onStatus);
    getUserMedia.mockRejectedValueOnce(new Error('busy'));
    video.srcObject?.track.stop();
    await comeBack();
    expect(getUserMedia).toHaveBeenCalledTimes(2);
    expect(onStatus).toHaveBeenLastCalledWith(expect.stringMatching(/המצלמה נעצרה/));
    coach.stop();
  });

  it('releases MediaStream tracks cleanly if cancelled while video.play() is pending', async () => {
    let cancelled = false;
    let resolvePlay!: () => void;
    const stream = fakeStream();
    const video = {
      readyState: 4,
      videoWidth: 960,
      videoHeight: 540,
      currentTime: 0,
      paused: true,
      srcObject: null as ReturnType<typeof fakeStream> | null,
      play: vi.fn(
        () =>
          new Promise<void>((res) => {
            resolvePlay = res;
          })
      ),
      pause: vi.fn(),
      requestVideoFrameCallback: vi.fn(() => 1),
      cancelVideoFrameCallback: vi.fn(),
    };
    const canvas = { width: 0, height: 0, getContext: () => null } as unknown as HTMLCanvasElement;
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: { getUserMedia: vi.fn(async () => stream) },
    });

    const startPromise = startLiveCoach({
      video: video as unknown as HTMLVideoElement,
      canvas,
      kind: 'squat',
      color: '#000',
      voiceMode: 'mute',
      isCancelled: () => cancelled,
    });
    for (let i = 0; i < 4; i++) await Promise.resolve();
    cancelled = true;
    resolvePlay();

    await expect(startPromise).rejects.toThrow(/נסגרה/);
    expect(stream.track.readyState).toBe('ended');
    expect(video.srcObject).toBeNull();
  });

  it('queues rapid flipCamera calls and stops every superseded stream cleanly', async () => {
    const { coach, getUserMedia } = await openLoop();
    const s1 = fakeStream();
    const s2 = fakeStream();
    let resolveFirst!: (s: ReturnType<typeof fakeStream>) => void;
    getUserMedia
      .mockImplementationOnce(
        () =>
          new Promise<ReturnType<typeof fakeStream>>((res) => {
            resolveFirst = res;
          })
      )
      .mockResolvedValueOnce(s2);

    const firstFlip = coach.flipCamera(true);
    const secondFlip = coach.flipCamera(false);
    resolveFirst(s1);
    await Promise.all([firstFlip, secondFlip]);

    expect(getUserMedia).toHaveBeenCalledTimes(3);
    expect(s1.track.readyState).toBe('ended');
    expect(s2.track.readyState).toBe('live');
    coach.stop();
    expect(s2.track.readyState).toBe('ended');
  });
});
