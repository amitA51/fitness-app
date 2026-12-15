import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { DayAdherence } from '../../../services/coach/coachAnalytics';

// T-158: while trainees cannot log food (NUTRITION_TRAINEE_UI_ENABLED off), the
// coach's nutrition surfaces would only ever show empty days, so they hide
// behind the SAME flag. Flipping the flag must bring every one of them back
// with no other change, so each surface is checked in both states. The mock
// is a getter: the components read the flag at render time, as the real
// constant would be read after a one-line flip.

const flags = vi.hoisted(() => ({ nutrition: false }));
vi.mock('../../../constants/featureFlags', () => ({
  get NUTRITION_TRAINEE_UI_ENABLED() {
    return flags.nutrition;
  },
}));

// Client 360 shell: still loading, so only the tab bar and a skeleton render.
vi.mock('../client/useClientData', () => ({
  useClientData: () => ({
    link: null,
    analytics: null,
    sessions: [],
    weights: [],
    measurements: [],
    prs: [],
    nutrition: [],
    checkIns: [],
    assignments: [],
    isLoading: true,
    error: null,
    reload: () => {},
    reloadSessions: () => {},
    reloadNutrition: () => {},
    reloadWeights: () => {},
    nutritionLoading: false,
    nutritionError: null,
    weightsLoading: false,
    weightsError: null,
    measurementsLoading: false,
    measurementsError: null,
    reloadMeasurements: () => {},
    prsLoading: false,
    prsError: null,
    reloadPrs: () => {},
  }),
}));

const isoDay = (offset: number) => {
  const d = new Date();
  d.setDate(d.getDate() - offset);
  return d.toISOString().slice(0, 10);
};

vi.mock('../../../services/coach/assignmentService', () => ({
  createAssignment: vi.fn(),
  listCoachAssignments: async () => [],
}));
vi.mock('../../../services/coach/relationshipService', () => ({
  getClientLink: async () => ({
    id: 'link-1',
    coachId: 'coach-1',
    clientId: 'c1',
    status: 'active',
    consentAt: null,
    scopes: {},
    tags: [],
    clientProfile: {
      id: 'c1',
      displayName: 'דנה כהן',
      avatarUrl: null,
      role: 'trainee',
    },
  }),
  getMyCoachProfile: async () => null,
}));
vi.mock('../../../services/coach/coachApi', () => ({
  getClientSessions: async () => [],
  getClientBodyWeight: async () => [],
  getClientPRs: async () => [],
  getClientNutrition: async () => [
    { id: 'n1', date: isoDay(1), calories: 1900 },
    { id: 'n2', date: isoDay(2), calories: 2100 },
  ],
}));
vi.mock('../../../services/coach/coachAnalytics', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../services/coach/coachAnalytics')>();
  return {
    ...actual,
    getClientWeekAdherence: async () => [],
  };
});

vi.mock('../../../components/ui/GlobalToast', () => ({ showToast: vi.fn() }));

import ClientDetail from '../ClientDetail';
import ClientReport from '../ClientReport';
import { AssignBox } from '../client/AssignBox';
import { WeekGrid } from '../client/WeekGrid';
import { buildShareSummary } from '../client/reportMetrics';

afterEach(() => {
  flags.nutrition = false;
});

const week: DayAdherence[] = Array.from({ length: 7 }, (_, i) => ({
  date: isoDay(6 - i),
  weekday: (new Date().getDay() - (6 - i) + 7) % 7,
  sessions: i % 2,
  calories: 1700 + i,
  targetCalories: 2000,
  scheduled: 0,
  completedScheduled: 0,
}));

describe.each([
  { on: false, label: 'flag off (today)' },
  { on: true, label: 'flag on' },
])('coach nutrition surfaces, $label', ({ on }) => {
  const present = (el: HTMLElement | null) =>
    on ? expect(el).toBeInTheDocument() : expect(el).not.toBeInTheDocument();

  it('Client 360: the "תזונה" tab', () => {
    flags.nutrition = on;
    render(
      <MemoryRouter>
        <ClientDetail />
      </MemoryRouter>
    );
    expect(screen.getByRole('tab', { name: 'סקירה' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'אימונים' })).toBeInTheDocument();
    present(screen.queryByRole('tab', { name: 'תזונה' }));
  });

  it('week grid: the calorie row and "עמידה ביעד"', () => {
    flags.nutrition = on;
    render(<WeekGrid days={week} loading={false} error={null} onRetry={() => {}} />);
    present(screen.queryByText('1703'));
    present(screen.queryByText(/עמידה ביעד/));
    const label = screen.getByRole('figure').getAttribute('aria-label') ?? '';
    expect(label.includes('עמידה ביעד קלורי')).toBe(on);
  });

  it('assign box: the nutrition goal', () => {
    flags.nutrition = on;
    render(<AssignBox clientId="c1" />);
    expect(screen.getByRole('button', { name: 'שלחו המלצה' })).toBeInTheDocument();
    present(screen.queryByLabelText('יעד קלוריות'));
    present(screen.queryByRole('button', { name: 'שייכו יעד תזונה' }));
  });

  it('report: the nutrition section', async () => {
    flags.nutrition = on;
    render(
      <MemoryRouter>
        <ClientReport />
      </MemoryRouter>
    );
    await screen.findByText('סיכום אימונים');
    present(screen.queryByRole('heading', { name: 'תזונה' }));
    present(screen.queryByText('ימי תיעוד'));
  });
});

describe('report share text', () => {
  const base = {
    clientName: 'דנה',
    days: 30,
    training: { sessionCount: 3, totalVolume: 0 },
    weightTrend: null,
    prCount: 0,
  } as const;

  it('has no nutrition line when nutrition is left out', () => {
    const text = buildShareSummary({ ...base, training: { ...base.training } });
    expect(text).not.toContain('תזונה');
  });

  it('keeps the nutrition line when it is passed (flag on)', () => {
    const text = buildShareSummary({
      ...base,
      training: { ...base.training },
      nutrition: { daysLogged: 2, avgCalories: 2000, targetCalories: null },
    });
    expect(text).toContain('תיעוד תזונה: 2 ימים');
  });
});
