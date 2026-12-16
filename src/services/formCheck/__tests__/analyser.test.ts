import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  ACTIVE_FAULT_TTL_MS,
  DEPTH_MAX,
  type FormEvent,
  SET_IDLE_MS,
  createAnalyser,
} from '../analyser';
import type { Landmark } from '../geometry';

const liveModel = vi.hoisted(() => ({
  pose: null as Landmark[] | null,
}));

vi.mock('../../../utils/audio', () => ({
  playBeep: () => undefined,
  unlockAudio: () => undefined,
}));
vi.mock('../poseModel', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../poseModel')>()),
  loadPoseModel: async () => ({
    onCpu: false,
    world: null,
    detect: () => liveModel.pose,
  }),
}));

import { type LiveTelemetry, createPainter, projectTargetGhost, startLiveCoach } from '../session';
import {
  type FrontPose,
  STAND,
  type SidePose,
  armsOnly,
  frontPose,
  frontSquatRep,
  plankPose,
  presses,
  sidePose,
  squatRep,
  worldWithElbow,
} from './syntheticPose';

const FRAME_MS = 33;

function run(analyser: ReturnType<typeof createAnalyser>, poses: SidePose[], t0: number) {
  const events: FormEvent[] = [];
  let t = t0;
  for (const p of poses) {
    events.push(...analyser.step(sidePose(p), t));
    t += FRAME_MS;
  }
  return { events, t };
}

const standFrames = (n: number): SidePose[] => Array.from({ length: n }, () => STAND);
const DEEP: SidePose = { shin: 40, thigh: 100, torso: 40 };
const SHALLOW: SidePose = { shin: 24, thigh: 60, torso: 30 };

describe('form-check analyser — squat, side view', () => {
  it('waits for a steady standing start, then counts reps', () => {
    const a = createAnalyser({ width: 1000, height: 1000, kind: 'squat' });
    const warm = run(a, standFrames(20), 0);
    expect(warm.events.some((e) => e.type === 'start' && e.view === 'side')).toBe(true);
    const reps = run(a, [...squatRep(DEEP), ...squatRep(DEEP)], warm.t);
    const done = reps.events.filter((e) => e.type === 'rep');
    expect(done).toHaveLength(2);
    expect(a.reps).toBe(2);
  });

  it('flags a shallow rep and leaves a deep one clean', () => {
    const a = createAnalyser({ width: 1000, height: 1000, kind: 'squat' });
    const warm = run(a, standFrames(20), 0);
    const { events } = run(a, [...squatRep(DEEP), ...squatRep(SHALLOW)], warm.t);
    const reps = events.filter((e) => e.type === 'rep');
    expect(reps[0]?.type === 'rep' && reps[0].faults).toEqual([]);
    expect(reps[1]?.type === 'rep' && reps[1].faults).toContain('depth');
    // The depth cue is spoken mid-rep, as the trainee starts coming up.
    expect(events.some((e) => e.type === 'cue' && e.id === 'depth')).toBe(true);
  });

  it('records each rep’s duration and eccentric/concentric split for the tempo read-out', () => {
    const a = createAnalyser({ width: 1000, height: 1000, kind: 'squat' });
    const warm = run(a, standFrames(20), 0);
    const { events } = run(a, [...squatRep(DEEP, 30), ...squatRep(DEEP, 60)], warm.t);
    const reps = events.filter((e): e is Extract<FormEvent, { type: 'rep' }> => e.type === 'rep');
    expect(reps).toHaveLength(2);
    const [fast, slow] = reps;
    expect(fast && slow && slow.durationMs > fast.durationMs).toBe(true);
    expect(fast?.eccentricMs).toBeGreaterThan(0);
    expect(fast?.concentricMs).toBeGreaterThan(0);
    expect((fast?.eccentricMs ?? 0) + (fast?.concentricMs ?? 0)).toBeCloseTo(
      fast?.durationMs ?? 0,
      -1
    );
    expect((slow?.eccentricMs ?? 0) + (slow?.concentricMs ?? 0)).toBeCloseTo(
      slow?.durationMs ?? 0,
      -1
    );
  });

  it('ends the set after standing idle and summarises it in Hebrew', () => {
    const a = createAnalyser({ width: 1000, height: 1000, kind: 'squat' });
    const warm = run(a, standFrames(20), 0);
    const reps = run(a, [...squatRep(DEEP), ...squatRep(SHALLOW)], warm.t);
    const idleFrames = Math.ceil(SET_IDLE_MS / FRAME_MS) + 2;
    const idle = run(a, standFrames(idleFrames), reps.t);
    const set = idle.events.find((e) => e.type === 'set');
    expect(set?.type === 'set' && set.mode === 'reps' && set.reps).toBe(2);
    expect(set?.text).toBe('2 חזרות. בחזרה 2: לא עמוק');
    expect(a.reps).toBe(0); // fresh set
  });

  it('finishSet() closes the set on demand', () => {
    const a = createAnalyser({ width: 1000, height: 1000, kind: 'squat' });
    const warm = run(a, standFrames(20), 0);
    run(a, squatRep(DEEP), warm.t);
    const out = a.endSet();
    expect(out.find((e) => e.type === 'set')?.text).toBe('חזרה אחת, כולן טובות');
  });

  it('asks the trainee to step into frame when nobody is visible', () => {
    const a = createAnalyser({ width: 1000, height: 1000, kind: 'squat' });
    const out = a.step(null, 0);
    expect(out).toEqual([{ type: 'status', text: 'צריך להיכנס לתמונה — כל הגוף' }]);
    // The same hint is not repeated every frame.
    expect(a.step(null, 33)).toEqual([]);
  });
});

describe('form-check analyser — plank hold', () => {
  it('counts seconds in a good position and calls out a sagging back', () => {
    const a = createAnalyser({ width: 1000, height: 1000, kind: 'plank' });
    const events: FormEvent[] = [];
    let t = 0;
    for (let i = 0; i < 20 + 90; i++) {
      events.push(...a.step(plankPose(0), t));
      t += FRAME_MS;
    }
    expect(events.some((e) => e.type === 'start')).toBe(true);
    const ticks = events.filter((e) => e.type === 'tick');
    expect(ticks.length).toBeGreaterThanOrEqual(2);
    for (let i = 0; i < 10; i++) {
      events.push(...a.step(plankPose(0.12), t));
      t += FRAME_MS;
    }
    expect(events.some((e) => e.type === 'cue' && e.id === 'sag')).toBe(true);
    const set = a.endSet().find((e) => e.type === 'set');
    expect(set?.type === 'set' && set.mode === 'hold' && set.counts.sag).toBe(1);
  });
});

describe('form-check analyser — squat with the legs out of frame', () => {
  // Hide knees, ankles and feet below the frame edge, as a phone on a bench
  // often films in a gym. The analyser should fall back to counting reps by
  // how far the shoulders drop, without judging technique.
  const cropLegs = (lm: Landmark[]): Landmark[] =>
    lm.map((p, i) => (i >= 25 ? { ...p, y: 1.05, visibility: 0.3 } : p));

  it('counts reps by shoulder drop and does not claim they were good', () => {
    const a = createAnalyser({ width: 1000, height: 1000, kind: 'squat' });
    const events: FormEvent[] = [];
    let t = 0;
    const feed = (poses: SidePose[]) => {
      for (const p of poses) {
        events.push(...a.step(cropLegs(sidePose(p)), t));
        t += FRAME_MS;
      }
    };
    feed(standFrames(90)); // ~3 s: past the 2.5 s it waits for the legs to come into view
    expect(events.some((e) => e.type === 'start')).toBe(true);
    feed([...squatRep(DEEP), ...squatRep(DEEP), ...squatRep(DEEP)]);
    const reps = events.filter((e): e is Extract<FormEvent, { type: 'rep' }> => e.type === 'rep');
    expect(reps).toHaveLength(3);
    expect(reps.every((r) => !r.judged && r.faults.length === 0)).toBe(true);
    const set = a.endSet().find((e) => e.type === 'set');
    expect(set?.text).toBe('3 חזרות — ספירה בלבד, הטכניקה לא נבדקה');
  });
});

describe('form-check analyser — feet cut off for a moment', () => {
  const cropLegs = (lm: Landmark[]): Landmark[] =>
    lm.map((p, i) => (i >= 25 ? { ...p, y: 1.05, visibility: 0.3 } : p));
  function film(poses: { pose: SidePose; legs: boolean }[]) {
    const a = createAnalyser({ width: 1000, height: 1000, kind: 'squat' });
    const events: FormEvent[] = [];
    let t = 0;
    for (const { pose, legs } of poses) {
      const lm = sidePose(pose);
      events.push(...a.step(legs ? lm : cropLegs(lm), t));
      t += FRAME_MS;
    }
    return { a, events };
  }
  const stand = (n: number, legs: boolean) => standFrames(n).map((pose) => ({ pose, legs }));
  const squats = (...bottoms: SidePose[]) =>
    bottoms.flatMap((b) => squatRep(b).map((pose) => ({ pose, legs: true })));
  const judgedReps = (events: FormEvent[]) =>
    events.filter((e): e is Extract<FormEvent, { type: 'rep' }> => e.type === 'rep' && e.judged);

  it('gives the trainee time to step back before counting without the legs', () => {
    // Feet out for 1.5 s (stepping back after "להתרחק קצת"), then in view.
    const { events } = film([...stand(45, false), ...stand(30, true), ...squats(DEEP, SHALLOW)]);
    const reps = judgedReps(events);
    expect(reps).toHaveLength(2);
    expect(reps[1]?.faults).toContain('depth');
  });

  it('counts and judges with the ankles just below the bottom edge (phone low on the floor)', () => {
    const a = createAnalyser({ width: 1000, height: 1000, kind: 'squat' });
    const events: FormEvent[] = [];
    let t = 0;
    for (const p of [
      ...standFrames(30),
      ...squatRep(DEEP),
      ...squatRep(DEEP),
      ...squatRep(SHALLOW),
    ]) {
      const lm = sidePose(p);
      const ankle = Math.max(lm[27]?.y ?? 0, lm[28]?.y ?? 0);
      // The whole body lower, so the ankles sit 1% below the picture.
      events.push(
        ...a.step(
          lm.map((q) => ({ ...q, y: q.y + 1.01 - ankle })),
          t
        )
      );
      t += FRAME_MS;
    }
    const reps = judgedReps(events);
    expect(reps).toHaveLength(3);
    expect(reps[2]?.faults).toContain('depth');
  });

  it('reads the leg nearer the camera with the ankles just below the edge', () => {
    // Right side to the camera; the far (left) leg is hidden and its points are
    // junk — here, a leg that never bends.
    const LEFT = [7, 11, 13, 15, 23, 25, 27, 29, 31];
    const still = sidePose(STAND);
    const a = createAnalyser({ width: 1000, height: 1000, kind: 'squat' });
    const events: FormEvent[] = [];
    let t = 0;
    for (const p of [...standFrames(30), ...squatRep(DEEP), ...squatRep(DEEP)]) {
      const lm = sidePose(p).map((q, i) =>
        LEFT.includes(i) ? { ...(still[i] ?? q), visibility: 0.3 } : q
      );
      const ankle = lm[28]?.y ?? 0;
      events.push(
        ...a.step(
          lm.map((q) => ({ ...q, y: q.y + 1.01 - ankle })),
          t
        )
      );
      t += FRAME_MS;
    }
    expect(judgedReps(events)).toHaveLength(2);
  });

  it('judges again once the legs are back in view before the set', () => {
    // Out long enough to fall back to counting only, then back for a steady second.
    const { events } = film([...stand(90, false), ...stand(45, true), ...squats(DEEP, SHALLOW)]);
    expect(
      events.some((e) => e.type === 'status' && e.text.includes('רואה רק את פלג הגוף העליון'))
    ).toBe(true);
    const reps = judgedReps(events);
    expect(reps).toHaveLength(2);
    expect(reps[1]?.faults).toContain('depth');
  });
});

describe('form-check analyser — slow reps are still counted', () => {
  const cropLegs = (lm: Landmark[]): Landmark[] =>
    lm.map((p, i) => (i >= 25 ? { ...p, y: 1.05, visibility: 0.3 } : p));

  it('counts a slow (4 s) squat with the legs out of frame', () => {
    const a = createAnalyser({ width: 1000, height: 1000, kind: 'squat' });
    const events: FormEvent[] = [];
    let t = 0;
    for (const p of [...standFrames(90), ...squatRep(DEEP, 120), ...standFrames(10)]) {
      events.push(...a.step(cropLegs(sidePose(p)), t));
      t += FRAME_MS;
    }
    expect(events.filter((e) => e.type === 'rep')).toHaveLength(1);
  });
});

describe('form-check analyser — real-camera robustness', () => {
  const hideLegs = (lm: Landmark[]): Landmark[] =>
    lm.map((p, i) => (i >= 23 ? { ...p, visibility: 0.1 } : p));

  /** One shallow rep (41 frames), with the legs hidden for `gap` frames from frame `from`. */
  function shallowRepWithGap(gap: number, from = 18) {
    const a = createAnalyser({ width: 1000, height: 1000, kind: 'squat' });
    const events: FormEvent[] = [];
    let t = 0;
    for (const p of standFrames(20)) {
      events.push(...a.step(sidePose(p), t));
      t += FRAME_MS;
    }
    squatRep(SHALLOW).forEach((p, i) => {
      const lm = sidePose(p);
      const hidden = i >= from && i < from + gap;
      events.push(...a.step(hidden ? hideLegs(lm) : lm, t));
      t += FRAME_MS;
    });
    events.push(...a.step(sidePose(STAND), t));
    return events.filter((e): e is Extract<FormEvent, { type: 'rep' }> => e.type === 'rep');
  }

  it('still judges a rep when the joints blink out for a couple of frames', () => {
    const reps = shallowRepWithGap(2);
    expect(reps).toHaveLength(1);
    expect(reps[0]?.unclear).toBe(false);
    expect(reps[0]?.faults).toContain('depth');
  });

  it('does not judge a rep that was out of sight for a long stretch', () => {
    // The rep is under way by frame 13; then 18 frames (~0.6 s) unseen.
    const reps = shallowRepWithGap(18, 13);
    expect(reps).toHaveLength(1);
    expect(reps[0]?.unclear).toBe(true);
    expect(reps[0]?.faults).toEqual([]);
  });

  it('ignores a dip too quick to be a rep', () => {
    const a = createAnalyser({ width: 1000, height: 1000, kind: 'squat' });
    const warm = run(a, standFrames(20), 0);
    const { events } = run(a, [...squatRep(DEEP, 5), ...standFrames(5)], warm.t);
    expect(events.filter((e) => e.type === 'rep')).toHaveLength(0);
  });

  it('waits for the start position again before counting the next set', () => {
    const a = createAnalyser({ width: 1000, height: 1000, kind: 'squat' });
    const warm = run(a, standFrames(20), 0);
    const first = run(a, squatRep(DEEP), warm.t);
    a.endSet();
    const next = run(a, [...standFrames(20), ...squatRep(DEEP)], first.t);
    expect(next.events.filter((e) => e.type === 'start')).toHaveLength(1);
    expect(next.events.filter((e) => e.type === 'rep')).toHaveLength(1);
  });

  it('starts at 10 fps after the same half second', () => {
    const a = createAnalyser({ width: 1000, height: 1000, kind: 'squat' });
    const events: FormEvent[] = [];
    for (let i = 0; i < 8; i++) events.push(...a.step(sidePose(STAND), i * 100));
    expect(events.some((e) => e.type === 'start')).toBe(true);
  });
});

describe('form-check analyser — squat, front view (knees)', () => {
  function frontSet(bottomKneeW: number) {
    const a = createAnalyser({ width: 1000, height: 1000, kind: 'squat' });
    const stand: FrontPose = { drop: 0, kneeW: 0.2, ankW: 0.3 };
    const poses = [
      ...Array.from({ length: 20 }, () => stand),
      ...frontSquatRep(bottomKneeW),
      stand,
    ];
    const events = poses.flatMap((p, i) => a.step(frontPose(p), i * FRAME_MS));
    return {
      start: events.find((e) => e.type === 'start'),
      reps: events.filter((e): e is Extract<FormEvent, { type: 'rep' }> => e.type === 'rep'),
      cues: events.filter((e) => e.type === 'cue'),
    };
  }

  it('does not call a wide stance with the knees pushed out "caving"', () => {
    // Standing wide, the knees are only ~2/3 of the feet apart; at the bottom
    // they track over the toes. The old fixed 95% line called this valgus.
    const { start, reps } = frontSet(0.28);
    expect(start).toMatchObject({ view: 'front' });
    expect(reps).toHaveLength(1);
    expect(reps[0]?.faults).toEqual([]);
  });

  it('calls out knees caving in compared with the standing stance', () => {
    const { reps, cues } = frontSet(0.1);
    expect(reps).toHaveLength(1);
    expect(reps[0]?.faults).toContain('valgus');
    expect(cues).toContainEqual({ type: 'cue', id: 'valgus' });
  });
});

describe('form-check analyser — counting from any angle', () => {
  const benchSet = (world: boolean) => {
    const a = createAnalyser({ width: 1000, height: 1000, kind: 'bench' });
    const angles = [...Array.from({ length: 60 }, () => 160), ...presses(3), 160, 160, 160];
    const events = angles.flatMap((deg, i) =>
      a.step(armsOnly(), i * FRAME_MS, world ? worldWithElbow(deg) : null)
    );
    events.push(...a.endSet());
    return events;
  };

  it('counts a bench press with the hips out of frame, by the elbow in 3D', () => {
    const events = benchSet(true);
    const reps = events.filter((e): e is Extract<FormEvent, { type: 'rep' }> => e.type === 'rep');
    expect(events.some((e) => e.type === 'start')).toBe(true);
    expect(reps).toHaveLength(3);
    expect(reps.every((r) => !r.judged && r.faults.length === 0)).toBe(true);
    expect(events).toContainEqual({
      type: 'status',
      text: 'סופר חזרות מהזווית הזו — בלי בדיקת טכניקה',
    });
    const set = events.find((e) => e.type === 'set');
    expect(set && 'text' in set ? set.text : '').toContain('ספירה בלבד');
  });

  it('without the 3D skeleton, still asks to see the hips', () => {
    const events = benchSet(false);
    expect(events.some((e) => e.type === 'start')).toBe(false);
    expect(events.filter((e) => e.type === 'rep')).toHaveLength(0);
  });
});

describe('form-check analyser — live depth gauge', () => {
  /** The deepest gauge reading over the poses. */
  function deepest(a: ReturnType<typeof createAnalyser>, poses: SidePose[], t0: number) {
    let max = 0;
    let t = t0;
    for (const p of poses) {
      a.step(sidePose(p), t);
      max = Math.max(max, a.depth ?? 0);
      t += FRAME_MS;
    }
    return { max, t };
  }

  it('fills past the line on a deep squat, stops short on a shallow one (the same call as the depth rule)', () => {
    const a = createAnalyser({ width: 1280, height: 720, kind: 'squat' });
    const warm = run(a, standFrames(20), 0);
    expect(a.depth).toBeLessThan(0.05);
    const deep = deepest(a, squatRep(DEEP), warm.t);
    expect(deep.max).toBeGreaterThanOrEqual(1);
    expect(deep.max).toBeLessThanOrEqual(DEPTH_MAX);
    const shallow = deepest(a, squatRep(SHALLOW), deep.t);
    expect(shallow.max).toBeGreaterThan(0.3);
    expect(shallow.max).toBeLessThan(1);
  });

  it('shows nothing before the start, or where depth is not judged', () => {
    const squat = createAnalyser({ width: 1280, height: 720, kind: 'squat' });
    squat.step(sidePose(STAND), 0);
    expect(squat.depth).toBeNull();
    const curl = createAnalyser({ width: 1280, height: 720, kind: 'curl' });
    run(curl, standFrames(30), 0);
    expect(curl.depth).toBeNull();
    const front = createAnalyser({ width: 1280, height: 720, kind: 'squat' });
    let t = 0;
    for (let i = 0; i < 20; i++) {
      front.step(frontPose({ drop: 0, kneeW: 0.3, ankW: 0.3 }), t);
      t += FRAME_MS;
    }
    expect(front.depth).toBeNull();
  });
});

describe('form-check analyser — live biomechanical telemetry', () => {
  it('exposes framingReady and live view before and after the start position is held', () => {
    const a = createAnalyser({ width: 1000, height: 1000, kind: 'squat' });
    expect(a.framingReady).toBe(false);
    expect(a.view).toBeNull();
    expect(a.activeFaults).toEqual([]);
    expect(a.peakDepth).toBeNull();
    expect(a.primaryAngleDeg).toBeNull();
    expect(a.coverageMode).toBe('minimal');
    expect(a.oblique3d).toBe(false);

    // First frame detects side view immediately while framing is not ready yet.
    a.step(sidePose(STAND), 0);
    expect(a.view).toBe('side');
    expect(a.framingReady).toBe(false);
    expect(a.primaryAngleDeg).toBeGreaterThan(170);
    expect(a.coverageMode).toBe('full');
    expect(a.oblique3d).toBe(false);

    // Holding standing start makes framingReady true.
    run(a, standFrames(19), FRAME_MS);
    expect(a.framingReady).toBe(true);
    expect(a.view).toBe('side');

    // Resetting / ending the set clears telemetry cleanly.
    a.reset();
    expect(a.framingReady).toBe(false);
    expect(a.view).toBeNull();
    expect(a.primaryAngleDeg).toBeNull();
    expect(a.coverageMode).toBe('minimal');
    expect(a.oblique3d).toBe(false);
  });

  it('tracks peakDepth across current and previous reps and resets on endSet()', () => {
    const a = createAnalyser({ width: 1280, height: 720, kind: 'squat' });
    const warm = run(a, standFrames(20), 0);
    expect(a.peakDepth).toBeNull();

    // Deep rep: peakDepth reaches >= 1 and persists while standing between reps.
    const afterDeep = run(a, squatRep(DEEP), warm.t);
    expect(a.peakDepth).not.toBeNull();
    expect(a.peakDepth ?? 0).toBeGreaterThanOrEqual(1);
    expect(a.peakDepth ?? 0).toBeLessThanOrEqual(DEPTH_MAX);
    const afterRest = run(a, standFrames(5), afterDeep.t);
    expect(a.peakDepth ?? 0).toBeGreaterThanOrEqual(1);

    // Shallow second rep replaces peakDepth with the second rep's shallower peak (< 1).
    const afterShallow = run(a, squatRep(SHALLOW), afterRest.t);
    expect(a.peakDepth).not.toBeNull();
    expect(a.peakDepth ?? 0).toBeGreaterThan(0.3);
    expect(a.peakDepth ?? 0).toBeLessThan(1);

    // Ending the set resets peakDepth for the next set.
    a.endSet();
    expect(a.peakDepth).toBeNull();
    expect(afterShallow.t).toBeGreaterThan(afterRest.t);
  });

  it('tracks activeFaults for 1.8 s after a faulty rep and decays back to empty', () => {
    const a = createAnalyser({ width: 1000, height: 1000, kind: 'squat' });
    const warm = run(a, standFrames(20), 0);
    const shallow = run(a, squatRep(SHALLOW), warm.t);
    expect(a.activeFaults).toContain('depth');

    // Still active 1 s after the fault.
    a.step(sidePose(STAND), shallow.t + 1000);
    expect(a.activeFaults).toContain('depth');

    // Cleared cleanly once past ACTIVE_FAULT_TTL_MS (1.8 s).
    a.step(sidePose(STAND), shallow.t + ACTIVE_FAULT_TTL_MS + 100);
    expect(a.activeFaults).toEqual([]);
  });

  it('keeps plank faults active continuously while sagging, then clears once fixed', () => {
    const a = createAnalyser({ width: 1000, height: 1000, kind: 'plank' });
    let t = 0;
    for (let i = 0; i < 20; i++) {
      a.step(plankPose(0), t);
      t += FRAME_MS;
    }
    expect(a.framingReady).toBe(true);
    expect(a.activeFaults).toEqual([]);

    // Hold a sag for > 2.2 s: activeFaults must remain active the whole time.
    for (let i = 0; i < 70; i++) {
      a.step(plankPose(0.12), t);
      t += FRAME_MS;
    }
    expect(a.activeFaults).toContain('sag');

    // Return to clean straight line for > 1.8 s: clears.
    for (let i = 0; i < 70; i++) {
      a.step(plankPose(0), t);
      t += FRAME_MS;
    }
    expect(a.activeFaults).toEqual([]);
  });

  it('reads primaryAngleDeg on the better-seen side and returns null when occluded', () => {
    const a = createAnalyser({ width: 1000, height: 1000, kind: 'squat' });
    a.step(sidePose(DEEP), 0);
    // DEEP has shin=40, thigh=100 -> knee angle ~40°.
    expect(a.primaryAngleDeg).toBeGreaterThanOrEqual(35);
    expect(a.primaryAngleDeg).toBeLessThanOrEqual(45);

    // Hide left knee, keep right side visible -> still reads angle from right side.
    const leftHidden = sidePose(STAND).map((p, i) => (i === 25 ? { ...p, visibility: 0.1 } : p));
    a.step(leftHidden, FRAME_MS);
    expect(a.primaryAngleDeg).toBeGreaterThan(170);

    // Hide both knees -> returns null.
    const bothHidden = sidePose(STAND).map((p, i) =>
      i === 25 || i === 26 ? { ...p, visibility: 0.1 } : p
    );
    a.step(bothHidden, FRAME_MS * 2);
    expect(a.primaryAngleDeg).toBeNull();

    // Null frame -> returns null.
    a.step(null, FRAME_MS * 3);
    expect(a.primaryAngleDeg).toBeNull();
  });

  it('tracks smoothed front-view bilateral symmetry index and returns null in side view or low visibility', () => {
    const a = createAnalyser({ width: 1000, height: 1000, kind: 'squat' });
    // Side view -> symmetry is null.
    a.step(sidePose(STAND), 0);
    expect(a.symmetryPct).toBeNull();

    // Level front view -> symmetry near 100%.
    const aFront = createAnalyser({ width: 1000, height: 1000, kind: 'squat' });
    const levelFront = frontPose({ drop: 0, kneeW: 0.24, ankW: 0.24 });
    let t = 0;
    for (let i = 0; i < 10; i++) {
      aFront.step(levelFront, t);
      t += FRAME_MS;
    }
    expect(aFront.symmetryPct).toBeGreaterThanOrEqual(95);

    // Tilted shoulders & hips -> symmetry drops below 82%.
    const tilted = levelFront.map((p, i) => {
      if (i === 11) return { ...p, y: p.y - 0.045 };
      if (i === 12) return { ...p, y: p.y + 0.045 };
      if (i === 23) return { ...p, y: p.y - 0.035 };
      if (i === 24) return { ...p, y: p.y + 0.035 };
      return p;
    });
    for (let i = 0; i < 20; i++) {
      aFront.step(tilted, t);
      t += FRAME_MS;
    }
    expect(aFront.symmetryPct).not.toBeNull();
    expect(aFront.symmetryPct ?? 100).toBeLessThan(82);

    // Low shoulder visibility (< 0.6) -> resets to null.
    const occluded = levelFront.map((p, i) => (i === 12 ? { ...p, visibility: 0.4 } : p));
    aFront.step(occluded, t);
    expect(aFront.symmetryPct).toBeNull();
  });
});

describe('createPainter — biomechanical overlay', () => {
  function makePainterCanvas() {
    const ops: {
      strokeStyles: string[];
      fillTexts: string[];
      scales: [number, number][];
      lineMoves: number;
    } = {
      strokeStyles: [],
      fillTexts: [],
      scales: [],
      lineMoves: 0,
    };
    let strokeStyle = '';
    const ctx = {
      fillStyle: '',
      lineWidth: 1,
      lineCap: 'butt',
      lineJoin: 'miter',
      globalAlpha: 1,
      font: '',
      textAlign: 'start',
      textBaseline: 'alphabetic',
      get strokeStyle() {
        return strokeStyle;
      },
      set strokeStyle(v: string) {
        strokeStyle = v;
        ops.strokeStyles.push(v);
      },
      clearRect: vi.fn(),
      beginPath: vi.fn(),
      moveTo: vi.fn(() => {
        ops.lineMoves += 1;
      }),
      lineTo: vi.fn(),
      closePath: vi.fn(),
      stroke: vi.fn(),
      fill: vi.fn(),
      rect: vi.fn(),
      roundRect: vi.fn(),
      arc: vi.fn(),
      save: vi.fn(),
      restore: vi.fn(),
      setLineDash: vi.fn(),
      translate: vi.fn(),
      scale: vi.fn((sx: number, sy: number) => {
        ops.scales.push([sx, sy]);
      }),
      measureText: vi.fn(() => ({ width: 32 })),
      fillText: vi.fn((text: string) => {
        ops.fillTexts.push(text);
      }),
    };
    const canvas = {
      width: 960,
      height: 540,
      getContext: () => ctx,
    } as unknown as HTMLCanvasElement;
    return { canvas, ctx, ops };
  }

  it('counter-flips primary angle text on mirrored front cameras and highlights faults in warnColor', () => {
    const { canvas, ops } = makePainterCanvas();
    const draw = createPainter(canvas, '#43c7a5');
    draw(sidePose(DEEP), 0.75, {
      kind: 'squat',
      activeFaults: ['depth'],
      peakDepth: 0.75,
      primaryAngleDeg: 88,
      framingReady: true,
      showSkeleton: true,
      showAngles: true,
      mirror: true,
      warnColor: '#e26e3f',
    });
    expect(ops.strokeStyles).toContain('#e26e3f');
    expect(ops.fillTexts).toContain('88°');
    expect(ops.scales).toContainEqual([-1, 1]);
  });

  it('draws framing brackets before start and respects showSkeleton=false while keeping depth gauge', () => {
    const { canvas, ctx, ops } = makePainterCanvas();
    const draw = createPainter(canvas, '#43c7a5');

    // Framing brackets even when nobody is in frame yet.
    draw(null, null, { framingReady: false, kind: 'squat' });
    expect(ops.strokeStyles).toContain('rgba(255,255,255,0.45)');

    // When showSkeleton=false and showAngles=false, depth gauge still renders without bones.
    ctx.arc.mockClear();
    ops.strokeStyles.length = 0;
    draw(sidePose(DEEP), 1.1, {
      kind: 'squat',
      peakDepth: 1.1,
      primaryAngleDeg: 40,
      framingReady: true,
      showSkeleton: false,
      showAngles: false,
    });
    // Depth gauge target line + peak marker drawn, but no joint dots (12+) or angle text.
    expect(ops.fillTexts).toEqual([]);
    expect(ops.strokeStyles).toContain('#ffffff');
    expect(ctx.arc).toHaveBeenCalledTimes(1); // only the peak-depth marker pip
  });

  it('projects and draws the dashed target posture ghost when showGhost is enabled', () => {
    const pose = sidePose(STAND);
    const ghost = projectTargetGhost(pose, 'squat', 960, 540);
    expect(ghost).not.toBeNull();
    expect(ghost?.focusJoint).toBe('kneeL');
    expect(ghost?.scale).toBeGreaterThan(0);

    const { canvas, ctx } = makePainterCanvas();
    const draw = createPainter(canvas, '#43c7a5');
    draw(pose, null, {
      kind: 'squat',
      framingReady: true,
      showSkeleton: false,
      showAngles: false,
      showGhost: false,
    });
    expect(ctx.setLineDash).not.toHaveBeenCalled();

    draw(pose, null, {
      kind: 'squat',
      framingReady: true,
      showSkeleton: false,
      showAngles: false,
      showGhost: true,
    });
    expect(ctx.setLineDash).toHaveBeenCalled();
    expect(ctx.stroke).toHaveBeenCalled();
  });
});

describe('startLiveCoach — telemetry throttling, setVisuals, and mid-session flipCamera', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    liveModel.pose = null;
  });

  function makeFakeStream() {
    const track = {
      readyState: 'live' as 'live' | 'ended',
      onended: null as (() => void) | null,
      stop() {
        this.readyState = 'ended';
      },
    };
    return { track, getTracks: () => [track], getVideoTracks: () => [track] };
  }

  it('throttles onTelemetry to ~10 Hz, preserves reps across flipCamera, and applies setVisuals', async () => {
    let onFrame: ((now: number, meta: { mediaTime: number }) => void) | null = null;
    const video = {
      readyState: 4,
      videoWidth: 960,
      videoHeight: 540,
      currentTime: 0,
      paused: false,
      srcObject: null as ReturnType<typeof makeFakeStream> | null,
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
    const getUserMedia = vi.fn(async () => makeFakeStream());
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: { getUserMedia },
    });

    const telemetry: LiveTelemetry[] = [];
    let t = 1000;
    vi.spyOn(performance, 'now').mockImplementation(() => t);

    const coach = await startLiveCoach({
      video: video as unknown as HTMLVideoElement,
      canvas,
      kind: 'squat',
      color: '#43c7a5',
      voiceMode: 'mute',
      rear: false,
      callbacks: { onTelemetry: (snap) => telemetry.push(snap) },
    });

    let frame = 0;
    const stepPoses = (poses: SidePose[]) => {
      for (const p of poses) {
        liveModel.pose = sidePose(p);
        t += FRAME_MS;
        frame += 1;
        onFrame?.(t, { mediaTime: frame / 30 });
      }
    };

    // Stand + 1 deep squat (61 frames = ~2 s at 30 fps) -> telemetry throttled to ~10 Hz (<= 22 calls).
    stepPoses([...standFrames(20), ...squatRep(DEEP)]);
    expect(coach.reps).toBe(1);
    expect(telemetry.length).toBeGreaterThanOrEqual(15);
    expect(telemetry.length).toBeLessThanOrEqual(25);
    expect(telemetry[telemetry.length - 1]?.rear).toBe(false);
    expect(telemetry[telemetry.length - 1]?.framingReady).toBe(true);
    expect(telemetry[telemetry.length - 1]?.primaryJointHe).toBe('ברך');
    expect(telemetry[telemetry.length - 1]?.signalBars).toBe(3);
    expect(telemetry[telemetry.length - 1]?.symmetryPct).toBeNull();

    // Flip to rear camera mid-set (even with a different video resolution): reps stay intact!
    video.videoWidth = 1280;
    video.videoHeight = 720;
    await coach.flipCamera(true);
    expect(getUserMedia).toHaveBeenLastCalledWith(
      expect.objectContaining({
        video: expect.objectContaining({ facingMode: 'environment' }),
      })
    );
    expect(coach.reps).toBe(1);
    expect(telemetry[telemetry.length - 1]?.rear).toBe(true);

    // Toggle visuals live without losing state, then complete a 2nd rep.
    coach.setVisuals({ showSkeleton: false, showAngles: false });
    stepPoses([...standFrames(3), ...squatRep(DEEP)]);
    expect(coach.reps).toBe(2);

    coach.stop();
  });
});
