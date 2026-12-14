import { beforeEach, describe, expect, it } from 'vitest';
import {
  FORM_CHECK_HISTORY_KEY,
  faultsOfSet,
  formCheckContextLines,
  readFormCheckHistory,
  recentChecksFor,
  saveFormCheck,
} from '../history';
import { readFormCheckPrefs, saveFormCheckPrefs } from '../prefs';

beforeEach(() => localStorage.clear());

const entry = (at: string, exercise = 'סקוואט') => ({
  at,
  exercise,
  source: 'live' as const,
  reps: 8,
  result: '8 חזרות. בחזרות 5 ו־6: לא עמוק',
  faults: ['depth' as const],
});

describe('form check history', () => {
  it('keeps the newest first and skips checks that measured nothing', () => {
    saveFormCheck(entry('2026-12-01T10:00:00Z'));
    saveFormCheck(entry('2026-12-05T10:00:00Z', 'שכיבות סמיכה'));
    saveFormCheck({ ...entry('2026-12-06T10:00:00Z'), reps: 0 });
    const all = readFormCheckHistory();
    expect(all).toHaveLength(2);
    expect(all[0]?.exercise).toBe('שכיבות סמיכה');
    expect(recentChecksFor('סקוואט')).toHaveLength(1);
  });

  it('survives garbage in storage', () => {
    localStorage.setItem(FORM_CHECK_HISTORY_KEY, '{not json');
    expect(readFormCheckHistory()).toEqual([]);
    localStorage.setItem(
      FORM_CHECK_HISTORY_KEY,
      JSON.stringify([{ nope: 1 }, entry('2026-12-01T10:00:00Z')])
    );
    expect(readFormCheckHistory()).toHaveLength(1);
  });

  it('hands the coach at most 3 checks from the last 30 days', () => {
    saveFormCheck(entry('2026-10-01T10:00:00Z')); // too old
    for (const d of ['01', '02', '03', '04']) saveFormCheck(entry(`2026-12-${d}T10:00:00Z`));
    const lines = formCheckContextLines(new Date('2026-12-10T10:00:00Z'));
    expect(lines).toHaveLength(3);
    expect(lines[0]).toContain('04/12 סקוואט (מצלמה)');
    expect(lines[0]).toContain('ירידה לא מספיק עמוקה');
  });

  it('collects the faults of a hold set', () => {
    expect(
      faultsOfSet({ type: 'set', mode: 'hold', seconds: 30, counts: { pike: 1, sag: 2 }, text: '' })
    ).toEqual(['sag', 'pike']);
    expect(
      faultsOfSet({ type: 'set', mode: 'reps', reps: 2, faults: [['heel'], ['depth']], text: '' })
    ).toEqual(['depth', 'heel']);
  });
});

describe('form check preferences', () => {
  it('defaults to counting with cues on the front camera, ending sets by itself', () => {
    expect(readFormCheckPrefs()).toEqual({ voice: 'cue', rear: false, autoFinish: true });
  });

  it('round-trips and ignores bad values', () => {
    saveFormCheckPrefs({ voice: 'mute', rear: true, autoFinish: false });
    expect(readFormCheckPrefs()).toEqual({ voice: 'mute', rear: true, autoFinish: false });
    localStorage.setItem(
      'form_check_prefs_v1',
      JSON.stringify({ voice: 'loud', rear: 'yes', autoFinish: 'no' })
    );
    expect(readFormCheckPrefs()).toEqual({ voice: 'cue', rear: false, autoFinish: true });
  });

  it('keeps the choices saved before auto-finish existed', () => {
    localStorage.setItem('form_check_prefs_v1', JSON.stringify({ voice: 'count', rear: true }));
    expect(readFormCheckPrefs()).toEqual({ voice: 'count', rear: true, autoFinish: true });
  });
});
