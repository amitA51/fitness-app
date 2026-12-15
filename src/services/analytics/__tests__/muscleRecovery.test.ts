import { describe, expect, it } from 'vitest';
import type { WorkoutExercise, WorkoutSession, WorkoutSet } from '../../../types';
import {
  FRESH_THRESHOLD,
  MUSCLE_DEFINITIONS,
  SECONDARY_MUSCLE_WEIGHT,
  computeMuscleRecovery,
  resolveCanonicalRegions,
} from '../muscleRecovery';

const HOUR_MS = 60 * 60 * 1000;
const NOW = new Date('2026-12-15T18:00:00.000Z');

function makeSet(overrides: Partial<WorkoutSet> = {}, index = 1): WorkoutSet {
  return {
    id: `set-${index}`,
    setNumber: index,
    reps: 10,
    weight: 60,
    rpe: null,
    isWarmup: false,
    isCompleted: true,
    notes: '',
    completedAt: NOW.toISOString(),
    ...overrides,
  };
}

function makeExercise(
  params: {
    name: string;
    targetMuscle: string;
    setCount?: number;
    sets?: WorkoutSet[];
    trackingType?: WorkoutExercise['trackingType'];
    cardioActivity?: WorkoutExercise['cardioActivity'];
    primaryMuscle?: string;
    secondaryMuscles?: string[];
  },
  order = 0
): WorkoutExercise & { primaryMuscle?: string; secondaryMuscles?: string[] } {
  const count = params.setCount ?? 4;
  const sets = params.sets ?? Array.from({ length: count }, (_, idx) => makeSet({}, idx + 1));
  return {
    id: `ex-${order}-${params.name}`,
    exerciseId: `catalog-${params.name}`,
    exerciseName: params.name,
    targetMuscle: params.targetMuscle,
    muscleGroup: params.targetMuscle,
    sets,
    notes: '',
    restSeconds: 90,
    isCompleted: true,
    order,
    trackingType: params.trackingType,
    cardioActivity: params.cardioActivity,
    ...(params.primaryMuscle ? { primaryMuscle: params.primaryMuscle } : {}),
    ...(params.secondaryMuscles ? { secondaryMuscles: params.secondaryMuscles } : {}),
  };
}

function makeSession(
  id: string,
  hoursAgo: number,
  exercises: WorkoutExercise[],
  overrides: Partial<WorkoutSession> = {}
): WorkoutSession {
  const end = new Date(NOW.getTime() - hoursAgo * HOUR_MS);
  const start = new Date(end.getTime() - 45 * 60 * 1000);
  return {
    id,
    date: end.toISOString().slice(0, 10),
    startTime: start.toISOString(),
    endTime: end.toISOString(),
    duration: 2700,
    status: 'completed',
    templateId: null,
    notes: '',
    rating: null,
    totalVolume: 2400,
    caloriesBurned: null,
    createdAt: start.toISOString(),
    updatedAt: end.toISOString(),
    exercises,
    ...overrides,
  };
}

describe('computeMuscleRecovery', () => {
  it('returns all 14 canonical regions as untrained (100% ready) on empty history', () => {
    const report = computeMuscleRecovery([], NOW);

    expect(report.muscles).toHaveLength(MUSCLE_DEFINITIONS.length);
    expect(report.hasRecentWorkouts).toBe(false);
    expect(report.recentSessionCount).toBe(0);
    expect(report.overallScore).toBe(100);
    expect(report.needsRest).toEqual([]);
    expect(report.readyToTrain).toHaveLength(MUSCLE_DEFINITIONS.length);

    for (const m of report.muscles) {
      expect(m.status).toBe('untrained');
      expect(m.recoveryPct).toBe(100);
      expect(m.hoursSinceTrained).toBeNull();
      expect(m.hoursUntilFresh).toBe(0);
      expect(m.recentWorkingSets).toBe(0);
      expect(m.lastExercises).toEqual([]);
    }
  });

  it('marks heavily trained recent muscles as fatigued with positive hoursUntilFresh', () => {
    const session = makeSession('s1', 2, [
      makeExercise({
        name: 'Custom Quad Press',
        targetMuscle: 'Quads',
        setCount: 10,
      }),
    ]);

    const report = computeMuscleRecovery([session], NOW);
    const quads = report.byId.quads;

    expect(report.hasRecentWorkouts).toBe(true);
    expect(report.recentSessionCount).toBe(1);
    expect(quads.status).toBe('fatigued');
    expect(quads.recoveryPct).toBeLessThan(50);
    expect(quads.hoursSinceTrained).toBe(2);
    expect(quads.hoursUntilFresh).toBeGreaterThan(48);
    expect(quads.recentWorkingSets).toBe(10);
    expect(quads.lastExercises).toEqual(['Custom Quad Press']);
    expect(report.needsRest.map((m) => m.id)).toContain('quads');
    expect(report.readyToTrain.map((m) => m.id)).not.toContain('quads');
    expect(report.overallScore).toBeLessThan(100);

    // Advancing `now` by `hoursUntilFresh` brings the muscle to fresh (>= 85%).
    const future = new Date(NOW.getTime() + quads.hoursUntilFresh * HOUR_MS);
    const recovered = computeMuscleRecovery([session], future);
    expect(recovered.byId.quads.recoveryPct).toBeGreaterThanOrEqual(FRESH_THRESHOLD);
    expect(recovered.byId.quads.status).toBe('fresh');
    expect(recovered.byId.quads.hoursUntilFresh).toBe(0);
  });

  it('models partial recovery (50-84%) mid-window and transitions cleanly to fresh (>=85%)', () => {
    // 8 standard working sets on Chest (72h base window)
    const makeChestAt = (hoursAgo: number) =>
      computeMuscleRecovery(
        [
          makeSession('s-chest', hoursAgo, [
            makeExercise({ name: 'Custom Chest Iso', targetMuscle: 'Chest', setCount: 8 }),
          ]),
        ],
        NOW
      ).byId.chest;

    const at4h = makeChestAt(4);
    const at42h = makeChestAt(42);
    const at72h = makeChestAt(72);

    expect(at4h.status).toBe('fatigued');
    expect(at4h.recoveryPct).toBeLessThan(50);

    expect(at42h.status).toBe('recovering');
    expect(at42h.recoveryPct).toBeGreaterThanOrEqual(50);
    expect(at42h.recoveryPct).toBeLessThan(85);
    expect(at42h.hoursUntilFresh).toBeGreaterThan(0);

    expect(at72h.status).toBe('fresh');
    expect(at72h.recoveryPct).toBe(100);
    expect(at72h.hoursUntilFresh).toBe(0);
    expect(at72h.recentWorkingSets).toBe(8);
  });

  it('scales recovery windows by muscle size and session set volume', () => {
    // Same 6 working sets 32h ago: small muscle (biceps ~44h base) recovers faster than large muscle (quads 72h base).
    const sizeSession = makeSession('s-size', 32, [
      makeExercise({ name: 'Custom Curl', targetMuscle: 'Biceps', setCount: 6 }, 0),
      makeExercise({ name: 'Custom Leg Press', targetMuscle: 'Quads', setCount: 6 }, 1),
    ]);
    const sizeReport = computeMuscleRecovery([sizeSession], NOW);
    expect(sizeReport.byId.biceps.recoveryPct).toBeGreaterThan(sizeReport.byId.quads.recoveryPct);
    expect(sizeReport.byId.biceps.hoursUntilFresh).toBeLessThan(
      sizeReport.byId.quads.hoursUntilFresh
    );

    // Same large muscle (chest) 36h ago: 3 working sets recover faster than 10 working sets.
    const lightChest = computeMuscleRecovery(
      [
        makeSession('s-light', 36, [
          makeExercise({ name: 'Custom Chest Light', targetMuscle: 'Chest', setCount: 3 }),
        ]),
      ],
      NOW
    ).byId.chest;
    const heavyChest = computeMuscleRecovery(
      [
        makeSession('s-heavy', 36, [
          makeExercise({ name: 'Custom Chest Heavy', targetMuscle: 'Chest', setCount: 10 }),
        ]),
      ],
      NOW
    ).byId.chest;

    expect(lightChest.recoveryPct).toBeGreaterThan(heavyChest.recoveryPct);
    expect(lightChest.hoursUntilFresh).toBeLessThan(heavyChest.hoursUntilFresh);
  });

  it('excludes warm-up sets, skipped sets, incomplete sets, cardio, non-completed sessions, and >7d sessions', () => {
    const onlyIgnoredSets = makeSession('s-ignored-sets', 3, [
      makeExercise({
        name: 'Custom Bench',
        targetMuscle: 'Chest',
        sets: [
          makeSet({ isWarmup: true, isCompleted: true }, 1),
          makeSet({ skipped: true, isCompleted: true }, 2),
          makeSet({ isCompleted: false }, 3),
        ],
      }),
      makeExercise(
        {
          name: 'ריצה על מסילה | Treadmill Run',
          targetMuscle: 'Cardio',
          trackingType: 'cardio',
          cardioActivity: 'treadmill',
          setCount: 1,
        },
        1
      ),
    ]);

    const activeSession = makeSession(
      's-active',
      1,
      [makeExercise({ name: 'Custom Curl', targetMuscle: 'Biceps', setCount: 6 })],
      { status: 'active' }
    );

    const cancelledSession = makeSession(
      's-cancelled',
      1,
      [makeExercise({ name: 'Custom Press', targetMuscle: 'Shoulders', setCount: 6 })],
      { status: 'cancelled' }
    );

    const staleSession = makeSession('s-old', 8 * 24, [
      makeExercise({ name: 'Custom Squat', targetMuscle: 'Quads', setCount: 8 }),
    ]);

    const report = computeMuscleRecovery(
      [onlyIgnoredSets, activeSession, cancelledSession, staleSession],
      NOW
    );

    expect(report.hasRecentWorkouts).toBe(false);
    expect(report.recentSessionCount).toBe(0);
    expect(report.overallScore).toBe(100);
    expect(report.byId.chest.status).toBe('untrained');
    expect(report.byId.biceps.status).toBe('untrained');
    expect(report.byId.shoulders.status).toBe('untrained');
    expect(report.byId.quads.status).toBe('untrained');
  });

  it('applies primary (1.0) and secondary (0.45) muscle load from built-in catalog metadata', () => {
    // Built-in "לחיצת חזה | Bench Press": primary chest, secondary Triceps + Shoulders.
    const session = makeSession('s-bench', 2, [
      makeExercise({
        name: 'לחיצת חזה | Bench Press',
        targetMuscle: 'Chest',
        setCount: 6,
      }),
    ]);

    const report = computeMuscleRecovery([session], NOW);
    const chest = report.byId.chest;
    const triceps = report.byId.triceps;
    const shoulders = report.byId.shoulders;
    const quads = report.byId.quads;

    expect(chest.recentWorkingSets).toBe(6);
    expect(triceps.recentWorkingSets).toBe(Math.round(6 * SECONDARY_MUSCLE_WEIGHT * 10) / 10);
    expect(shoulders.recentWorkingSets).toBe(Math.round(6 * SECONDARY_MUSCLE_WEIGHT * 10) / 10);

    // Primary muscle is significantly more fatigued than secondary synergists.
    expect(chest.recoveryPct).toBeLessThan(triceps.recoveryPct);
    expect(chest.recoveryPct).toBeLessThan(shoulders.recoveryPct);
    expect(triceps.recoveryPct).toBeLessThan(100);
    expect(shoulders.recoveryPct).toBeLessThan(100);
    expect(quads.status).toBe('untrained');
    expect(quads.recoveryPct).toBe(100);
  });

  it('refines coarse Legs sessions via catalog primaryMuscle (e.g. RDL -> hamstrings primary, glutes/lowerback secondary)', () => {
    const session = makeSession('s-rdl', 4, [
      makeExercise({
        name: 'דדליפט רומני | Romanian Deadlift (RDL)',
        targetMuscle: 'Legs',
        setCount: 5,
      }),
    ]);

    const report = computeMuscleRecovery([session], NOW);

    expect(report.byId.hamstrings.recentWorkingSets).toBe(5);
    expect(report.byId.glutes.recentWorkingSets).toBe(2.3); // 5 * 0.45 = 2.25 -> 2.3
    expect(report.byId.lowerback.recentWorkingSets).toBe(2.3);
    // Quads were NOT targeted by RDL, even though coarse group is "Legs".
    expect(report.byId.quads.status).toBe('untrained');
    expect(report.byId.quads.recentWorkingSets).toBe(0);
  });

  it('combines cumulative fatigue across multiple sessions and orders lastExercises newest first', () => {
    const older = makeSession('s-older', 48, [
      makeExercise({ name: 'Custom Bench A', targetMuscle: 'Chest', setCount: 4 }),
    ]);
    const newer = makeSession('s-newer', 6, [
      makeExercise({ name: 'Custom Fly B', targetMuscle: 'Chest', setCount: 4 }),
    ]);

    const singleNewer = computeMuscleRecovery([newer], NOW);
    const combined = computeMuscleRecovery([older, newer], NOW);

    expect(combined.recentSessionCount).toBe(2);
    expect(combined.byId.chest.recentWorkingSets).toBe(8);
    expect(combined.byId.chest.hoursSinceTrained).toBe(6);
    expect(combined.byId.chest.recoveryPct).toBeLessThan(singleNewer.byId.chest.recoveryPct);
    expect(combined.byId.chest.lastExercises).toEqual(['Custom Fly B', 'Custom Bench A']);
  });

  it('does not double-count a region listed in both primary and secondary', () => {
    const session = makeSession('s-dedup', 2, [
      makeExercise({
        name: 'Custom Overlap Move',
        targetMuscle: 'Hamstrings',
        primaryMuscle: 'hamstrings',
        secondaryMuscles: ['Hamstrings', 'Glutes'],
        setCount: 4,
      }),
    ]);

    const report = computeMuscleRecovery([session], NOW);
    expect(report.byId.hamstrings.recentWorkingSets).toBe(4);
    expect(report.byId.glutes.recentWorkingSets).toBe(1.8);
  });

  it('resolves catalog fine-grained keys and Hebrew muscle names cleanly', () => {
    expect(resolveCanonicalRegions('quadriceps')).toEqual(['quads']);
    expect(resolveCanonicalRegions('abdominals')).toEqual(['abs']);
    expect(resolveCanonicalRegions('middle back')).toEqual(['lats', 'traps']);
    expect(resolveCanonicalRegions('מיתרי הירך')).toEqual(['hamstrings']);
    expect(resolveCanonicalRegions('גב תחתון')).toEqual(['lowerback']);
    expect(resolveCanonicalRegions('Cardio')).toEqual([]);
  });
});
