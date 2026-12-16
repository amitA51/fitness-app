import { describe, expect, it } from 'vitest';
import type { PersonalRecord, WorkoutSession } from '../../../types';
import { computeUpcomingMilestones } from '../milestoneTracker';

const makeSession = (
  dateStr: string,
  volumeKg: number,
  status: WorkoutSession['status'] = 'completed'
): WorkoutSession => ({
  id: `sess-${dateStr}-${volumeKg}`,
  date: dateStr,
  startTime: `${dateStr}T10:00:00.000Z`,
  endTime: `${dateStr}T11:00:00.000Z`,
  duration: 3600,
  status,
  templateId: null,
  notes: '',
  rating: null,
  totalVolume: volumeKg,
  caloriesBurned: null,
  createdAt: `${dateStr}T10:00:00.000Z`,
  updatedAt: `${dateStr}T11:00:00.000Z`,
  exercises: [
    {
      id: `ex-${dateStr}`,
      exerciseId: 'bench',
      exerciseName: 'לחיצת חזה | Bench Press',
      targetMuscle: 'חזה',
      notes: '',
      restSeconds: 90,
      isCompleted: true,
      order: 0,
      sets: [
        {
          id: `set-${dateStr}`,
          setNumber: 1,
          reps: 10,
          weight: volumeKg / 10,
          rpe: 8,
          isWarmup: false,
          isCompleted: true,
          notes: '',
          completedAt: `${dateStr}T10:30:00.000Z`,
        },
      ],
    },
  ],
});

const makePR = (
  exerciseName: string,
  weight: number,
  date = '2026-10-10',
  exerciseId = 'ex-1'
): PersonalRecord => ({
  id: `pr-${exerciseId}-${weight}`,
  exerciseId,
  exerciseName,
  weight,
  reps: 5,
  type: 'weight',
  date,
});

describe('computeUpcomingMilestones', () => {
  const fixedNow = new Date(2026, 9, 20, 12, 0, 0); // Oct 20, 2026

  it('returns an empty list when no milestone crosses its genuine proximity gate', () => {
    const result = computeUpcomingMilestones({
      sessions: [makeSession('2026-10-18', 2000)],
      allPRs: [makePR('לחיצת חזה | Bench Press', 60)],
      thisWeekSessions: 1,
      weeklyTarget: 5,
      currentStreak: 1,
      bestStreak: 1,
      activeToday: false,
      now: fixedNow,
    });

    expect(result).toEqual([]);
  });

  it('detects weekly goal proximity when 1 workout remains and excludes completed goals', () => {
    const close = computeUpcomingMilestones({
      sessions: [],
      allPRs: [],
      thisWeekSessions: 3,
      weeklyTarget: 4,
      currentStreak: 0,
      bestStreak: 0,
      now: fixedNow,
    });

    expect(close).toHaveLength(1);
    expect(close[0]?.kind).toBe('weekly_goal');
    expect(close[0]?.title).toBe('עוד אימון אחד להשלמת יעד השבוע');
    expect(close[0]?.metricCurrent).toBe('3');
    expect(close[0]?.metricTarget).toBe('4');
    expect(close[0]?.percent).toBe(75);
    expect(close[0]?.action).toBe('start_workout');

    const alreadyDone = computeUpcomingMilestones({
      sessions: [],
      allPRs: [],
      thisWeekSessions: 4,
      weeklyTarget: 4,
      currentStreak: 0,
      bestStreak: 0,
      now: fixedNow,
    });
    expect(alreadyDone).toEqual([]);
  });

  it('detects round-number lift milestones, strips bilingual pipes via splitExerciseName, and picks the closest lift', () => {
    const result = computeUpcomingMilestones({
      sessions: [],
      allPRs: [
        makePR('סקוואט | Back Squat', 95, '2026-10-08', 'squat'),
        makePR('לחיצת חזה | Bench Press', 117.5, '2026-10-12', 'bench'),
        makePR('הרחקת כתפיים | Lateral Raise', 12.5, '2026-10-12', 'lat'),
      ],
      thisWeekSessions: 0,
      weeklyTarget: null,
      currentStreak: 0,
      bestStreak: 0,
      now: fixedNow,
    });

    expect(result).toHaveLength(1);
    const lift = result[0]!;
    expect(lift.kind).toBe('lift_milestone');
    expect(lift.title).toBe('עוד 2.5 ק״ג לשיא חדש של 120 ק״ג בלחיצת חזה');
    expect(lift.title).not.toContain('|');
    expect(lift.exerciseName).toBe('לחיצת חזה');
    expect(lift.metricCurrent).toBe('117.5');
    expect(lift.metricTarget).toBe('120');
    expect(lift.metricUnit).toBe('ק״ג');
    expect(lift.action).toBe('view_strength');
  });

  it('surfaces a 5 kg round lift milestone phrasing for 95 -> 100 kg', () => {
    const result = computeUpcomingMilestones({
      sessions: [],
      allPRs: [makePR('סקוואט | Back Squat', 95, '2026-10-12', 'squat')],
      thisWeekSessions: 0,
      weeklyTarget: null,
      currentStreak: 0,
      bestStreak: 0,
      now: fixedNow,
    });

    expect(result).toHaveLength(1);
    expect(result[0]?.title).toBe('עוד 5 ק״ג למדרגת 100 ק״ג בסקוואט');
    expect(result[0]?.percent).toBe(95);
  });

  it('detects personal-best streak proximity and round streak milestones', () => {
    const pbStreak = computeUpcomingMilestones({
      sessions: [],
      allPRs: [],
      thisWeekSessions: 0,
      weeklyTarget: null,
      currentStreak: 5,
      bestStreak: 5,
      activeToday: false,
      now: fixedNow,
    });

    expect(pbStreak).toHaveLength(1);
    expect(pbStreak[0]?.kind).toBe('streak');
    expect(pbStreak[0]?.title).toBe('עוד יום אחד לשיא רצף חדש');
    expect(pbStreak[0]?.metricCurrent).toBe('5');
    expect(pbStreak[0]?.metricTarget).toBe('6');
    expect(pbStreak[0]?.action).toBe('start_workout');

    const roundStreak = computeUpcomingMilestones({
      sessions: [],
      allPRs: [],
      thisWeekSessions: 0,
      weeklyTarget: null,
      currentStreak: 6,
      bestStreak: 20,
      activeToday: true,
      now: fixedNow,
    });

    expect(roundStreak).toHaveLength(1);
    expect(roundStreak[0]?.title).toBe('עוד יום אחד לרצף של 7 ימים');
    expect(roundStreak[0]?.action).toBe('view_history');
  });

  it('detects monthly tonnage milestones only from completed sessions in the current calendar month', () => {
    const result = computeUpcomingMilestones({
      sessions: [
        makeSession('2026-09-25', 20_000), // previous month -> ignored
        makeSession('2026-10-02', 22_000, 'cancelled'), // cancelled -> ignored
        makeSession('2026-10-05', 22_000),
        makeSession('2026-10-15', 22_000), // 44 tons total in Oct -> 88% of 50t
      ],
      allPRs: [],
      thisWeekSessions: 0,
      weeklyTarget: null,
      currentStreak: 0,
      bestStreak: 0,
      now: fixedNow,
    });

    expect(result).toHaveLength(1);
    expect(result[0]?.kind).toBe('monthly_tonnage');
    expect(result[0]?.title).toBe('88% בדרך ל־50 טון נפח החודש');
    expect(result[0]?.metricCurrent).toBe('44');
    expect(result[0]?.metricTarget).toBe('50');
    expect(result[0]?.metricUnit).toBe('טון');
    expect(result[0]?.percent).toBe(88);
    expect(result[0]?.action).toBe('view_history');
  });

  it('ranks multiple qualifying milestones deterministically and caps output at top 2', () => {
    const result = computeUpcomingMilestones({
      sessions: [makeSession('2026-10-05', 22_000), makeSession('2026-10-15', 22_000)],
      allPRs: [makePR('לחיצת חזה | Bench Press', 117.5, '2026-10-12', 'bench')],
      thisWeekSessions: 3,
      weeklyTarget: 4,
      currentStreak: 5,
      bestStreak: 5,
      activeToday: false,
      now: fixedNow,
    });

    expect(result).toHaveLength(2);
    expect(result[0]?.kind).toBe('weekly_goal');
    expect(result[1]?.kind).toBe('streak');
  });
});
