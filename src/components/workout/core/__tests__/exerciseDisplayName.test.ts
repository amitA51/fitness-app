import { describe, expect, it } from 'vitest';
import { splitExerciseName } from '../exerciseDisplayName';

describe('splitExerciseName', () => {
  it('splits bilingual pipe catalog strings into Hebrew primary and English secondary', () => {
    expect(splitExerciseName('סקוואט | Back Squat')).toEqual({
      primary: 'סקוואט',
      secondary: 'Back Squat',
    });
  });

  it('joins extra pipe segments cleanly with middle dot', () => {
    expect(splitExerciseName('לחיצת חזה | Bench Press | Barbell')).toEqual({
      primary: 'לחיצת חזה',
      secondary: 'Bench Press · Barbell',
    });
  });

  it('returns plain exercise names with null secondary', () => {
    expect(splitExerciseName('לחיצת חזה עם מוט')).toEqual({
      primary: 'לחיצת חזה עם מוט',
      secondary: null,
    });
  });

  it('handles empty, whitespace, or degenerate pipe inputs safely', () => {
    expect(splitExerciseName('')).toEqual({
      primary: 'תרגיל ללא שם',
      secondary: null,
    });
    expect(splitExerciseName(null)).toEqual({
      primary: 'תרגיל ללא שם',
      secondary: null,
    });
    expect(splitExerciseName('סקוואט |   ')).toEqual({
      primary: 'סקוואט',
      secondary: null,
    });
  });
});
