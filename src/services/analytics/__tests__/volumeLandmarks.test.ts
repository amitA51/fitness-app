import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { WorkoutExercise, WorkoutSession, WorkoutSet } from '../../../types';
import {
  DEFAULT_VOLUME_LANDMARKS,
  VOLUME_LANDMARKS_STORAGE_KEY,
  canonicalizeVolumeMuscle,
  classifyVolumeZone,
  computeVolumeLandmarks,
  readVolumeLandmarks,
  resetVolumeLandmarks,
  saveVolumeLandmarks,
} from '../volumeLandmarks';

vi.mock('../localStateMirror', () => ({ mirrorLocalKey: vi.fn() }));

// Wednesday 2026-10-21 12:00 local — Sunday of this week is 2026-10-18 00:00.
const NOW = new Date(2026, 9, 21, 12, 0, 0);

function makeSet(overrides: Partial<WorkoutSet> = {}): WorkoutSet {
  return {
    id: `set-${Math.random().toString(36).slice(2)}`,
    setNumber: 1,
    reps: 8,
    weight: 80,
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
  targetMuscle: string,
  workingCount: number,
  extra: Partial<WorkoutExercise> & {
    warmupCount?: number;
    incompleteCount?: number;
    skippedCount?: number;
  } = {}
): WorkoutExercise {
  const { warmupCount = 0, incompleteCount = 0, skippedCount = 0, ...rest } = extra;
  const sets: WorkoutSet[] = [
    ...Array.from({ length: warmupCount }, () => makeSet({ isWarmup: true })),
    ...Array.from({ length: workingCount }, () => makeSet()),
    ...Array.from({ length: incompleteCount }, () => makeSet({ isCompleted: false })),
    ...Array.from({ length: skippedCount }, () => makeSet({ skipped: true })),
  ];
  return {
    id: `ex-${Math.random().toString(36).slice(2)}`,
    exerciseId: name.toLowerCase().replace(/\s+/g, '-'),
    exerciseName: name,
    targetMuscle,
    muscleGroup: targetMuscle,
    sets,
    notes: '',
    restSeconds: 90,
    isCompleted: true,
    order: 0,
    ...rest,
  };
}

function makeSession(
  date: Date,
  exercises: WorkoutExercise[],
  status: WorkoutSession['status'] = 'completed'
): WorkoutSession {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  const iso = date.toISOString();
  return {
    id: `sess-${Math.random().toString(36).slice(2)}`,
    date: `${y}-${m}-${d}`,
    startTime: iso,
    endTime: iso,
    exercises,
    duration: 3600,
    status,
    templateId: null,
    notes: '',
    rating: null,
    totalVolume: 2000,
    caloriesBurned: null,
    createdAt: iso,
    updatedAt: iso,
  };
}

beforeEach(() => {
  localStorage.clear();
});

describe('volumeLandmarks — canonicalization & zones', () => {
  it('canonicalizes English, Hebrew, granular, and Arms muscles accurately', () => {
    expect(canonicalizeVolumeMuscle('Chest')).toBe('Chest');
    expect(canonicalizeVolumeMuscle('חזה')).toBe('Chest');
    expect(canonicalizeVolumeMuscle('Lats')).toBe('Back');
    expect(canonicalizeVolumeMuscle('Quads')).toBe('Legs');
    expect(canonicalizeVolumeMuscle('Abs')).toBe('Core');
    expect(canonicalizeVolumeMuscle('ליבה')).toBe('Core');
    expect(canonicalizeVolumeMuscle('Arms', 'Barbell Curl')).toBe('Biceps');
    expect(canonicalizeVolumeMuscle('ידיים', 'פשיטת מרפק בכבל')).toBe('Triceps');
    expect(canonicalizeVolumeMuscle('Cardio')).toBeNull();
  });

  it('classifies all 4 zones cleanly around MEV, MAV, and MRV boundaries', () => {
    const chest = DEFAULT_VOLUME_LANDMARKS.Chest; // 4 / 8 / 12-18 / 22
    expect(classifyVolumeZone(0, chest)).toBe('below_mev');
    expect(classifyVolumeZone(7.5, chest)).toBe('below_mev');
    expect(classifyVolumeZone(8, chest)).toBe('optimal_mav');
    expect(classifyVolumeZone(18, chest)).toBe('optimal_mav');
    expect(classifyVolumeZone(18.5, chest)).toBe('approaching_mrv');
    expect(classifyVolumeZone(22, chest)).toBe('approaching_mrv');
    expect(classifyVolumeZone(22.5, chest)).toBe('above_mrv');
  });
});

describe('computeVolumeLandmarks', () => {
  it('excludes warmups, skipped/incomplete sets, cardio, and cancelled sessions', () => {
    const thisWeekSun = new Date(2026, 9, 18, 9, 0, 0); // Sunday 09:00 -> THIS week
    const lastWeekSat = new Date(2026, 9, 17, 18, 0, 0); // Saturday 18:00 -> LAST week

    const sessions: WorkoutSession[] = [
      makeSession(thisWeekSun, [
        makeExercise('לחיצת חזה | Bench Press', 'Chest', 10, {
          warmupCount: 3,
          incompleteCount: 2,
          skippedCount: 1,
        }),
        makeExercise('ריצה | Running', 'Cardio', 5, {
          trackingType: 'cardio',
          cardioActivity: 'run',
        }),
      ]),
      // Saturday belongs to LAST Sunday-based week, must NOT leak into this_week
      makeSession(lastWeekSat, [makeExercise('לחיצת חזה | Bench Press', 'Chest', 8)]),
      // Abandoned session must NOT count
      makeSession(thisWeekSun, [makeExercise('סקוואט | Squat', 'Legs', 6)], 'cancelled'),
    ];

    const res = computeVolumeLandmarks(sessions, { period: 'this_week', now: NOW });
    const chest = res.muscles.find((m) => m.muscle === 'Chest')!;
    const legs = res.muscles.find((m) => m.muscle === 'Legs')!;

    expect(chest.directSets).toBe(10);
    expect(chest.sets).toBe(10);
    expect(chest.zone).toBe('optimal_mav');
    expect(legs.sets).toBe(0);
    expect(res.totalSets).toBe(10);

    // Check last_week picks up Saturday's session
    const lastRes = computeVolumeLandmarks(sessions, { period: 'last_week', now: NOW });
    expect(lastRes.muscles.find((m) => m.muscle === 'Chest')?.sets).toBe(8);
  });

  it('adds 0.5-set fractional secondary credit only when includeSecondary is true', () => {
    const monday = new Date(2026, 9, 19, 10, 0, 0);
    // Built-in Bench Press has secondaryMuscles: ['Triceps', 'Shoulders']
    const sessions = [makeSession(monday, [makeExercise('לחיצת חזה | Bench Press', 'Chest', 8)])];

    const directOnly = computeVolumeLandmarks(sessions, {
      period: 'this_week',
      includeSecondary: false,
      now: NOW,
    });
    expect(directOnly.muscles.find((m) => m.muscle === 'Chest')?.sets).toBe(8);
    expect(directOnly.muscles.find((m) => m.muscle === 'Triceps')?.sets).toBe(0);
    expect(directOnly.muscles.find((m) => m.muscle === 'Shoulders')?.sets).toBe(0);

    const withSecondary = computeVolumeLandmarks(sessions, {
      period: 'this_week',
      includeSecondary: true,
      now: NOW,
    });
    expect(withSecondary.muscles.find((m) => m.muscle === 'Chest')?.sets).toBe(8);
    expect(withSecondary.muscles.find((m) => m.muscle === 'Triceps')?.secondarySets).toBe(4);
    expect(withSecondary.muscles.find((m) => m.muscle === 'Triceps')?.sets).toBe(4);
    expect(withSecondary.muscles.find((m) => m.muscle === 'Shoulders')?.secondarySets).toBe(4);
  });

  it('averages across active weeks since first workout for avg_4w without pre-history zero padding', () => {
    const thisWeekMon = new Date(2026, 9, 19, 10, 0, 0);
    const lastWeekMon = new Date(2026, 9, 12, 10, 0, 0);

    // Only 2 weeks of history exist -> denominator is 2 (not 4).
    const sessions = [
      makeSession(thisWeekMon, [makeExercise('לחיצת חזה | Bench Press', 'Chest', 12)]),
      makeSession(lastWeekMon, [makeExercise('לחיצת חזה | Bench Press', 'Chest', 8)]),
    ];

    const avg = computeVolumeLandmarks(sessions, { period: 'avg_4w', now: NOW });
    expect(avg.weeksAveraged).toBe(2);
    expect(avg.muscles.find((m) => m.muscle === 'Chest')?.sets).toBe(10);
  });

  it('detects above_mrv and flags it in the Hebrew coaching verdict', () => {
    const monday = new Date(2026, 9, 19, 10, 0, 0);
    const sessions = [
      makeSession(monday, [
        makeExercise('לחיצת חזה | Bench Press', 'Chest', 24), // MRV = 22 -> above_mrv
        makeExercise('חתירה במוט | Barbell Row', 'Back', 16), // 10..20 -> optimal_mav
      ]),
    ];

    const res = computeVolumeLandmarks(sessions, { period: 'this_week', now: NOW });
    expect(res.muscles.find((m) => m.muscle === 'Chest')?.zone).toBe('above_mrv');
    expect(res.aboveMrvCount).toBe(1);
    expect(res.optimalCount).toBe(1);
    expect(res.verdict).toContain('מעל MRV');
  });

  it('persists and resets custom volume landmarks in localStorage', () => {
    saveVolumeLandmarks({ Chest: { mev: 10, mavLow: 14, mavHigh: 20, mrv: 24 } });
    expect(localStorage.getItem(VOLUME_LANDMARKS_STORAGE_KEY)).not.toBeNull();
    const custom = readVolumeLandmarks();
    expect(custom.Chest.mev).toBe(10);
    expect(custom.Chest.mrv).toBe(24);

    resetVolumeLandmarks();
    expect(readVolumeLandmarks().Chest.mev).toBe(DEFAULT_VOLUME_LANDMARKS.Chest.mev);
  });
});
