import { describe, expect, it } from 'vitest';
import type { WorkoutSession } from '../../../types';
import type { RecoveryLog } from '../../recoveryScoring';
import { type TrainingLoadResult, calculateTrainingLoad } from '../../trainingLoadService';
import { DELOAD_EMPTY_MESSAGE_HE, computeDeloadAdvisor } from '../deloadAdvisor';

// Wednesday 2026-04-15 12:00 local (current Israeli week starts Sunday 2026-04-12)
const NOW = new Date(2026, 3, 15, 12, 0, 0);

function dateWeeksBack(weeksBack: number, dayOffsetFromSun = 2): Date {
  // Sunday of current week is 2026-04-12
  const d = new Date(2026, 3, 12, 10, 0, 0);
  d.setDate(d.getDate() - weeksBack * 7 + dayOffsetFromSun);
  return d;
}

function dateStr(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function makeSessionAt(d: Date, volumeKg: number, rpe = 8): WorkoutSession {
  const key = dateStr(d);
  const iso = d.toISOString();
  const reps = 10;
  const setsCount = 10;
  const weight = volumeKg / (setsCount * reps);
  return {
    id: `sess-${key}-${Math.random().toString(36).slice(2)}`,
    date: key,
    startTime: iso,
    endTime: iso,
    exercises: [
      {
        id: `ex-${key}`,
        exerciseId: 'squat',
        exerciseName: 'סקוואט | Back Squat',
        targetMuscle: 'Legs',
        muscleGroup: 'Legs',
        sets: Array.from({ length: setsCount }, (_, i) => ({
          id: `s-${key}-${i}`,
          setNumber: i + 1,
          reps,
          weight,
          rpe,
          isWarmup: false,
          isCompleted: true,
          notes: '',
          completedAt: iso,
        })),
        notes: '',
        restSeconds: 120,
        isCompleted: true,
        order: 0,
      },
    ],
    duration: 3600,
    status: 'completed',
    templateId: null,
    notes: '',
    rating: null,
    totalVolume: volumeKg,
    caloriesBurned: null,
    createdAt: iso,
    updatedAt: iso,
  };
}

function makeRecoveryLog(daysAgo: number, overrides: Partial<RecoveryLog> = {}): RecoveryLog {
  const d = new Date(NOW);
  d.setDate(d.getDate() - daysAgo);
  const key = dateStr(d);
  return {
    id: `rec-${key}`,
    date: key,
    createdAt: d.toISOString(),
    sleepHours: 8,
    sleepQuality: 4,
    sorenessLevel: 4,
    energyLevel: 4,
    stressLevel: 4,
    tightAreas: [],
    ...overrides,
  };
}

function makeBaseLoad(overrides: Partial<TrainingLoadResult> = {}): TrainingLoadResult {
  return {
    acuteLoad: 5000,
    chronicLoad: 5000,
    acuteChronicRatio: 1.0,
    averageRPE: 7.5,
    fatigueScore: 22,
    muscles: [],
    previousWeeklyVolume: 7000,
    primaryConstraint: 'balanced',
    recoveryScore: 82,
    readinessLabel: 'good',
    readinessScore: 78,
    recommendation: 'push',
    weeklySessionCount: 3,
    weeklyVolume: 7000,
    volumeChangePercent: 0,
    hasRpeData: true,
    hasRecoveryData: true,
    hasChronicBaseline: true,
    ...overrides,
  };
}

describe('deloadAdvisor', () => {
  it('returns insufficient_history with exact Hebrew empty copy when fewer than 2 weeks exist', () => {
    const singleWeekSessions = [
      makeSessionAt(dateWeeksBack(0, 0), 5000),
      makeSessionAt(dateWeeksBack(0, 2), 5000),
    ];
    const load = calculateTrainingLoad(singleWeekSessions, [], { now: NOW });
    const result = computeDeloadAdvisor(singleWeekSessions, load, [], { now: NOW });

    expect(result.status).toBe('insufficient_history');
    expect(result.headlineHe).toBe(DELOAD_EMPTY_MESSAGE_HE);
    expect(result.activeWeeksCount).toBe(1);
    expect(result.protocol).toEqual([]);
  });

  it('returns optimal_build when load is steady, ACWR is balanced, and 7-day readiness is strong', () => {
    // Week -3 peak 10,000, Week -2 deload 6,000, Week -1 build 8,000 (80% < 85%), Week 0 build 8,000
    const sessions = [
      makeSessionAt(dateWeeksBack(3, 1), 10000),
      makeSessionAt(dateWeeksBack(2, 1), 6000),
      makeSessionAt(dateWeeksBack(1, 1), 8000),
      makeSessionAt(dateWeeksBack(0, 1), 8000),
    ];
    const recovery = [
      makeRecoveryLog(0, {
        sleepHours: 8.5,
        sleepQuality: 5,
        energyLevel: 5,
        sorenessLevel: 4,
        stressLevel: 5,
      }),
      makeRecoveryLog(2, {
        sleepHours: 8,
        sleepQuality: 4,
        energyLevel: 4,
        sorenessLevel: 4,
        stressLevel: 4,
      }),
    ];
    const load = makeBaseLoad({
      acuteChronicRatio: 1.04,
      fatigueScore: 18,
      recommendation: 'push',
    });

    const result = computeDeloadAdvisor(sessions, load, recovery, { now: NOW });
    expect(result.status).toBe('optimal_build');
    expect(result.headlineHe).toBe('חלון בנייה אופטימלי');
    expect(result.consecutiveHardWeeks).toBe(0);
    expect(result.acwr).toBe(1.04);
    expect(result.avgReadiness7d).toBeGreaterThanOrEqual(75);
    expect(result.protocol).toEqual([]);
  });

  it('returns peak_watch after 3 consecutive hard weeks (>=85% rolling peak)', () => {
    // Weeks -3, -2, -1 all >= 85% of 10,000 peak; current week is partial (4,000) so streak walks from -1
    const sessions = [
      makeSessionAt(dateWeeksBack(3, 1), 9000),
      makeSessionAt(dateWeeksBack(2, 1), 9500),
      makeSessionAt(dateWeeksBack(1, 1), 10000),
      makeSessionAt(dateWeeksBack(0, 1), 4000),
    ];
    const recovery = [
      makeRecoveryLog(0, {
        sleepHours: 7.5,
        sleepQuality: 4,
        energyLevel: 4,
        sorenessLevel: 4,
        stressLevel: 4,
      }),
    ];
    const load = makeBaseLoad({
      acuteChronicRatio: 1.05,
      fatigueScore: 30,
      recommendation: 'maintain',
    });

    const result = computeDeloadAdvisor(sessions, load, recovery, { now: NOW });
    expect(result.status).toBe('peak_watch');
    expect(result.headlineHe).toBe('עומס מצטבר גבוה — שמרו על שינה');
    expect(result.consecutiveHardWeeks).toBe(3);
    expect(result.protocol).toEqual([]);
  });

  it('recommends deload with 3-bullet protocol when 4+ hard weeks combine with elevated ACWR or low readiness', () => {
    const sessions = [
      makeSessionAt(dateWeeksBack(3, 1), 9200),
      makeSessionAt(dateWeeksBack(2, 1), 9500),
      makeSessionAt(dateWeeksBack(1, 1), 9800),
      makeSessionAt(dateWeeksBack(0, 1), 10000),
    ];
    const recovery = [
      makeRecoveryLog(0, {
        sleepHours: 5.5,
        sleepQuality: 2,
        energyLevel: 2,
        sorenessLevel: 2,
        stressLevel: 2,
      }),
      makeRecoveryLog(2, {
        sleepHours: 6,
        sleepQuality: 2,
        energyLevel: 2,
        sorenessLevel: 2,
        stressLevel: 3,
      }),
    ];
    const load = makeBaseLoad({
      acuteChronicRatio: 1.32,
      fatigueScore: 58,
      recommendation: 'maintain',
    });

    const result = computeDeloadAdvisor(sessions, load, recovery, { now: NOW });
    expect(result.status).toBe('deload_recommended');
    expect(result.headlineHe).toBe('מומלץ שבוע דילואד (-35% נפח)');
    expect(result.consecutiveHardWeeks).toBe(4);
    expect(result.avgReadiness7d).toBeLessThan(65);
    expect(result.protocol).toHaveLength(3);
    expect(result.protocol[0]?.titleHe).toBe('הורדת נפח ב-35%–40%');
    expect(result.protocol[1]?.titleHe).toBe('שמירה על משקלי עבודה קלים ב-10%–15%');
    expect(result.protocol[2]?.titleHe).toBe('טווח RIR 3–4');
  });

  it('recommends deload on ACWR spike >= 1.45 even with only 2 weeks of history', () => {
    const sessions = [
      makeSessionAt(dateWeeksBack(1, 1), 5000),
      makeSessionAt(dateWeeksBack(0, 1), 9000),
    ];
    const load = makeBaseLoad({
      acuteChronicRatio: 1.52,
      fatigueScore: 42,
      recommendation: 'maintain',
    });

    const result = computeDeloadAdvisor(sessions, load, [], { now: NOW });
    expect(result.status).toBe('deload_recommended');
    expect(result.protocol).toHaveLength(3);
  });

  it('ignores recovery logs older than 7 days when computing avgReadiness7d', () => {
    const sessions = [
      makeSessionAt(dateWeeksBack(2, 1), 8000),
      makeSessionAt(dateWeeksBack(1, 1), 5000),
      makeSessionAt(dateWeeksBack(0, 1), 6000),
    ];
    const recovery = [
      // 12 days ago (terrible sleep) — must be excluded from 7d average
      makeRecoveryLog(12, {
        sleepHours: 4,
        sleepQuality: 1,
        energyLevel: 1,
        sorenessLevel: 1,
        stressLevel: 1,
      }),
      // 1 day ago (great recovery) — included
      makeRecoveryLog(1, {
        sleepHours: 8.5,
        sleepQuality: 5,
        energyLevel: 5,
        sorenessLevel: 5,
        stressLevel: 5,
      }),
    ];
    const load = makeBaseLoad({ acuteChronicRatio: 1.0, fatigueScore: 15, recommendation: 'push' });

    const result = computeDeloadAdvisor(sessions, load, recovery, { now: NOW });
    expect(result.readinessLogCount).toBe(1);
    expect(result.avgReadiness7d).toBeGreaterThanOrEqual(90);
    expect(result.status).toBe('optimal_build');
  });
});
