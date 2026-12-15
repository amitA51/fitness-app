import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { RosterBucket, RosterEntry } from '../../../services/coach/coachAnalytics';
import type { CoachClient } from '../../../types/coach';

// CoachClients (T-152): three bucket chips on top of the roster filter the
// list; the default order is at risk, then needs attention, then on track;
// each row carries ONE number (30-day adherence) and ONE reason line.

const getClientsRoster = vi.fn();
const unread = vi.fn();

vi.mock('../../../services/coach/relationshipService', () => ({
  listClients: async () => [],
  getSeatUsage: async () => ({ used: 4, limit: 10, full: false }),
  setClientStatus: vi.fn(),
}));
vi.mock('../../../services/coach/coachAnalytics', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../services/coach/coachAnalytics')>();
  return {
    ...actual,
    getClientsRoster: (clients: CoachClient[]) => getClientsRoster(clients),
    getScheduledTodayByClient: async () => ({}),
    getWeekScheduleByClient: async () => ({}),
  };
});
vi.mock('../../../services/coach/messageService', () => ({
  sendBulkMessage: vi.fn(),
  getUnreadCountByClient: () => unread(),
}));
vi.mock('../../../services/coach/checkInService', () => ({
  getRecentCheckInFlags: async () => new Set<string>(),
}));

vi.mock('../../../components/ui/GlobalToast', () => ({ showToast: vi.fn() }));

import CoachClients from '../CoachClients';

const entry = (
  id: string,
  name: string,
  bucket: RosterBucket,
  reason: string,
  percent: number | null,
  tags: string[] = []
): RosterEntry => ({
  client: {
    id: `link-${id}`,
    coachId: 'coach-1',
    clientId: id,
    status: 'active',
    consentAt: '2026-09-01T10:00:00Z',
    createdAt: '2026-09-01T10:00:00Z',
    tags,
    clientProfile: { displayName: name },
  } as unknown as CoachClient,
  analytics: {
    lastActivity: '2026-10-27T10:00:00Z',
    daysSinceActivity: 1,
    sessionsLast7: 1,
    sessionsPrev7: 0,
    volumeByWeek: [0, 0, 0, 0],
    level: 'active',
  },
  standing: {
    bucket,
    reason,
    adherence7: { due: 0, completed: 0, percent: null },
    adherence30:
      percent === null
        ? { due: 0, completed: 0, percent: null }
        : { due: 10, completed: 0, percent },
    programEnd: null,
  },
});

// Deliberately NOT in bucket order, and the on-track Gil has unread messages:
// the bucket still wins.
const ROSTER = [
  entry('gil', 'גיל', 'on_track', '9 מתוך 10 אימונים בחודש', 90, ['בוקר']),
  entry('dor', 'דור', 'on_track', 'אימון אחרון אתמול', null),
  entry('bina', 'בינה', 'attention', '7 מתוך 10 אימונים בחודש', 70, ['בוקר']),
  entry('avi', 'אבי', 'at_risk', 'ללא אימון 15 ימים', 38),
];

const profileOrder = () =>
  screen
    .getAllByRole('button', { name: /^פתיחת הפרופיל של/ })
    .map((b) => b.getAttribute('aria-label')?.replace('פתיחת הפרופיל של ', ''));

const renderPage = () =>
  render(
    <MemoryRouter>
      <CoachClients />
    </MemoryRouter>
  );

beforeEach(() => {
  vi.clearAllMocks();
  getClientsRoster.mockResolvedValue(ROSTER);
  unread.mockResolvedValue({ gil: 3 });
});

describe('CoachClients roster buckets', () => {
  it('counts the whole roster in the three chips', async () => {
    renderPage();

    const group = await screen.findByRole('group', { name: 'סינון לפי מצב' });
    const chips = within(group).getAllByRole('button');
    expect(chips.map((c) => c.getAttribute('aria-label'))).toEqual([
      'בסדר, 2',
      'צריך תשומת לב, 1',
      'בסיכון, 1',
    ]);
    for (const chip of chips) expect(chip).toHaveAttribute('aria-pressed', 'false');
  });

  it('orders at risk first, then needs attention, then on track (unread inside a bucket)', async () => {
    renderPage();
    await screen.findByText('אבי');

    await waitFor(() => expect(profileOrder()).toEqual(['אבי', 'בינה', 'גיל', 'דור']));
  });

  it('shows one number and one reason per row', async () => {
    renderPage();

    const reason = await screen.findByText('ללא אימון 15 ימים');
    expect(screen.getByText('38%')).toBeInTheDocument();
    expect(screen.getByText('7 מתוך 10 אימונים בחודש')).toBeInTheDocument();
    // No schedule: a dash, never 0%.
    expect(screen.queryByText('0%')).not.toBeInTheDocument();
    expect(screen.getByText('—')).toBeInTheDocument();
    // The bucket is spoken before the reason (the dot is visual only).
    expect(reason.textContent).toContain('בסיכון, 38% מהאימונים בחודש:');
    // The old activity meta and status chip are gone from bucketed rows.
    expect(screen.queryByText(/פעילות אחרונה .* השבוע/)).not.toBeInTheDocument();
  });

  it('filters to a bucket and back with the same chip', async () => {
    renderPage();
    const atRisk = await screen.findByRole('button', { name: 'בסיכון, 1' });

    await userEvent.click(atRisk);
    expect(atRisk).toHaveAttribute('aria-pressed', 'true');
    expect(profileOrder()).toEqual(['אבי']);
    expect(screen.getByText('1/4')).toBeInTheDocument();

    await userEvent.click(atRisk);
    expect(atRisk).toHaveAttribute('aria-pressed', 'false');
    expect(profileOrder()).toHaveLength(4);
  });

  it('combines with the tag filter, and "ניקוי הסינון" clears both', async () => {
    renderPage();
    await userEvent.click(await screen.findByRole('button', { name: 'בסדר, 2' }));
    await userEvent.click(screen.getByRole('button', { name: 'בוקר' }));

    expect(profileOrder()).toEqual(['גיל']);

    await userEvent.click(screen.getByRole('button', { name: 'ניקוי הסינון' }));
    expect(profileOrder()).toHaveLength(4);
    expect(screen.getByRole('button', { name: 'בסדר, 2' })).toHaveAttribute(
      'aria-pressed',
      'false'
    );
  });

  it('disables a chip with nobody in it', async () => {
    getClientsRoster.mockResolvedValue(ROSTER.filter((r) => r.standing.bucket !== 'at_risk'));
    renderPage();

    expect(await screen.findByRole('button', { name: 'בסיכון, 0' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'בסדר, 2' })).toBeEnabled();
  });

  // T-158: "38%" alone did not say what it counts. ONE quiet caption over the
  // column, not a badge per row; hidden in select mode, where the % is gone.
  it('captions the percent column once with "בחודש"', async () => {
    renderPage();
    await screen.findByText('ללא אימון 15 ימים');

    expect(screen.getAllByText('בחודש')).toHaveLength(1);

    await userEvent.click(screen.getByRole('button', { name: 'בחירה מרובה לשליחת תזכורת' }));
    expect(screen.queryByText('בחודש')).not.toBeInTheDocument();
  });
});
