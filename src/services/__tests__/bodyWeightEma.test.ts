import { describe, expect, it } from 'vitest';
import type { WorkoutExercise, WorkoutSession, WorkoutSet } from '../../types';
import {
  type BodyWeightEntry,
  type RecoveryLog,
  calculateRecoveryScore,
  calculateWeightTrend,
  computeWeightEmaSeries,
  computeWeightRateOfChange,
  dedupeDailyWeights,
  getBMICategory,
  getLegacyRecoveryScore,
} from '../bodyStatsService';
import {
  calculateTrainingLoad,
  latestRecoveryScore,
  mapTightAreaToMuscleGroup,
} from '../trainingLoadService';

const weightEntry = (
  id: string,
  date: string,
  weight: number,
  overrides: Partial<BodyWeightEntry> = {}
): BodyWeightEntry => ({
  id,
  date,
  weight,
  createdAt: `${date}T08:00:00.000Z`,
  ...overrides,
});

const recoveryLog = (date: string, overrides: Partial<RecoveryLog> = {}): RecoveryLog => ({
  id: `rec-${date}`,
  date,
  createdAt: `${date}T08:00:00.000Z`,
  sleepHours: 7,
  sleepQuality: 3,
  sorenessLevel: 3,
  energyLevel: 3,
  stressLevel: 3,
  tightAreas: [],
  notes: '',
  ...overrides,
});

const completedSet = (id: string, weight: number, reps: number, rpe = 8): WorkoutSet => ({
  id,
  setNumber: 1,
  weight,
  reps,
  rpe,
  isWarmup: false,
  isCompleted: true,
  notes: '',
  completedAt: '2026-05-10T10:00:00.000Z',
});

const workoutSession = (
  id: string,
  date: string,
  exercises: WorkoutExercise[]
): WorkoutSession => ({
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

const exerciseBlock = (name: string, muscleGroup: string): WorkoutExercise => ({
  id: `ex-${name}`,
  exerciseId: name.toLowerCase(),
  exerciseName: name,
  targetMuscle: muscleGroup,
  muscleGroup,
  sets: [completedSet(`${name}-1`, 100, 5, 8), completedSet(`${name}-2`, 100, 5, 8)],
  notes: '',
  restSeconds: 120,
  isCompleted: true,
  order: 0,
});

describe('dedupeDailyWeights', () => {
  it('keeps only the newest write per YYYY-MM-DD and returns ascending by date', () => {
    const input = [
      weightEntry('late-old', '2026-05-03', 80.5, {
        createdAt: '2026-05-03T07:00:00.000Z',
      }),
      weightEntry('late-new', '2026-05-03', 79.8, {
        createdAt: '2026-05-03T07:00:00.000Z',
        updatedAt: '2026-05-03T19:00:00.000Z',
      }),
      weightEntry('early', '2026-05-01', 80.2),
      weightEntry('mid', '2026-05-02', 80.0),
    ];

    const deduped = dedupeDailyWeights(input);

    expect(deduped.map((e) => e.id)).toEqual(['early', 'mid', 'late-new']);
    expect(deduped.map((e) => e.weight)).toEqual([80.2, 80.0, 79.8]);
  });
});

describe('computeWeightEmaSeries', () => {
  it('computes exact single-day EMA with alpha = 0.25', () => {
    const entries = [weightEntry('1', '2026-05-01', 80.0), weightEntry('2', '2026-05-02', 79.0)];

    const series = computeWeightEmaSeries(entries, 0.25);

    expect(series).toEqual([
      { date: '2026-05-01', rawWeight: 80.0, trendWeight: 80.0, diff: 0 },
      { date: '2026-05-02', rawWeight: 79.0, trendWeight: 79.75, diff: -0.75 },
    ]);
  });

  it('applies gap-aware decay alpha_dt = 1 - (1 - alpha)^deltaDays across skipped days', () => {
    const entries = [
      weightEntry('1', '2026-05-01', 80.0),
      // 4-day gap: alpha_4 = 1 - 0.75^4 = 0.68359375 -> ema = 80 - 2 * 0.68359375 = 78.6328 -> 78.63
      weightEntry('2', '2026-05-05', 78.0),
    ];

    const series = computeWeightEmaSeries(entries, 0.25);

    expect(series[1]?.trendWeight).toBeCloseTo(78.63, 2);
    // Moves significantly closer to 78 than a naive 1-day step (79.5)
    expect(series[1]!.trendWeight).toBeLessThan(79.0);
  });

  it('returns an empty array for empty input', () => {
    expect(computeWeightEmaSeries([])).toEqual([]);
  });
});

describe('computeWeightRateOfChange & calculateWeightTrend', () => {
  it('returns null metrics and neutral grade for empty input', () => {
    const result = computeWeightRateOfChange([]);
    expect(result).toEqual({
      trendWeight: null,
      latestRaw: null,
      scaleVsTrendDiff: null,
      rolling7DayAvg: null,
      kgPerWeek: null,
      pctBwPerWeek: null,
      rangeDeltaKg: null,
      grade: 'neutral',
    });
  });

  it('grades healthy fat-loss pace (-0.5% to -1.0%/wk) as good and wrong-direction as attention', () => {
    // 80 kg losing ~0.5 kg/wk (-0.625%/wk) over 21 days
    const losingEntries: BodyWeightEntry[] = Array.from({ length: 22 }, (_, i) => {
      const day = String(i + 1).padStart(2, '0');
      const weight = Math.round((80 - (i * 0.5) / 7) * 10) / 10;
      return weightEntry(`l-${i}`, `2026-05-${day}`, weight);
    });

    const loseGood = computeWeightRateOfChange(losingEntries, {
      windowDays: 14,
      rangeDays: 14,
      weightGoal: 'lose',
    });
    expect(loseGood.kgPerWeek).toBeLessThan(-0.35);
    expect(loseGood.kgPerWeek).toBeGreaterThan(-0.7);
    expect(loseGood.pctBwPerWeek).toBeLessThan(-0.4);
    expect(loseGood.grade).toBe('good');
    expect(loseGood.rangeDeltaKg).toBeLessThan(0);

    // Same losing trajectory when goal is 'gain' -> attention
    const gainWrong = computeWeightRateOfChange(losingEntries, {
      windowDays: 14,
      weightGoal: 'gain',
    });
    expect(gainWrong.grade).toBe('attention');
  });

  it('grades lean bulk (+0.25% to +0.5%/wk) and maintenance (±0.25%/wk) accurately', () => {
    // 80 kg gaining ~0.3 kg/wk (+0.375%/wk) over 21 days
    const gainingEntries: BodyWeightEntry[] = Array.from({ length: 22 }, (_, i) => {
      const day = String(i + 1).padStart(2, '0');
      const weight = Math.round((80 + (i * 0.3) / 7) * 10) / 10;
      return weightEntry(`g-${i}`, `2026-05-${day}`, weight);
    });
    expect(computeWeightRateOfChange(gainingEntries, { weightGoal: 'gain' }).grade).toBe('good');

    // Stable around 80 kg -> good for maintain
    const stableEntries: BodyWeightEntry[] = Array.from({ length: 15 }, (_, i) => {
      const day = String(i + 1).padStart(2, '0');
      return weightEntry(`m-${i}`, `2026-05-${day}`, i % 2 === 0 ? 80.1 : 79.9);
    });
    expect(computeWeightRateOfChange(stableEntries, { weightGoal: 'maintain' }).grade).toBe('good');
  });

  it('computes a TRUE 7-day rolling average in calculateWeightTrend instead of a 365-day mean', () => {
    const entries = [
      weightEntry('old-1', '2025-07-01', 92.0),
      weightEntry('old-2', '2025-10-01', 88.0),
      weightEntry('old-3', '2026-01-01', 84.0),
      weightEntry('recent-1', '2026-05-10', 78.6),
      weightEntry('recent-2', '2026-05-13', 78.4),
      weightEntry('recent-3', '2026-05-15', 78.2),
    ];

    const trend = calculateWeightTrend(entries);

    // Average of last 7 calendar days (May 9–15): (78.6 + 78.4 + 78.2) / 3 = 78.4
    expect(trend.weeklyAvg).toBe(78.4);
    expect(trend.direction).toBe('ירידה');
  });
});

describe('recovery score calibration & Fresh Steel token hygiene', () => {
  it('scores neutral 6–7h + 3/5 quality above 45 so ordinary days never trigger false deloads', () => {
    const neutral6h = calculateRecoveryScore(recoveryLog('2026-05-15', { sleepHours: 6 }));
    const neutral7h = calculateRecoveryScore(recoveryLog('2026-05-15', { sleepHours: 7 }));
    const genuinelyPoor = calculateRecoveryScore(
      recoveryLog('2026-05-15', {
        sleepHours: 5,
        sleepQuality: 2,
        sorenessLevel: 2,
        energyLevel: 2,
        stressLevel: 2,
      })
    );

    expect(neutral6h.overall).toBeGreaterThanOrEqual(45);
    expect(neutral7h.overall).toBeGreaterThanOrEqual(50);
    expect(neutral7h.overall).toBeLessThanOrEqual(60);
    expect(genuinelyPoor.overall).toBeLessThan(45);
  });

  it('returns Fresh Steel CSS tokens instead of hardcoded hex colors in score and BMI helpers', () => {
    const forbiddenHex = /^#[0-9a-f]{3,6}$/i;

    for (const bmi of [17, 22, 27, 33]) {
      expect(getBMICategory(bmi).color).not.toMatch(forbiddenHex);
      expect(getBMICategory(bmi).color.startsWith('var(--')).toBe(true);
    }

    for (const level of [1, 2, 3, 5] as const) {
      const legacy = getLegacyRecoveryScore(
        recoveryLog('2026-05-15', {
          sleepHours: level === 1 ? 4 : level === 5 ? 9 : 6,
          sleepQuality: level,
          sorenessLevel: level,
          energyLevel: level,
          stressLevel: level,
        })
      );
      expect(legacy.color).not.toMatch(forbiddenHex);
      expect(legacy.color.startsWith('var(--')).toBe(true);
    }
  });
});

describe('trainingLoadService — Hebrew tightAreas, 7-day acute window, and recovery staleness', () => {
  it('maps Hebrew BODY_AREAS to canonical English muscle groups', () => {
    expect(mapTightAreaToMuscleGroup('חזה')).toBe('Chest');
    expect(mapTightAreaToMuscleGroup('כתפיים')).toBe('Shoulders');
    expect(mapTightAreaToMuscleGroup('גב עליון')).toBe('Back');
    expect(mapTightAreaToMuscleGroup('גב תחתון')).toBe('Back');
    expect(mapTightAreaToMuscleGroup('שרירי ארבע ראשי')).toBe('Legs');
    expect(mapTightAreaToMuscleGroup('ירך אחורית')).toBe('Legs');
    expect(mapTightAreaToMuscleGroup('תאומים')).toBe('Legs');
    expect(mapTightAreaToMuscleGroup('ביצפס')).toBe('Arms');
    expect(mapTightAreaToMuscleGroup('טריצפס')).toBe('Arms');
    expect(mapTightAreaToMuscleGroup('בטן')).toBe('Core');
  });

  it('applies tightness penalty to trained English muscles without spawning Hebrew ghost rows', () => {
    const now = new Date('2026-05-15T12:00:00.000Z');
    const sessions = [workoutSession('s1', '2026-05-14', [exerciseBlock('Squat', 'Legs')])];
    const log = recoveryLog('2026-05-15', {
      tightAreas: ['שרירי ארבע ראשי', 'ירך אחורית'],
    });

    const load = calculateTrainingLoad(sessions, [log], { now });

    expect(load.muscles).toHaveLength(1);
    expect(load.muscles[0]?.muscle).toBe('Legs');
    expect(load.muscles[0]?.isTight).toBe(true);
    expect(load.muscles[0]?.status).toBe('fatigued');
    expect(load.muscles[0]!.recoveryScore).toBeLessThan(30);
  });

  it('uses a strictly 7-calendar-day acute window ([now-6d, now]) so day -7 sits in previous week', () => {
    const now = new Date('2026-05-15T12:00:00.000Z');
    const sessions = [
      // Today (day 0) -> acute
      workoutSession('today', '2026-05-15', [exerciseBlock('Bench', 'Chest')]),
      // 6 days ago (May 9) -> acute (7th inclusive day)
      workoutSession('day6', '2026-05-09', [exerciseBlock('Bench', 'Chest')]),
      // 7 days ago (May 8) -> previous week, NOT acute
      workoutSession('day7', '2026-05-08', [exerciseBlock('Bench', 'Chest')]),
    ];

    const load = calculateTrainingLoad(sessions, [], { now });

    expect(load.weeklySessionCount).toBe(2);
    expect(load.weeklyVolume).toBe(2000);
    expect(load.previousWeeklyVolume).toBe(1000);
  });

  it('decays recovery logs linearly between 48h and 72h and ignores logs >= 72h old', () => {
    const now = new Date('2026-05-15T12:00:00.000Z');
    const poorFields = {
      sleepHours: 4,
      sleepQuality: 1 as const,
      sorenessLevel: 1 as const,
      energyLevel: 1 as const,
      stressLevel: 1 as const,
    };

    const freshLog = recoveryLog('2026-05-15', {
      ...poorFields,
      createdAt: '2026-05-15T08:00:00.000Z', // 4h old
    });
    const decayingLog = recoveryLog('2026-05-13', {
      ...poorFields,
      createdAt: '2026-05-13T00:00:00.000Z', // 60h old (halfway between 48h and 72h)
    });
    const staleLog = recoveryLog('2026-05-12', {
      ...poorFields,
      createdAt: '2026-05-12T10:00:00.000Z', // 74h old (> 72h)
    });

    const freshScore = latestRecoveryScore([freshLog], now);
    const decayingScore = latestRecoveryScore([decayingLog], now);
    const staleScore = latestRecoveryScore([staleLog], now);

    expect(freshScore).toBe(calculateRecoveryScore(freshLog).overall);
    expect(decayingScore).not.toBeNull();
    expect(decayingScore!).toBeGreaterThan(freshScore!);
    expect(decayingScore!).toBeLessThan(82);
    expect(staleScore).toBeNull();

    const loadWithStale = calculateTrainingLoad([], [staleLog], { now });
    expect(loadWithStale.hasRecoveryData).toBe(false);
    expect(loadWithStale.recoveryScore).toBeNull();
  });
});
