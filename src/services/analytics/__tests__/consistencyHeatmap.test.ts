import { describe, expect, it } from 'vitest';
import type { PersonalRecord, WorkoutExercise, WorkoutSession, WorkoutSet } from '../../../types';
import {
  HEATMAP_WEEKS_DESKTOP,
  HEATMAP_WEEKS_MOBILE,
  computeConsistencyHeatmap,
  formatTonnageDigits,
} from '../consistencyHeatmap';

// Wednesday 2026-04-15 12:00 local (Israeli week Sun 2026-04-12 .. Sat 2026-04-18)
const NOW = new Date(2026, 3, 15, 12, 0, 0);

function dateOffset(daysAgo: number): Date {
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
    reps: 10,
    weight: 50,
    rpe: 7.5,
    isWarmup: false,
    isCompleted: true,
    notes: '',
    completedAt: NOW.toISOString(),
    ...overrides,
  };
}

function makeStrengthSession(
  daysAgo: number,
  options: {
    setsCount?: number;
    weight?: number;
    reps?: number;
    rpe?: number | null;
    duration?: number;
    muscle?: string;
    status?: WorkoutSession['status'];
  } = {}
): WorkoutSession {
  const {
    setsCount = 10,
    weight = 50,
    reps = 10,
    rpe = 7.5,
    duration = 3000,
    muscle = 'Chest',
    status = 'completed',
  } = options;
  const d = dateOffset(daysAgo);
  const key = dateStr(d);
  const iso = d.toISOString();
  const sets = Array.from({ length: setsCount }, (_, i) =>
    makeSet({ setNumber: i + 1, weight, reps, rpe })
  );
  const exercise: WorkoutExercise = {
    id: `ex-${key}-${Math.random().toString(36).slice(2)}`,
    exerciseId: 'bench',
    exerciseName: 'לחיצת חזה | Bench Press',
    targetMuscle: muscle,
    muscleGroup: muscle,
    sets,
    notes: '',
    restSeconds: 90,
    isCompleted: true,
    order: 0,
  };
  return {
    id: `sess-${key}-${Math.random().toString(36).slice(2)}`,
    date: key,
    startTime: iso,
    endTime: iso,
    exercises: [exercise],
    duration,
    status,
    templateId: null,
    notes: '',
    rating: null,
    totalVolume: setsCount * weight * reps,
    caloriesBurned: null,
    createdAt: iso,
    updatedAt: iso,
  };
}

function makeCardioSession(daysAgo: number, durationSec = 1800): WorkoutSession {
  const d = dateOffset(daysAgo);
  const key = dateStr(d);
  const iso = d.toISOString();
  return {
    id: `cardio-${key}`,
    date: key,
    startTime: iso,
    endTime: iso,
    exercises: [
      {
        id: `ex-run-${key}`,
        exerciseId: 'run',
        exerciseName: 'ריצה | Run',
        targetMuscle: 'Cardio',
        muscleGroup: 'Cardio',
        trackingType: 'cardio',
        cardioActivity: 'run',
        sets: [
          makeSet({
            reps: 0,
            weight: 0,
            duration: durationSec,
            distanceKm: 5,
          }),
        ],
        notes: '',
        restSeconds: 0,
        isCompleted: true,
        order: 0,
      },
    ],
    duration: durationSec,
    status: 'completed',
    templateId: null,
    notes: '',
    rating: null,
    totalVolume: 0,
    caloriesBurned: 350,
    createdAt: iso,
    updatedAt: iso,
  };
}

describe('consistencyHeatmap', () => {
  it('builds 16 Sunday-based weeks by default and 24 weeks for desktop with future days flagged', () => {
    const mobile = computeConsistencyHeatmap([], [], { now: NOW });
    expect(mobile.weeksCount).toBe(HEATMAP_WEEKS_MOBILE);
    expect(mobile.weeks).toHaveLength(16);
    expect(mobile.weeks.every((w) => w.days.length === 7)).toBe(true);
    expect(mobile.weeks[0]?.days[0]?.dayOfWeek).toBe(0);
    expect(mobile.weeks[0]?.days[6]?.dayOfWeek).toBe(6);

    const desktop = computeConsistencyHeatmap([], [], {
      weeks: HEATMAP_WEEKS_DESKTOP,
      now: NOW,
    });
    expect(desktop.weeksCount).toBe(24);
    expect(desktop.weeks).toHaveLength(24);

    // Current week (Sun Apr 12 .. Sat Apr 18) with NOW = Wed Apr 15:
    // Thu/Fri/Sat (indices 4, 5, 6) must be marked isFuture.
    const currentWeek = mobile.weeks[mobile.weeks.length - 1]!;
    expect(currentWeek.days[3]?.isToday).toBe(true);
    expect(currentWeek.days[3]?.isFuture).toBe(false);
    expect(currentWeek.days[4]?.isFuture).toBe(true);
    expect(currentWeek.days[5]?.isFuture).toBe(true);
    expect(currentWeek.days[6]?.isFuture).toBe(true);
    expect(mobile.strongestWeek).toBeNull();
    expect(mobile.defaultSelectedDate).toBe('2026-04-15');
  });

  it('classifies rest (0), light/cardio (1), moderate (2), intense (3) and attaches PR markers', () => {
    const sessions: WorkoutSession[] = [
      // Cancelled session should be ignored completely
      makeStrengthSession(1, { setsCount: 15, weight: 100, status: 'cancelled' }),
      // Light cardio -> level 1
      makeCardioSession(2, 1800),
      // Moderate strength -> level 2 (10 sets * 50 * 8 = 4,000 kg)
      makeStrengthSession(3, { setsCount: 10, weight: 50, reps: 8, rpe: 7.5 }),
      // Intense strength -> level 3 (20 sets * 80 * 8 = 12,800 kg, high RPE)
      makeStrengthSession(5, { setsCount: 20, weight: 80, reps: 8, rpe: 9, muscle: 'Back' }),
      // Light short strength -> level 1 (4 sets * 30 * 8 = 960 kg, 15 min)
      makeStrengthSession(6, { setsCount: 4, weight: 30, reps: 8, rpe: 6, duration: 900 }),
    ];

    const prDate = dateStr(dateOffset(5));
    const prs: PersonalRecord[] = [
      {
        id: 'pr-1',
        exerciseId: 'row',
        exerciseName: 'חתירה במוט | Barbell Row',
        date: prDate,
        weight: 100,
        reps: 5,
        type: 'weight',
      },
    ];

    const result = computeConsistencyHeatmap(sessions, prs, { now: NOW });
    const allDays = result.weeks.flatMap((w) => w.days);
    const byDate = new Map(allDays.map((d) => [d.date, d]));

    expect(byDate.get(dateStr(dateOffset(1)))?.intensity).toBe(0);
    expect(byDate.get(dateStr(dateOffset(1)))?.workoutLabel).toBe('יום מנוחה');

    const cardioDay = byDate.get(dateStr(dateOffset(2)))!;
    expect(cardioDay.intensity).toBe(1);
    expect(cardioDay.isCardioOnly).toBe(true);
    expect(cardioDay.workoutLabel).toBe('אימון אירובי');

    const moderateDay = byDate.get(dateStr(dateOffset(3)))!;
    expect(moderateDay.intensity).toBe(2);
    expect(moderateDay.volumeKg).toBe(4000);

    const intenseDay = byDate.get(prDate)!;
    expect(intenseDay.intensity).toBe(3);
    expect(intenseDay.hasPR).toBe(true);
    expect(intenseDay.prCount).toBe(1);
    expect(intenseDay.workoutLabel).toContain('גב');

    const lightDay = byDate.get(dateStr(dateOffset(6)))!;
    expect(lightDay.intensity).toBe(1);

    expect(result.totalWorkouts).toBe(4);
    expect(result.prDays).toBe(1);
    expect(result.defaultSelectedDate).toBe(dateStr(dateOffset(2)));
  });

  it('computes weeklyStreak accurately including active-last-week grace and strongestWeek tie-breaks', () => {
    // Active in weeks -1, -2, -3 (0 workouts yet this week -> grace preserves 3-week streak)
    // Week -1: 2 sessions (days 5, 7 -> Fri Apr 10, Wed Apr 8)
    // Week -2: 3 sessions (days 12, 14, 16 -> Fri Apr 3, Wed Apr 1, Mon Mar 30) — strongest by count
    // Week -3: 1 session (day 21 -> Wed Mar 25)
    // Gap in week -4, then 1 session in week -5 (day 35)
    const sessions: WorkoutSession[] = [
      makeStrengthSession(5, { setsCount: 10, weight: 60, reps: 10 }),
      makeStrengthSession(7, { setsCount: 10, weight: 60, reps: 10 }),
      makeStrengthSession(12, { setsCount: 10, weight: 50, reps: 10 }),
      makeStrengthSession(14, { setsCount: 10, weight: 50, reps: 10 }),
      makeStrengthSession(16, { setsCount: 10, weight: 50, reps: 10 }),
      makeStrengthSession(21, { setsCount: 10, weight: 50, reps: 10 }),
      makeStrengthSession(35, { setsCount: 10, weight: 50, reps: 10 }),
    ];

    const result = computeConsistencyHeatmap(sessions, [], { now: NOW });
    expect(result.weeklyStreak).toBe(3);
    expect(result.strongestWeek?.workoutCount).toBe(3);
    expect(result.totalWorkouts).toBe(7);
  });

  it('formats tonnage digits with comma separators', () => {
    expect(formatTonnageDigits(4970)).toBe('4,970');
    expect(formatTonnageDigits(0)).toBe('0');
    expect(formatTonnageDigits(12345.6)).toBe('12,346');
  });
});
