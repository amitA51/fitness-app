import { describe, expect, it } from 'vitest';
import { type StrengthSnapshotEntry, progressAnswer } from '../progressMetrics';

const entry = (
  exerciseName: string,
  delta: number | null,
  sessionCount = 6
): StrengthSnapshotEntry => ({
  exerciseName,
  e1RM: 100,
  delta,
  sessionCount,
});

describe('progressAnswer', () => {
  it('returns null when no lift has an earlier window to compare with', () => {
    expect(progressAnswer([])).toBeNull();
    expect(progressAnswer([entry('Squat', null)])).toBeNull();
  });

  it('names the biggest gain when every compared lift went up', () => {
    expect(
      progressAnswer([entry('Bench', 5), entry('Deadlift', 13), entry('Squat', null)])
    ).toEqual({ kind: 'progressing', exerciseName: 'Deadlift', deltaKg: 13 });
  });

  it('names the most-trained lift that did not go up, and counts the others that did', () => {
    expect(
      progressAnswer([entry('Squat', 10, 9), entry('Bench', 0, 8), entry('Row', -5, 4)])
    ).toEqual({ kind: 'stalled', exerciseName: 'Bench', deltaKg: 0, othersUp: 1 });
  });

  it('treats a drop as stalled with the signed change', () => {
    expect(progressAnswer([entry('Row', -5)])).toEqual({
      kind: 'stalled',
      exerciseName: 'Row',
      deltaKg: -5,
      othersUp: 0,
    });
  });
});
