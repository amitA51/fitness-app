// T-170: what a coach approved minutes ago sees. Every empty screen says what to
// do next in one line and has ONE button that does it; nothing shows a count of
// nobody ("0/5"); the newest pending invite says how to send it on WhatsApp.
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { CoachInvite } from '../../../types/coach';

const svc = vi.hoisted(() => ({
  listInvites: vi.fn(),
  createInvite: vi.fn(),
  listProgramTemplates: vi.fn(),
  openExternalLink: vi.fn(),
}));

vi.mock('../../../services/coach/relationshipService', () => ({
  listClients: vi.fn(async () => []),
  getSeatUsage: vi.fn(async () => ({ used: 0, limit: 5, full: false })),
  setClientStatus: vi.fn(async () => ({ error: null })),
}));
vi.mock('../../../services/coach/coachAnalytics', async (orig) => ({
  ...(await orig<typeof import('../../../services/coach/coachAnalytics')>()),
  getClientsRoster: vi.fn(async () => []),
  getScheduledTodayByClient: vi.fn(async () => ({})),
}));
vi.mock('../../../services/coach/messageService', () => ({
  getUnreadCountByClient: vi.fn(async () => ({})),
  sendBulkMessage: vi.fn(),
}));
vi.mock('../../../services/coach/checkInService', () => ({
  getRecentCheckInFlags: vi.fn(async () => new Set()),
}));
vi.mock('../../../services/coach/inviteService', async (orig) => ({
  ...(await orig<typeof import('../../../services/coach/inviteService')>()),
  listInvites: () => svc.listInvites(),
  createInvite: (label?: string) => svc.createInvite(label),
  revokeInvite: vi.fn(async () => ({ error: null })),
}));
vi.mock('../../../services/coach/programTemplateService', () => ({
  listProgramTemplates: () => svc.listProgramTemplates(),
  deleteProgramTemplate: vi.fn(async () => ({ error: null })),
}));
vi.mock('../ProgramBuilder', () => ({
  default: ({ isOpen }: { isOpen: boolean }) => (isOpen ? <div>builder open</div> : null),
}));
vi.mock('../../../utils/externalLink', () => ({
  openExternalLink: (url: string) => svc.openExternalLink(url),
}));
vi.mock('../../../contexts/CoachContext', () => ({
  useCoach: () => ({ coachProfile: null, loading: false }),
}));
vi.mock('../../../hooks/useUnreadMessages', () => ({ useUnreadMessages: () => 0 }));
vi.mock('../../../components/ui/GlobalToast', () => ({ showToast: vi.fn() }));

import { inviteMessage } from '../../../services/coach/inviteService';
import CoachClients from '../CoachClients';
import CoachHome from '../CoachHome';
import CoachInvites from '../CoachInvites';
import CoachPrograms from '../CoachPrograms';

function Where() {
  return <output data-testid="path">{useLocation().pathname}</output>;
}

const renderAt = (path: string, page: React.ReactNode) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path={path} element={page} />
        <Route path="*" element={<Where />} />
      </Routes>
    </MemoryRouter>
  );

const invite = (over: Partial<CoachInvite>): CoachInvite => ({
  id: 'inv-1',
  coachId: 'coach-1',
  email: null,
  code: 'K7M2QXAB',
  status: 'pending',
  clientId: null,
  expiresAt: '2026-11-12T10:00:00Z',
  createdAt: '2026-10-29T10:00:00Z',
  ...over,
});

beforeEach(() => {
  vi.clearAllMocks();
  svc.listInvites.mockResolvedValue([]);
  svc.listProgramTemplates.mockResolvedValue([]);
});

describe('coach home with no trainees', () => {
  it('shows one line and one invite button, no shortcuts and no seat count', async () => {
    renderAt('/coach', <CoachHome />);
    expect(await screen.findByText('בואו נתחיל')).toBeInTheDocument();
    expect(
      screen.getByText('הזמינו את המתאמן הראשון. ההצטרפות לוקחת פחות מדקה.')
    ).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'הזמנת מתאמן' })).toHaveLength(1);
    expect(screen.queryByRole('button', { name: 'קבוצות' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^הודעות/ })).not.toBeInTheDocument();
    expect(screen.queryByText('מושבים')).not.toBeInTheDocument();
    expect(screen.queryByText(/תזונה/)).not.toBeInTheDocument();
  });

  it('leads to the invites and to the program library', async () => {
    const user = userEvent.setup();
    renderAt('/coach', <CoachHome />);
    await user.click(await screen.findByRole('button', { name: 'בניית תוכנית' }));
    expect(screen.getByTestId('path')).toHaveTextContent('/coach/programs');
  });
});

describe('roster with no trainees', () => {
  it('has no search or sort over an empty list, and one invite button', async () => {
    renderAt('/coach/clients', <CoachClients />);
    expect(await screen.findByText('עדיין אין מתאמנים מחוברים')).toBeInTheDocument();
    expect(
      screen.getByText('שלחו הזמנה בוואטסאפ. מתאמנים שיצטרפו יופיעו כאן.')
    ).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'הזמנת מתאמן' })).toHaveLength(1);
    expect(screen.queryByRole('textbox', { name: 'חיפוש מתאמן לפי שם' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'פעילות אחרונה' })).not.toBeInTheDocument();
    expect(screen.queryByText('מושבים')).not.toBeInTheDocument();
  });
});

describe('program library with no programs', () => {
  it('has one way to build the first program', async () => {
    const user = userEvent.setup();
    renderAt('/coach/programs', <CoachPrograms />);
    expect(await screen.findByText('עדיין אין תוכניות בספרייה')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'תוכנית חדשה' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'בניית תוכנית' }));
    expect(screen.getByText('builder open')).toBeInTheDocument();
  });

  it('brings the header button back once the library has a program', async () => {
    svc.listProgramTemplates.mockResolvedValue([
      { id: 't1', coachId: 'coach-1', name: 'תוכנית ראשונה', description: null, days: [] },
    ]);
    renderAt('/coach/programs', <CoachPrograms />);
    expect(await screen.findByText('תוכנית ראשונה')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'תוכנית חדשה' })).toBeInTheDocument();
  });
});

describe('invites', () => {
  it('before the first invite: one line over the form, no empty list', async () => {
    renderAt('/coach/invites', <CoachInvites />);
    expect(
      await screen.findByText('צרו קוד ושלחו אותו למתאמן בוואטסאפ. ההצטרפות לוקחת פחות מדקה.')
    ).toBeInTheDocument();
    expect(screen.queryByText('אין הזמנות עדיין')).not.toBeInTheDocument();
    expect(screen.queryByText('הזמנות שנוצרו')).not.toBeInTheDocument();
    expect(screen.queryByText('מושבים')).not.toBeInTheDocument();
  });

  it('the newest pending invite is sent on WhatsApp with the code and the link', async () => {
    const user = userEvent.setup();
    svc.listInvites.mockResolvedValue([
      invite({
        id: 'new',
        code: 'NEWC0DE2',
        email: 'דנה מהבוקר',
        createdAt: '2026-10-29T10:00:00Z',
      }),
      invite({ id: 'old', code: 'OLDC0DE2', createdAt: '2026-10-20T10:00:00Z' }),
      invite({ id: 'used', code: 'USEDC0DE', status: 'accepted', clientId: 'x' }),
    ]);
    renderAt('/coach/invites', <CoachInvites />);
    const send = await screen.findByRole('button', { name: 'שליחה בוואטסאפ' });
    const card = send.closest('section') as HTMLElement;
    expect(within(card).getByRole('button', { name: 'העתקת הקוד NEWC0DE2' })).toBeInTheDocument();
    expect(within(card).getByText('דנה מהבוקר')).toBeInTheDocument();
    // Only one WhatsApp button: the other invites stay quiet list rows.
    expect(screen.getAllByRole('button', { name: 'שליחה בוואטסאפ' })).toHaveLength(1);
    expect(screen.getByText('הזמנות קודמות')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'העתקת הקוד OLDC0DE2' })).toBeInTheDocument();

    await user.click(send);
    expect(svc.openExternalLink).toHaveBeenCalledTimes(1);
    const url = new URL(String(svc.openExternalLink.mock.calls[0]?.[0]));
    expect(url.origin).toBe('https://wa.me');
    expect(url.searchParams.get('text')).toBe(inviteMessage('NEWC0DE2'));
  });

  it('once an invite waits, sending it is the primary step and "create" is secondary', async () => {
    svc.listInvites.mockResolvedValue([invite({})]);
    renderAt('/coach/invites', <CoachInvites />);
    const send = await screen.findByRole('button', { name: 'שליחה בוואטסאפ' });
    const create = screen.getByRole('button', { name: 'יצירת קוד הזמנה' });
    expect(send.className).toContain('bg-[var(--btn-primary-bg)]');
    expect(create.className).not.toContain('bg-[var(--btn-primary-bg)]');
  });

  it('with no invite waiting, "create" is the primary step', async () => {
    renderAt('/coach/invites', <CoachInvites />);
    await screen.findByText('צרו קוד ושלחו אותו למתאמן בוואטסאפ. ההצטרפות לוקחת פחות מדקה.');
    expect(screen.getByRole('button', { name: 'יצירת קוד הזמנה' }).className).toContain(
      'bg-[var(--btn-primary-bg)]'
    );
  });
});
