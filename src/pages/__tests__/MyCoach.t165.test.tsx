// ============================================================================
// MyCoach (T-165): a failed read is an error with retry, not "no coach"; the
// coach row's message button carries the unread count.
// ============================================================================

import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Assignment, CoachClient } from '../../types/coach';

const svc = vi.hoisted(() => ({
  listMyCoaches: vi.fn(),
  listMyAssignments: vi.fn(),
  getUnreadCount: vi.fn(),
}));

vi.mock('../../services/coach/relationshipService', () => ({
  disconnectCoach: vi.fn(async () => ({ error: null })),
  listMyCoaches: svc.listMyCoaches,
}));
vi.mock('../../services/coach/messageService', () => ({
  getUnreadCount: svc.getUnreadCount,
}));
vi.mock('../../services/coach/checkInService', () => ({
  listCheckIns: vi.fn(async () => []),
  submitCheckIn: vi.fn(async () => ({ error: null, id: 'c1' })),
  updateCheckInPhotos: vi.fn(async () => ({ error: null })),
  uploadCheckInPhotos: vi.fn(async () => ({ refs: [], errors: [] })),
}));
vi.mock('../../services/coach/assignmentService', () => ({
  listMyAssignments: svc.listMyAssignments,
  resolveProgramDays: () => [],
}));
vi.mock('../../services/coach/realtime', () => ({
  subscribeToAssignments: () => () => undefined,
}));

vi.mock('../../services/coach/groupMessageService', () => ({
  listGroupThreads: vi.fn(async () => []),
}));

vi.mock('../../contexts/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'me' } }),
}));

vi.mock('../../components/push/PushRationaleCard', () => ({ PushRationaleCard: () => null }));

vi.mock('../coach/useAcceptInvite', () => ({
  useAcceptInvite: () => ({ busy: false, accept: vi.fn(async () => ({ ok: true })) }),
  inviteErrorMessage: () => '',
}));

import MyCoach from '../MyCoach';

const coach = (overrides: Partial<CoachClient> = {}): CoachClient => ({
  id: 'link-1',
  coachId: 'coach-1',
  clientId: 'me',
  status: 'active',
  consentAt: '2026-10-01T08:00:00Z',
  scopes: { read: true, write: true },
  tags: [],
  createdAt: '2026-10-01T08:00:00Z',
  coachProfile: { id: 'coach-1', displayName: 'דנה', avatarUrl: null, role: 'coach' },
  ...overrides,
});

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/my-coach']}>
      <MyCoach />
    </MemoryRouter>
  );
}

/** The "המאמנים שלי" section (headed by its title). */
const coachesSection = () => {
  const heading = screen.getByText('המאמנים שלי');
  const section = heading.closest('section') ?? heading.parentElement?.parentElement;
  if (!section) throw new Error('coaches section not found');
  return section as HTMLElement;
};

beforeEach(() => {
  vi.clearAllMocks();
  svc.listMyCoaches.mockResolvedValue([]);
  svc.listMyAssignments.mockResolvedValue([]);
  svc.getUnreadCount.mockResolvedValue(0);
});

describe('MyCoach: a failed coach read is not "no coach"', () => {
  it('asks the services to report a failure instead of swallowing it', async () => {
    renderPage();

    await waitFor(() => expect(svc.listMyCoaches).toHaveBeenCalled());
    expect(svc.listMyCoaches).toHaveBeenCalledWith('active', { throwOnError: true });
    expect(svc.listMyAssignments).toHaveBeenCalledWith({ throwOnError: true });
  });

  it('shows SectionError with retry, and neither the empty state nor the connect form', async () => {
    svc.listMyCoaches.mockRejectedValueOnce(new Error('fetch failed'));

    renderPage();

    const alert = await within(coachesSection()).findByRole('alert');
    expect(alert).toHaveTextContent('לא ניתן לטעון את הנתונים');
    expect(screen.queryByText('עדיין אין לכם מאמן')).toBeNull();
    expect(screen.queryByLabelText('קוד הזמנה')).toBeNull();

    // Retry re-reads; this time the read succeeds and finds no coach.
    fireEvent.click(within(alert).getByRole('button', { name: 'נסו שוב' }));

    expect(await screen.findByText('עדיין אין לכם מאמן')).toBeInTheDocument();
    expect(svc.listMyCoaches).toHaveBeenCalledTimes(2);
    expect(screen.getByLabelText('קוד הזמנה')).toBeInTheDocument();
  });

  it('a successful empty read shows "no coach" and the connect form', async () => {
    renderPage();

    expect(await screen.findByText('עדיין אין לכם מאמן')).toBeInTheDocument();
    expect(screen.getByLabelText('קוד הזמנה')).toBeInTheDocument();
    expect(screen.getByText('חיבור למאמן')).toBeInTheDocument();
  });

  it('a failed assignments read shows its own SectionError, not an empty inbox', async () => {
    svc.listMyCoaches.mockResolvedValue([coach()]);
    svc.listMyAssignments.mockRejectedValueOnce(new Error('fetch failed'));

    renderPage();

    await screen.findByText('דנה');
    await waitFor(() => expect(screen.getAllByRole('alert').length).toBeGreaterThan(0));
    expect(screen.queryByText('המאמן עדיין לא שלח דבר')).toBeNull();
  });
});

describe('MyCoach: unread coach messages on the coach row', () => {
  it('shows the count on the message button and names it for screen readers', async () => {
    svc.listMyCoaches.mockResolvedValue([coach()]);
    svc.getUnreadCount.mockResolvedValue(3);

    renderPage();

    // The page loads several lazy chunks first; under the coverage run on CI
    // that takes longer than findBy's default 1 s.
    const button = await screen.findByRole(
      'button',
      { name: 'שליחת הודעה למאמן, 3 הודעות שלא נקראו' },
      { timeout: 5000 }
    );
    expect(within(button).getByTestId('coach-unread-badge')).toHaveTextContent('3');
    // Same source as the bottom-nav badge, asked for this one thread.
    expect(svc.getUnreadCount).toHaveBeenCalledWith([{ coachId: 'coach-1', clientId: 'me' }]);
  });

  it('uses the singular for one unread message', async () => {
    svc.listMyCoaches.mockResolvedValue([coach()]);
    svc.getUnreadCount.mockResolvedValue(1);

    renderPage();

    expect(
      await screen.findByRole(
        'button',
        { name: 'שליחת הודעה למאמן, הודעה אחת שלא נקראה' },
        { timeout: 5000 }
      )
    ).toBeInTheDocument();
  });

  it('shows no badge when nothing is unread, or when the count fails', async () => {
    svc.listMyCoaches.mockResolvedValue([coach()]);
    svc.getUnreadCount.mockRejectedValue(new Error('fetch failed'));

    renderPage();

    const button = await screen.findByRole('button', { name: 'שליחת הודעה למאמן' });
    await waitFor(() => expect(svc.getUnreadCount).toHaveBeenCalled());
    expect(within(button).queryByTestId('coach-unread-badge')).toBeNull();
  });

  it('caps the visible number at 9+ (the count stays exact in the label)', async () => {
    svc.listMyCoaches.mockResolvedValue([coach()]);
    svc.getUnreadCount.mockResolvedValue(12);

    renderPage();

    const button = await screen.findByRole('button', {
      name: 'שליחת הודעה למאמן, 12 הודעות שלא נקראו',
    });
    expect(within(button).getByTestId('coach-unread-badge')).toHaveTextContent('9+');
  });
});

const note = (coachId: string): Assignment => ({
  id: `note-${coachId}`,
  coachId,
  clientId: 'me',
  groupId: null,
  kind: 'note',
  title: 'לפני האימון',
  payload: { text: 'חממו את הברכיים.' },
  templateId: null,
  schedule: null,
  status: 'active',
  createdAt: '2026-10-27T08:00:00Z',
  updatedAt: '2026-10-27T08:00:00Z',
});

describe('MyCoach page trim for a coached trainee', () => {
  it('with one coach, cards do not repeat "מאת <coach>"', async () => {
    svc.listMyCoaches.mockResolvedValue([coach()]);
    svc.listMyAssignments.mockResolvedValue([note('coach-1')]);

    renderPage();

    expect(await screen.findByText('לפני האימון')).toBeInTheDocument();
    expect(screen.queryByText(/^מאת/)).toBeNull();
  });

  it('with several coaches, each card names its sender', async () => {
    svc.listMyCoaches.mockResolvedValue([
      coach(),
      coach({
        id: 'link-2',
        coachId: 'coach-2',
        coachProfile: { id: 'coach-2', displayName: 'אורי', avatarUrl: null, role: 'coach' },
      }),
    ]);
    svc.listMyAssignments.mockResolvedValue([note('coach-2')]);

    renderPage();

    await screen.findByText('לפני האימון');
    await waitFor(() => expect(screen.getByText(/^מאת/)).toHaveTextContent('מאת אורי'));
  });

  it('puts what the coach sent before the weekly check-in form', async () => {
    svc.listMyCoaches.mockResolvedValue([coach()]);
    svc.listMyAssignments.mockResolvedValue([note('coach-1')]);

    renderPage();

    const sent = await screen.findByText('מה המאמן שלח');
    const weight = await screen.findByLabelText('משקל');
    expect(sent.compareDocumentPosition(weight) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});
