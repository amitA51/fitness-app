import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { RosterEntry, RosterStanding } from '../../../services/coach/coachAnalytics';
import type { CoachClient } from '../../../types/coach';

// CoachClients (T-146): paused trainees are listed and can be resumed, the
// "missed this week" signal shows on the roster row, and the "פעילות אחרונה"
// sort orders by the last WORKOUT, not by the join date.

const listClients = vi.fn();
const getClientsRoster = vi.fn();
const setClientStatus = vi.fn();
const getWeekScheduleByClient = vi.fn();

vi.mock('../../../services/coach/relationshipService', () => ({
  listClients: (status: string) => listClients(status),
  getSeatUsage: async () => ({ used: 2, limit: 5, full: false }),
  setClientStatus: (id: string, status: string) => setClientStatus(id, status),
}));
vi.mock('../../../services/coach/coachAnalytics', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../services/coach/coachAnalytics')>();
  return {
    ...actual,
    getClientsRoster: (clients: CoachClient[]) => getClientsRoster(clients),
    getScheduledTodayByClient: async () => ({}),
    getWeekScheduleByClient: (ids: string[]) => getWeekScheduleByClient(ids),
  };
});
vi.mock('../../../services/coach/messageService', () => ({
  sendBulkMessage: vi.fn(),
  getUnreadCountByClient: async () => ({}),
}));
vi.mock('../../../services/coach/checkInService', () => ({
  getRecentCheckInFlags: async () => new Set<string>(),
}));

const showToast = vi.fn();
vi.mock('../../../components/ui/GlobalToast', () => ({
  showToast: (...args: unknown[]) => showToast(...args),
}));

import CoachClients from '../CoachClients';

const link = (id: string, name: string, status: CoachClient['status'] = 'active'): CoachClient =>
  ({
    id: `link-${id}`,
    coachId: 'coach-1',
    clientId: id,
    status,
    consentAt: '2026-09-01T10:00:00Z',
    createdAt: '2026-09-01T10:00:00Z',
    tags: [],
    clientProfile: { displayName: name },
  }) as unknown as CoachClient;

const NO_PLAN = { due: 0, completed: 0, percent: null };
const onTrack: RosterStanding = {
  bucket: 'on_track',
  reason: 'אימון אחרון אתמול',
  adherence7: NO_PLAN,
  adherence30: NO_PLAN,
  programEnd: null,
};

const row = (
  client: CoachClient,
  lastActivity: string | null,
  standing: RosterStanding = onTrack
): RosterEntry => ({
  client,
  analytics: {
    lastActivity,
    daysSinceActivity: lastActivity ? 1 : null,
    sessionsLast7: lastActivity ? 1 : 0,
    sessionsPrev7: 0,
    volumeByWeek: [0, 0, 0, 0],
    level: lastActivity ? 'active' : 'new',
  },
  standing,
});

const dana = link('dana', 'דנה');
const yossi = link('yossi', 'יוסי');
const paused = link('rina', 'רינה', 'paused');

beforeEach(() => {
  vi.clearAllMocks();
  listClients.mockImplementation(async (status: string) =>
    status === 'paused' ? [paused] : [dana, yossi]
  );
  // Dana joined first but trained longer ago; Yossi trained yesterday. Dana
  // missed 2 of 3 planned workouts this week (T-152: said on the reason line).
  getClientsRoster.mockResolvedValue([
    row(dana, '2026-10-10T10:00:00Z', {
      ...onTrack,
      bucket: 'attention',
      reason: '2 אימונים מתוכננים לא בוצעו השבוע',
      adherence7: { due: 3, completed: 1, percent: 33 },
    }),
    row(yossi, '2026-10-27T10:00:00Z'),
  ]);
  getWeekScheduleByClient.mockResolvedValue({ dana: { planned: 3, done: 1, missed: 2 } });
  setClientStatus.mockResolvedValue({ error: null });
});

const renderPage = () =>
  render(
    <MemoryRouter>
      <CoachClients />
    </MemoryRouter>
  );

describe('CoachClients', () => {
  it('lists paused trainees and resumes one back to active', async () => {
    renderPage();

    const section = (await screen.findByText('מושהים')).closest('section') ?? document.body;
    expect(within(section as HTMLElement).getByText('רינה')).toBeInTheDocument();

    listClients.mockImplementation(async (status: string) =>
      status === 'paused' ? [] : [dana, yossi]
    );
    await userEvent.click(screen.getByRole('button', { name: 'חידוש רינה' }));

    await waitFor(() => expect(setClientStatus).toHaveBeenCalledWith('link-rina', 'active'));
    expect(showToast).toHaveBeenCalledWith('המתאמן חזר לפעיל', 'success');
    await waitFor(() => expect(screen.queryByText('רינה')).not.toBeInTheDocument());
  });

  it('explains a full plan when the resume hits the seat limit', async () => {
    setClientStatus.mockResolvedValue({ error: 'seat_limit_reached' });
    renderPage();

    await userEvent.click(await screen.findByRole('button', { name: 'חידוש רינה' }));

    await waitFor(() =>
      expect(showToast).toHaveBeenCalledWith('כל המקומות תפוסים. השהו מתאמן אחר כדי לחדש.', 'error')
    );
  });

  it('shows how many planned workouts a trainee missed this week', async () => {
    renderPage();

    // T-152: the count now lives on the row's reason line, not in a chip.
    // The line comes from the roster standing; the separate week query that fed
    // the old chip is no longer sent (no screen showed it).
    expect(await screen.findByText(/אימונים מתוכננים לא בוצעו/)).toBeInTheDocument();
    expect(getWeekScheduleByClient).not.toHaveBeenCalled();
  });

  it('sorts "פעילות אחרונה" by the last workout', async () => {
    renderPage();
    await screen.findByText('יוסי');

    await userEvent.click(screen.getByRole('button', { name: 'פעילות אחרונה' }));

    const profileButtons = screen.getAllByRole('button', { name: /^פתיחת הפרופיל של/ });
    expect(profileButtons.map((b) => b.getAttribute('aria-label'))).toEqual([
      'פתיחת הפרופיל של יוסי',
      'פתיחת הפרופיל של דנה',
    ]);
  });
});
