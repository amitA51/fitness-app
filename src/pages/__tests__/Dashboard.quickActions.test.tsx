import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ACTIVE_WORKOUT_DRAFT_KEY } from '../../components/dashboard/activeWorkoutDraftReader';
import type { WorkoutSession, WorkoutTemplate } from '../../types';
import { toLocalDateStr } from '../../utils/dateUtils';

const sampleSession = (): WorkoutSession => {
  const start = new Date();
  start.setDate(start.getDate() - 1);
  return {
    id: 's-home-1',
    date: toLocalDateStr(start),
    startTime: start.toISOString(),
    endTime: new Date(start.getTime() + 3_600_000).toISOString(),
    exercises: [],
    duration: 3600,
    status: 'completed',
    templateId: null,
    notes: '',
    rating: null,
    totalVolume: 0,
    caloriesBurned: null,
    createdAt: start.toISOString(),
    updatedAt: start.toISOString(),
  };
};

const pending = () => new Promise<never>(() => undefined);

const testState = vi.hoisted(() => ({
  sessions: null as WorkoutSession[] | null,
  templates: null as WorkoutTemplate[] | null,
}));

vi.mock('../../contexts/DataContext', () => ({
  useData: () => ({ sessions: [], refreshData: vi.fn(), loading: false }),
}));

vi.mock('../../hooks/fitness/useFitnessInsights', () => ({
  useFitnessInsights: () => ({
    workoutSessions: testState.sessions ?? [sampleSession()],
    weekOverWeekDeltas: [],
    muscleGroups: [],
    allPRs: [],
    error: null,
  }),
}));

vi.mock('../../hooks/usePullToRefresh', () => ({
  usePullToRefresh: () => ({
    isPulling: false,
    isRefreshing: false,
    pullDistance: 0,
    threshold: 80,
    handlers: {},
  }),
}));

vi.mock('../../contexts/CoachContext', () => ({
  useCoach: () => ({ isCoach: false, activeClientId: null, loading: false }),
}));

vi.mock('../../services/templateDb', () => ({
  getWorkoutTemplates: () =>
    testState.templates !== null ? Promise.resolve(testState.templates) : pending(),
}));
vi.mock('../../services/bodyStatsService', () => ({
  getRecoveryLogsByDateRange: () => pending(),
  addRecoveryLog: vi.fn(),
}));
vi.mock('../../services/dataEvents', () => ({ onWorkoutSaved: () => () => undefined }));
vi.mock('../../services/supabaseAuth', () => ({ getCurrentUser: () => pending() }));
vi.mock('../../services/coach/relationshipService', () => ({ listMyCoaches: () => pending() }));
vi.mock('../../services/coach/coachLinkState', () => ({
  getCoachLinkState: () => pending(),
}));
vi.mock('../../services/coach/scheduleService', () => ({ getMySchedule: () => pending() }));

vi.mock('../../components/dashboard/DashboardHeader', () => ({ DashboardHeader: () => null }));
vi.mock('../../components/dashboard/TodaysWorkoutCard', () => ({ TodaysWorkoutCard: () => null }));
vi.mock('../../components/dashboard/InsightCard', () => ({ InsightCard: () => null }));
vi.mock('../../components/dashboard/ProgramCard', () => ({ ProgramCard: () => null }));
vi.mock('../../components/dashboard/StartWorkoutSheet', () => ({ StartWorkoutSheet: () => null }));
vi.mock('../../components/dashboard/TemplateQuickStart', () => ({
  TemplateStrip: ({ templates }: { templates: WorkoutTemplate[] }) => (
    <div data-testid="template-strip-mock">{templates.map((t) => t.name).join(',')}</div>
  ),
}));
vi.mock('../../components/dashboard/WeeklyGrid', () => ({ WeeklyGrid: () => null }));
vi.mock('../../components/dashboard/WeekHero', () => ({ WeekHero: () => null }));
vi.mock('../../components/dashboard/WorkoutStreak', () => ({ WorkoutStreak: () => null }));
vi.mock('../../components/dashboard/LastWorkoutCard', () => ({ LastWorkoutCard: () => null }));
vi.mock('../../components/dashboard/RunningNextRow', () => ({ RunningNextRow: () => null }));
vi.mock('../../components/dashboard/DashboardBentoPair', () => ({
  DashboardBentoPair: () => null,
}));
vi.mock('../../components/dashboard/RecentPRsReadinessCard', () => ({
  RecentPRsReadinessCard: () => null,
}));
vi.mock('../../components/guidance/CoachMark', () => ({ CoachMark: () => null }));

import Dashboard from '../Dashboard';

function RouteEcho() {
  const { pathname } = useLocation();
  return <div data-testid="route-echo">{pathname}</div>;
}

function renderDashboard() {
  return render(
    <MemoryRouter initialEntries={['/']}>
      <Routes>
        <Route path="/" element={<Dashboard />} />
        <Route path="/form-lab" element={<RouteEcho />} />
        <Route path="/exercises" element={<RouteEcho />} />
        <Route path="/workout" element={<RouteEcho />} />
      </Routes>
    </MemoryRouter>
  );
}

describe('Dashboard flagship quick-action navigation', () => {
  beforeEach(() => {
    testState.sessions = null;
    testState.templates = null;
    localStorage.clear();
  });

  it('navigates to /form-lab when clicking מעבדת טכניקה', () => {
    renderDashboard();
    fireEvent.click(screen.getByRole('button', { name: 'מעבדת טכניקה' }));
    expect(screen.getByTestId('route-echo')).toHaveTextContent('/form-lab');
  });

  it('navigates to /exercises when clicking ספריית תרגילים', () => {
    renderDashboard();
    fireEvent.click(screen.getByRole('button', { name: 'ספריית תרגילים' }));
    expect(screen.getByTestId('route-echo')).toHaveTextContent('/exercises');
  });

  it('does not mirror the Play icon in the primary Start Workout CTA', () => {
    renderDashboard();
    const startBtn = screen.getByRole('button', { name: 'התחלת אימון' });
    const playSvg = startBtn.querySelector('.glow-ring-orb svg');
    expect(playSvg).not.toBeNull();
    expect(playSvg?.getAttribute('class') ?? '').not.toContain('rtl:-scale-x-100');
  });

  it('renders ActiveWorkoutResumeBanner above DashboardStartCta and navigates to /workout on tap', () => {
    localStorage.setItem(
      ACTIVE_WORKOUT_DRAFT_KEY,
      JSON.stringify({
        name: 'Push Day',
        finalized: false,
        startTime: new Date(Date.now() - 12 * 60_000).toISOString(),
        exercises: [{ id: 'ex-1', sets: [{ id: 's1', isCompleted: true }] }],
      })
    );

    renderDashboard();

    const banner = screen.getByTestId('active-workout-resume-banner');
    const startBtn = screen.getByRole('button', { name: 'התחלת אימון' });
    expect(
      banner.compareDocumentPosition(startBtn) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /חזרה לאימון/ }));
    expect(screen.getByTestId('route-echo')).toHaveTextContent('/workout');
  });

  it('shows האימונים שלי immediately when saved templates exist even before any session is logged', async () => {
    testState.sessions = [];
    testState.templates = [
      {
        id: 'tpl-1',
        name: 'Full Body A',
        description: '',
        exercises: [],
        createdAt: '2026-10-01T10:00:00.000Z',
        updatedAt: '2026-10-01T10:00:00.000Z',
        lastUsed: null,
        timesUsed: 0,
        isFavorite: false,
      },
    ];

    renderDashboard();

    await waitFor(() =>
      expect(screen.getByRole('heading', { name: 'האימונים שלי' })).toBeInTheDocument()
    );
    expect(screen.getByTestId('template-strip-mock')).toHaveTextContent('Full Body A');
  });
});
