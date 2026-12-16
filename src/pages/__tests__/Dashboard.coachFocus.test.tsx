// ============================================================================
// Dashboard: a coached trainee's home puts the coach's workout first (T-165).
//
//   coached + workout today  -> the coach card's start is the one primary action:
//                               no first-run hero, no mint start slab, one quiet
//                               "בחירת אימון אחר" line, masthead names the workout.
//   coached + none today     -> masthead names the coach's NEXT planned workout;
//                               the rest of the page is the usual calm state.
//   not coached              -> unchanged, and the schedule is never read.
//
// TodaysWorkoutCard is stubbed: it is T-166's file, and only its
// onHasScheduleChange signal matters here.
// ============================================================================

import { render, screen, waitFor } from '@testing-library/react';
import { useEffect } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ScheduledWorkout } from '../../services/coach/scheduleService';
import type { WorkoutSession } from '../../types';
import { toLocalDateStr } from '../../utils/dateUtils';

const state = vi.hoisted(() => ({
  coachIds: [] as string[],
  rows: [] as ScheduledWorkout[],
  cardShowsToday: false,
  sessions: [] as WorkoutSession[],
}));

const getMySchedule = vi.hoisted(() => vi.fn(async () => state.rows));

vi.mock('../../contexts/DataContext', () => ({
  useData: () => ({ sessions: [], refreshData: vi.fn(), loading: false }),
}));

vi.mock('../../hooks/fitness/useFitnessInsights', () => ({
  useFitnessInsights: () => ({
    workoutSessions: state.sessions,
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

vi.mock('../../services/workoutDb', () => ({ getWorkoutTemplates: async () => [] }));
vi.mock('../../services/dataEvents', () => ({ onWorkoutSaved: () => () => undefined }));
vi.mock('../../services/supabaseAuth', () => ({ getCurrentUser: () => pending() }));
vi.mock('../../services/coach/relationshipService', () => ({ listMyCoaches: () => pending() }));
vi.mock('../../services/coach/coachLinkState', () => ({
  getCoachLinkState: async () => ({
    links: state.coachIds.map((coachId) => ({ coachId, clientId: 'me' })),
    coachIds: state.coachIds,
    hasClients: false,
    hasGroups: false,
  }),
}));
vi.mock('../../services/coach/scheduleService', () => ({ getMySchedule }));

// The masthead prints exactly the line Dashboard hands it.
vi.mock('../../components/dashboard/DashboardHeader', () => ({
  DashboardHeader: ({ subtitle }: { subtitle?: string | null }) => (
    <p data-testid="masthead">{subtitle ?? ''}</p>
  ),
}));

vi.mock('../../components/dashboard/TodaysWorkoutCard', () => ({
  TodaysWorkoutCard: ({
    onHasScheduleChange,
  }: {
    onHasScheduleChange?: (has: boolean) => void;
  }) => {
    useEffect(() => {
      onHasScheduleChange?.(state.cardShowsToday);
    }, [onHasScheduleChange]);
    return state.cardShowsToday ? <section data-testid="coach-card" /> : null;
  },
}));

vi.mock('../../components/dashboard/InsightCard', () => ({ InsightCard: () => null }));
vi.mock('../../components/dashboard/ProgramCard', () => ({ ProgramCard: () => null }));
vi.mock('../../components/dashboard/StartWorkoutSheet', () => ({ StartWorkoutSheet: () => null }));
vi.mock('../../components/dashboard/TemplateQuickStart', () => ({ TemplateStrip: () => null }));
vi.mock('../../components/dashboard/WeeklyGrid', () => ({ WeeklyGrid: () => null }));
vi.mock('../../components/dashboard/WeekHero', () => ({ WeekHero: () => null }));
vi.mock('../../components/dashboard/WorkoutStreak', () => ({ WorkoutStreak: () => null }));
vi.mock('../../components/dashboard/LastWorkoutCard', () => ({ LastWorkoutCard: () => null }));
vi.mock('../../components/dashboard/RunningNextRow', () => ({ RunningNextRow: () => null }));
vi.mock('../../components/guidance/CoachMark', () => ({ CoachMark: () => null }));

import Dashboard from '../Dashboard';

const dayKey = (offsetDays: number): string => {
  const now = new Date();
  return toLocalDateStr(new Date(now.getFullYear(), now.getMonth(), now.getDate() + offsetDays));
};

const row = (
  id: string,
  offsetDays: number,
  title: string | null,
  status: ScheduledWorkout['status'] = 'planned'
): ScheduledWorkout => ({
  id,
  coachId: 'coach-1',
  userId: 'me',
  templateId: `tpl-${id}`,
  assignmentId: null,
  scheduledDate: dayKey(offsetDays),
  title,
  status,
  sessionId: null,
  completedAt: null,
});

const completedYesterday = (): WorkoutSession => {
  const now = new Date();
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1, 18, 0, 0, 0);
  return {
    id: 's1',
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

const isolate = (text: string) => `\u2068${text}\u2069`;

function renderHome() {
  return render(
    <MemoryRouter>
      <Dashboard />
    </MemoryRouter>
  );
}

beforeEach(() => {
  state.coachIds = [];
  state.rows = [];
  state.cardShowsToday = false;
  state.sessions = [];
  getMySchedule.mockClear();
  localStorage.clear();
});

describe('Dashboard home decision for a coached trainee (T-165)', () => {
  it('coached + workout today: the coach workout is the one primary action', async () => {
    state.coachIds = ['coach-1'];
    state.rows = [row('r1', 0, 'Upper A'), row('r2', 2, 'רגליים')];
    state.cardShowsToday = true;

    renderHome();

    await waitFor(() =>
      expect(screen.getByTestId('masthead').textContent).toBe(`היום: ${isolate('Upper A')} מהמאמן`)
    );
    expect(screen.getByTestId('coach-card')).toBeInTheDocument();
    // The first-run hero and its mint button are gone; one quiet line remains.
    expect(screen.queryByText('מה עושים עכשיו?')).toBeNull();
    expect(screen.queryByRole('button', { name: /בחרו תבנית מוכנה/ })).toBeNull();
    expect(screen.queryByRole('button', { name: 'התחלת אימון' })).toBeNull();
    expect(screen.getByRole('button', { name: 'בחירת אימון אחר' })).toBeInTheDocument();
  });

  it('coached + workout today, returning trainee: the mint start slab steps down too', async () => {
    state.coachIds = ['coach-1'];
    state.rows = [row('r1', 0, null)];
    state.cardShowsToday = true;
    state.sessions = [completedYesterday()];

    renderHome();

    await waitFor(() =>
      expect(screen.getByTestId('masthead').textContent).toBe('היום: אימון מהמאמן')
    );
    expect(screen.queryByRole('button', { name: 'התחלת אימון' })).toBeNull();
    expect(screen.getByRole('button', { name: 'בחירת אימון אחר' })).toBeInTheDocument();
  });

  it('a planned row the card is NOT showing (failed / loading) keeps the usual start', async () => {
    state.coachIds = ['coach-1'];
    state.rows = [row('r1', 0, 'Upper A')];
    state.cardShowsToday = false;

    renderHome();

    await waitFor(() => expect(getMySchedule).toHaveBeenCalled());
    expect(await screen.findByText('מה עושים עכשיו?')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /בחרו תבנית מוכנה/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'בחירת אימון אחר' })).toBeNull();
    expect(screen.getByTestId('masthead').textContent).toBe('');
  });

  it('coached + none today: the masthead names the next planned workout and its day', async () => {
    state.coachIds = ['coach-1'];
    // Today's only row is done: nothing left today, the next one leads.
    state.rows = [row('r0', 0, 'Upper A', 'done'), row('r1', 1, 'רגליים')];

    renderHome();

    await waitFor(() =>
      expect(screen.getByTestId('masthead').textContent).toBe(
        `האימון הבא מהמאמן: ${isolate('רגליים')}, מחר`
      )
    );
    // Everything else is the usual calm state, minus the coach-code link a
    // coached trainee has no use for.
    expect(await screen.findByText('מה עושים עכשיו?')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /יש לכם קוד מאמן/ })).toBeNull();
  });

  it('coached + next workout later this week reads its weekday', async () => {
    state.coachIds = ['coach-1'];
    state.rows = [row('r1', 3, 'Push')];
    const weekday = new Date(
      new Date().getFullYear(),
      new Date().getMonth(),
      new Date().getDate() + 3
    ).toLocaleDateString('he-IL', { weekday: 'long' });

    renderHome();

    await waitFor(() =>
      expect(screen.getByTestId('masthead').textContent).toBe(
        `האימון הבא מהמאמן: ${isolate('Push')}, ב${weekday}`
      )
    );
  });

  it('coached + nothing planned: the current calm state', async () => {
    state.coachIds = ['coach-1'];
    state.rows = [];

    renderHome();

    await waitFor(() => expect(getMySchedule).toHaveBeenCalled());
    expect(screen.getByTestId('masthead').textContent).toBe('');
    expect(await screen.findByText('מה עושים עכשיו?')).toBeInTheDocument();
  });

  it('not coached: unchanged, and the schedule is never read', async () => {
    state.coachIds = [];
    state.cardShowsToday = false;

    renderHome();

    expect(await screen.findByText('מה עושים עכשיו?')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /בחרו תבנית מוכנה/ })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /יש לכם קוד מאמן/ })).toBeInTheDocument();
    expect(screen.getByTestId('masthead').textContent).toBe('');
    expect(getMySchedule).not.toHaveBeenCalled();
  });
});
