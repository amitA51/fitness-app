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
  it('names the next working set', () => {
    expect(cameraSetLabel(base)).toBe('סט 2 מתוך 4');
  });

  it('counts warm-ups on their own', () => {
    expect(cameraSetLabel({ ...base, isWarmup: true, warmupDone: 0, warmupTotal: 2 })).toBe(
      'חימום 1 מתוך 2'
    );
  });

  it('says when every set is done', () => {
    expect(cameraSetLabel({ ...base, isComplete: true, workingDone: 4 })).toBe('כל הסטים הושלמו');
  });
});
