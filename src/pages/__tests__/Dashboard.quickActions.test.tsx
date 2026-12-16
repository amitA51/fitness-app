import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import type { WorkoutSession } from '../../types';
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

vi.mock('../../contexts/DataContext', () => ({
  useData: () => ({ sessions: [], refreshData: vi.fn(), loading: false }),
}));

vi.mock('../../hooks/fitness/useFitnessInsights', () => ({
  useFitnessInsights: () => ({
    workoutSessions: [sampleSession()],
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

const pending = () => new Promise<never>(() => undefined);
vi.mock('../../services/templateDb', () => ({ getWorkoutTemplates: () => pending() }));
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
vi.mock('../../components/dashboard/TemplateQuickStart', () => ({ TemplateStrip: () => null }));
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
      </Routes>
    </MemoryRouter>
  );
}

describe('Dashboard flagship quick-action navigation', () => {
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
});
