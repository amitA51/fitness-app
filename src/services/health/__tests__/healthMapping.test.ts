import type { Workout, WorkoutType } from '@capgo/capacitor-health';
import { describe, expect, it } from 'vitest';
import type { WorkoutSession } from '../../../types';
import { buildCardioSession, cardioEffortsOf, isCardioActivity } from '../../../utils/cardio';
import {
  WORKOUT_TYPE_TO_ACTIVITY,
  activityForWorkout,
  cardioRichness,
  healthSessionFrom,
  healthSessionId,
  healthWorkoutKey,
  isSameWorkout,
  planHealthImport,
  summarizeHeartRate,
} from '../healthMapping';

const NOW = Date.parse('2026-10-29T08:00:00.000Z');
const START = '2026-10-28T05:00:00.000Z';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-8[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

const workout = (over: Partial<Workout> = {}): Workout => ({
  workoutType: 'running',
  duration: 1800,
  startDate: START,
  endDate: '2026-10-28T05:31:00.000Z',
  totalDistance: 5200,
  totalEnergyBurned: 410,
  platformId: 'A1B2C3D4-0000-4000-8000-000000000001',
  sourceName: 'Apple Watch',
  ...over,
});

/** The first element; fails the test, not the typecheck, when there is none. */
function first<T>(xs: readonly T[]): T {
  const x = xs[0];
  if (x === undefined) throw new Error('expected at least one element');
  return x;
}

const shifted = (iso: string, ms: number) => new Date(Date.parse(iso) + ms).toISOString();

describe('workout type → activity', () => {
  it.each<[WorkoutType, string | null]>([
    ['running', 'run'],
    ['runningTreadmill', 'treadmill'],
    ['walking', 'walk'],
    ['hiking', 'hike'],
    ['cycling', 'cycle'],
    ['bikingStationary', 'indoor_cycle'],
    ['swimmingPool', 'swim'],
    ['swimmingOpenWater', 'swim'],
    ['rowingMachine', 'row'],
    ['elliptical', 'elliptical'],
    ['stairClimbingMachine', 'stairs'],
    ['jumpRope', 'jump_rope'],
    ['highIntensityIntervalTraining', 'hiit'],
    ['crossTraining', 'crossfit'],
    ['yoga', 'yoga'],
    ['barre', 'pilates'],
    ['flexibility', 'stretching'],
    ['cardioDance', 'dance'],
    ['kickboxing', 'combat'],
    ['squash', 'padel'],
    ['tableTennis', 'tennis'],
    ['soccer', 'soccer'],
    ['volleyball', 'basketball'],
    ['rockClimbing', 'climbing'],
    ['paddleSports', 'kayak'],
    ['surfingSports', 'surf'],
    ['snowboarding', 'ski'],
    ['rugby', 'other'],
  ])('%s → %s', (type, expected) => {
    expect(activityForWorkout({ workoutType: type })).toBe(expected);
  });

  it('skips strength, like Strava: lifting is logged in the app set by set', () => {
    const strength: WorkoutType[] = [
      'strengthTraining',
      'traditionalStrengthTraining',
      'functionalStrengthTraining',
      'weightlifting',
      'coreTraining',
      'benchPress',
      'deadlift',
      'latPullDown',
      'plank',
    ];
    for (const t of strength) expect(activityForWorkout({ workoutType: t })).toBeNull();
  });

  it('skips the generic workout, rest and breathing, and sports with no kin', () => {
    for (const t of [
      'other',
      'meditation',
      'guidedBreathing',
      'cooldown',
      'golf',
      'fishing',
    ] as const) {
      expect(activityForWorkout({ workoutType: t })).toBeNull();
    }
  });

  it('every mapped value is one of the app activities', () => {
    for (const value of Object.values(WORKOUT_TYPE_TO_ACTIVITY)) {
      if (value !== null) expect(isCardioActivity(value)).toBe(true);
    }
  });

  it('a HealthKit indoor run is a treadmill run, an indoor ride is on the trainer', () => {
    const indoor = { HKIndoorWorkout: '1' };
    expect(activityForWorkout({ workoutType: 'running', metadata: indoor })).toBe('treadmill');
    expect(activityForWorkout({ workoutType: 'walking', metadata: indoor })).toBe('treadmill');
    expect(activityForWorkout({ workoutType: 'cycling', metadata: indoor })).toBe('indoor_cycle');
    expect(activityForWorkout({ workoutType: 'running', metadata: { HKIndoorWorkout: '0' } })).toBe(
      'run'
    );
  });
});

describe('healthSessionId', () => {
  it('is a stable, UUID-shaped id per workout', () => {
    const key = healthWorkoutKey('ios', workout());
    expect(healthSessionId(key)).toBe(healthSessionId(key));
    expect(healthSessionId(key)).toMatch(UUID);
  });

  it('differs between workouts and between stores', () => {
    const a = healthSessionId(healthWorkoutKey('ios', workout()));
    const b = healthSessionId(healthWorkoutKey('ios', workout({ platformId: 'other-id' })));
    const c = healthSessionId(healthWorkoutKey('android', workout()));
    expect(new Set([a, b, c]).size).toBe(3);
  });

  it('falls back to type + start when the store gives no id', () => {
    const key = healthWorkoutKey('android', workout({ platformId: undefined }));
    expect(key).toBe(`android:running:${Date.parse(START)}`);
  });
});

describe('summarizeHeartRate', () => {
  it('reads one bucket as is', () => {
    const hr = summarizeHeartRate(
      [
        {
          startDate: START,
          endDate: '2026-10-29T05:00:00.000Z',
          values: { average: 151.4, max: 178 },
        },
      ],
      START,
      '2026-10-28T05:30:00.000Z'
    );
    expect(hr).toEqual({ avg: 151, max: 178 });
  });

  it('weights two midnight-split buckets by how much of the workout each covers', () => {
    const start = '2026-10-28T23:30:00.000Z';
    const end = '2026-10-29T00:30:00.000Z';
    const hr = summarizeHeartRate(
      [
        {
          startDate: '2026-10-28T00:00:00.000Z',
          endDate: '2026-10-29T00:00:00.000Z',
          values: { average: 120, max: 140 },
        },
        {
          startDate: '2026-10-29T00:00:00.000Z',
          endDate: '2026-10-30T00:00:00.000Z',
          values: { average: 160, max: 185 },
        },
      ],
      start,
      end
    );
    expect(hr).toEqual({ avg: 140, max: 185 });
  });

  it('is empty when the store has no heart rate', () => {
    expect(summarizeHeartRate([], START, START)).toEqual({ avg: null, max: null });
  });
});

describe('healthSessionFrom', () => {
  it('builds the same cardio session the log sheet does', () => {
    const s = healthSessionFrom(workout(), 'ios', { avg: 152, max: 176 }, 72, NOW);
    expect(s).not.toBeNull();
    const session = s as WorkoutSession;
    expect(session.id).toBe(healthSessionId(healthWorkoutKey('ios', workout())));
    expect(session.status).toBe('completed');
    expect(session.startTime).toBe(START);
    expect(session.duration).toBe(1800);
    // Wall clock (31 min) is kept as the end, moving time (30 min) as the duration.
    expect(session.endTime).toBe('2026-10-28T05:31:00.000Z');
    const effort = first(cardioEffortsOf(session));
    expect(effort.activity).toBe('run');
    expect(effort.distanceKm).toBeCloseTo(5.2);
    expect(effort.avgHr).toBe(152);
    expect(effort.maxHr).toBe(176);
    expect(effort.typedCalories).toBe(410);
    expect(session.caloriesBurned).toBe(410);
  });

  it('drops the distance of a sport that has none (a yoga class)', () => {
    const s = healthSessionFrom(workout({ workoutType: 'yoga' }), 'android', null, null, NOW);
    expect(first(cardioEffortsOf(s as WorkoutSession)).distanceKm).toBe(0);
  });

  it('falls back to the wall clock when the store reports no duration', () => {
    const s = healthSessionFrom(workout({ duration: 0 }), 'android', null, null, NOW);
    expect(s?.duration).toBe(31 * 60);
  });

  it('returns null for strength and for a workout with no time', () => {
    expect(
      healthSessionFrom(workout({ workoutType: 'strengthTraining' }), 'ios', null, null, NOW)
    ).toBeNull();
    expect(
      healthSessionFrom(workout({ duration: 0, endDate: START }), 'ios', null, null, NOW)
    ).toBeNull();
  });
});

describe('isSameWorkout', () => {
  const base = { startTime: START, duration: 1800 };

  it('same start within 2 minutes and duration within 10% is one workout', () => {
    expect(isSameWorkout(base, { startTime: shifted(START, 90_000), duration: 1700 })).toBe(true);
    expect(isSameWorkout(base, { startTime: shifted(START, -120_000), duration: 1980 })).toBe(true);
  });

  it('a start 3 minutes apart or a duration 15% off is not', () => {
    expect(isSameWorkout(base, { startTime: shifted(START, 180_000), duration: 1800 })).toBe(false);
    expect(isSameWorkout(base, { startTime: START, duration: 1530 })).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// planHealthImport — de-duplication and "keep the richer one"
// ---------------------------------------------------------------------------

const handLogged = (): WorkoutSession => ({
  ...buildCardioSession(
    {
      activity: 'run',
      startTime: shifted(START, 60_000),
      durationSec: 1750,
      effort: 7,
      notes: 'בוקר',
    },
    NOW
  ),
  id: 'hand-logged',
});

const fromStrava = (): WorkoutSession => {
  const s = buildCardioSession(
    {
      activity: 'run',
      startTime: START,
      durationSec: 1790,
      distanceKm: 5.2,
      avgHr: 150,
      maxHr: 175,
      calories: 400,
      splits: [{ index: 1, distanceKm: 1, seconds: 340 }],
      route: {
        points: [
          [32, 34],
          [32.01, 34.01],
        ],
        source: 'strava',
      },
    },
    NOW
  );
  return {
    ...s,
    id: 'strava-1',
    exercises: s.exercises.map((ex) => ({
      ...ex,
      external: { provider: 'strava', activityId: 1, detailed: true },
    })),
  };
};

const gymSession = (): WorkoutSession => {
  const cardio = buildCardioSession(
    { activity: 'treadmill', startTime: START, durationSec: 1800 },
    NOW
  );
  const ex = first(cardio.exercises);
  return {
    ...cardio,
    id: 'gym',
    exercises: [
      ex,
      {
        ...ex,
        id: 'bench',
        exerciseId: 'bench',
        exerciseName: 'Bench Press',
        name: 'Bench Press',
        trackingType: 'weight_reps',
        cardioActivity: undefined,
        sets: ex.sets.map((set) => ({ ...set, weight: 80, reps: 8, duration: undefined })),
      },
    ],
  };
};

const fromWatch = (over: Partial<Workout> = {}) =>
  healthSessionFrom(workout(over), 'ios', { avg: 152, max: 176 }, null, NOW) as WorkoutSession;

describe('planHealthImport', () => {
  it('a new watch workout is created', () => {
    const plan = planHealthImport([fromWatch()], [], NOW);
    expect(plan.create).toHaveLength(1);
    expect(plan.update).toHaveLength(0);
  });

  it('an id already in the app is skipped: re-importing is a no-op', () => {
    const s = fromWatch();
    const plan = planHealthImport([s], [s], NOW);
    expect(plan).toEqual({ create: [], update: [], duplicates: 0 });
  });

  it('a run logged by hand gets the watch measurements and keeps what the user wrote', () => {
    const plan = planHealthImport([fromWatch()], [handLogged()], NOW);
    expect(plan.create).toHaveLength(0);
    expect(plan.duplicates).toBe(1);
    expect(plan.update).toHaveLength(1);
    const updated = first(plan.update);
    expect(updated.id).toBe('hand-logged');
    expect(updated.notes).toBe('בוקר');
    const effort = first(cardioEffortsOf(updated));
    expect(effort.durationSec).toBe(1750);
    expect(effort.effort).toBe(7);
    expect(effort.avgHr).toBe(152);
    expect(effort.maxHr).toBe(176);
    expect(effort.distanceKm).toBeCloseTo(5.2);
    expect(effort.typedCalories).toBe(410);
    expect(updated.caloriesBurned).toBe(410);
    expect(updated.updatedAt).toBe(new Date(NOW).toISOString());
  });

  it('the richer Strava copy wins and is left untouched', () => {
    const strava = fromStrava();
    expect(cardioRichness(strava)).toBeGreaterThan(cardioRichness(fromWatch()));
    const plan = planHealthImport([fromWatch()], [strava], NOW);
    expect(plan).toEqual({ create: [], update: [], duplicates: 1 });
  });

  it('a gym session at the same time always wins', () => {
    const plan = planHealthImport([fromWatch()], [gymSession()], NOW);
    expect(plan).toEqual({ create: [], update: [], duplicates: 1 });
  });

  it('two store copies of one workout (watch + Strava app) keep the richer', () => {
    const bare = healthSessionFrom(
      workout({
        platformId: 'strava-copy',
        totalDistance: undefined,
        totalEnergyBurned: undefined,
      }),
      'ios',
      null,
      null,
      NOW
    ) as WorkoutSession;
    const rich = fromWatch({ startDate: shifted(START, 30_000) });
    const plan = planHealthImport([bare, rich], [], NOW);
    expect(plan.create.map((s) => s.id)).toEqual([rich.id]);
    expect(plan.duplicates).toBe(1);
  });

  it('a cancelled session does not hide the real workout', () => {
    const cancelled = { ...handLogged(), status: 'cancelled' as const };
    const plan = planHealthImport([fromWatch()], [cancelled], NOW);
    expect(plan.create).toHaveLength(1);
  });
});
