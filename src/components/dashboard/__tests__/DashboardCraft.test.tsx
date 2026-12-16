import { fireEvent, render, screen } from '@testing-library/react';
import { LazyMotion, domAnimation } from 'framer-motion';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { TrainingLoadResult } from '../../../services/trainingLoadService';
import type { WorkoutSession, WorkoutTemplate } from '../../../types';
import { toLocalDateStr } from '../../../utils/dateUtils';
import { DashboardStartCta } from '../DashboardStartCta';
import { LastWorkoutCard } from '../LastWorkoutCard';
import { TemplateItem } from '../TemplateQuickStart';
import { WeekHero } from '../WeekHero';
import { WorkoutStreak } from '../WorkoutStreak';

const sampleTemplate: WorkoutTemplate = {
  id: 'tpl-push',
  name: 'Push A',
  description: '',
  exercises: [
    {
      id: 'tpl-ex-1',
      exerciseId: 'bench',
      exerciseName: 'לחיצת חזה',
      targetMuscle: 'חזה',
      targetSets: 3,
      targetReps: 8,
      targetWeight: null,
      restSeconds: 90,
      order: 0,
      notes: '',
    },
  ],
  createdAt: '2026-10-01T10:00:00.000Z',
  updatedAt: '2026-10-01T10:00:00.000Z',
  lastUsed: null,
  timesUsed: 0,
  isFavorite: false,
};

describe('Dashboard pixel-craft contracts', () => {
  it('keeps the TemplateItem Play icon unflipped in RTL and applies reduced-motion-safe press feedback', () => {
    render(<TemplateItem template={sampleTemplate} onClick={vi.fn()} />);

    const btn = screen.getByRole('button', { name: /Push A/ });
    expect(btn.className).toContain('active:scale-[0.98]');
    expect(btn.className).toContain('motion-reduce:active:scale-100');

    const svgs = btn.querySelectorAll('svg');
    const playSvg = svgs[svgs.length - 1];
    expect(playSvg).toBeDefined();
    expect(playSvg?.style.transform).not.toContain('scaleX(-1)');
    expect(playSvg?.getAttribute('class') ?? '').not.toContain('rtl:-scale-x-100');
  });

  it('renders LastWorkoutCard digits with dir="ltr" .kinetic-number and PR pill in --fs-signal', () => {
    render(
      <MemoryRouter>
        <LastWorkoutCard
          recap={{
            id: 's-1',
            name: 'Upper A',
            dateLabel: 'אתמול',
            durationSec: 3200,
            volume: 4969.5,
            prCount: 2,
            distanceKm: 0,
          }}
        />
      </MemoryRouter>
    );

    const link = screen.getByRole('link', { name: /האימון האחרון: Upper A/ });
    expect(link.className).toContain('active:scale-[0.98]');
    expect(link.className).toContain('motion-reduce:active:scale-100');

    const volNum = screen.getByText('4,970');
    expect(volNum).toHaveAttribute('dir', 'ltr');
    expect(volNum.className).toContain('kinetic-number');

    const prCount = screen.getByText('2');
    expect(prCount).toHaveAttribute('dir', 'ltr');
    expect(prCount.className).toContain('kinetic-number');
    expect(prCount.parentElement?.style.background).toBe('var(--fs-signal)');
  });

  it('keeps WeekHero arc sublabel concise and places cardio distance cleanly below the arc', () => {
    render(<WeekHero sessions={3} target={4} volumeDeltaPct={14} distanceKm={5.4} />);

    expect(screen.getByText('אימונים השבוע')).toBeInTheDocument();
    expect(screen.queryByText(/אימונים מהיעד השבועי/)).toBeNull();
    expect(screen.getByText('5.4')).toHaveAttribute('dir', 'ltr');
    expect(screen.getByText(/אירובי השבוע/)).toBeInTheDocument();
  });

  it('celebrates weekly goal completion and renders calm neutral 0% delta in WeekHero', () => {
    const { rerender } = render(<WeekHero sessions={4} target={4} volumeDeltaPct={0} />);

    expect(screen.getByText('היעד השבועי הושג')).toBeInTheDocument();
    const zeroDelta = screen.getByText('0%');
    expect(zeroDelta).toHaveAttribute('dir', 'ltr');
    expect(zeroDelta.textContent).toBe('0%');

    rerender(<WeekHero sessions={0} target={null} volumeDeltaPct={null} />);
    expect(screen.getByText('שבוע חדש · בקצב שלכם')).toBeInTheDocument();
  });

  it('uses empathetic athletic recovery copy in DashboardStartCta without breaking primary CTA labels', () => {
    const todayDate = toLocalDateStr(new Date());
    const restLoad: TrainingLoadResult = {
      readinessScore: 34,
      readinessLabel: 'low',
      recommendation: 'rest',
      acuteLoad: 240,
      chronicLoad: 180,
      acuteChronicRatio: 1.33,
      averageRPE: 8.5,
      fatigueScore: 70,
      muscles: [],
      previousWeeklyVolume: 4000,
      primaryConstraint: 'recovery',
      recoveryScore: 35,
      weeklySessionCount: 4,
      weeklyVolume: 4800,
      volumeChangePercent: 20,
      hasRpeData: true,
      hasRecoveryData: true,
      hasChronicBaseline: true,
    };

    const { rerender } = render(
      <DashboardStartCta
        coachLeadsToday={false}
        isStartSheetOpen={false}
        hasSessionToday={false}
        todayRecoveryLog={{
          id: 'rec-rest',
          date: todayDate,
          sleepQuality: 2,
          sleepHours: 5.5,
          energyLevel: 2,
          sorenessLevel: 2,
          stressLevel: 2,
          tightAreas: [],
          createdAt: '2026-10-15T08:00:00.000Z',
        }}
        trainingLoad={restLoad}
        onOpenStartSheet={vi.fn()}
        quickActions={null}
      />
    );

    expect(screen.getByRole('button', { name: 'התחלת אימון' })).toBeInTheDocument();
    expect(screen.getByText(/זמן טוב להתאוששות/)).toBeInTheDocument();
    expect(screen.getByText('גם תנועה קלה או מתיחות נחשבות · בחירת אימון')).toBeInTheDocument();

    rerender(
      <DashboardStartCta
        coachLeadsToday={false}
        isStartSheetOpen={false}
        hasSessionToday={true}
        todayRecoveryLog={null}
        trainingLoad={{ ...restLoad, recommendation: 'maintain', hasRecoveryData: false }}
        onOpenStartSheet={vi.fn()}
        quickActions={null}
      />
    );

    expect(screen.getByRole('button', { name: 'אימון נוסף' })).toBeInTheDocument();
    expect(screen.getByText('האימון של היום הושלם · תבנית או אימון חופשי')).toBeInTheDocument();
  });
});

describe('WorkoutStreak empathetic recovery tone', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  const makeSessionDaysAgo = (daysAgo: number): WorkoutSession => {
    const start = new Date();
    start.setHours(12, 0, 0, 0);
    start.setDate(start.getDate() - daysAgo);
    return {
      id: `sess-${daysAgo}`,
      date: toLocalDateStr(start),
      startTime: start.toISOString(),
      endTime: new Date(start.getTime() + 3_000_000).toISOString(),
      exercises: [],
      duration: 3000,
      status: 'completed',
      templateId: null,
      notes: '',
      rating: null,
      totalVolume: 2000,
      caloriesBurned: null,
      createdAt: start.toISOString(),
      updatedAt: start.toISOString(),
    };
  };

  it('frames streak rescue around recovery without guilt and surfaces active recovery badge when marked', () => {
    // Trained 2 and 3 days ago, missed yesterday -> rescuable 3-day streak
    const sessions = [makeSessionDaysAgo(2), makeSessionDaysAgo(3)];

    render(
      <LazyMotion features={domAnimation}>
        <WorkoutStreak sessions={sessions} recommendation="rest" />
      </LazyMotion>
    );

    expect(screen.getByText(/התאוששות היא חלק מהדרך/)).toBeInTheDocument();
    const rescueBtn = screen.getByRole('button', { name: /שמרו על הרצף · סימון אתמול כהתאוששות/ });
    fireEvent.click(rescueBtn);

    // After rescuing yesterday, today's rest recommendation button appears
    const todayRestBtn = screen.getByRole('button', { name: 'סימון היום כיום התאוששות' });
    fireEvent.click(todayRestBtn);

    // Once today is marked as recovery, the calm recovery badge is shown
    expect(screen.getByText('יום התאוששות')).toBeInTheDocument();
  });
});
