import { beforeEach, describe, expect, it } from 'vitest';
import { type FormCheckEntry, saveFormCheck } from '../history';
import type { RuleId } from '../rules';
import { checksDuring, reviewChecks, reviewLines } from '../workoutReview';

beforeEach(() => localStorage.clear());

const set = (
  at: string,
  exercise: string,
  repFaults: RuleId[][],
  extra: Partial<FormCheckEntry> = {}
): FormCheckEntry => ({
  at,
  exercise,
  source: 'live',
  reps: repFaults.length,
  result: '',
  faults: [...new Set(repFaults.flat())],
  repFaults,
  judged: true,
  unclear: 0,
  ...extra,
});
const clean = (n: number): RuleId[][] => Array.from({ length: n }, () => []);

describe('what the camera saw in a workout', () => {
  it('sums up each exercise: sets, clean reps, repeated faults, and the last set’s pace', () => {
    const reviews = reviewChecks([
      set('2026-12-14T10:00:00Z', 'סקוואט', clean(8)),
      set('2026-12-14T10:03:00Z', 'סקוואט', [...clean(6), ['depth'], ['depth']]),
      set('2026-12-14T10:06:00Z', 'סקוואט', [...clean(5), ['depth', 'lean']], {
        repS: [1.5, 1.6, 1.7, 1.9, 2.1, 2.3],
      }),
      set('2026-12-14T10:10:00Z', 'לחיצת חזה', clean(8), { judged: false }),
    ]);
    expect(reviews.map((r) => r.exercise)).toEqual(['סקוואט', 'לחיצת חזה']);
    const [squat, bench] = reviews;
    expect(squat).toMatchObject({
      amounts: [8, 8, 6],
      judgedReps: 22,
      cleanReps: 19,
      faults: [
        { id: 'depth', count: 3, sets: [2, 3] },
        { id: 'lean', count: 1, sets: [3] },
      ],
    });
    expect(bench).toMatchObject({ amounts: [8], judgedReps: 0, countOnlySets: [1] });
    expect(reviewLines(reviews)).toEqual([
      '• סקוואט: 3 סטים: 8·8·6 חזרות. 19 מתוך 22 חזרות בלי הערות. לא עמוק — 3 חזרות (סטים 2 ו־3). נטייה קדימה — חזרה אחת (סט 3). בסט האחרון החזרות האטו ב־42% — קרוב לכישלון',
      '• לחיצת חזה: סט אחד: 8 חזרות. סט 1: רק ספירה — מהזווית שצולמה הטכניקה לא נבדקת',
    ]);
  });

  it('numbers sets as in the workout and leaves warm-ups out', () => {
    const reviews = reviewChecks([
      set('2026-12-14T10:00:00Z', 'סקוואט', clean(5), { warmup: true }),
      set('2026-12-14T10:03:00Z', 'סקוואט', [['depth'], ...clean(7)], { set: 2 }),
      set('2026-12-14T10:09:00Z', 'סקוואט', clean(8), { set: 4 }),
      set('2026-12-14T10:12:00Z', 'לחיצת חזה', clean(10), { warmup: true }),
    ]);
    expect(reviews).toHaveLength(1);
    expect(reviews[0]).toMatchObject({
      amounts: [8, 8],
      judgedReps: 16,
      faults: [{ id: 'depth', count: 1, sets: [2] }],
    });
  });

  it('does not call unclear reps clean', () => {
    const [r] = reviewChecks([set('2026-12-14T10:00:00Z', 'סקוואט', clean(8), { unclear: 2 })]);
    expect(r).toMatchObject({ judgedReps: 6, cleanReps: 6 });
  });

  it('takes the live checks saved during the workout (and a few minutes after)', () => {
    saveFormCheck(set('2026-12-14T09:00:00Z', 'סקוואט', clean(5))); // before
    saveFormCheck(set('2026-12-14T10:05:00Z', 'סקוואט', clean(8)));
    saveFormCheck(set('2026-12-14T10:58:00Z', 'סקוואט', clean(7))); // just after the end
    saveFormCheck({ ...set('2026-12-14T10:20:00Z', 'סקוואט', clean(6)), source: 'video' });
    saveFormCheck(set('2026-12-14T12:00:00Z', 'סקוואט', clean(4))); // long after
    const during = checksDuring('2026-12-14T10:00:00Z', '2026-12-14T10:55:00Z');
    expect(during.map((e) => e.reps)).toEqual([8, 7]);
    expect(checksDuring(undefined, null)).toEqual([]);
  });
});
