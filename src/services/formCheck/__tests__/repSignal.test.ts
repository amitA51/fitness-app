import { describe, expect, it } from 'vitest';
import { type FormEvent, createAnalyser } from '../analyser';
import type { Landmark } from '../geometry';
import { createJointCounter } from '../jointCounter';
import { createDescentTracker, createMedian3, meetsMinExcursion } from '../repSignal';
import { presses, worldWithElbow } from './syntheticPose';

const FRAME_MS = 33;
const DEG = Math.PI / 180;

describe('formCheck/repSignal — createMedian3', () => {
  it('eliminates isolated single-frame spikes without mutating steady signals', () => {
    const med = createMedian3();
    expect(med.push(170)).toBe(170);
    expect(med.push(170)).toBe(170);
    expect(med.push(170)).toBe(170);
    // Single-frame occlusion collapse to 15° is completely rejected
    expect(med.push(15)).toBe(170);
    expect(med.push(168)).toBe(168);
    expect(med.push(166)).toBe(166);
    // Reset clears history cleanly
    med.reset();
    expect(med.push(90)).toBe(90);
    expect(med.push(100)).toBe(95);
    expect(med.push(110)).toBe(100);
  });
});

describe('formCheck/repSignal — meetsMinExcursion', () => {
  it('rejects shallow bench exit grazes (117°) while accepting real shallow coached reps (pushup 103°)', () => {
    // Bench exit graze: enter=120, back=150, far=117 (only 3° past enter < 6°)
    expect(
      meetsMinExcursion({
        rest: 'high',
        enter: 120,
        back: 150,
        restRef: 172,
        far: 117,
        fast: false,
      })
    ).toBe(false);

    // Real bench rep: far=55°
    expect(
      meetsMinExcursion({
        rest: 'high',
        enter: 120,
        back: 150,
        restRef: 172,
        far: 55,
        fast: false,
      })
    ).toBe(true);

    // Real shallow coached push-up: enter=110, back=150, far=103° (7° past enter, 65° total swing)
    expect(
      meetsMinExcursion({
        rest: 'high',
        enter: 110,
        back: 150,
        restRef: 168,
        far: 103,
        fast: false,
      })
    ).toBe(true);

    // Normalized ratio metrics (|back - enter| < 10) and fast moves always pass
    expect(
      meetsMinExcursion({
        rest: 'low',
        enter: 0.025,
        back: 0.012,
        restRef: 0,
        far: 0.03,
        fast: false,
      })
    ).toBe(true);
    expect(
      meetsMinExcursion({
        rest: 'high',
        enter: 120,
        back: 150,
        restRef: 170,
        far: 119,
        fast: true,
      })
    ).toBe(true);

    // Deadlift starting from the floor (restRef already past enter): falls back to `back`
    expect(
      meetsMinExcursion({
        rest: 'high',
        enter: 140,
        back: 165,
        restRef: 95,
        far: 90,
        fast: false,
      })
    ).toBe(true);
  });
});

describe('formCheck/repSignal — createDescentTracker', () => {
  it('latches pre-entry descent start and resets when returning near restRef', () => {
    const tracker = createDescentTracker();
    // At rest (170°)
    expect(tracker.update(170, 170, 1000, 'high', 10)).toBeNull();
    expect(tracker.update(164, 170, 1067, 'high', 10)).toBeNull();
    // Leaves rest by >= 10° (158°) -> latches timestamp
    expect(tracker.update(158, 170, 1133, 'high', 10)).toBe(1133);
    expect(tracker.update(140, 170, 1200, 'high', 10)).toBe(1133);
    // Returns within resetDelta (5°) of restRef -> clears
    expect(tracker.update(167, 170, 1267, 'high', 10)).toBeNull();
    expect(tracker.startedAt).toBeNull();

    // Also works for rest='low' movements (e.g. overhead press)
    expect(tracker.update(85, 85, 2000, 'low', 10)).toBeNull();
    expect(tracker.update(98, 85, 2067, 'low', 10)).toBe(2067);
    tracker.reset();
    expect(tracker.startedAt).toBeNull();
  });
});

describe('jointCounter — mid-rep side freeze & refractory protection', () => {
  const imageWithVis = (leftVis: number, rightVis: number): Landmark[] =>
    Array.from({ length: 33 }, (_, i) => ({
      x: 0.5,
      y: 0.5,
      visibility: [11, 13, 15].includes(i) ? leftVis : [12, 14, 16].includes(i) ? rightVis : 0.9,
    }));

  it('freezes the active side mid-rep so a momentary visibility flip does not cause a phantom rep', () => {
    const c = createJointCounter({ joint: 'elbow', rest: 'high' });
    const angles = [...presses(1, 80), 160, 160, 160, 160];
    let counted = 0;

    for (let i = 0; i < angles.length; i++) {
      const deg = angles[i] ?? 160;
      const w = worldWithElbow(deg);
      // Put a straight resting 170° arm on the right side (12, 14, 16) while left side bends to 80°
      const straight = worldWithElbow(170);
      w[12] = straight[11]!;
      w[14] = straight[13]!;
      w[16] = straight[15]!;
      // Mid-rep (frames 15..25), pretend right arm momentarily has higher visibility than left arm
      const midRepFlip = i >= 15 && i <= 25;
      const lm = midRepFlip ? imageWithVis(0.65, 0.95) : imageWithVis(0.95, 0.65);
      if (c.push(lm, w, i * FRAME_MS)) counted += 1;
    }

    // Without mid-rep side freeze, flipping to 170° mid-rep would split 1 rep into 2!
    expect(counted).toBe(1);
  });
});

describe('analyser — incline bench ready & post-set stuck guard', () => {
  const pt = (x: number, y: number, visibility = 0.95): Landmark => ({ x, y, visibility });
  const hidden = (): Landmark => ({ x: 0, y: 1.2, visibility: 0 });

  function makeInclineBenchPose(elbowDeg: number, inclineDeg: number): Landmark[] {
    const lm: Landmark[] = Array.from({ length: 33 }, () => hidden());
    const hip = { x: 0.62, y: 0.68 };
    const torso = 0.28;
    const rad = inclineDeg * DEG;
    const sh = { x: hip.x - torso * Math.cos(rad), y: hip.y - torso * Math.sin(rad) };
    const ua = 0.15;
    const fa = 0.15;
    const half = (180 - elbowDeg) * 0.5 * DEG;
    const el = { x: sh.x + ua * Math.sin(half), y: sh.y - ua * Math.cos(half) };
    const wr = { x: sh.x, y: el.y - fa * Math.cos(half) };
    const put = (dx: number, s: number, e: number, w: number, h: number) => {
      lm[s] = pt(sh.x + dx, sh.y);
      lm[e] = pt(el.x + dx, el.y);
      lm[w] = pt(wr.x + dx, wr.y);
      lm[h] = pt(hip.x + dx, hip.y);
    };
    put(0, 11, 13, 15, 23);
    put(0.01, 12, 14, 16, 24);
    lm[0] = pt(sh.x - 0.06, sh.y - 0.06);
    return lm;
  }

  it('qualifies 54° incline bench press for full 2D coaching and never flips to anyMode after reps', () => {
    const a = createAnalyser({ width: 1000, height: 1000, kind: 'bench' });
    const events: FormEvent[] = [];
    let t = 0;

    // Hold ready on a 54° incline bench (previously rejected by horiz < 50)
    for (let i = 0; i < 16; i++) {
      events.push(...a.step(makeInclineBenchPose(165, 54), t));
      t += FRAME_MS;
    }
    expect(a.framingReady).toBe(true);
    expect(a.oblique3d).toBe(false);

    // Complete 1 controlled clean rep
    for (let i = 0; i <= 40; i++) {
      const deg = 165 - 85 * Math.sin((Math.PI * i) / 40);
      events.push(...a.step(makeInclineBenchPose(deg, 54), t));
      t += FRAME_MS;
    }
    for (let i = 0; i < 6; i++) {
      events.push(...a.step(makeInclineBenchPose(165, 54), t));
      t += FRAME_MS;
    }

    // Now lose hips for > 2s (standing up / exiting) with 3D world visible -> must NOT corrupt judged set!
    for (let i = 0; i < 75; i++) {
      const noHips = makeInclineBenchPose(165, 54).map((p, idx) =>
        idx === 23 || idx === 24 ? hidden() : p
      );
      events.push(...a.step(noHips, t, worldWithElbow(165)));
      t += FRAME_MS;
    }

    const setEv = a.endSet().find((e) => e.type === 'set');
    expect(setEv?.type === 'set' && setEv.mode === 'reps' && setEv.reps).toBe(1);
    expect(setEv?.type === 'set' && setEv.mode === 'reps' && setEv.judged).toBe(true);
    expect(setEv?.text).not.toContain('ספירה בלבד');
  });

  it('allows MediaPipe 3D oblique bench compression (153°) without false lockout while catching < 142°', () => {
    const rotateY = (p: { x: number; y: number; z: number }, yawDeg: number) => {
      const rad = yawDeg * DEG;
      const c = Math.cos(rad);
      const s = Math.sin(rad);
      return { x: p.x * c + p.z * s, y: p.y, z: -p.x * s + p.z * c };
    };
    const makeObliqueBench = (elbowDeg: number) => {
      const world = Array.from({ length: 33 }, () => ({ x: 0, y: 0, z: 0 }));
      const ua = 0.3;
      const fa = 0.28;
      const a = Math.PI - elbowDeg * DEG;
      for (const [xSign, sIdx, eIdx, wIdx, hIdx] of [
        [-1, 11, 13, 15, 23],
        [1, 12, 14, 16, 24],
      ] as const) {
        const sh = { x: xSign * 0.2, y: 0, z: -0.25 };
        const hip = { x: xSign * 0.14, y: 0.02, z: 0.25 };
        const el = { x: sh.x, y: sh.y - ua, z: sh.z };
        const wr = { x: el.x, y: el.y - fa * Math.cos(a), z: el.z + fa * Math.sin(a) };
        world[sIdx] = rotateY(sh, 40);
        world[eIdx] = rotateY(el, 40);
        world[wIdx] = rotateY(wr, 40);
        world[hIdx] = rotateY(hip, 40);
      }
      // Arms-up 2D landmarks matching oblique view (wrists above shoulders, hips visible)
      const lm: Landmark[] = Array.from({ length: 33 }, () => hidden());
      for (const idx of [11, 12, 13, 14, 15, 16, 23, 24]) {
        const p = world[idx]!;
        lm[idx] = pt(0.5 + p.x * 0.45, 0.6 + p.y * 0.45, 0.95);
      }
      return { lm, world };
    };

    // Case 1: compressed 3D top lockout at 153° -> 0 lockout faults
    const clean = createAnalyser({ width: 1000, height: 1000, kind: 'bench' });
    const cleanEvents: FormEvent[] = [];
    let t = 0;
    for (let i = 0; i < 55; i++) {
      const f = makeObliqueBench(153);
      cleanEvents.push(...clean.step(f.lm, t, f.world));
      t += FRAME_MS;
    }
    expect(clean.oblique3d).toBe(true);
    for (let i = 0; i <= 45; i++) {
      const deg = 153 - 80 * Math.sin((Math.PI * i) / 45);
      const f = makeObliqueBench(deg);
      cleanEvents.push(...clean.step(f.lm, t, f.world));
      t += FRAME_MS;
    }
    for (let i = 0; i < 6; i++) {
      const f = makeObliqueBench(153);
      cleanEvents.push(...clean.step(f.lm, t, f.world));
      t += FRAME_MS;
    }
    const cleanReps = cleanEvents.filter(
      (e): e is Extract<FormEvent, { type: 'rep' }> => e.type === 'rep'
    );
    expect(cleanReps).toHaveLength(1);
    expect(cleanReps[0]?.faults).toEqual([]);

    // Case 2: genuinely short 3D top lockout at 132° (< 142°) -> lockout fault
    const short = createAnalyser({ width: 1000, height: 1000, kind: 'bench' });
    const shortEvents: FormEvent[] = [];
    t = 0;
    for (let i = 0; i < 55; i++) {
      const f = makeObliqueBench(132);
      shortEvents.push(...short.step(f.lm, t, f.world));
      t += FRAME_MS;
    }
    for (let i = 0; i <= 45; i++) {
      const deg = 132 - 70 * Math.sin((Math.PI * i) / 45);
      const f = makeObliqueBench(deg);
      shortEvents.push(...short.step(f.lm, t, f.world));
      t += FRAME_MS;
    }
    for (let i = 0; i < 6; i++) {
      const f = makeObliqueBench(132);
      shortEvents.push(...short.step(f.lm, t, f.world));
      t += FRAME_MS;
    }
    const shortReps = shortEvents.filter(
      (e): e is Extract<FormEvent, { type: 'rep' }> => e.type === 'rep'
    );
    expect(shortReps).toHaveLength(1);
    expect(shortReps[0]?.faults).toContain('lockout');
  });
});
