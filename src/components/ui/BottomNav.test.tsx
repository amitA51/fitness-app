// ============================================================================
// BottomNav — Personal-First default + opt-in Coach Workspace shell tests
// Personal-First (default for trainees AND coaches):
//   בית/אימון/התקדמות (+ תזונה for app admins) + sheet with תבניות first;
//   coach section omitted unless trainee has an active coach; coach accounts
//   get one subtle bottom row "ניהול מאמן" -> /coach.
// Coach Workspace (isCoach && coachWorkspaceEnabled):
//   בית/מתאמנים/הודעות/תוכניות + sheet(האימונים שלי, הגדרות);
//   unread badge moves from "עוד" to the הודעות tab.
// ============================================================================

import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { setCoachWorkspaceEnabled } from '../../services/coach/coachWorkspacePrefs';
import { prefetchRoute } from '../../utils/routePrefetch';
import BottomNav from './BottomNav';

let mockIsCoach = false;
vi.mock('../../contexts/CoachContext', () => ({
  useCoach: () => ({
    isCoach: mockIsCoach,
    role: mockIsCoach ? 'coach' : 'trainee',
  }),
}));

let mockIsAppAdmin = false;
const useIsAppAdminSpy = vi.fn(() => ({ isAdmin: mockIsAppAdmin, loading: false }));
vi.mock('../../hooks/useIsAppAdmin', () => ({
  useIsAppAdmin: () => useIsAppAdminSpy(),
}));

let mockCoachIds: string[] = [];
vi.mock('../../services/coach/coachLinkState', () => ({
  getCoachLinkState: async () => ({
    links: mockCoachIds.map((coachId) => ({ coachId, clientId: 'user-1' })),
    coachIds: mockCoachIds,
    hasClients: false,
    hasGroups: false,
  }),
}));

let mockStoredUserId: string | null = null;
vi.mock('../../lib/supabase', () => ({
  readStoredAuthSession: () => (mockStoredUserId ? { user: { id: mockStoredUserId } } : null),
}));

let mockUnread = 0;
vi.mock('../../hooks/useUnreadMessages', () => ({
  useUnreadMessages: () => mockUnread,
}));

vi.mock('../../hooks/useReducedMotion', () => ({
  useReducedMotion: () => true,
}));

vi.mock('../../utils/routePrefetch', () => ({
  prefetchRoute: vi.fn(),
}));

const renderNav = (initialPath = '/') =>
  render(
    <MemoryRouter initialEntries={[initialPath]}>
      <BottomNav />
    </MemoryRouter>
  );

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  mockIsCoach = false;
  mockIsAppAdmin = false;
  mockUnread = 0;
  mockCoachIds = [];
  mockStoredUserId = null;
});

describe('BottomNav Personal-First default', () => {
  it('renders the personal tab set for trainees, without the hidden תזונה tab', () => {
    renderNav('/');

    expect(screen.getByRole('link', { name: 'בית' })).toHaveAttribute('href', '/');
    expect(screen.getByRole('link', { name: 'אימון' })).toHaveAttribute('href', '/workout');
    expect(screen.getByRole('link', { name: 'התקדמות' })).toHaveAttribute('href', '/progress');
    expect(screen.queryByRole('link', { name: 'תזונה' })).toBeNull();
    expect(screen.queryByRole('link', { name: /מתאמנים/ })).toBeNull();
  });

  it('keeps personal tabs by default even for a coach account when Coach Workspace is off', () => {
    mockIsCoach = true;
    mockUnread = 4;
    renderNav('/');

    expect(screen.getByRole('link', { name: 'בית' })).toHaveAttribute('href', '/');
    expect(screen.getByRole('link', { name: 'אימון' })).toHaveAttribute('href', '/workout');
    expect(screen.getByRole('link', { name: 'התקדמות' })).toHaveAttribute('href', '/progress');
    expect(screen.queryByRole('link', { name: 'מתאמנים' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'תוכניות' })).toBeNull();
    expect(screen.getByRole('button', { name: 'עוד' })).toBeInTheDocument();
  });

  it('keeps the תזונה tab for an app admin so the screen stays reachable', () => {
    mockIsAppAdmin = true;
    renderNav('/');

    expect(screen.getByRole('link', { name: 'תזונה' })).toHaveAttribute('href', '/nutrition');
  });

  it('prefetches route on keyboard focus as well as hover', () => {
    renderNav('/');

    fireEvent.focus(screen.getByRole('link', { name: 'התקדמות' }));
    expect(prefetchRoute).toHaveBeenCalledWith('/progress');
  });

  it('keeps the unread badge on עוד for trainees', () => {
    mockUnread = 2;
    renderNav('/');

    expect(screen.getByRole('button', { name: 'עוד (2 הודעות שלא נקראו)' })).toBeInTheDocument();
  });

  it('puts תבניות first in עוד and hides המאמן שלי for solo trainees without a coach', async () => {
    const user = userEvent.setup();
    renderNav('/');

    await user.click(screen.getByRole('button', { name: 'עוד' }));

    const workoutGroup = await screen.findByRole('region', { name: 'האימון שלי' });
    const links = within(workoutGroup).getAllByRole('link');
    expect(links[0]).toHaveAttribute('href', '/templates');
    expect(links[0]).toHaveAccessibleName('תבניות');
    expect(links[1]).toHaveAttribute('href', '/form-lab');
    expect(links[2]).toHaveAttribute('href', '/exercises');
    expect(links[3]).toHaveAttribute('href', '/ai-coach');
    expect(links[4]).toHaveAttribute('href', '/cardio');
    expect(links[5]).toHaveAttribute('href', '/program');

    expect(screen.queryByRole('link', { name: 'המאמן שלי' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'הודעות' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'ניהול מאמן' })).toBeNull();
    expect(screen.getByRole('link', { name: 'הגדרות' })).toHaveAttribute('href', '/settings');
    expect(screen.getByRole('link', { name: 'קהילה' })).toHaveAttribute('href', '/community');
  });

  it('adds one subtle bottom ניהול מאמן row in עוד for a coach in Personal-First mode', async () => {
    mockIsCoach = true;
    const user = userEvent.setup();
    renderNav('/');

    await user.click(screen.getByRole('button', { name: 'עוד' }));

    const coachRow = await screen.findByRole('link', { name: 'ניהול מאמן' });
    expect(coachRow).toHaveAttribute('href', '/coach');
    expect(screen.queryByRole('link', { name: 'המאמן שלי' })).toBeNull();
  });

  it('marks עוד active when a coach visits /coach in Personal-First mode', () => {
    mockIsCoach = true;
    renderNav('/coach');

    expect(screen.getByRole('button', { name: 'עוד' })).toHaveAttribute('aria-current', 'page');
  });
});

describe('BottomNav opt-in Coach Workspace shell', () => {
  beforeEach(() => {
    mockIsCoach = true;
    setCoachWorkspaceEnabled(true);
  });

  it('renders the coach tab set when Coach Workspace mode is enabled', () => {
    renderNav('/coach');

    expect(screen.getByRole('link', { name: 'בית' })).toHaveAttribute('href', '/coach');
    expect(screen.getByRole('link', { name: 'מתאמנים' })).toHaveAttribute('href', '/coach/clients');
    expect(screen.getByRole('link', { name: /הודעות/ })).toHaveAttribute('href', '/coach/messages');
    expect(screen.getByRole('link', { name: 'תוכניות' })).toHaveAttribute(
      'href',
      '/coach/programs'
    );
    expect(screen.queryByRole('link', { name: 'תזונה' })).toBeNull();
  });

  it('marks the deepest matching coach tab active (clients over home)', () => {
    renderNav('/coach/clients/abc');

    expect(screen.getByRole('link', { name: 'מתאמנים' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: 'בית' })).not.toHaveAttribute('aria-current');
  });

  it('puts the unread badge on the הודעות tab for coaches, not on עוד', () => {
    mockUnread = 3;
    renderNav('/coach');

    expect(screen.getByRole('link', { name: 'הודעות (3 הודעות שלא נקראו)' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'עוד' })).toBeInTheDocument();
  });

  it('coach sheet exposes the personal-training secondary mode at /me', async () => {
    const user = userEvent.setup();

    renderNav('/coach');
    await user.click(screen.getByRole('button', { name: 'עוד' }));
    const personal = await screen.findByRole('link', { name: 'האימונים שלי' });
    expect(personal).toHaveAttribute('href', '/me');
    expect(screen.queryByRole('link', { name: 'המאמן שלי' })).toBeNull();
  });

  it('marks עוד active while a coach is in personal-training mode', () => {
    renderNav('/me');

    expect(screen.getByRole('button', { name: 'עוד' })).toHaveAttribute('aria-current', 'page');
  });

  it('exposes מעבדת טכניקה, ספריית תרגילים, and אירובי וספורט in the coach עוד sheet', async () => {
    const user = userEvent.setup();
    renderNav('/coach');

    await user.click(screen.getByRole('button', { name: 'עוד' }));

    expect(await screen.findByRole('link', { name: 'מעבדת טכניקה' })).toHaveAttribute(
      'href',
      '/form-lab'
    );
    expect(screen.getByRole('link', { name: 'ספריית תרגילים' })).toHaveAttribute(
      'href',
      '/exercises'
    );
    expect(screen.getByRole('link', { name: 'אירובי וספורט' })).toHaveAttribute('href', '/cardio');
  });

  it.each(['/form-lab', '/exercises', '/cardio', '/cardio/coach'])(
    'marks עוד active on %s for trainees and coaches',
    (routePath) => {
      mockIsCoach = false;
      setCoachWorkspaceEnabled(false);
      const traineeView = renderNav(routePath);
      expect(screen.getByRole('button', { name: 'עוד' })).toHaveAttribute('aria-current', 'page');
      traineeView.unmount();

      mockIsCoach = true;
      setCoachWorkspaceEnabled(true);
      renderNav(routePath);
      expect(screen.getByRole('button', { name: 'עוד' })).toHaveAttribute('aria-current', 'page');
    }
  );
});

describe('BottomNav start-up requests', () => {
  it('shows הודעות and המאמן שלי under מאמן when a trainee has an active coach', async () => {
    mockCoachIds = ['coach-1'];
    const user = userEvent.setup();
    renderNav('/');

    await user.click(screen.getByRole('button', { name: 'עוד' }));
    expect(await screen.findByRole('link', { name: 'הודעות' })).toHaveAttribute(
      'href',
      '/my-coach/messages/coach-1'
    );
    expect(screen.getByRole('link', { name: 'המאמן שלי' })).toHaveAttribute('href', '/my-coach');
  });

  it('omits both המאמן שלי and הודעות for a trainee without a coach', async () => {
    const user = userEvent.setup();
    renderNav('/');

    await user.click(screen.getByRole('button', { name: 'עוד' }));
    await screen.findByRole('link', { name: 'הגדרות' });
    expect(screen.queryByRole('link', { name: 'הודעות' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'המאמן שלי' })).toBeNull();
  });

  it('asks app_admins once per user, not on every remount after a workout', () => {
    mockStoredUserId = 'user-admin-cache';
    mockIsAppAdmin = true;

    const first = renderNav('/');
    expect(screen.getByRole('link', { name: 'תזונה' })).toBeInTheDocument();
    first.unmount();
    useIsAppAdminSpy.mockClear();

    renderNav('/');
    expect(useIsAppAdminSpy).not.toHaveBeenCalled();
    expect(screen.getByRole('link', { name: 'תזונה' })).toBeInTheDocument();
  });

  it('asks again after a while when the answer was "no" (it may have been a failed lookup)', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      mockStoredUserId = 'user-no-cache';
      mockIsAppAdmin = false;

      renderNav('/').unmount();
      useIsAppAdminSpy.mockClear();
      renderNav('/').unmount();
      expect(useIsAppAdminSpy).not.toHaveBeenCalled();

      vi.setSystemTime(Date.now() + 11 * 60_000);
      mockIsAppAdmin = true;
      renderNav('/');
      expect(useIsAppAdminSpy).toHaveBeenCalled();
      expect(screen.getByRole('link', { name: 'תזונה' })).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });
});
