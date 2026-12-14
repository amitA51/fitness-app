import { describe, expect, it } from 'vitest';
import type { Landmark } from '../geometry';
import { classifyView, createSideLock, createViewVote, missingHint, trimEdges } from '../tracking';

const body = (x: number, y: number, visibility = 0.9): Landmark[] =>
  Array.from({ length: 33 }, () => ({ x, y, visibility }));

describe('side lock', () => {
  const withSides = (l: number, r: number): Landmark[] => {
    const lm = body(0.5, 0.5, 0.5);
    for (const i of [11, 13, 15, 23]) lm[i] = { x: 0.5, y: 0.5, visibility: l };
    for (const i of [12, 14, 16, 24]) lm[i] = { x: 0.5, y: 0.5, visibility: r };
    return lm;
  };

  it('keeps the chosen side through brief flips in confidence', () => {
    const lock = createSideLock();
    expect(lock.pick(withSides(0.9, 0.6), ['s', 'e', 'w', 'h'], 0)).toBe('l');
    // One frame where the far side looks better: no switch.
    expect(lock.pick(withSides(0.6, 0.95), ['s', 'e', 'w', 'h'], 33)).toBe('l');
    expect(lock.pick(withSides(0.9, 0.6), ['s', 'e', 'w', 'h'], 66)).toBe('l');
  });

  it('switches when the other side stays clearly better (the trainee turned around)', () => {
    const lock = createSideLock();
    lock.pick(withSides(0.9, 0.5), ['s', 'e', 'w', 'h'], 0);
    let side = 'l';
    for (let t = 33; t < 800; t += 33)
      side = lock.pick(withSides(0.4, 0.95), ['s', 'e', 'w', 'h'], t);
    expect(side).toBe('r');
  });
});

describe('view vote', () => {
  it('classifies by shoulder width against torso length', () => {
    expect(classifyView(0.1, 0.5)).toBe('side');
    expect(classifyView(0.3, 0.5)).toBe('front');
    expect(classifyView(0.18, 0.5)).toBe('slant');
  });

  it('reports what most of the last second agreed on', () => {
    const v = createViewVote(1000);
    for (let t = 0; t < 1000; t += 100) v.push(t % 400 === 0 ? 'slant' : 'side', t);
    expect(v.top).toBe('side');
    expect(v.share('side')).toBeGreaterThanOrEqual(0.7);
  });
});

describe('missing body parts hint', () => {
  const seen = (p: Landmark | undefined) => !!p && p.visibility > 0.5 && p.y < 0.98;

  it('names the parts that fell off the bottom of the frame', () => {
    const lm = body(0.5, 0.5);
    for (const i of [25, 26, 27, 28]) lm[i] = { x: 0.5, y: 1.0, visibility: 0.2 };
    expect(missingHint(lm, ['s', 'h', 'k', 'a'], seen)).toBe(
      'לא רואה את הברכיים והקרסוליים — להתרחק קצת מהטלפון'
    );
  });

  it('says something is hiding a joint that is inside the frame', () => {
    const lm = body(0.5, 0.5);
    for (const i of [13, 14]) lm[i] = { x: 0.5, y: 0.5, visibility: 0.1 };
    expect(missingHint(lm, ['s', 'e', 'w'], seen)).toBe(
      'לא רואה טוב את המרפקים — אולי משהו מסתיר, או שחשוך מדי'
    );
  });

  it('is quiet when everything needed is seen', () => {
    expect(missingHint(body(0.5, 0.5), ['s', 'h'], seen)).toBeNull();
  });
});

describe('trimming the edges of a set (IronM §380)', () => {
  /** Reps ending at `ts`, each 1.5 s long unless `durations` says otherwise. */
  const reps = (ts: number[], fars: number[], durations: number[] = []) =>
    ts.map((t, i) => ({ start: t - (durations[i] ?? 1500), t, far: fars[i] ?? 60 }));

  it('drops a first "rep" long before the rest (picking the weights up)', () => {
    const log = reps([0, 9000, 11000, 13000, 15000, 17000], [60, 60, 60, 60, 60, 60]);
    expect(trimEdges(log)).toEqual([0]);
  });

  it('drops a last rep much shallower than the others (putting the weights down)', () => {
    const log = reps([0, 2000, 4000, 6000, 8000], [60, 58, 62, 60, 110]);
    expect(trimEdges(log)).toEqual([4]);
  });

  it('keeps a slow, grinding last rep that started right after the one before', () => {
    const log = reps(
      [0, 2000, 4000, 6000, 11500],
      [60, 60, 60, 60, 62],
      [1500, 1500, 1500, 1500, 5300]
    );
    expect(trimEdges(log)).toEqual([]);
  });

  it('leaves an even set and short sets alone', () => {
    expect(trimEdges(reps([0, 2000, 4000, 6000, 8000], [60, 60, 60, 60, 60]))).toEqual([]);
    expect(trimEdges(reps([0, 9000, 11000], [60, 60, 120]))).toEqual([]);
  });
});
