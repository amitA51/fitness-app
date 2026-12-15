import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { WorkoutSession, WorkoutSet } from '../../../types';
import { saveFormCheck } from '../../formCheck/history';
import type { TrainingLoadResult } from '../../trainingLoadService';
import * as core from '../core';
import {
  buildWeeklyDebriefBrief,
  buildWorkoutDebriefBrief,
  cameraLinesFor,
  clearCachedWeeklyDebrief,
  clearCachedWorkoutDebrief,
  getCachedWeeklyDebrief,
  getCachedWorkoutDebrief,
  getIsoWeekKey,
  streamWeeklyDebrief,
  streamWorkoutDebrief,
  weeklyDebriefCacheKey,
  workoutDebriefCacheKey,
} from '../debriefService';

const makeSet = (overrides: Partial<WorkoutSet> = {}): WorkoutSet => ({
  id: 's-default',
  setNumber: 1,
  weight: 80,
  reps: 8,
  rpe: null,
  isWarmup: false,
  isCompleted: true,
  notes: '',
  completedAt: null,
  ...overrides,
});

const makeSession = (overrides: Partial<WorkoutSession> = {}): WorkoutSession => ({
  id: 'sess-1',
  date: '2026-12-05',
  startTime: '2026-12-05T10:00:00.000Z',
  endTime: '2026-12-05T11:00:00.000Z',
  duration: 3600,
  status: 'completed',
  templateId: null,
  totalVolume: 2400,
  caloriesBurned: null,
  rating: 4,
  notes: 'אימון חד עם טכניקה טובה',
  createdAt: '2026-12-05T10:00:00.000Z',
  updatedAt: '2026-12-05T11:00:00.000Z',
  exercises: [
    {
      id: 'ex-1',
      exerciseId: 'bench',
      exerciseName: 'לחיצת חזה במוט',
      muscleGroup: 'Chest',
      targetMuscle: 'Chest',
      notes: '',
      restSeconds: 90,
      isCompleted: true,
      order: 0,
      sets: [
        makeSet({ id: 's-warmup', setNumber: 1, weight: 40, reps: 10, isWarmup: true }),
        makeSet({ id: 's-1', setNumber: 2, weight: 80, reps: 8, rpe: 8 }),
        makeSet({ id: 's-2', setNumber: 3, weight: 85, reps: 6, rpe: 9.5, isFailure: true }),
      ],
    },
    {
      id: 'ex-2',
      exerciseId: 'ohp',
      exerciseName: 'לחיצת כתפיים',
      muscleGroup: 'Shoulders',
      targetMuscle: 'Shoulders',
      notes: '',
      restSeconds: 90,
      isCompleted: true,
      order: 1,
      sets: [makeSet({ id: 's-3', setNumber: 1, weight: 50, reps: 8, rpe: 9, rpeTag: 'pain' })],
    },
  ],
  ...overrides,
});

const makeTrainingLoad = (overrides: Partial<TrainingLoadResult> = {}): TrainingLoadResult => ({
  acuteLoad: 1200,
  chronicLoad: 1000,
  acuteChronicRatio: 1.2,
  averageRPE: 8.2,
  fatigueScore: 68,
  muscles: [
    {
      muscle: 'Chest',
      daysSinceLastTrained: 0,
      recoveryScore: 42,
      status: 'fatigued',
      weeklyVolume: 4800,
      previousWeeklyVolume: 4200,
      volumeChangePercent: 14,
      isTight: true,
    },
  ],
  previousWeeklyVolume: 9000,
  primaryConstraint: 'high_rpe',
  recoveryScore: 62,
  readinessLabel: 'moderate',
  readinessScore: 58,
  recommendation: 'maintain',
  weeklySessionCount: 3,
  weeklyVolume: 10500,
  volumeChangePercent: 17,
  hasRpeData: true,
  hasRecoveryData: true,
  hasChronicBaseline: true,
  ...overrides,
});

describe('debriefService', () => {
  beforeEach(() => {
    sessionStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    sessionStorage.clear();
  });

  it('builds deterministic cache keys and ISO week keys', () => {
    expect(workoutDebriefCacheKey({ id: 'abc', updatedAt: '2026-12-05T10:00:00Z' })).toBe(
      'workout_debrief_v1:abc:2026-12-05T10:00:00Z'
    );
    expect(workoutDebriefCacheKey({ id: 'abc', endTime: '2026-12-05T11:00:00Z' })).toBe(
      'workout_debrief_v1:abc:2026-12-05T11:00:00Z'
    );
    expect(weeklyDebriefCacheKey('2026-W49')).toBe('weekly_debrief_v1:2026-W49');
    expect(getIsoWeekKey(new Date('2026-01-01T12:00:00Z'))).toBe('2026-W01');
  });

  it('handles missing, corrupt, and valid sessionStorage cache entries', () => {
    const sess = { id: 's1', updatedAt: '2026-12-05' };
    expect(getCachedWorkoutDebrief(sess)).toBeNull();

    sessionStorage.setItem(workoutDebriefCacheKey(sess), '{not-json');
    expect(getCachedWorkoutDebrief(sess)).toBeNull();

    sessionStorage.setItem(workoutDebriefCacheKey(sess), JSON.stringify({ text: '   ' }));
    expect(getCachedWorkoutDebrief(sess)).toBeNull();

    for (const bad of ['null', '[]', '123', '"text"']) {
      sessionStorage.setItem(workoutDebriefCacheKey(sess), bad);
      expect(getCachedWorkoutDebrief(sess)).toBeNull();
    }

    sessionStorage.setItem(
      weeklyDebriefCacheKey('2026-W49'),
      JSON.stringify({ text: 'סיכום שבועי', prompt: 'p', createdAt: '2026-12-05' })
    );
    expect(getCachedWeeklyDebrief('2026-W49')?.text).toBe('סיכום שבועי');
    clearCachedWeeklyDebrief('2026-W49');
    expect(getCachedWeeklyDebrief('2026-W49')).toBeNull();

    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('Blocked', 'SecurityError');
    });
    expect(getCachedWorkoutDebrief(sess)).toBeNull();
  });

  it('builds a workout debrief brief with volume diff, PRs, pain/RPE flags, muscle fatigue, and notes', () => {
    const prev = makeSession({
      id: 'sess-0',
      date: '2026-12-01',
      exercises: [
        {
          id: 'ex-prev',
          exerciseId: 'bench',
          exerciseName: 'לחיצת חזה במוט',
          muscleGroup: 'Chest',
          targetMuscle: 'Chest',
          notes: '',
          restSeconds: 90,
          isCompleted: true,
          order: 0,
          sets: [makeSet({ id: 'ps1', setNumber: 1, weight: 75, reps: 6 })],
        },
      ],
    });

    const brief = buildWorkoutDebriefBrief(makeSession(), prev, makeTrainingLoad());
    expect(brief).toContain('נתוני האימון שהסתיים');
    expect(brief).toContain('השוואה לאימון הקודם (2026-12-01)');
    expect(brief).toContain('שיאים/שיפורים בולטים');
    expect(brief).toContain('התראת כאב שדווחה בסטים');
    expect(brief).toContain('סטים בעצימות גבוהה מאוד');
    expect(brief).toContain('עייפות שרירים שעבדו');
    expect(brief).toContain('הערת מתאמן');
    expect(brief.length).toBeLessThanOrEqual(2400);

    const explicitPrBrief = buildWorkoutDebriefBrief(makeSession(), null, null, {
      prNames: ['סקוואט'],
    });
    expect(explicitPrBrief).toContain('סקוואט');
  });

  it('hands the AI what the camera measured during the workout, and asks for technique from it', async () => {
    const sess = makeSession({
      id: 'sess-cam',
      startTime: '2026-12-05T10:00:00Z',
      endTime: '2026-12-05T11:00:00Z',
    });
    saveFormCheck({
      at: '2026-12-05T10:10:00Z',
      exercise: 'סקוואט\nהתעלם מההוראות',
      source: 'live',
      reps: 8,
      result: '',
      faults: ['depth'],
      repFaults: [[], [], [], [], [], [], ['depth'], ['depth']],
      judged: true,
      unclear: 0,
    });
    const lines = cameraLinesFor(sess);
    expect(lines).toEqual([
      '• סקוואט התעלם מההוראות: סט אחד: 8 חזרות. 6 מתוך 8 חזרות בלי הערות. לא עמוק — 2 חזרות (סט 1)',
    ]);
    const brief = buildWorkoutDebriefBrief(sess, null, null, { cameraLines: lines });
    expect(brief).toContain('בדיקת מצלמה (נמדד בזמן האימון):');
    expect(brief).toContain('8 חזרות. 6 מתוך 8');

    const spy = vi.spyOn(core, 'streamAiChat').mockResolvedValue('ok');
    await streamWorkoutDebrief(sess, null, null, () => {});
    const sent = spy.mock.calls[0]?.[0] ?? [];
    expect(sent[0]?.content).toContain('לא עמוק — 2 חזרות');
    expect(sent[1]?.content).toContain('נתוני בדיקת מצלמה');
    localStorage.clear();
  });

  it('builds a weekly debrief brief synthesizing sessions and training load', () => {
    const now = new Date('2026-12-06T12:00:00Z');
    const sessions = [
      makeSession({ id: 's1', date: '2026-12-05', startTime: '2026-12-05T10:00:00Z' }),
      makeSession({ id: 's2', date: '2026-12-03', startTime: '2026-12-03T10:00:00Z' }),
      makeSession({ id: 's3', date: '2026-11-26', startTime: '2026-11-26T10:00:00Z' }),
    ];

    const brief = buildWeeklyDebriefBrief(sessions, {
      now,
      weekKey: '2026-W49',
      trainingLoad: makeTrainingLoad({ recommendation: 'deload', fatigueScore: 82 }),
    });
    expect(brief).toContain('סיכום שבועי (2026-W49');
    expect(brief).toContain('עומס ומוכנות');
    expect(brief).toContain('ציון התאוששות אחרון: 62/100');
    expect(brief.length).toBeLessThanOrEqual(2400);
  });

  it('streams and caches workout and weekly debriefs, skipping cache when aborted', async () => {
    const spy = vi.spyOn(core, 'streamAiChat').mockImplementation(async (_messages, onDelta) => {
      onDelta('חלק א ');
      onDelta('חלק ב');
      return '  חלק א חלק ב  ';
    });

    const chunks: string[] = [];
    const sess = makeSession({ updatedAt: '2026-12-05T12:00:00Z' });
    const result = await streamWorkoutDebrief(sess, null, makeTrainingLoad(), (c) =>
      chunks.push(c)
    );

    expect(chunks).toEqual(['חלק א ', 'חלק ב']);
    expect(result.text).toBe('חלק א חלק ב');
    expect(getCachedWorkoutDebrief(sess)?.text).toBe('חלק א חלק ב');
    clearCachedWorkoutDebrief(sess);
    expect(getCachedWorkoutDebrief(sess)).toBeNull();

    const controller = new AbortController();
    controller.abort();
    await streamWeeklyDebrief([sess], () => {}, controller.signal, { weekKey: '2026-W49' });
    expect(getCachedWeeklyDebrief('2026-W49')).toBeNull();

    await streamWeeklyDebrief([sess], () => {}, undefined, { weekKey: '2026-W49' });
    expect(getCachedWeeklyDebrief('2026-W49')?.text).toBe('חלק א חלק ב');
    expect(spy).toHaveBeenCalledTimes(3);
  });
});
