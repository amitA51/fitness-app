import { describe, expect, it } from 'vitest';
import type { WorkoutExercise } from '../../../../types';
import { sessionRowTitle } from '../tabs/trainingUtils';

// T-158: every strength session in "אימונים אחרונים" read "אימון · <date>" with
// the date repeated under it, so leg day and upper-body day looked the same.

const ex = (exerciseName: string): WorkoutExercise => ({
  id: `e-${exerciseName}`,
  exerciseId: exerciseName,
  exerciseName,
  targetMuscle: '',
  sets: [],
  notes: '',
  restSeconds: 90,
  isCompleted: true,
  order: 0,
});

/** The title isolates the exercise name (FSI…PDI) so a Latin name keeps its place. */
const iso = (name: string) => `\u2068${name}\u2069`;

describe('sessionRowTitle', () => {
  it('names the first exercise in Hebrew and counts the rest', () => {
    const exercises = [
      ex('סקוואט במוט | Barbell Squat'),
      ex('דדליפט | Deadlift'),
      ex('לאנג׳ | Lunge'),
      ex('פשיטת ברכיים | Leg Extension'),
    ];
    expect(sessionRowTitle({ notes: '', exercises }, null)).toBe(`${iso('סקוואט במוט')} ועוד 3`);
  });

  it('shows just the name for a one-exercise session', () => {
    expect(sessionRowTitle({ notes: '', exercises: [ex('לחיצת חזה | Bench Press')] }, null)).toBe(
      iso('לחיצת חזה')
    );
  });

  it('never repeats the date (it lives in the line below)', () => {
    const title = sessionRowTitle({ notes: '', exercises: [ex('חתירה | Row')] }, null);
    expect(title).not.toMatch(/\d{1,2}\/\d{1,2}/);
    expect(title).not.toContain('·');
  });

  it("keeps the coach's own note as the title", () => {
    expect(sessionRowTitle({ notes: '  אימון רגליים  ', exercises: [ex('סקוואט')] }, null)).toBe(
      'אימון רגליים'
    );
  });

  it('reads a run as its activity', () => {
    expect(sessionRowTitle({ notes: '', exercises: [ex('ריצה | Running')] }, 'ריצה')).toBe('ריצה');
  });

  it('falls back to "אימון" when there is nothing to name', () => {
    expect(sessionRowTitle({ notes: '', exercises: [] }, null)).toBe('אימון');
    expect(sessionRowTitle({ notes: '', exercises: [ex('')] }, null)).toBe('אימון');
  });
});
