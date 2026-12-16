import { describe, expect, it } from 'vitest';
import type { WorkoutExercise, WorkoutSession, WorkoutSet } from '../../../types';
import { classifyExerciseBalance, computeMuscleBalance } from '../muscleBalance';

const NOW = new Date(2026, 3, 15, 12, 0, 0);

function dateDaysAgo(daysAgo: number): Date {
  const d = new Date(NOW);
  d.setDate(d.getDate() - daysAgo);
  return d;
}

function dateStr(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function makeSet(overrides: Partial<WorkoutSet> = {}): WorkoutSet {
  return {
    id: `set-${Math.random().toString(36).slice(2)}`,
    setNumber: 1,
    reps: 8,
    weight: 60,
    rpe: 8,
    isWarmup: false,
    isCompleted: true,
    notes: '',
    completedAt: NOW.toISOString(),
    ...overrides,
  };
}

function makeExercise(
  name: string,
  muscle: string,
  workingSets: number,
  extra: Partial<WorkoutExercise> & { warmupSets?: number; skippedSets?: number } = {}
): WorkoutExercise {
  const { warmupSets = 0, skippedSets = 0, ...rest } = extra;
  return {
    id: `ex-${Math.random().toString(36).slice(2)}`,
    exerciseId: name.toLowerCase().replace(/\s+/g, '-'),
    exerciseName: name,
    targetMuscle: muscle,
    muscleGroup: muscle,
    sets: [
      ...Array.from({ length: warmupSets }, () => makeSet({ isWarmup: true })),
      ...Array.from({ length: workingSets }, () => makeSet()),
      ...Array.from({ length: skippedSets }, () => makeSet({ skipped: true })),
    ],
    notes: '',
    restSeconds: 90,
    isCompleted: true,
    order: 0,
    ...rest,
  };
}

function makeSession(
  daysAgo: number,
  exercises: WorkoutExercise[],
  status: WorkoutSession['status'] = 'completed'
): WorkoutSession {
  const d = dateDaysAgo(daysAgo);
  const key = dateStr(d);
  const iso = d.toISOString();
  return {
    id: `sess-${key}-${Math.random().toString(36).slice(2)}`,
    date: key,
    startTime: iso,
    endTime: iso,
    exercises,
    duration: 3600,
    status,
    templateId: null,
    notes: '',
    rating: null,
    totalVolume: 3000,
    caloriesBurned: null,
    createdAt: iso,
    updatedAt: iso,
  };
}

describe('muscleBalance — exercise classifier', () => {
  it('classifies push, pull, rear-delt pull, lateral delts, upper, lower, quads, and posterior chain', () => {
    expect(
      classifyExerciseBalance(makeExercise('לחיצת חזה | Bench Press', 'Chest', 4))
    ).toMatchObject({
      pushPull: 'push',
      upperLower: 'upper',
      quadPosterior: null,
    });

    expect(
      classifyExerciseBalance(makeExercise('משיכה לפנים | Face Pull', 'Shoulders', 3))
    ).toMatchObject({
      pushPull: 'pull',
      upperLower: 'upper',
    });

    expect(
      classifyExerciseBalance(makeExercise('פרפר הפוך במכונה | Reverse Pec Deck', 'Shoulders', 3))
    ).toMatchObject({
      pushPull: 'pull',
      upperLower: 'upper',
    });

    expect(
      classifyExerciseBalance(makeExercise('לחיצת כתפיים | Overhead Press', 'Shoulders', 3))
    ).toMatchObject({
      pushPull: 'push',
      upperLower: 'upper',
    });

    expect(
      classifyExerciseBalance(makeExercise('הרחקה לצדדים | Dumbbell Lateral Raise', 'Shoulders', 3))
    ).toMatchObject({
      pushPull: null,
      upperLower: 'upper',
    });

    expect(classifyExerciseBalance(makeExercise('סקוואט | Back Squat', 'Legs', 4))).toMatchObject({
      pushPull: null,
      upperLower: 'lower',
      quadPosterior: 'quads',
    });

    expect(
      classifyExerciseBalance(makeExercise('דדליפט רומני | Romanian Deadlift (RDL)', 'Legs', 4))
    ).toMatchObject({
      pushPull: null,
      upperLower: 'lower',
      quadPosterior: 'posterior',
    });

    expect(
      classifyExerciseBalance(makeExercise('תאומים בעמידה | Standing Calf Raise', 'Legs', 4))
    ).toMatchObject({
      pushPull: null,
      upperLower: 'lower',
      quadPosterior: null,
    });
  });
});

describe('muscleBalance — 28-day balance calculation & recommendations', () => {
  it('detects perfectly balanced ratios within 0.8–1.25 with no correction CTA', () => {
    // 20 push vs 19 pull -> 1.05:1 (balanced)
    // 39 upper vs 36 lower -> 1.08:1 (balanced)
    // 18 quads vs 18 posterior -> 1.00:1 (balanced)
    const sessions: WorkoutSession[] = [
      makeSession(2, [
        makeExercise('לחיצת חזה | Bench Press', 'Chest', 12, { warmupSets: 2, skippedSets: 1 }),
        makeExercise('לחיצת כתפיים | Overhead Press', 'Shoulders', 4),
        makeExercise('פשיטת מרפק | Tricep Pushdown', 'Triceps', 4),
      ]),
      makeSession(4, [
        makeExercise('חתירה במוט | Barbell Row', 'Back', 12),
        makeExercise('כפיפת מרפק | Barbell Curl', 'Biceps', 4),
        makeExercise('פרפר הפוך במכונה | Reverse Pec Deck', 'Shoulders', 3),
      ]),
      makeSession(6, [
        makeExercise('סקוואט | Back Squat', 'Legs', 18),
        makeExercise('דדליפט רומני | Romanian Deadlift (RDL)', 'Legs', 10),
        makeExercise('היפ תראסט | Hip Thrust', 'Glutes', 8),
      ]),
    ];

    const report = computeMuscleBalance(sessions, { now: NOW });
    expect(report.hasData).toBe(true);
    expect(report.sessionCount).toBe(3);

    const [pushPull, upperLower, quadPost] = report.axes;
    expect(pushPull?.ratioLabel).toBe('1.05:1');
    expect(pushPull?.status).toBe('balanced');
    expect(upperLower?.ratioLabel).toBe('1.08:1');
    expect(upperLower?.status).toBe('balanced');
    expect(quadPost?.ratioLabel).toBe('1.00:1');
    expect(quadPost?.status).toBe('balanced');
    expect(report.recommendedAction).toBeNull();
  });

  it('flags severe push dominance, ignores >28d/cancelled/cardio sessions, and deep-links to Back', () => {
    const sessions: WorkoutSession[] = [
      // Inside 28d: heavy Push (16 sets), light Pull (4 sets) -> 4.00:1 needs_balance
      makeSession(3, [
        makeExercise('לחיצת חזה | Bench Press', 'Chest', 12),
        makeExercise('פשיטת מרפק | Tricep Pushdown', 'Triceps', 4),
        makeExercise('מתח | Pull-Up', 'Back', 4),
      ]),
      // Equal legs so push/pull is the primary imbalance
      makeSession(5, [
        makeExercise('סקוואט | Back Squat', 'Legs', 10),
        makeExercise('דדליפט רומני | Romanian Deadlift (RDL)', 'Legs', 10),
      ]),
      // Outside 28d (day 35) — must be excluded
      makeSession(35, [makeExercise('חתירה במוט | Barbell Row', 'Back', 20)]),
      // Cancelled session — must be excluded
      makeSession(2, [makeExercise('חתירה במוט | Barbell Row', 'Back', 20)], 'cancelled'),
      // Cardio session — must be excluded
      makeSession(1, [
        makeExercise('ריצה | Run', 'Cardio', 1, { trackingType: 'cardio', cardioActivity: 'run' }),
      ]),
    ];

    const report = computeMuscleBalance(sessions, { now: NOW });
    const pushPull = report.axes[0]!;
    expect(pushPull.sideA.sets).toBe(16);
    expect(pushPull.sideB.sets).toBe(4);
    expect(pushPull.ratio).toBe(4);
    expect(pushPull.ratioLabel).toBe('4.00:1');
    expect(pushPull.status).toBe('needs_balance');
    expect(pushPull.undertrainedSide).toBe('b');

    expect(report.recommendedAction).toMatchObject({
      axisId: 'push_pull',
      route: '/exercises?muscle=Back',
    });
    expect(report.takeawayHe).toContain('משיכה');
  });

  it('detects slight_bias (1.26–1.6) and quad vs posterior deep link', () => {
    const sessions: WorkoutSession[] = [
      makeSession(2, [
        makeExercise('לחיצת חזה | Bench Press', 'Chest', 10),
        makeExercise('חתירה במוט | Barbell Row', 'Back', 10),
        makeExercise('סקוואט | Back Squat', 'Legs', 14),
        makeExercise('דדליפט רומני | Romanian Deadlift (RDL)', 'Legs', 10),
      ]),
    ];

    const report = computeMuscleBalance(sessions, { now: NOW });
    const quadPost = report.axes[2]!;
    expect(quadPost.ratioLabel).toBe('1.40:1');
    expect(quadPost.status).toBe('slight_bias');
    expect(quadPost.undertrainedSide).toBe('b');
    expect(report.recommendedAction?.axisId).toBe('quad_posterior');
    expect(report.recommendedAction?.route).toContain('/exercises?muscle=Legs');
  });

  it('returns graceful empty report when no strength sets exist in the last 28 days', () => {
    const report = computeMuscleBalance([], { now: NOW });
    expect(report.hasData).toBe(false);
    expect(report.totalWorkingSets).toBe(0);
    expect(report.axes.every((a) => a.status === 'no_data')).toBe(true);
    expect(report.recommendedAction).toBeNull();
  });
});
