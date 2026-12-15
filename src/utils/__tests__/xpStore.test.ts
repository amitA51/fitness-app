import { beforeEach, describe, expect, it } from 'vitest';
import { awardSessionXp, getTotalXp } from '../xpStore';

describe('xpStore', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('starts at zero', () => {
    expect(getTotalXp()).toBe(0);
  });

  it('awards XP and reports the new total', () => {
    const total = awardSessionXp(120, 's1');
    expect(total).toBe(120);
    expect(getTotalXp()).toBe(120);
  });

  it('never double-counts the same session id', () => {
    awardSessionXp(120, 's1');
    awardSessionXp(120, 's1');
    expect(getTotalXp()).toBe(120);
  });

  it('counts distinct sessions separately', () => {
    awardSessionXp(120, 's1');
    awardSessionXp(80, 's2');
    expect(getTotalXp()).toBe(200);
  });

  it('ignores zero/negative/non-finite awards without corrupting storage', () => {
    awardSessionXp(100, 'valid');
    awardSessionXp(0, 's1');
    awardSessionXp(-50, 's2');
    awardSessionXp(Number.NaN, 's3');
    awardSessionXp(Number.POSITIVE_INFINITY, 's4');
    expect(getTotalXp()).toBe(100);
  });

  it('recovers gracefully when seen-sessions storage is corrupted to non-array JSON', () => {
    localStorage.setItem('gamification_xp_sessions', '{"corrupted":true}');
    expect(awardSessionXp(75, 's1')).toBe(75);
    expect(getTotalXp()).toBe(75);
  });
});
