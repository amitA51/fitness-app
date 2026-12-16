import { fireEvent, render, screen } from '@testing-library/react';
import { LazyMotion, domAnimation } from 'framer-motion';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { TrainingLoadResult } from '../../../services/trainingLoadService';
import type { WorkoutSession, WorkoutTemplate } from '../../../types';
import { toLocalDateStr } from '../../../utils/dateUtils';
import * as routePrefetch from '../../../utils/routePrefetch';
import { DashboardContentGrid } from '../DashboardContentGrid';
import { DashboardStartCta } from '../DashboardStartCta';
import { LastWorkoutCard } from '../LastWorkoutCard';
import { TemplateItem, TemplateStrip } from '../TemplateQuickStart';
import { WeekHero } from '../WeekHero';
import { WorkoutStreak } from '../WorkoutStreak';
import type { HomeStats } from '../homeStats';
import {
  estimateTemplateMinutes,
  orderTemplatesForStrip,
  pickRecommendedTemplateId,
} from '../templateQuickStartUtils';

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

function makeTemplate(
  id: string,
  name: string,
  opts: {
    lastUsed?: string | null;
    isFavorite?: boolean;
    exerciseCount?: number;
    setsPerExercise?: number;
  } = {}
): WorkoutTemplate {
  const exerciseCount = opts.exerciseCount ?? 4;
  const setsPerExercise = opts.setsPerExercise ?? 3;
  return {
    id,
    name,
    description: '',
    exercises: Array.from({ length: exerciseCount }, (_, idx) => ({
      id: `${id}-ex-${idx}`,
      exerciseId: `ex-${idx}`,
      exerciseName: `תרגיל ${idx + 1}`,
      targetMuscle: 'חזה',
      targetSets: setsPerExercise,
      targetReps: 10,
      targetWeight: null,
      restSeconds: 90,
      order: idx,
      notes: '',
    })),
    createdAt: '2026-10-01T10:00:00.000Z',
    updatedAt: '2026-10-01T10:00:00.000Z',
    lastUsed: opts.lastUsed ?? null,
    timesUsed: opts.lastUsed ? 3 : 0,
    isFavorite: opts.isFavorite ?? false,
  };
}

describe('TemplateQuickStart smart rotation, duration & prefetch', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('estimates duration from totalSets * 2.5 rounded to nearest 5 min with 15 min floor', () => {
    expect(estimateTemplateMinutes(sampleTemplate)).toBe(15); // 3 * 2.5 = 7.5 -> floor 15
    expect(
      estimateTemplateMinutes(
        makeTemplate('t-12', 'Upper', { exerciseCount: 4, setsPerExercise: 3 })
      )
    ).toBe(30); // 12 * 2.5 = 30
    expect(
      estimateTemplateMinutes(
        makeTemplate('t-15', 'Full', { exerciseCount: 5, setsPerExercise: 3 })
      )
    ).toBe(40); // 15 * 2.5 = 37.5 -> 40
    expect(
      estimateTemplateMinutes(
        makeTemplate('t-20', 'Legs', { exerciseCount: 5, setsPerExercise: 4 })
      )
    ).toBe(50); // 20 * 2.5 = 50
  });

  it('picks the least-recently-used template (or unused when others were used) excluding today', () => {
    const now = new Date(2026, 10, 15, 16, 0, 0).getTime();
    const todayIso = new Date(2026, 10, 15, 9, 0, 0).toISOString();
    const twoDaysAgo = new Date(2026, 10, 13, 18, 0, 0).toISOString();
    const fiveDaysAgo = new Date(2026, 10, 10, 18, 0, 0).toISOString();

    // < 2 templates -> null
    expect(
      pickRecommendedTemplateId([makeTemplate('only', 'Only', { lastUsed: fiveDaysAgo })], now)
    ).toBeNull();

    // None used yet -> null
    expect(
      pickRecommendedTemplateId(
        [
          makeTemplate('a', 'Push', { lastUsed: null }),
          makeTemplate('b', 'Pull', { lastUsed: null }),
        ],
        now
      )
    ).toBeNull();

    // Excludes template done today and picks oldest among remaining
    expect(
      pickRecommendedTemplateId(
        [
          makeTemplate('push', 'Push', { lastUsed: todayIso }),
          makeTemplate('pull', 'Pull', { lastUsed: twoDaysAgo }),
          makeTemplate('legs', 'Legs', { lastUsed: fiveDaysAgo }),
        ],
        now
      )
    ).toBe('legs');

    // Unused template wins when others have been used
    expect(
      pickRecommendedTemplateId(
        [
          makeTemplate('push', 'Push', { lastUsed: todayIso }),
          makeTemplate('pull', 'Pull', { lastUsed: twoDaysAgo }),
          makeTemplate('legs', 'Legs', { lastUsed: null }),
        ],
        now
      )
    ).toBe('legs');
  });

  it('keeps favorites first while surfacing the recommended template and its mint badge', () => {
    const todayIso = new Date().toISOString();
    const fourDaysAgo = new Date(Date.now() - 4 * 86_400_000).toISOString();
    const twoDaysAgo = new Date(Date.now() - 2 * 86_400_000).toISOString();

    const favDoneToday = makeTemplate('fav', 'Push Favorite', {
      lastUsed: todayIso,
      isFavorite: true,
      exerciseCount: 4,
      setsPerExercise: 3,
    });
    const recentReg = makeTemplate('pull', 'Pull', {
      lastUsed: twoDaysAgo,
      exerciseCount: 4,
      setsPerExercise: 3,
    });
    const oldestReg = makeTemplate('legs', 'Legs', {
      lastUsed: fourDaysAgo,
      exerciseCount: 5,
      setsPerExercise: 4,
    });

    const ordered = orderTemplatesForStrip([favDoneToday, recentReg, oldestReg], 'legs');
    expect(ordered.map((t) => t.id)).toEqual(['fav', 'legs', 'pull']);

    render(<TemplateStrip templates={[favDoneToday, recentReg, oldestReg]} onNavigate={vi.fn()} />);

    const legsBtn = screen.getByRole('button', { name: /Legs/ });
    const pullBtn = screen.getByRole('button', { name: /Pull/ });

    expect(legsBtn).toHaveAttribute('data-recommended', 'true');
    expect(pullBtn).not.toHaveAttribute('data-recommended');
    expect(screen.getByText('מומלץ להיום')).toBeInTheDocument();

    const estDuration = screen.getByText('~50');
    expect(estDuration).toHaveAttribute('dir', 'ltr');
    expect(estDuration.className).toContain('kinetic-number');
  });

  it('prefetches /workout on hover, touchStart, and focus on TemplateItem and DashboardStartCta', () => {
    const prefetchSpy = vi.spyOn(routePrefetch, 'prefetchRoute').mockImplementation(() => {});

    render(<TemplateItem template={sampleTemplate} onClick={vi.fn()} />);
    const tplBtn = screen.getByRole('button', { name: /Push A/ });
    fireEvent.mouseEnter(tplBtn);
    fireEvent.touchStart(tplBtn);
    fireEvent.focus(tplBtn);
    expect(prefetchSpy).toHaveBeenCalledTimes(3);
    expect(prefetchSpy).toHaveBeenCalledWith('/workout');

    prefetchSpy.mockClear();

    const emptyLoad: TrainingLoadResult = {
      readinessScore: 70,
      readinessLabel: 'good',
      recommendation: 'maintain',
      acuteLoad: 120,
      chronicLoad: 120,
      acuteChronicRatio: 1,
      averageRPE: 7,
      fatigueScore: 30,
      muscles: [],
      previousWeeklyVolume: 2000,
      primaryConstraint: 'balanced',
      recoveryScore: 70,
      weeklySessionCount: 2,
      weeklyVolume: 2000,
      volumeChangePercent: 0,
      hasRpeData: false,
      hasRecoveryData: false,
      hasChronicBaseline: false,
    };

    render(
      <DashboardStartCta
        coachLeadsToday={false}
        isStartSheetOpen={false}
        hasSessionToday={false}
        todayRecoveryLog={null}
        trainingLoad={emptyLoad}
        onOpenStartSheet={vi.fn()}
        quickActions={null}
      />
    );
    const startBtn = screen.getByRole('button', { name: 'התחלת אימון' });
    fireEvent.mouseEnter(startBtn);
    fireEvent.touchStart(startBtn);
    fireEvent.focus(startBtn);
    expect(prefetchSpy).toHaveBeenCalledTimes(3);
    expect(prefetchSpy).toHaveBeenCalledWith('/workout');
  });
});

describe('DashboardContentGrid workouts-first hierarchy & coach declutter', () => {
  it('places האימונים שלי above WeekHero and omits FindCoachCard promo clutter', () => {
    const homeStats: HomeStats = {
      thisWeek: 2,
      target: 4,
      volumeDeltaPct: 8,
      weekDistanceKm: 0,
      lastWorkout: null,
    };
    const neutralLoad: TrainingLoadResult = {
      readinessScore: 75,
      readinessLabel: 'good',
      recommendation: 'maintain',
      acuteLoad: 100,
      chronicLoad: 100,
      acuteChronicRatio: 1,
      averageRPE: 7,
      fatigueScore: 25,
      muscles: [],
      previousWeeklyVolume: 3000,
      primaryConstraint: 'balanced',
      recoveryScore: 75,
      weeklySessionCount: 2,
      weeklyVolume: 3200,
      volumeChangePercent: 8,
      hasRpeData: true,
      hasRecoveryData: false,
      hasChronicBaseline: true,
    };

    const gridTemplates = [
      makeTemplate('tpl-1', 'Upper A', { lastUsed: '2026-10-10T10:00:00.000Z' }),
      makeTemplate('tpl-2', 'Lower B', { lastUsed: '2026-10-07T10:00:00.000Z' }),
    ];

    render(
      <MemoryRouter>
        <LazyMotion features={domAnimation}>
          <DashboardContentGrid
            insightsError={null}
            onRefreshData={vi.fn()}
            homeStats={homeStats}
            workoutSessions={[]}
            completedSessions={[]}
            allPRs={[]}
            muscleGroups={[]}
            trainingLoad={neutralLoad}
            todayRecoveryLog={null}
            dashboardInsight={null}
            sortedTemplates={gridTemplates}
            templatesError={false}
            cardioFirst={false}
            programActive={false}
            hasCoachSchedule={false}
            hasCoachIntent={false}
            onGoToHistory={vi.fn()}
            onGoToStrength={vi.fn()}
            onGoToTemplates={vi.fn()}
            onReloadTemplates={vi.fn()}
            onNavigate={vi.fn()}
            onOpenStartSheet={vi.fn()}
            onOpenRecoveryModal={vi.fn()}
            onSelectInsight={vi.fn()}
          />
        </LazyMotion>
      </MemoryRouter>
    );

    const workoutsHeading = screen.getByRole('heading', { name: 'האימונים שלי' });
    const weekHeroLabel = screen.getByText('אימונים השבוע');
    expect(
      workoutsHeading.compareDocumentPosition(weekHeroLabel) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();

    expect(screen.queryByRole('link', { name: 'התחברות למאמן' })).toBeNull();
    expect(screen.queryByText('התחברות למאמן')).toBeNull();
  });
});
