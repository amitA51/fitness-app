import { beforeEach, describe, expect, it } from 'vitest';
import { type FormEvent, type MovementPhase, createAnalyser } from '../analyser';
import type { Landmark } from '../geometry';
import {
  FORM_CHECK_CALIBRATION_KEY,
  MIN_CALIBRATION_REPS,
  type PersonalCalibration,
  clearPersonalCalibration,
  readAllCalibrations,
  readPersonalCalibration,
  recordSetCalibration,
} from '../personalCalibration';
import {
  type FrontPose,
  STAND,
  type SidePose,
  frontPose,
  frontSquatRep,
  plankPose,
  sidePose,
  squatRep,
} from './syntheticPose';

const FRAME_MS = 33;
const DEG = Math.PI / 180;
const DEEP: SidePose = { shin: 40, thigh: 100, torso: 40 };
const SHALLOW: SidePose = { shin: 24, thigh: 60, torso: 30 };

const pt = (x: number, y: number, visibility = 0.95): Landmark => ({ x, y, visibility });

/** Side-view supine/inclined press or skullcrusher skeleton. */
function makeBenchOrSkullPose(elbowDeg: number, inclineDeg = 0): Landmark[] {
  const lm: Landmark[] = Array.from({ length: 33 }, () => pt(0.5, 0.5, 0));
  const hip = { x: 0.65, y: 0.68 };
  const torso = 0.28;
  const rad = inclineDeg * DEG;
  const sh = { x: hip.x - torso * Math.cos(rad), y: hip.y - torso * Math.sin(rad) };
  const ua = 0.15;
  const fa = 0.15;
  const half = (180 - elbowDeg) * 0.5 * DEG;
  const el = { x: sh.x + ua * Math.sin(half), y: sh.y - ua * Math.cos(half) };
  const wr = { x: sh.x, y: el.y - fa * Math.cos(half) };
  const put = (dx: number, s: number, e: number, w: number, h: number, ear: number) => {
    lm[s] = pt(sh.x + dx, sh.y);
    lm[e] = pt(el.x + dx, el.y);
    lm[w] = pt(wr.x + dx, wr.y);
    lm[h] = pt(hip.x + dx, hip.y);
    lm[ear] = pt(sh.x + dx - 0.06, sh.y - 0.03);
  };
  put(0, 11, 13, 15, 23, 7);
  put(0.008, 12, 14, 16, 24, 8);
  lm[0] = pt(sh.x - 0.08, sh.y - 0.05);
  return lm;
}

/** Side-view inclined skullcrusher skeleton (upper arm fixed vertical, forearm hinges at elbow). */
function makeSkullPose(elbowDeg: number, inclineDeg = 42): Landmark[] {
  const lm: Landmark[] = Array.from({ length: 33 }, () => pt(0.5, 0.5, 0));
  const hip = { x: 0.65, y: 0.68 };
  const torso = 0.28;
  const rad = inclineDeg * DEG;
  const sh = { x: hip.x - torso * Math.cos(rad), y: hip.y - torso * Math.sin(rad) };
  const ua = 0.15;
  const fa = 0.15;
  // Upper arm points straight up (-y) from shoulder; forearm hinges by elbowDeg.
  const el = { x: sh.x, y: sh.y - ua };
  const flex = (180 - elbowDeg) * DEG;
  const wr = { x: el.x - fa * Math.sin(flex), y: el.y - fa * Math.cos(flex) };
  const put = (dx: number, s: number, e: number, w: number, h: number, ear: number) => {
    lm[s] = pt(sh.x + dx, sh.y);
    lm[e] = pt(el.x + dx, el.y);
    lm[w] = pt(wr.x + dx, wr.y);
    lm[h] = pt(hip.x + dx, hip.y);
    lm[ear] = pt(sh.x + dx - 0.06, sh.y - 0.03);
  };
  put(0, 11, 13, 15, 23, 7);
  put(0.008, 12, 14, 16, 24, 8);
  lm[0] = pt(sh.x - 0.08, sh.y - 0.05);
  return lm;
}

/** Side-view pushup skeleton with straight body line and given elbow angle. */
function makePushupPose(elbowDeg: number): Landmark[] {
  const lm: Landmark[] = Array.from({ length: 33 }, () => pt(0.5, 0.5));
  const ua = 0.14;
  const fa = 0.14;
  const half = (180 - elbowDeg) * 0.5 * DEG;
  const wr = { x: 0.26, y: 0.8 };
  const el = { x: wr.x + fa * Math.sin(half), y: wr.y - fa * Math.cos(half) };
  const sh = { x: wr.x, y: el.y - ua * Math.cos(half) };
  const ank = { x: 0.86, y: 0.8 };
  const hip = { x: (sh.x + ank.x) / 2, y: (sh.y + ank.y) / 2 };
  const knee = { x: (hip.x + ank.x) / 2, y: (hip.y + ank.y) / 2 };
  const put = (dx: number, s: number, e: number, w: number, h: number, k: number, a: number) => {
    lm[s] = pt(sh.x + dx, sh.y);
    lm[e] = pt(el.x + dx, el.y);
    lm[w] = pt(wr.x + dx, wr.y);
    lm[h] = pt(hip.x + dx, hip.y);
    lm[k] = pt(knee.x + dx, knee.y);
    lm[a] = pt(ank.x + dx, ank.y);
  };
  put(0, 11, 13, 15, 23, 25, 27);
  put(0.008, 12, 14, 16, 24, 26, 28);
  lm[0] = pt(sh.x - 0.06, sh.y - 0.03);
  return lm;
}

/** Front-view upper-body skeleton for raises & shrugs. */
function makeRaisePose(liftFrac: number, earGapScale = 1): Landmark[] {
  const lm: Landmark[] = Array.from({ length: 33 }, () => pt(0.5, 0.5));
  const shY = 0.36;
  const earY = shY - 0.12 * earGapScale;
  const armLen = 0.24;
  const dy = -liftFrac * armLen;
  const dx = Math.sqrt(Math.max(0.0001, armLen * armLen - dy * dy));
  const put = (sign: -1 | 1, ear: number, s: number, e: number, w: number, h: number) => {
    const sx = 0.5 + sign * 0.14;
    lm[ear] = pt(0.5 + sign * 0.05, earY);
    lm[s] = pt(sx, shY);
    lm[e] = pt(sx + sign * dx * 0.5, shY + dy * 0.5);
    lm[w] = pt(sx + sign * dx, shY + dy);
    lm[h] = pt(0.5 + sign * 0.09, 0.68);
  };
  put(-1, 7, 11, 13, 15, 23);
  put(1, 8, 12, 14, 16, 24);
  lm[0] = pt(0.5, earY - 0.02);
  return lm;
}

/** Side-view prone leg-curl pose with configurable knee angle and hip height. */
function makeLegCurlPose(kneeDeg: number, hipY = 0.62): Landmark[] {
  const lm: Landmark[] = Array.from({ length: 33 }, () => pt(0.5, 0.5));
  const sh = { x: 0.14, y: 0.62 };
  const hip = { x: 0.36, y: hipY };
  const thigh = 0.22;
  const shin = 0.22;
  const knee = { x: hip.x + thigh, y: 0.62 };
  const rad = kneeDeg * DEG;
  const ankle = {
    x: knee.x - shin * Math.cos(rad),
    y: knee.y - shin * Math.sin(rad),
  };
  const put = (dx: number, s: number, h: number, k: number, a: number) => {
    lm[s] = pt(sh.x + dx, sh.y);
    lm[h] = pt(hip.x + dx, hip.y);
    lm[k] = pt(knee.x + dx, knee.y);
    lm[a] = pt(ankle.x + dx, ankle.y);
  };
  put(0, 11, 23, 25, 27);
  put(0.008, 12, 24, 26, 28);
  lm[0] = pt(sh.x - 0.06, sh.y - 0.02);
  return lm;
}

/** Side-view rear-delt fly pose with configurable torso lean and arm lift. */
function makeFlyPose(torsoLeanDeg: number, liftFrac: number, armScale = 1): Landmark[] {
  const lm: Landmark[] = Array.from({ length: 33 }, () => pt(0.5, 0.5));
  const hip = { x: 0.44, y: 0.62 };
  const torso = 0.26;
  const sh = {
    x: hip.x + torso * Math.sin(torsoLeanDeg * DEG),
    y: hip.y - torso * Math.cos(torsoLeanDeg * DEG),
  };
  const ua = 0.13 * armScale;
  const fa = 0.13 * armScale;
  const armLen = ua + fa;
  const dy = -liftFrac * armLen;
  const dx = Math.sqrt(Math.max(0.0001, armLen * armLen - dy * dy));
  const el = { x: sh.x + dx * 0.5, y: sh.y + dy * 0.5 };
  const wr = { x: sh.x + dx, y: sh.y + dy };
  const put = (dxOff: number, s: number, e: number, w: number, h: number) => {
    lm[s] = pt(sh.x + dxOff, sh.y);
    lm[e] = pt(el.x + dxOff, el.y);
    lm[w] = pt(wr.x + dxOff, wr.y);
    lm[h] = pt(hip.x + dxOff, hip.y);
  };
  put(0, 11, 13, 15, 23);
  put(0.008, 12, 14, 16, 24);
  lm[0] = pt(sh.x + 0.05, sh.y - 0.04);
  return lm;
}

/** Side-view calf raise pose with configurable knee bend and heel lift. */
function makeCalfPose(kneeDeg: number, heelLift = 0): Landmark[] {
  const lm: Landmark[] = Array.from({ length: 33 }, () => pt(0.5, 0.5));
  const ankle = { x: 0.5, y: 0.84 - heelLift };
  const shin = 0.2;
  const thigh = 0.2;
  const knee = { x: ankle.x, y: ankle.y - shin };
  const bendRad = (180 - kneeDeg) * DEG;
  const hip = {
    x: knee.x - thigh * Math.sin(bendRad),
    y: knee.y - thigh * Math.cos(bendRad),
  };
  const sh = { x: hip.x, y: hip.y - 0.24 };
  const put = (
    dx: number,
    s: number,
    h: number,
    k: number,
    a: number,
    heel: number,
    toe: number
  ) => {
    lm[s] = pt(sh.x + dx, sh.y);
    lm[h] = pt(hip.x + dx, hip.y);
    lm[k] = pt(knee.x + dx, knee.y);
    lm[a] = pt(ankle.x + dx, ankle.y);
    lm[heel] = pt(ankle.x + dx - 0.03, 0.88 - heelLift);
    lm[toe] = pt(ankle.x + dx + 0.06, 0.885);
  };
  put(0, 11, 23, 25, 27, 29, 31);
  put(0.008, 12, 24, 26, 28, 30, 32);
  lm[0] = pt(sh.x + 0.03, sh.y - 0.07);
  return lm;
}

beforeEach(() => localStorage.clear());

describe('formCheck/personalCalibration — persistence & EMA blending', () => {
  it('stores initial clean set (>= 3 reps) and blends subsequent sets with EMA', () => {
    const first = recordSetCalibration(
      'bench',
      {
        restAngle: 170.04,
        bottomAngle: 52.06,
        avgEccentricMs: 1200,
        avgConcentricMs: 800,
        cleanReps: 5,
      },
      '2026-12-16T10:00:00Z'
    );
    expect(first).toEqual({
      kind: 'bench',
      restAngle: 170,
      bottomAngle: 52.1,
      typicalEccentricMs: 1200,
      typicalConcentricMs: 800,
      samples: 1,
      updatedAt: '2026-12-16T10:00:00Z',
    });

    // Second set blends with EMA alpha = 0.35 (0.65 * old + 0.35 * next)
    const second = recordSetCalibration(
      'bench',
      {
        restAngle: 160,
        bottomAngle: 62,
        avgEccentricMs: 1400,
        avgConcentricMs: 1000,
        cleanReps: 4,
      },
      '2026-12-16T10:15:00Z'
    );
    expect(second).toEqual({
      kind: 'bench',
      restAngle: 166.5,
      bottomAngle: 55.6,
      typicalEccentricMs: 1270,
      typicalConcentricMs: 870,
      samples: 2,
      updatedAt: '2026-12-16T10:15:00Z',
    });
    expect(readPersonalCalibration('bench')).toEqual(second);
  });

  it('ignores samples with fewer than MIN_CALIBRATION_REPS or invalid numbers', () => {
    expect(MIN_CALIBRATION_REPS).toBe(3);
    expect(
      recordSetCalibration('squat', {
        restAngle: 176,
        bottomAngle: 70,
        avgEccentricMs: 1000,
        avgConcentricMs: 900,
        cleanReps: 2,
      })
    ).toBeNull();
    expect(
      recordSetCalibration('squat', {
        restAngle: Number.NaN,
        bottomAngle: 70,
        avgEccentricMs: 1000,
        avgConcentricMs: 900,
        cleanReps: 5,
      })
    ).toBeNull();
    expect(recordSetCalibration('squat', null)).toBeNull();
    expect(readPersonalCalibration('squat')).toBeNull();
    expect(readAllCalibrations()).toEqual({});
  });

  it('survives corrupt JSON and drops malformed entries while keeping valid ones', () => {
    localStorage.setItem(FORM_CHECK_CALIBRATION_KEY, '{broken json');
    expect(readAllCalibrations()).toEqual({});
    expect(readPersonalCalibration('bench')).toBeNull();

    const validBench: PersonalCalibration = {
      kind: 'bench',
      restAngle: 168,
      bottomAngle: 55,
      typicalEccentricMs: 1100,
      typicalConcentricMs: 750,
      samples: 2,
      updatedAt: '2026-12-16T10:00:00Z',
    };
    localStorage.setItem(
      FORM_CHECK_CALIBRATION_KEY,
      JSON.stringify({
        bench: validBench,
        squat: { kind: 'wrong', restAngle: 170, samples: 1 },
        curl: { kind: 'curl', restAngle: 170, bottomAngle: 'bad', samples: 1 },
      })
    );
    expect(readAllCalibrations()).toEqual({ bench: validBench });
    expect(readPersonalCalibration('squat')).toBeNull();
  });

  it('supports per-kind clearing without affecting other exercises and full clear-all', () => {
    const sample = {
      restAngle: 170,
      bottomAngle: 60,
      avgEccentricMs: 1100,
      avgConcentricMs: 700,
      cleanReps: 4,
    };
    recordSetCalibration('bench', sample, '2026-12-16T10:00:00Z');
    recordSetCalibration('squat', sample, '2026-12-16T10:05:00Z');
    expect(Object.keys(readAllCalibrations()).sort()).toEqual(['bench', 'squat']);

    clearPersonalCalibration('bench');
    expect(readPersonalCalibration('bench')).toBeNull();
    expect(readPersonalCalibration('squat')).not.toBeNull();

    clearPersonalCalibration();
    expect(readAllCalibrations()).toEqual({});
    expect(localStorage.getItem(FORM_CHECK_CALIBRATION_KEY)).toBeNull();
  });
});

describe('analyser.movementPhase transitions', () => {
  it('transitions null -> idle -> eccentric -> concentric -> idle on side-view squat', () => {
    const a = createAnalyser({ width: 1000, height: 1000, kind: 'squat' });
    expect(a.movementPhase).toBeNull();

    let t = 0;
    const seen: (MovementPhase | null)[] = [a.movementPhase];
    const pushPhase = () => {
      const p = a.movementPhase;
      if (seen[seen.length - 1] !== p) seen.push(p);
    };

    // Ready warm-up frames
    for (let i = 0; i < 20; i++) {
      a.step(sidePose(STAND), t);
      pushPhase();
      t += FRAME_MS;
    }
    expect(a.movementPhase).toBe('idle');

    // One full squat rep + standing frames
    for (const p of [...squatRep(DEEP, 44), STAND, STAND]) {
      a.step(sidePose(p), t);
      pushPhase();
      t += FRAME_MS;
    }
    expect(seen).toEqual([null, 'idle', 'eccentric', 'concentric', 'idle']);

    a.endSet();
    expect(a.movementPhase).toBeNull();
  });

  it('transitions null -> idle -> eccentric -> concentric -> idle on cycle() bench press', () => {
    const a = createAnalyser({ width: 1000, height: 1000, kind: 'bench' });
    let t = 0;
    const seen: (MovementPhase | null)[] = [a.movementPhase];
    const pushPhase = () => {
      const p = a.movementPhase;
      if (seen[seen.length - 1] !== p) seen.push(p);
    };

    for (let i = 0; i < 16; i++) {
      a.step(makeBenchOrSkullPose(170), t);
      pushPhase();
      t += FRAME_MS;
    }
    for (let i = 0; i <= 44; i++) {
      const deg = 170 - 105 * Math.sin((Math.PI * i) / 44);
      a.step(makeBenchOrSkullPose(deg), t);
      pushPhase();
      t += FRAME_MS;
    }
    for (let i = 0; i < 6; i++) {
      a.step(makeBenchOrSkullPose(170), t);
      pushPhase();
      t += FRAME_MS;
    }

    expect(seen).toEqual([null, 'idle', 'eccentric', 'concentric', 'idle']);
  });

  it('always returns null for hold exercises like plank', () => {
    const a = createAnalyser({ width: 1000, height: 1000, kind: 'plank' });
    expect(a.movementPhase).toBeNull();
    let t = 0;
    for (let i = 0; i < 60; i++) {
      a.step(plankPose(0), t);
      expect(a.movementPhase).toBeNull();
      t += FRAME_MS;
    }
  });
});

describe('analyser.lastSetCalibration & personal calibration seeding', () => {
  it('produces lastSetCalibration after a clean 3+ rep squat set, preserves across endSet(), and clears on reset()', () => {
    const a = createAnalyser({ width: 1000, height: 1000, kind: 'squat' });
    expect(a.lastSetCalibration).toBeNull();

    let t = 0;
    for (let i = 0; i < 20; i++) {
      a.step(sidePose(STAND), t);
      t += FRAME_MS;
    }
    // 3 clean deep reps + 1 shallow faulty rep (should NOT be counted in cleanReps)
    for (const rep of [squatRep(DEEP), squatRep(DEEP), squatRep(DEEP), squatRep(SHALLOW)]) {
      for (const p of [...rep, STAND, STAND, STAND, STAND, STAND, STAND, STAND, STAND]) {
        a.step(sidePose(p), t);
        t += FRAME_MS;
      }
    }

    const setEvents = a.endSet();
    expect(setEvents.some((e) => e.type === 'set')).toBe(true);

    const cal = a.lastSetCalibration;
    expect(cal).not.toBeNull();
    expect(cal?.cleanReps).toBe(3);
    expect(cal?.restAngle).toBeGreaterThan(170);
    expect(cal?.bottomAngle).toBeLessThan(60);
    expect(cal?.avgEccentricMs).toBeGreaterThan(200);
    expect(cal?.avgConcentricMs).toBeGreaterThan(200);

    // Persists cleanly into personalCalibration storage
    const saved = recordSetCalibration('squat', cal, '2026-12-16T12:00:00Z');
    expect(saved?.samples).toBe(1);

    // Cleared on reset()
    a.reset();
    expect(a.lastSetCalibration).toBeNull();
  });

  it('seeds initial restRef on a fresh analyser from saved calibration and blends naturally with live peak', () => {
    // 1) Push-up depth gauge immediately reflects seeded restAngle BEFORE Rep #1 starts
    const unseededPush = createAnalyser({ width: 1000, height: 1000, kind: 'pushup' });
    const seededPush = createAnalyser({
      width: 1000,
      height: 1000,
      kind: 'pushup',
      calibration: {
        kind: 'pushup',
        restAngle: 172,
        bottomAngle: 82,
        typicalEccentricMs: 1100,
        typicalConcentricMs: 850,
        samples: 2,
        updatedAt: '2026-12-16T12:00:00Z',
      },
    });
    let t = 0;
    for (let i = 0; i < 16; i++) {
      const lm = makePushupPose(166);
      unseededPush.step(lm, t);
      seededPush.step(lm, t);
      t += FRAME_MS;
    }
    // Lower slightly to 140° (still above enter=110°, so restRef has not been overwritten yet)
    for (let i = 0; i < 4; i++) {
      const lm = makePushupPose(140);
      unseededPush.step(lm, t);
      seededPush.step(lm, t);
      t += FRAME_MS;
    }
    // Unseeded uses k.back=150 -> (150-140)/(150-90) ≈ 0.167; seeded uses 172 -> (172-140)/(172-90) ≈ 0.39
    expect(seededPush.depth ?? 0).toBeGreaterThan((unseededPush.depth ?? 0) + 0.15);

    // 2) Full round-trip on bench: record a 3-rep set, then seed a fresh analyser and verify natural blending
    const a1 = createAnalyser({ width: 1000, height: 1000, kind: 'bench' });
    t = 0;
    for (let i = 0; i < 16; i++) {
      a1.step(makeBenchOrSkullPose(154), t);
      t += FRAME_MS;
    }
    for (let r = 0; r < 3; r++) {
      for (let i = 0; i <= 48; i++) {
        const deg = 154 - 84 * Math.sin((Math.PI * i) / 48);
        a1.step(makeBenchOrSkullPose(deg), t);
        t += FRAME_MS;
      }
      for (let i = 0; i < 10; i++) {
        a1.step(makeBenchOrSkullPose(154), t);
        t += FRAME_MS;
      }
    }
    a1.endSet();
    expect(a1.lastSetCalibration?.cleanReps).toBe(3);
    const saved = recordSetCalibration('bench', a1.lastSetCalibration, '2026-12-16T12:10:00Z');
    expect(saved).not.toBeNull();
    expect(saved?.restAngle).toBeCloseTo(154, 0);

    // Seed fresh analyser with saved calibration (154°), then do 1 clean rep starting from 170°
    // Expected Rep #1 restRef = (154 + 170) / 2 = 162° (gently blended, NOT stale 154° and NOT unseeded 170°)
    const a2 = createAnalyser({
      width: 1000,
      height: 1000,
      kind: 'bench',
      calibration: readPersonalCalibration('bench'),
    });
    t = 0;
    for (let i = 0; i < 16; i++) {
      a2.step(makeBenchOrSkullPose(170), t);
      t += FRAME_MS;
    }
    for (let i = 0; i <= 48; i++) {
      const deg = 170 - 100 * Math.sin((Math.PI * i) / 48);
      a2.step(makeBenchOrSkullPose(deg), t);
      t += FRAME_MS;
    }
    for (let i = 0; i < 10; i++) {
      a2.step(makeBenchOrSkullPose(170), t);
      t += FRAME_MS;
    }
    a2.endSet();
    expect(a2.lastSetCalibration?.restAngle).toBeGreaterThan(158);
    expect(a2.lastSetCalibration?.restAngle).toBeLessThan(166);

    // 3) Incompatible calibration (restAngle on wrong side of enter=120°) is safely ignored
    const aBad = createAnalyser({
      width: 1000,
      height: 1000,
      kind: 'bench',
      calibration: {
        kind: 'bench',
        restAngle: 90,
        bottomAngle: 50,
        typicalEccentricMs: 1000,
        typicalConcentricMs: 800,
        samples: 2,
        updatedAt: '2026-12-16T12:00:00Z',
      },
    });
    t = 0;
    for (let i = 0; i < 16; i++) {
      aBad.step(makeBenchOrSkullPose(170), t);
      t += FRAME_MS;
    }
    for (let i = 0; i <= 48; i++) {
      const deg = 170 - 100 * Math.sin((Math.PI * i) / 48);
      aBad.step(makeBenchOrSkullPose(deg), t);
      t += FRAME_MS;
    }
    for (let i = 0; i < 10; i++) {
      aBad.step(makeBenchOrSkullPose(170), t);
      t += FRAME_MS;
    }
    aBad.endSet();
    expect(aBad.lastSetCalibration?.restAngle).toBeCloseTo(170, 0);
  });
});

describe('universal anti-jitter on non-cycle() paths (squatSide, squatFront, raise, shrugs)', () => {
  it('squatSide rejects 1-frame occlusion spikes while standing and mid-rep without phantom reps or splits', () => {
    const a = createAnalyser({ width: 1000, height: 1000, kind: 'squat' });
    const events: FormEvent[] = [];
    let t = 0;

    // Warm up standing
    for (let i = 0; i < 20; i++) {
      events.push(...a.step(sidePose(STAND), t));
      t += FRAME_MS;
    }

    // Inject isolated 1-frame deep spikes and alternating flicker while standing -> 0 phantom reps
    for (let i = 0; i < 24; i++) {
      const pose = i % 2 === 1 ? DEEP : STAND;
      events.push(...a.step(sidePose(pose), t));
      t += FRAME_MS;
    }
    expect(events.filter((e) => e.type === 'rep')).toHaveLength(0);

    // Hold steady stand, then perform 2 real deep squats with 1-frame STAND spikes injected mid-rep
    for (let i = 0; i < 6; i++) {
      events.push(...a.step(sidePose(STAND), t));
      t += FRAME_MS;
    }
    for (let r = 0; r < 2; r++) {
      const frames = squatRep(DEEP, 44);
      for (let i = 0; i < frames.length; i++) {
        // Inject 1-frame stand spike at the bottom & mid-ascent
        const pose = i === 18 || i === 28 ? STAND : (frames[i] ?? STAND);
        events.push(...a.step(sidePose(pose), t));
        t += FRAME_MS;
      }
      for (let i = 0; i < 10; i++) {
        events.push(...a.step(sidePose(STAND), t));
        t += FRAME_MS;
      }
    }

    const reps = events.filter((e): e is Extract<FormEvent, { type: 'rep' }> => e.type === 'rep');
    expect(reps).toHaveLength(2);
    expect(reps.flatMap((r) => r.faults)).toEqual([]);
  });

  it('raise rejects 1-frame wrist-occlusion spikes while resting and mid-rep', () => {
    const a = createAnalyser({ width: 1000, height: 1000, kind: 'raise' });
    const events: FormEvent[] = [];
    let t = 0;

    // Ready with arms down
    for (let i = 0; i < 16; i++) {
      events.push(...a.step(makeRaisePose(-0.9), t));
      t += FRAME_MS;
    }
    expect(a.framingReady).toBe(true);

    // Inject periodic 1-frame spike up to shoulder level while resting -> 0 phantom reps
    for (let i = 0; i < 24; i++) {
      const lift = i % 6 === 3 ? 0.05 : -0.9;
      events.push(...a.step(makeRaisePose(lift), t));
      t += FRAME_MS;
    }
    expect(events.filter((e) => e.type === 'rep')).toHaveLength(0);

    // Perform 2 clean lateral raises with 1-frame arm-drop glitches injected at peak
    for (let r = 0; r < 2; r++) {
      for (let i = 0; i <= 40; i++) {
        const smoothLift = -0.9 + 0.95 * Math.sin((Math.PI * i) / 40);
        const lift = i === 19 || i === 24 ? -0.92 : smoothLift;
        events.push(...a.step(makeRaisePose(lift), t));
        t += FRAME_MS;
      }
      for (let i = 0; i < 10; i++) {
        events.push(...a.step(makeRaisePose(-0.9), t));
        t += FRAME_MS;
      }
    }

    const reps = events.filter((e): e is Extract<FormEvent, { type: 'rep' }> => e.type === 'rep');
    expect(reps).toHaveLength(2);
    expect(reps.flatMap((r) => r.faults)).toEqual([]);
  });

  it('squatFront and shrugs reject 1-frame spikes and count exact clean reps', () => {
    // squatFront
    const sq = createAnalyser({ width: 1000, height: 1000, kind: 'squat' });
    const sqEvents: FormEvent[] = [];
    const standFront: FrontPose = { drop: 0, kneeW: 0.2, ankW: 0.3 };
    const bottomFront: FrontPose = { drop: 0.6, kneeW: 0.28, ankW: 0.3 };
    let t = 0;
    for (let i = 0; i < 20; i++) {
      sqEvents.push(...sq.step(frontPose(standFront), t));
      t += FRAME_MS;
    }
    // 1-frame drop spike while standing -> ignored
    for (let i = 0; i < 12; i++) {
      sqEvents.push(...sq.step(frontPose(i === 5 ? bottomFront : standFront), t));
      t += FRAME_MS;
    }
    expect(sqEvents.filter((e) => e.type === 'rep')).toHaveLength(0);
    // 1 clean front squat with 1-frame stand glitch mid-rep -> still 1 exact rep
    const fRep = frontSquatRep(0.28);
    for (let i = 0; i < fRep.length; i++) {
      const p = i === 20 ? standFront : (fRep[i] ?? standFront);
      sqEvents.push(...sq.step(frontPose(p), t));
      t += FRAME_MS;
    }
    for (let i = 0; i < 5; i++) {
      sqEvents.push(...sq.step(frontPose(standFront), t));
      t += FRAME_MS;
    }
    expect(sqEvents.filter((e) => e.type === 'rep')).toHaveLength(1);

    // shrugs
    const sh = createAnalyser({ width: 1000, height: 1000, kind: 'shrugs' });
    const shEvents: FormEvent[] = [];
    t = 0;
    for (let i = 0; i < 16; i++) {
      shEvents.push(...sh.step(makeRaisePose(-0.9, 1), t));
      t += FRAME_MS;
    }
    // 1-frame ear-shoulder glitch -> ignored
    for (let i = 0; i < 12; i++) {
      shEvents.push(...sh.step(makeRaisePose(-0.9, i === 4 ? 0.65 : 1), t));
      t += FRAME_MS;
    }
    expect(shEvents.filter((e) => e.type === 'rep')).toHaveLength(0);
    // 1 clean shrug with 1-frame relaxed glitch at peak -> 1 exact rep
    for (let i = 0; i <= 36; i++) {
      const scale = 1 - 0.3 * Math.sin((Math.PI * i) / 36);
      shEvents.push(...sh.step(makeRaisePose(-0.9, i === 18 ? 1 : scale), t));
      t += FRAME_MS;
    }
    for (let i = 0; i < 8; i++) {
      shEvents.push(...sh.step(makeRaisePose(-0.9, 1), t));
      t += FRAME_MS;
    }
    const shrugReps = shEvents.filter(
      (e): e is Extract<FormEvent, { type: 'rep' }> => e.type === 'rep'
    );
    expect(shrugReps).toHaveLength(1);
    expect(shrugReps[0]?.faults).toEqual([]);
  });
});

describe('kinds.ts — pre-ready baseline gating & widened skullcrusher incline', () => {
  it('legcurl does not poison baseHipY during pre-ready bent-knee frames', () => {
    const a = createAnalyser({ width: 1000, height: 1000, kind: 'legcurl' });
    const events: FormEvent[] = [];
    let t = 0;

    // Pre-ready setup frames with bent knees (< 135°) and hips much lower on screen (y = 0.78)
    for (let i = 0; i < 15; i++) {
      events.push(...a.step(makeLegCurlPose(90, 0.78), t));
      t += FRAME_MS;
    }
    expect(a.framingReady).toBe(false);

    // Lie down properly with straight legs (168°) and hips at y = 0.62
    for (let i = 0; i < 16; i++) {
      events.push(...a.step(makeLegCurlPose(168, 0.62), t));
      t += FRAME_MS;
    }
    expect(a.framingReady).toBe(true);

    // Perform a clean rep keeping hips steady at y = 0.62 -> zero false curlHip faults!
    for (let i = 0; i <= 40; i++) {
      const deg = 168 - 95 * Math.sin((Math.PI * i) / 40);
      events.push(...a.step(makeLegCurlPose(deg, 0.62), t));
      t += FRAME_MS;
    }
    for (let i = 0; i < 6; i++) {
      events.push(...a.step(makeLegCurlPose(168, 0.62), t));
      t += FRAME_MS;
    }
    const reps = events.filter((e): e is Extract<FormEvent, { type: 'rep' }> => e.type === 'rep');
    expect(reps).toHaveLength(1);
    expect(reps[0]?.faults).toEqual([]);
  });

  it('fly does not pollute arm baseline while standing upright before bending over', () => {
    const a = createAnalyser({ width: 1000, height: 1000, kind: 'fly' });
    const events: FormEvent[] = [];
    let t = 0;

    // Standing upright pre-ready frames with distorted 3x arm length -> must NOT pollute baseline
    for (let i = 0; i < 12; i++) {
      events.push(...a.step(makeFlyPose(10, -0.95, 2.5), t));
      t += FRAME_MS;
    }
    expect(a.framingReady).toBe(false);

    // Bend over into true fly start (lean = 60°, arms hanging at -0.95, normal armScale = 1)
    for (let i = 0; i < 16; i++) {
      events.push(...a.step(makeFlyPose(60, -0.95, 1), t));
      t += FRAME_MS;
    }
    expect(a.framingReady).toBe(true);

    // Complete 1 full fly rep -> metric reaches near 0 (not diluted by 2.5x pre-ready arm)
    for (let i = 0; i <= 40; i++) {
      const lift = -0.95 + 0.9 * Math.sin((Math.PI * i) / 40);
      events.push(...a.step(makeFlyPose(60, lift, 1), t));
      t += FRAME_MS;
    }
    for (let i = 0; i < 6; i++) {
      events.push(...a.step(makeFlyPose(60, -0.95, 1), t));
      t += FRAME_MS;
    }
    const reps = events.filter((e): e is Extract<FormEvent, { type: 'rep' }> => e.type === 'rep');
    expect(reps).toHaveLength(1);
    expect(reps[0]?.faults).toEqual([]);
  });

  it('calf does not pollute standing heel baseline during pre-ready bent-knee walking frames', () => {
    const a = createAnalyser({ width: 1000, height: 1000, kind: 'calf' });
    const events: FormEvent[] = [];
    let t = 0;

    // Pre-ready bent-knee stride with lifted heel -> must NOT corrupt baseline
    for (let i = 0; i < 12; i++) {
      events.push(...a.step(makeCalfPose(130, 0.06), t));
      t += FRAME_MS;
    }
    expect(a.framingReady).toBe(false);

    // Stand tall with flat feet
    for (let i = 0; i < 16; i++) {
      events.push(...a.step(makeCalfPose(176, 0), t));
      t += FRAME_MS;
    }
    expect(a.framingReady).toBe(true);

    // Complete 1 full calf raise
    for (let i = 0; i <= 40; i++) {
      const lift = 0.05 * Math.sin((Math.PI * i) / 40);
      events.push(...a.step(makeCalfPose(176, lift), t));
      t += FRAME_MS;
    }
    for (let i = 0; i < 6; i++) {
      events.push(...a.step(makeCalfPose(176, 0), t));
      t += FRAME_MS;
    }
    const reps = events.filter((e): e is Extract<FormEvent, { type: 'rep' }> => e.type === 'rep');
    expect(reps).toHaveLength(1);
    expect(reps[0]?.faults).toEqual([]);
  });

  it('lateral does not pollute hip baseline during pre-ready crouched frames', () => {
    const a = createAnalyser({ width: 1000, height: 1000, kind: 'lateral' });
    const events: FormEvent[] = [];
    let t = 0;
    const standFront: FrontPose = { drop: 0, kneeW: 0.24, ankW: 0.28 };
    // Bent-knee crouched pose (knee angle < 155°)
    const crouched = frontPose({ drop: 0.55, kneeW: 0.34, ankW: 0.28 }).map((p, i) =>
      i === 25 || i === 26 ? { ...p, x: i === 25 ? p.x - 0.12 : p.x + 0.12 } : p
    );

    for (let i = 0; i < 15; i++) {
      events.push(...a.step(crouched, t));
      t += FRAME_MS;
    }
    expect(a.framingReady).toBe(false);

    for (let i = 0; i < 16; i++) {
      events.push(...a.step(frontPose(standFront), t));
      t += FRAME_MS;
    }
    expect(a.framingReady).toBe(true);
    // Standing metric should sit near 0 (not negative from crouched baseline pollution)
    expect(Math.abs(a.metric ?? 1)).toBeLessThan(0.05);
  });

  it('skull qualifies slightly inclined (42°) skullcrushers cleanly', () => {
    const a = createAnalyser({ width: 1000, height: 1000, kind: 'skull' });
    const events: FormEvent[] = [];
    let t = 0;

    for (let i = 0; i < 16; i++) {
      events.push(...a.step(makeSkullPose(168, 42), t));
      t += FRAME_MS;
    }
    expect(a.framingReady).toBe(true);

    for (let i = 0; i <= 48; i++) {
      const deg = 168 - 90 * Math.sin((Math.PI * i) / 48);
      events.push(...a.step(makeSkullPose(deg, 42), t));
      t += FRAME_MS;
    }
    for (let i = 0; i < 8; i++) {
      events.push(...a.step(makeSkullPose(168, 42), t));
      t += FRAME_MS;
    }
    const reps = events.filter((e): e is Extract<FormEvent, { type: 'rep' }> => e.type === 'rep');
    expect(reps).toHaveLength(1);
    expect(reps[0]?.faults).toEqual([]);
  });
});
