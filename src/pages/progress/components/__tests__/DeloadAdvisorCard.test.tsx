import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { RecoveryLog } from '../../../../services/recoveryScoring';
import type { TrainingLoadResult } from '../../../../services/trainingLoadService';
import type { WorkoutSession } from '../../../../types';
import { DeloadAdvisorCard } from '../DeloadAdvisorCard';

// Wednesday 2026-04-15 12:00 local (current Israeli week starts Sunday 2026-04-12)
const NOW = new Date(2026, 3, 15, 12, 0, 0);

function dateWeeksBack(weeksBack: number): Date {
  const d = new Date(2026, 3, 12, 10, 0, 0);
  d.setDate(d.getDate() - weeksBack * 7 + 1);
  return d;
}

function dateStr(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function makeSession(weeksBack: number, volumeKg: number): WorkoutSession {
  const d = dateWeeksBack(weeksBack);
  const key = dateStr(d);
  const iso = d.toISOString();
  return {
    id: `sess-${key}`,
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
        sets: Array.from({ length: 10 }, (_, i) => ({
          id: `s-${key}-${i}`,
          setNumber: i + 1,
          reps: 10,
          weight: volumeKg / 100,
          rpe: 8,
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

function makeLoad(overrides: Partial<TrainingLoadResult> = {}): TrainingLoadResult {
  return {
    acuteLoad: 6000,
    chronicLoad: 6000,
    acuteChronicRatio: 1.0,
    averageRPE: 7.5,
    fatigueScore: 20,
    muscles: [],
    previousWeeklyVolume: 8000,
    primaryConstraint: 'balanced',
    recoveryScore: 84,
    readinessLabel: 'good',
    readinessScore: 80,
    recommendation: 'push',
    weeklySessionCount: 3,
    weeklyVolume: 8000,
    volumeChangePercent: 0,
    hasRpeData: true,
    hasRecoveryData: true,
    hasChronicBaseline: true,
    ...overrides,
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

describe('DeloadAdvisorCard', () => {
  it('renders graceful empty state when fewer than 2 weeks of history exist', () => {
    render(
      <DeloadAdvisorCard
        sessions={[makeSession(0, 6000)]}
        trainingLoad={makeLoad({ hasChronicBaseline: false })}
        recoveryHistory={[]}
        now={NOW}
      />
    );

    expect(screen.getByRole('heading', { name: 'יועץ דילואד ועומס' })).toBeInTheDocument();
    expect(screen.getByText('עוד כמה אימונים ונזהה אוטומטית מתי להוריד עומס')).toBeInTheDocument();
    expect(screen.getByText('1/2')).toHaveAttribute('dir', 'ltr');
  });

  it('renders optimal_build verdict with telemetry strip and no deload protocol', () => {
    const sessions = [
      makeSession(3, 10000),
      makeSession(2, 6000),
      makeSession(1, 8000),
      makeSession(0, 8000),
    ];
    const recovery = [makeRecoveryLog(0, { sleepHours: 8.5, sleepQuality: 5, energyLevel: 5 })];

    render(
      <DeloadAdvisorCard
        sessions={sessions}
        trainingLoad={makeLoad({ acuteChronicRatio: 1.05, fatigueScore: 18 })}
        recoveryHistory={recovery}
        now={NOW}
      />
    );

    expect(screen.getByText('חלון בנייה אופטימלי')).toBeInTheDocument();
    expect(screen.getByText('שבועות עצימים ברצף')).toBeInTheDocument();
    expect(screen.getByText('1.05')).toHaveAttribute('dir', 'ltr');
    expect(screen.queryByText('פרוטוקול דילואד מומלץ לשבוע הקרוב')).not.toBeInTheDocument();
  });

  it('renders peak_watch verdict after 3 consecutive hard weeks', () => {
    const sessions = [
      makeSession(3, 9200),
      makeSession(2, 9500),
      makeSession(1, 10000),
      makeSession(0, 4000),
    ];

    render(
      <DeloadAdvisorCard
        sessions={sessions}
        trainingLoad={makeLoad({
          acuteChronicRatio: 1.08,
          fatigueScore: 28,
          recommendation: 'maintain',
        })}
        recoveryHistory={[makeRecoveryLog(0)]}
        now={NOW}
      />
    );

    expect(screen.getByText('עומס מצטבר גבוה — שמרו על שינה')).toBeInTheDocument();
    expect(screen.getByText('3')).toBeInTheDocument();
  });

  it('renders deload_recommended verdict with the complete 3-bullet deload protocol', () => {
    const sessions = [
      makeSession(3, 9200),
      makeSession(2, 9600),
      makeSession(1, 9800),
      makeSession(0, 10000),
    ];
    const fatiguedLogs = [
      makeRecoveryLog(0, {
        sleepHours: 5.5,
        sleepQuality: 2,
        energyLevel: 2,
        sorenessLevel: 2,
        stressLevel: 2,
      }),
    ];

    render(
      <DeloadAdvisorCard
        sessions={sessions}
        trainingLoad={makeLoad({
          acuteChronicRatio: 1.38,
          fatigueScore: 62,
          recommendation: 'deload',
        })}
        recoveryHistory={fatiguedLogs}
        now={NOW}
      />
    );

    expect(screen.getByText('מומלץ שבוע דילואד (-35% נפח)')).toBeInTheDocument();
    expect(screen.getByText(/הורדת נפח ב-.*35%–40%/)).toBeInTheDocument();
    expect(screen.getByText(/שמירה על משקלי עבודה קלים ב-.*10%–15%/)).toBeInTheDocument();
    expect(screen.getByText(/טווח RIR .*3–4/)).toBeInTheDocument();
  });
});
