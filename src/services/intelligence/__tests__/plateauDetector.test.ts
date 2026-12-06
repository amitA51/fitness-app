import { describe, expect, it } from 'vitest';
import type { WorkoutExercise, WorkoutSession, WorkoutSet } from '../../../types';
import { buildCardioSession } from '../../../utils/cardio';
import { buildExerciseGrounding } from '../../ai';
import { MAX_CONTEXT_CHARS, buildContext, buildSystemPrompt } from '../../ai/contextBuilder';
import type { BodyWeightEntry, RecoveryLog } from '../../bodyStatsService';
import type { TrainingLoadResult } from '../../trainingLoadService';
import { detectPlateausAndDeload, isCompoundLiftName } from '../plateauDetector';
import { describeProfile, normalizeProfile } from '../profile';

const makeSet = (
  id: string,
  weight: number,
  reps: number,
  overrides: Partial<WorkoutSet> = {}
): WorkoutSet => ({
  id,
  setNumber: 1,
  weight,
  reps,
  rpe: 8,
  isWarmup: false,
  isCompleted: true,
  notes: '',
  completedAt: '2026-05-01T10:00:00.000Z',
  ...overrides,
});

const makeExercise = (
  name: string,
  muscleGroup: string,
  sets: WorkoutSet[],
  overrides: Partial<WorkoutExercise> = {}
): WorkoutExercise => ({
  id: `ex-${name}`,
  exerciseId: name.toLowerCase().replace(/\s+/g, '-'),
  exerciseName: name,
  targetMuscle: muscleGroup,
  muscleGroup,
  sets,
  notes: '',
  restSeconds: 120,
  isCompleted: true,
  order: 0,
  ...overrides,
});

const makeSession = (id: string, date: string, exercises: WorkoutExercise[]): WorkoutSession => ({
  id,
  date,
  startTime: `${date}T10:00:00.000Z`,
  endTime: `${date}T11:00:00.000Z`,
  exercises,
  duration: 3600,
  status: 'completed',
  templateId: null,
  notes: '',
  rating: null,
  totalVolume: 0,
  caloriesBurned: null,
  createdAt: `${date}T10:00:00.000Z`,
  updatedAt: `${date}T11:00:00.000Z`,
});

const baseTrainingLoad = (overrides: Partial<TrainingLoadResult> = {}): TrainingLoadResult => ({
  acuteLoad: 10000,
  chronicLoad: 10000,
  acuteChronicRatio: 1.0,
  averageRPE: 7.5,
  fatigueScore: 25,
  muscles: [],
  previousWeeklyVolume: 10000,
  primaryConstraint: 'balanced',
  recoveryScore: 80,
  readinessLabel: 'high',
  readinessScore: 75,
  recommendation: 'push',
  weeklySessionCount: 3,
  weeklyVolume: 10000,
  volumeChangePercent: 0,
  hasRpeData: true,
  hasRecoveryData: true,
  hasChronicBaseline: true,
  ...overrides,
});

describe('isCompoundLiftName', () => {
  it('distinguishes multi-joint compounds from isolation lifts in English and Hebrew', () => {
    expect(isCompoundLiftName('Bench Press')).toBe(true);
    expect(isCompoundLiftName('לחיצת חזה | Bench Press')).toBe(true);
    expect(isCompoundLiftName('סקוואט חופשי')).toBe(true);
    expect(isCompoundLiftName('Romanian Deadlift')).toBe(true);
    expect(isCompoundLiftName('Barbell Row')).toBe(true);

    expect(isCompoundLiftName('Barbell Curl')).toBe(false);
    expect(isCompoundLiftName('Cable Lateral Raise')).toBe(false);
    expect(isCompoundLiftName('Tricep Pushdown')).toBe(false);
    expect(isCompoundLiftName('פשיטת ברכיים | Leg Extension')).toBe(false);
  });
});

describe('detectPlateausAndDeload — per-exercise stalls and declines', () => {
  it('returns no alerts when lifts are steadily progressing', () => {
    const sessions = [
      makeSession('s1', '2026-04-01', [
        makeExercise('Bench Press', 'Chest', [makeSet('1', 80, 5, { rpe: 7.5 })]),
      ]),
      makeSession('s2', '2026-04-08', [
        makeExercise('Bench Press', 'Chest', [makeSet('2', 82.5, 5, { rpe: 7.5 })]),
      ]),
      makeSession('s3', '2026-04-15', [
        makeExercise('Bench Press', 'Chest', [makeSet('3', 85, 5, { rpe: 8 })]),
      ]),
      makeSession('s4', '2026-04-22', [
        makeExercise('Bench Press', 'Chest', [makeSet('4', 87.5, 5, { rpe: 8 })]),
      ]),
    ];

    const result = detectPlateausAndDeload(sessions, baseTrainingLoad());

    expect(result.stalledExercises).toHaveLength(0);
    expect(result.needsDeload).toBe(false);
    expect(result.topAlert).toBeNull();
  });

  it('requires at least 4 sessions spanning at least 21 days before flagging a plateau', () => {
    // Only 3 sessions over 21 days
    const tooFew = [
      makeSession('s1', '2026-04-01', [
        makeExercise('Bench Press', 'Chest', [makeSet('1', 100, 5, { rpe: 9 })]),
      ]),
      makeSession('s2', '2026-04-11', [
        makeExercise('Bench Press', 'Chest', [makeSet('2', 100, 5, { rpe: 9 })]),
      ]),
      makeSession('s3', '2026-04-22', [
        makeExercise('Bench Press', 'Chest', [makeSet('3', 100, 5, { rpe: 9 })]),
      ]),
    ];
    expect(detectPlateausAndDeload(tooFew, baseTrainingLoad()).stalledExercises).toHaveLength(0);

    // 4 sessions over only 12 days (< 21 days)
    const tooShort = [
      makeSession('s1', '2026-04-01', [
        makeExercise('Bench Press', 'Chest', [makeSet('1', 100, 5, { rpe: 9 })]),
      ]),
      makeSession('s2', '2026-04-05', [
        makeExercise('Bench Press', 'Chest', [makeSet('2', 100, 5, { rpe: 9 })]),
      ]),
      makeSession('s3', '2026-04-09', [
        makeExercise('Bench Press', 'Chest', [makeSet('3', 100, 5, { rpe: 9 })]),
      ]),
      makeSession('s4', '2026-04-13', [
        makeExercise('Bench Press', 'Chest', [makeSet('4', 100, 5, { rpe: 9 })]),
      ]),
    ];
    expect(detectPlateausAndDeload(tooShort, baseTrainingLoad()).stalledExercises).toHaveLength(0);
  });

  it('detects a stalled lift over >= 4 sessions and >= 21 days with high RPE severity', () => {
    const sessions = [
      makeSession('s1', '2026-04-01', [
        makeExercise('Bench Press', 'Chest', [makeSet('1', 100, 5, { rpe: 8 })]),
      ]),
      makeSession('s2', '2026-04-08', [
        makeExercise('bench press ', 'Chest', [makeSet('2', 100, 5, { rpe: 8.5 })]),
      ]),
      makeSession('s3', '2026-04-15', [
        makeExercise('Bench Press', 'Chest', [makeSet('3', 100, 5, { rpe: 9 })]),
      ]),
      makeSession('s4', '2026-04-24', [
        makeExercise('Bench Press', 'Chest', [makeSet('4', 100, 5, { rpe: 9.5 })]),
      ]),
    ];

    const result = detectPlateausAndDeload(sessions, baseTrainingLoad());

    expect(result.stalledExercises).toHaveLength(1);
    const bench = result.stalledExercises[0]!;
    expect(bench.status).toBe('stalled');
    expect(bench.severity).toBe('high');
    expect(bench.sessionCount).toBe(4);
    expect(bench.spanDays).toBe(23);
    expect(bench.e1rmChangePct).toBe(0);
    expect(bench.recentAvgRpe).toBe(9);
    expect(bench.reason).toContain('RPE 9.0');
    expect(result.topAlert?.kind).toBe('plateau');
    expect(result.topAlert?.exerciseName).toBe('Bench Press');
  });

  it('ignores cardio efforts completely when scanning for strength plateaus', () => {
    const cardioRuns = [
      buildCardioSession({
        activity: 'run',
        startTime: '2026-04-01T07:00:00Z',
        durationSec: 1800,
        distanceKm: 5,
      }),
      buildCardioSession({
        activity: 'run',
        startTime: '2026-04-08T07:00:00Z',
        durationSec: 1800,
        distanceKm: 5,
      }),
      buildCardioSession({
        activity: 'run',
        startTime: '2026-04-15T07:00:00Z',
        durationSec: 1800,
        distanceKm: 5,
      }),
      buildCardioSession({
        activity: 'run',
        startTime: '2026-04-23T07:00:00Z',
        durationSec: 1800,
        distanceKm: 5,
      }),
    ];

    const result = detectPlateausAndDeload(cardioRuns, baseTrainingLoad());
    expect(result.stalledExercises).toHaveLength(0);
    expect(result.topAlert).toBeNull();
  });
});

describe('detectPlateausAndDeload — systemic deload triggers', () => {
  it('triggers deload when trainingLoad recommendation is deload or rest', () => {
    const deload = detectPlateausAndDeload(
      [],
      baseTrainingLoad({ recommendation: 'deload', fatigueScore: 56 })
    );
    expect(deload.needsDeload).toBe(true);
    expect(deload.topAlert?.kind).toBe('deload');

    const rest = detectPlateausAndDeload(
      [],
      baseTrainingLoad({ recommendation: 'rest', fatigueScore: 80 })
    );
    expect(rest.needsDeload).toBe(true);
    expect(rest.deloadReasons.length).toBeGreaterThanOrEqual(2);
    expect(rest.topAlert?.title).toContain('מנוחה');
  });

  it('triggers deload on high fatigue (>= 60) or ACWR spike (> 1.45)', () => {
    const highFatigue = detectPlateausAndDeload([], baseTrainingLoad({ fatigueScore: 62 }));
    expect(highFatigue.needsDeload).toBe(true);
    expect(highFatigue.deloadReasons.some((r) => r.includes('62/100'))).toBe(true);

    const highAcwr = detectPlateausAndDeload([], baseTrainingLoad({ acuteChronicRatio: 1.52 }));
    expect(highAcwr.needsDeload).toBe(true);
    expect(highAcwr.deloadReasons.some((r) => r.includes('ACWR'))).toBe(true);
  });

  it('triggers systemic deload when >= 2 compound lifts decline concurrently', () => {
    const dates = ['2026-04-01', '2026-04-08', '2026-04-15', '2026-04-24'];
    const benchWeights = [100, 97.5, 95, 92.5];
    const squatWeights = [140, 135, 132.5, 130];

    const sessions = dates.map((date, i) =>
      makeSession(`s-${i}`, date, [
        makeExercise('Bench Press', 'Chest', [makeSet(`b-${i}`, benchWeights[i]!, 5, { rpe: 9 })]),
        makeExercise('Back Squat', 'Legs', [makeSet(`sq-${i}`, squatWeights[i]!, 5, { rpe: 9 })]),
      ])
    );

    const result = detectPlateausAndDeload(sessions, baseTrainingLoad({ fatigueScore: 20 }));

    expect(result.stalledExercises).toHaveLength(2);
    expect(result.stalledExercises.every((s) => s.status === 'declining' && s.isCompound)).toBe(
      true
    );
    expect(result.needsDeload).toBe(true);
    expect(result.deloadReasons.some((r) => r.includes('2 תרגילי בסיס'))).toBe(true);
    expect(result.topAlert?.kind).toBe('deload');
  });

  it('does NOT trigger systemic deload when only isolation lifts decline', () => {
    const dates = ['2026-04-01', '2026-04-08', '2026-04-15', '2026-04-24'];
    const weights = [20, 19, 18, 17];
    const sessions = dates.map((date, i) =>
      makeSession(`s-${i}`, date, [
        makeExercise('Barbell Curl', 'Biceps', [makeSet(`c-${i}`, weights[i]!, 10, { rpe: 9 })]),
        makeExercise('Lateral Raise', 'Shoulders', [
          makeSet(`r-${i}`, weights[i]!, 12, { rpe: 9 }),
        ]),
      ])
    );

    const result = detectPlateausAndDeload(sessions, baseTrainingLoad({ fatigueScore: 20 }));
    expect(result.stalledExercises).toHaveLength(2);
    expect(result.needsDeload).toBe(false);
    expect(result.topAlert?.kind).toBe('plateau');
  });
});

describe('profile.describeProfile & AI context enrichment', () => {
  it('includes equipment, weightDirection, heightCm, and gender in describeProfile', () => {
    const profile = normalizeProfile(
      { age: 29, weight: 78, height: 178, gender: 'male', weightGoal: 'ירידה במשקל' },
      { experienceLevel: 'intermediate', primaryGoal: 'strength', equipment: 'home_minimal' }
    );
    const text = describeProfile(profile);

    expect(text).toContain('גיל 29');
    expect(text).toContain('זכר');
    expect(text).toContain('178 ס״מ');
    expect(text).toContain('78 ק״ג');
    expect(text).toContain('ירידה במשקל');
    expect(text).toContain('ציוד ביתי בסיסי');
  });

  it('sorts sessions newest-first in computeTopExercises and exposes declines (never masked by best1RM)', () => {
    // Deliberately pass oldest first to prove internal sorting works
    const sessions = [
      makeSession('older', '2026-05-01', [
        makeExercise('Bench Press', 'Chest', [makeSet('1', 110, 5, { rpe: 8 })]),
      ]),
      makeSession('newer', '2026-05-10', [
        makeExercise('Bench Press', 'Chest', [
          makeSet('2', 100, 5, { rpe: 9, rpeTag: 'pain', notes: 'כתף קדמית' }),
        ]),
      ]),
    ];

    const weights: BodyWeightEntry[] = [
      { id: 'w1', date: '2026-04-28', weight: 82.0, createdAt: '2026-04-28T07:00:00Z' },
      { id: 'w2', date: '2026-05-05', weight: 81.2, createdAt: '2026-05-05T07:00:00Z' },
      { id: 'w3', date: '2026-05-12', weight: 80.5, createdAt: '2026-05-12T07:00:00Z' },
    ];
    const recovery: RecoveryLog = {
      id: 'rec-1',
      date: '2026-05-12',
      createdAt: '2026-05-12T07:00:00Z',
      sleepHours: 6.5,
      sleepQuality: 3,
      sorenessLevel: 3,
      energyLevel: 3,
      stressLevel: 3,
      tightAreas: ['כתפיים'],
    };

    const ctx = buildContext(sessions, [recovery], undefined, {
      bodyWeights: weights,
      now: new Date('2026-05-12T12:00:00Z'),
    });

    const bench = ctx.topExercises?.find((e) => e.exerciseName === 'Bench Press');
    expect(bench).toBeDefined();
    expect(bench!.progressPercent).toBeLessThan(0);
    expect(ctx.painAndNoteSignals.some((s) => s.kind === 'pain')).toBe(true);
    expect(ctx.latestRecovery?.sleepHours).toBe(6.5);
    expect(ctx.weightTrend?.trendWeight).not.toBeNull();

    const prompt = buildSystemPrompt(ctx);
    expect(prompt.length).toBeLessThanOrEqual(MAX_CONTEXT_CHARS);
    expect(prompt).toContain('כתף קדמית');
    expect(prompt).toContain('פירוט התאוששות אחרון');
    expect(prompt).toContain('מגמת משקל גוף (EMA)');
  });

  it('strictly caps buildSystemPrompt at <= 3,850 chars even with heavy cardio, lifts, PRs, and notes', () => {
    const now = new Date('2026-05-15T12:00:00Z');
    const heavySessions: WorkoutSession[] = [];
    for (let i = 0; i < 20; i++) {
      const d = new Date(now.getTime() - i * 2 * 86_400_000);
      const dateStr = d.toISOString().slice(0, 10);
      heavySessions.push(
        makeSession(`lift-${i}`, dateStr, [
          makeExercise(`Compound Lift Number ${i % 6}`, 'Chest', [
            makeSet(`s-${i}-1`, 100 - (i === 0 ? 5 : 0), 5, {
              rpe: 9,
              rpeTag: i < 2 ? 'pain' : 'clean',
              notes: 'הערה מפורטת על תחושת עומס בסט האחרון במהלך האימון',
            }),
          ]),
        ]),
        buildCardioSession({
          activity: 'run',
          startTime: d.toISOString(),
          durationSec: 3600,
          distanceKm: 10 + (i === 0 ? 8 : 0),
          avgHr: 152,
          maxHr: 175,
        })
      );
    }

    const ctx = buildContext(heavySessions, [], undefined, { now });
    const prompt = buildSystemPrompt(ctx);

    expect(prompt.length).toBeLessThanOrEqual(MAX_CONTEXT_CHARS);
    expect(prompt).toContain('אל תמציא מספרים');
  });

  it('normalizes names in buildExerciseGrounding and injects last 3 sessions, RPE, pain, progression, and muscle recovery', () => {
    const now = new Date('2026-05-15T12:00:00Z');
    const sessions = [
      makeSession('s3', '2026-05-14', [
        makeExercise('  bench press ', 'Chest', [
          makeSet('1', 80, 8, { rpe: 8.5, rpeTag: 'pain' }),
          makeSet('2', 80, 8, { rpe: 9 }),
        ]),
      ]),
      makeSession('s2', '2026-05-10', [
        makeExercise('Bench Press', 'Chest', [
          makeSet('3', 80, 8, { rpe: 8 }),
          makeSet('4', 80, 8, { rpe: 8 }),
        ]),
      ]),
      makeSession('s1', '2026-05-05', [
        makeExercise('BENCH PRESS', 'Chest', [makeSet('5', 77.5, 8, { rpe: 7.5 })]),
      ]),
    ];
    const recovery: RecoveryLog = {
      id: 'rec-1',
      date: '2026-05-15',
      createdAt: '2026-05-15T07:00:00Z',
      sleepHours: 7.5,
      sleepQuality: 4,
      sorenessLevel: 4,
      energyLevel: 4,
      stressLevel: 4,
      tightAreas: ['חזה'],
    };

    const grounding = buildExerciseGrounding('Bench Press', sessions, {
      recoveryLogs: [recovery],
      now,
    });

    expect(grounding).toBeDefined();
    expect(grounding).toContain('2026-05-14');
    expect(grounding).toContain('2026-05-10');
    expect(grounding).toContain('2026-05-05');
    expect(grounding).toContain('RPE');
    expect(grounding).toContain('אזהרת כאב');
    expect(grounding).toContain('המלצת התקדמות');
    expect(grounding).toContain('מצב שריר (Chest)');
    expect(grounding).toContain('תפוס');
  });
});
