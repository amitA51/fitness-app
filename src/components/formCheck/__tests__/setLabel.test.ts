import { describe, expect, it } from 'vitest';
import { cameraSetLabel } from '../setLabel';

const base = {
  isComplete: false,
  isWarmup: false,
  warmupDone: 0,
  warmupTotal: 0,
  workingDone: 1,
  workingTotal: 4,
};

describe('cameraSetLabel', () => {
  it('names the next working set and its weight', () => {
    expect(cameraSetLabel({ ...base, weight: 60 })).toBe('סט 2 מתוך 4 · 60 ק״ג');
  });

  it('leaves the weight out for a bodyweight set', () => {
    expect(cameraSetLabel({ ...base, weight: 0 })).toBe('סט 2 מתוך 4');
  });

  it('counts warm-ups on their own', () => {
    expect(
      cameraSetLabel({ ...base, isWarmup: true, warmupDone: 0, warmupTotal: 2, weight: 40 })
    ).toBe('חימום 1 מתוך 2 · 40 ק״ג');
  });

  it('says when every set is done', () => {
    expect(cameraSetLabel({ ...base, isComplete: true, workingDone: 4, weight: 60 })).toBe(
      'כל הסטים הושלמו'
    );
  });
});
