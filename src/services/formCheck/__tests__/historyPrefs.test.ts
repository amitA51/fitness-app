import { beforeEach, describe, expect, it } from 'vitest';
import type { SetEvent } from '../analyser';
import {
  COACH_MAX_CHECKS,
  FORM_CHECK_HISTORY_KEY,
  faultsOfSet,
  formCheckContextLines,
  liveSetEntry,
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

  it('hands the coach one line per exercise per day from the last 30 days', () => {
    saveFormCheck(entry('2026-10-01T10:00:00Z')); // too old
    for (const d of ['01', '02', '03', '04', '05', '06', '07']) {
      saveFormCheck(entry(`2026-12-${d}T10:00:00Z`));
    }
    const lines = formCheckContextLines(new Date('2026-12-10T10:00:00Z'));
    expect(lines).toHaveLength(COACH_MAX_CHECKS);
    expect(lines[0]).toContain('07/12 סקוואט (מצלמה)');
    expect(lines[0]).toContain('ירידה לא מספיק עמוקה');
  });

  it('folds a filmed workout into one line per exercise', () => {
    saveFormCheck({ ...entry('2026-12-09T10:00:00Z'), faults: [] });
    saveFormCheck(entry('2026-12-09T10:04:00Z'));
    saveFormCheck({ ...entry('2026-12-09T10:08:00Z'), reps: 6 });
    saveFormCheck(entry('2026-12-09T10:20:00Z', 'לחיצת חזה'));
    const lines = formCheckContextLines(new Date('2026-12-10T10:00:00Z'));
    expect(lines).toEqual([
      expect.stringContaining('09/12 לחיצת חזה (מצלמה): 8 חזרות'),
      '09/12 סקוואט (מצלמה): 3 סטים — 8·8·6 חזרות — ירידה לא מספיק עמוקה',
    ]);
  });

  it('a set that went on after a pause is saved once, whole', () => {
    const first: SetEvent = {
      type: 'set',
      mode: 'reps',
      reps: 3,
      faults: [[], [], ['depth']],
      text: '',
      repMs: [1500, 1600, 1700],
      judged: true,
      unclear: 0,
    };
    const rest: SetEvent = { ...first, reps: 2, faults: [[], []], repMs: [1800, 2100] };
    const at = '2026-12-09T10:00:00Z';
    const part = liveSetEntry('סקוואט', at, [first]);
    const whole = liveSetEntry('סקוואט', at, [first, rest]);
    if (!part || !whole) throw new Error('no entry');
    saveFormCheck(part);
    saveFormCheck(whole);
    const all = readFormCheckHistory();
    expect(all).toHaveLength(1);
    expect(all[0]).toMatchObject({
      reps: 5,
      result: '5 חזרות. בחזרה 3: לא עמוק',
      faults: ['depth'],
      repS: [1.5, 1.6, 1.7, 1.8, 2.1],
      judged: true,
    });
  });

  it('keeps which set of the workout it was, and leaves unclear reps out of the pace', () => {
    const e: SetEvent = {
      type: 'set',
      mode: 'reps',
      reps: 4,
      faults: [[], [], [], []],
      text: '',
      repMs: [1500, 1600, 4000, 1700],
      repUnclear: [false, false, true, false],
      judged: true,
      unclear: 1,
    };
    const at = '2026-12-09T10:00:00Z';
    const entry = liveSetEntry('סקוואט', at, [e], { set: 2 });
    expect(entry).toMatchObject({ set: 2, repS: [1.5, 1.6, 1.7] });
    expect(entry?.warmup).toBeUndefined();
    expect(liveSetEntry('סקוואט', at, [e], { warmup: true })).toMatchObject({ warmup: true });
  });

  it('leaves warm-up sets out of the coach context', () => {
    saveFormCheck({ ...entry('2026-12-09T10:00:00Z'), reps: 5, warmup: true });
    saveFormCheck(entry('2026-12-09T10:04:00Z'));
    saveFormCheck({ ...entry('2026-12-09T10:08:00Z'), reps: 6 });
    expect(formCheckContextLines(new Date('2026-12-10T10:00:00Z'))).toEqual([
      '09/12 סקוואט (מצלמה): 2 סטים — 8·6 חזרות — ירידה לא מספיק עמוקה',
    ]);
  });

  it('collects the faults of a hold set', () => {
    expect(
      faultsOfSet({ type: 'set', mode: 'hold', seconds: 30, counts: { pike: 1, sag: 2 }, text: '' })
    ).toEqual(['sag', 'pike']);
    expect(
      faultsOfSet({ type: 'set', mode: 'reps', reps: 2, faults: [['heel'], ['depth']], text: '' })
    ).toEqual(['depth', 'heel']);
  });

  it('persists compact barPath summaries through liveSetEntry and sanitizes corrupt entries', () => {
    const bp = {
      anchor: 'torso' as const,
      firstRep: {
        points: [
          { x: 0.5, y: 0.3 },
          { x: 0.51, y: 0.6 },
        ],
        horizontalDriftPct: 4.2,
        straightnessScore: 95,
      },
      lastRep: {
        points: [
          { x: 0.5, y: 0.3 },
          { x: 0.55, y: 0.59 },
        ],
        horizontalDriftPct: 16.4,
        straightnessScore: 81,
      },
      avgHorizontalDriftPct: 10.3,
      avgStraightnessScore: 88,
      repCount: 4,
    };
    const ev: SetEvent = {
      type: 'set',
      mode: 'reps',
      reps: 4,
      faults: [[], [], [], []],
      text: '4 חזרות, כולן טובות',
      barPath: bp,
    };
    const saved = liveSetEntry('סקוואט', '2026-12-16T10:00:00Z', [ev]);
    expect(saved?.barPath).toEqual(bp);
    if (saved) saveFormCheck(saved);
    expect(readFormCheckHistory()[0]?.barPath).toEqual(bp);

    localStorage.setItem(
      FORM_CHECK_HISTORY_KEY,
      JSON.stringify([{ ...saved, barPath: { anchor: 'bad' } }])
    );
    expect(readFormCheckHistory()[0]?.barPath).toBeUndefined();
  });
});

describe('form check preferences', () => {
  it('defaults to counting with cues on the front camera, ending sets by itself, in accurate pose mode', () => {
    expect(readFormCheckPrefs()).toEqual({
      voice: 'cue',
      rear: false,
      autoFinish: true,
      showSkeleton: true,
      showAngles: true,
      showDemoPip: true,
      showGhost: false,
      showBarPath: false,
      handsFree: false,
      poseQuality: 'accurate',
    });
  });

  it('round-trips and ignores bad values', () => {
    saveFormCheckPrefs({
      voice: 'mute',
      rear: true,
      autoFinish: false,
      showSkeleton: false,
      showAngles: false,
      showDemoPip: false,
      showGhost: true,
      showBarPath: true,
      handsFree: true,
      poseQuality: 'fast',
    });
    expect(readFormCheckPrefs()).toEqual({
      voice: 'mute',
      rear: true,
      autoFinish: false,
      showSkeleton: false,
      showAngles: false,
      showDemoPip: false,
      showGhost: true,
      showBarPath: true,
      handsFree: true,
      poseQuality: 'fast',
    });
    localStorage.setItem(
      'form_check_prefs_v1',
      JSON.stringify({
        voice: 'loud',
        rear: 'yes',
        autoFinish: 'no',
        showSkeleton: 1,
        showAngles: null,
        showDemoPip: 'off',
        showGhost: 'on',
        showBarPath: 'yes',
        handsFree: 'always',
        poseQuality: 'ultra',
      })
    );
    expect(readFormCheckPrefs()).toEqual({
      voice: 'cue',
      rear: false,
      autoFinish: true,
      showSkeleton: true,
      showAngles: true,
      showDemoPip: true,
      showGhost: false,
      showBarPath: false,
      handsFree: false,
      poseQuality: 'accurate',
    });
  });

  it('keeps the choices saved before auto-finish and overlay prefs existed', () => {
    localStorage.setItem('form_check_prefs_v1', JSON.stringify({ voice: 'count', rear: true }));
    expect(readFormCheckPrefs()).toEqual({
      voice: 'count',
      rear: true,
      autoFinish: true,
      showSkeleton: true,
      showAngles: true,
      showDemoPip: true,
      showGhost: false,
      showBarPath: false,
      handsFree: false,
      poseQuality: 'accurate',
    });
  });
});
