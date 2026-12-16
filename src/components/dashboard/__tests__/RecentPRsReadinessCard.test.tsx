import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import type { PersonalRecord, WorkoutSession } from '../../../types';
import { toLocalDateStr } from '../../../utils/dateUtils';
import { RecentPRsReadinessCard } from '../RecentPRsReadinessCard';

const makeCompletedSession = (hoursAgo: number, targetMuscle = 'חזה'): WorkoutSession => {
  const end = new Date(Date.now() - hoursAgo * 60 * 60 * 1000);
  const start = new Date(end.getTime() - 45 * 60 * 1000);
  return {
    id: `sess-${hoursAgo}`,
    date: toLocalDateStr(start),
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
    exercises: [
      {
        id: 'ex-1',
        exerciseId: 'bench',
        exerciseName: 'לחיצת חזה | Bench Press',
        targetMuscle,
        notes: '',
        restSeconds: 90,
        isCompleted: true,
        order: 0,
        sets: [
          {
            id: 's1',
            setNumber: 1,
            reps: 8,
            weight: 80,
            rpe: 8,
            isWarmup: false,
            isCompleted: true,
            notes: '',
            completedAt: end.toISOString(),
          },
          {
            id: 's2',
            setNumber: 2,
            reps: 8,
            weight: 80,
            rpe: 8,
            isWarmup: false,
            isCompleted: true,
            notes: '',
            completedAt: end.toISOString(),
          },
          {
            id: 's3',
            setNumber: 3,
            reps: 8,
            weight: 80,
            rpe: 9,
            isWarmup: false,
            isCompleted: true,
            notes: '',
            completedAt: end.toISOString(),
          },
        ],
      },
    ],
  };
};

const samplePR: PersonalRecord = {
  id: 'pr-1',
  exerciseId: 'bench',
  exerciseName: 'לחיצת חזה | Bench Press',
  weight: 100,
  reps: 5,
  type: 'weight',
  date: '2026-10-10',
};

describe('RecentPRsReadinessCard', () => {
  it('renders the glanceable Muscle Readiness Summary Strip linking to /progress?tab=recovery when completedSessions exist', () => {
    render(
      <MemoryRouter>
        <RecentPRsReadinessCard
          allPRs={[]}
          muscleGroups={[]}
          completedSessions={[makeCompletedSession(4, 'חזה')]}
          onOpenStrength={vi.fn()}
        />
      </MemoryRouter>
    );

    const recoveryLink = screen.getByRole('link', { name: /התאוששות שרירים/ });
    expect(recoveryLink).toHaveAttribute('href', '/progress?tab=recovery');
    expect(recoveryLink).toHaveTextContent(/מוכנים היום:/);
    expect(recoveryLink.className).toContain('active:scale-[0.98]');
    expect(recoveryLink.className).toContain('motion-reduce:active:scale-100');
  });

  it('uses --fs-signal lime exclusively on genuine PR badges and keeps /templates?muscle=... deep links', () => {
    const { container } = render(
      <MemoryRouter>
        <RecentPRsReadinessCard
          allPRs={[samplePR]}
          muscleGroups={[
            {
              muscle: 'Back',
              daysSince: 5,
              lastDate: '2026-10-05',
            },
          ]}
          completedSessions={[makeCompletedSession(24, 'חזה')]}
          onOpenStrength={vi.fn()}
        />
      </MemoryRouter>
    );

    const prBadge = screen.getByText('שיא');
    expect(prBadge.style.background).toBe('var(--fs-signal)');
    expect(prBadge.style.color).toBe('var(--color-on-mustard)');

    const templateLink = screen.getByRole('link', { name: /בחירת תבנית לגב/ });
    expect(templateLink).toHaveAttribute('href', `/templates?muscle=${encodeURIComponent('גב')}`);

    // Never nests an .atmo-hero-card inside another card shell.
    expect(container.querySelectorAll('.atmo-hero-card')).toHaveLength(0);
  });

  it('keeps container nesting <= 2 when readiness telemetry is active (single outer .atmo-hero-card)', () => {
    const todayDate = toLocalDateStr(new Date());
    const todayCreatedAt = new Date().toISOString();
    const { container } = render(
      <MemoryRouter>
        <RecentPRsReadinessCard
          allPRs={[samplePR]}
          muscleGroups={[]}
          completedSessions={[makeCompletedSession(18, 'חזה')]}
          onOpenStrength={vi.fn()}
          trainingLoad={{
            readinessScore: 84,
            readinessLabel: 'good',
            recommendation: 'maintain',
            acuteLoad: 120,
            chronicLoad: 115,
            acuteChronicRatio: 1.04,
            averageRPE: 7.5,
            fatigueScore: 28,
            muscles: [],
            previousWeeklyVolume: 4000,
            primaryConstraint: 'balanced',
            recoveryScore: 84,
            weeklySessionCount: 3,
            weeklyVolume: 4200,
            volumeChangePercent: 5,
            hasRpeData: true,
            hasRecoveryData: true,
            hasChronicBaseline: true,
          }}
          todayRecoveryLog={{
            id: 'rec-1',
            date: todayDate,
            sleepQuality: 4,
            sleepHours: 7.5,
            energyLevel: 4,
            sorenessLevel: 4,
            stressLevel: 4,
            tightAreas: [],
            createdAt: todayCreatedAt,
          }}
        />
      </MemoryRouter>
    );

    const heroCards = container.querySelectorAll('.atmo-hero-card');
    expect(heroCards).toHaveLength(1);
    expect(heroCards[0]?.tagName).toBe('SECTION');
  });

  it('triggers onLogRecovery via "דיווח מוכנות היום" when unlogged and "עדכון מוכנות" when logged today', () => {
    const onLogRecovery = vi.fn();
    const { rerender } = render(
      <MemoryRouter>
        <RecentPRsReadinessCard
          allPRs={[]}
          muscleGroups={[]}
          completedSessions={[makeCompletedSession(4, 'חזה')]}
          onOpenStrength={vi.fn()}
          onLogRecovery={onLogRecovery}
        />
      </MemoryRouter>
    );

    const logBtn = screen.getByRole('button', { name: 'דיווח מוכנות היום' });
    fireEvent.click(logBtn);
    expect(onLogRecovery).toHaveBeenCalledTimes(1);

    const todayDate = toLocalDateStr(new Date());
    const todayCreatedAt = new Date().toISOString();
    rerender(
      <MemoryRouter>
        <RecentPRsReadinessCard
          allPRs={[]}
          muscleGroups={[]}
          completedSessions={[makeCompletedSession(4, 'חזה')]}
          onOpenStrength={vi.fn()}
          onLogRecovery={onLogRecovery}
          todayRecoveryLog={{
            id: 'rec-2',
            date: todayDate,
            sleepQuality: 4,
            sleepHours: 7.5,
            energyLevel: 4,
            sorenessLevel: 4,
            stressLevel: 4,
            tightAreas: [],
            createdAt: todayCreatedAt,
          }}
        />
      </MemoryRouter>
    );

    const updateBtn = screen.getByRole('button', { name: 'עדכון מוכנות' });
    fireEvent.click(updateBtn);
    expect(onLogRecovery).toHaveBeenCalledTimes(2);
  });

  it('shows "עומס שבועי גבוה" context chip when readiness is low due to acute load spike while recovery >= 65', () => {
    const todayDate = toLocalDateStr(new Date());
    const todayCreatedAt = new Date().toISOString();
    render(
      <MemoryRouter>
        <RecentPRsReadinessCard
          allPRs={[]}
          muscleGroups={[]}
          completedSessions={[makeCompletedSession(4, 'חזה')]}
          onOpenStrength={vi.fn()}
          trainingLoad={{
            readinessScore: 12,
            readinessLabel: 'low',
            recommendation: 'rest',
            acuteLoad: 320,
            chronicLoad: 120,
            acuteChronicRatio: 2.67,
            averageRPE: 8,
            fatigueScore: 88,
            muscles: [],
            previousWeeklyVolume: 2000,
            primaryConstraint: 'load_spike',
            recoveryScore: 75,
            weeklySessionCount: 4,
            weeklyVolume: 7500,
            volumeChangePercent: 275,
            hasRpeData: true,
            hasRecoveryData: true,
            hasChronicBaseline: true,
          }}
          todayRecoveryLog={{
            id: 'rec-spike',
            date: todayDate,
            sleepQuality: 4,
            sleepHours: 7.8,
            energyLevel: 4,
            sorenessLevel: 4,
            stressLevel: 4,
            tightAreas: [],
            createdAt: todayCreatedAt,
          }}
        />
      </MemoryRouter>
    );

    expect(screen.getByText('עומס שבועי גבוה')).toBeInTheDocument();
  });
});
