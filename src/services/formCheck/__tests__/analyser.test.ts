import { describe, expect, it } from 'vitest';
import { type FormEvent, SET_IDLE_MS, createAnalyser } from '../analyser';
import type { Landmark } from '../geometry';
import { STAND, type SidePose, plankPose, sidePose, squatRep } from './syntheticPose';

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

  it('records each rep’s duration for the tempo read-out', () => {
    const a = createAnalyser({ width: 1000, height: 1000, kind: 'squat' });
    const warm = run(a, standFrames(20), 0);
    const { events } = run(a, [...squatRep(DEEP, 30), ...squatRep(DEEP, 60)], warm.t);
    const reps = events.filter((e): e is Extract<FormEvent, { type: 'rep' }> => e.type === 'rep');
    expect(reps).toHaveLength(2);
    const [fast, slow] = reps;
    expect(fast && slow && slow.durationMs > fast.durationMs).toBe(true);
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
    feed(standFrames(40));
    expect(events.some((e) => e.type === 'start')).toBe(true);
    feed([...squatRep(DEEP), ...squatRep(DEEP), ...squatRep(DEEP)]);
    const reps = events.filter((e): e is Extract<FormEvent, { type: 'rep' }> => e.type === 'rep');
    expect(reps).toHaveLength(3);
    expect(reps.every((r) => !r.judged && r.faults.length === 0)).toBe(true);
    const set = a.endSet().find((e) => e.type === 'set');
    expect(set?.text).toBe('3 חזרות — ספירה בלבד, הטכניקה לא נבדקה');
  });
});

describe('form-check analyser — slow reps are still counted', () => {
  const cropLegs = (lm: Landmark[]): Landmark[] =>
    lm.map((p, i) => (i >= 25 ? { ...p, y: 1.05, visibility: 0.3 } : p));

  it('counts a slow (4 s) squat with the legs out of frame', () => {
    const a = createAnalyser({ width: 1000, height: 1000, kind: 'squat' });
    const events: FormEvent[] = [];
    let t = 0;
    for (const p of [...standFrames(40), ...squatRep(DEEP, 120), ...standFrames(10)]) {
      events.push(...a.step(cropLegs(sidePose(p)), t));
      t += FRAME_MS;
    }
    expect(events.filter((e) => e.type === 'rep')).toHaveLength(1);
  });
});
