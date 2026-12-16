import { describe, expect, it, vi } from 'vitest';
import { getBUILT_IN_EXERCISES } from '../../../data/builtInExercises';
import { KIND_SETUP, SUPPORTED_EXERCISE_COUNT, formCheckKindFor } from '../moves';
import { formCheckReport, parseFormCheckReport, tempoInsight } from '../report';
import { RULE, RULES, holdSummary, joinHe, summary } from '../rules';
import type { RecordedRep, VideoResult } from '../session';
import { countWord, createVoice } from '../voice';

const englishOf = (name: string) => name.slice(name.lastIndexOf('|') + 1).trim();

describe('which exercises the camera supports', () => {
  it('maps catalog names by their English half and excludes cardio/sports', () => {
    expect(formCheckKindFor('סקוואט אחורי | Back Squat')).toBe('squat');
    expect(formCheckKindFor('Plank')).toBe('plank');
    expect(formCheckKindFor('לחיצת רגליים | Leg Press')).toBe('legpress');
    expect(formCheckKindFor('שחייה | Swimming')).toBeNull();
    expect(formCheckKindFor('ריצה | Running')).toBeNull();
    expect(formCheckKindFor('כדורגל | Soccer')).toBeNull();
    expect(formCheckKindFor(undefined)).toBeNull();
  });

  it('classifies custom Hebrew gym variations via fuzzy fallback', () => {
    expect(formCheckKindFor('סקוואט בולגרי עם משקולות יד')).toBe('split');
    expect(formCheckKindFor('פשיטת מרפקים בחבל ביד אחת')).toBe('pushdown');
    expect(formCheckKindFor('משיכת פולי אחיזה רחבה')).toBe('pulldown');
    expect(formCheckKindFor('לחיצת חזה בשיפוע חיובי במכונה')).toBe('bench');
  });

  it('only lists exercises that exist in our built-in catalog', () => {
    const catalog = new Set(
      getBUILT_IN_EXERCISES('2026-01-01T00:00:00Z').map((e) => englishOf(e.name ?? ''))
    );
    const mapped = [...catalog].filter((n) => formCheckKindFor(n));
    // Every mapped name resolves against the real catalog (no typos).
    expect(mapped).toHaveLength(SUPPORTED_EXERCISE_COUNT);
  });

  it('has a phone-placement tip for every family', () => {
    for (const setup of Object.values(KIND_SETUP)) expect(setup.tip.length).toBeGreaterThan(10);
  });
});

describe('rules and Hebrew summaries', () => {
  it('keeps spoken cues short enough to land between reps', () => {
    for (const r of RULES) expect(r.cue.split(' ').length).toBeLessThanOrEqual(3);
  });

  it('has unique ids', () => {
    expect(new Set(RULES.map((r) => r.id)).size).toBe(RULES.length);
  });

  it('joins Hebrew lists', () => {
    expect(joinHe([5])).toBe('5');
    expect(joinHe([5, 6])).toBe('5 ו־6');
    expect(joinHe([5, 6, 7])).toBe('5, 6 ו־7');
  });

  it('names only the most important fault in a set summary', () => {
    expect(summary(0, [])).toBe('');
    expect(summary(3, [[], [], []])).toBe('3 חזרות, כולן טובות');
    expect(summary(4, [['heel'], ['depth', 'heel'], [], ['depth']])).toBe(
      '4 חזרות. בחזרות 2 ו־4: לא עמוק'
    );
  });

  it('summarises a hold', () => {
    expect(holdSummary(45, { sag: 0, pike: 0 })).toBe('45 שניות בתנוחה טובה');
    expect(holdSummary(30, { sag: 2, pike: 1 })).toBe(
      '30 שניות. גב שוקע: 2 פעמים, אגן גבוה: פעם אחת'
    );
  });
});

describe('voice', () => {
  it('counts, then corrects, and stays silent when muted', () => {
    const speak = vi.fn();
    const v = createVoice(speak, 'cue');
    v.hear([
      {
        type: 'rep',
        n: 1,
        faults: [],
        detail: '',
        startedAt: 0,
        durationMs: 1000,
        unclear: false,
        judged: true,
      },
    ]);
    v.hear([
      {
        type: 'rep',
        n: 2,
        faults: ['depth'],
        detail: '',
        startedAt: 0,
        durationMs: 1000,
        unclear: false,
        judged: true,
      },
    ]);
    expect(speak).toHaveBeenNthCalledWith(1, 'אחת', false);
    expect(speak).toHaveBeenNthCalledWith(2, `שתיים, ${RULE.depth.cue}`, true);
    v.mode = 'mute';
    v.hear([
      {
        type: 'rep',
        n: 3,
        faults: [],
        detail: '',
        startedAt: 0,
        durationMs: 1000,
        unclear: false,
        judged: true,
      },
    ]);
    expect(speak).toHaveBeenCalledTimes(2);
  });

  it('counts on from the reps before a pause and sums the set', () => {
    const speak = vi.fn();
    const v = createVoice(speak, 'count');
    v.offset = 8;
    v.hear([
      {
        type: 'rep',
        n: 1,
        faults: [],
        detail: '',
        startedAt: 0,
        durationMs: 1000,
        unclear: false,
        judged: true,
      },
      { type: 'set', mode: 'reps', reps: 1, faults: [[]], text: 'חזרה אחת, כולן טובות' },
    ]);
    expect(speak).toHaveBeenNthCalledWith(1, 'תשע', false);
    expect(speak).toHaveBeenNthCalledWith(2, 'סך הכול 9 חזרות בסט', true);
  });

  it('does not repeat the same correction rep after rep', () => {
    const speak = vi.fn();
    const v = createVoice(speak, 'cue');
    v.hear([{ type: 'cue', id: 'depth' }]);
    v.hear([{ type: 'cue', id: 'depth' }]);
    expect(speak).toHaveBeenCalledTimes(1);
  });

  it('spells numbers in Hebrew', () => {
    expect(countWord(12)).toBe('שתים עשרה');
    expect(countWord(31)).toBe('31');
  });
});

const rep = (n: number, durationS: number, faults: RecordedRep['faults'] = []): RecordedRep => ({
  n,
  at: n * 3,
  startAt: n * 3 - durationS,
  durationS,
  faults,
  detail: 'ברך בנקודה הנמוכה: 80°',
  unclear: false,
  judged: true,
});

describe('tempo and coach report', () => {
  it('reads a grinding set as close to failure', () => {
    const t = tempoInsight([rep(1, 1.2), rep(2, 1.3), rep(3, 1.6), rep(4, 1.9), rep(5, 2.1)]);
    expect(t?.slowest.n).toBe(5);
    expect(t?.note).toContain('קרוב לכישלון');
  });

  it('says plainly when reps were only counted, not judged', () => {
    expect(summary(3, [[], [], []], false)).toBe('3 חזרות — ספירה בלבד, הטכניקה לא נבדקה');
  });

  it('reads a steady set as reps in reserve', () => {
    const t = tempoInsight([rep(1, 1.2), rep(2, 1.2), rep(3, 1.25), rep(4, 1.2)]);
    expect(t?.note).toContain('נשארו עוד חזרות');
  });

  it('writes a traceable report the chat can parse back', () => {
    const result: VideoResult = {
      kind: 'squat',
      view: 'side',
      started: true,
      reps: [rep(1, 1.2), rep(2, 1.4, ['depth'])],
      cues: [],
      sets: [],
      frames: 100,
      seen: 90,
      seconds: 8,
      lastStatus: '',
      trace: [],
    };
    const text = formCheckReport(result, 'סקוואט אחורי');
    expect(text).toContain('תוצאה: 2 חזרות. בחזרה 2: לא עמוק');
    expect(text).toContain(RULE.depth.measure);
    const parsed = parseFormCheckReport(`תסתכל על זה\n${text}`);
    expect(parsed?.rest).toBe('תסתכל על זה');
    expect(parsed?.body[0]).toContain('סקוואט אחורי');
  });
});

describe('summary with reps that were not seen well', () => {
  it('never calls unseen reps good', () => {
    expect(summary(3, [[], [], []], true, 1)).toBe('3 חזרות, בלי הערות (חזרה אחת לא נראתה טוב)');
  });
});
