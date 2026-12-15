import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

// JoinPage for a GUEST (T-146). A guest has no cloud account, so accepting can
// only fail. Before, the invite link auto-ran the accept and showed
// "אירעה תקלה בשרת". Now the guest gets the sign-up screen, the invite is
// remembered only when they choose to sign up (a stored continuation would
// otherwise bounce every screen back to /join), and "לא עכשיו" leaves.

const auth = { status: 'guest' as 'guest' | 'unauthenticated', clearGuest: vi.fn() };
vi.mock('../../contexts/AuthContext', () => ({ useAuth: () => auth }));
vi.mock('../../contexts/CoachContext', () => ({
  useCoach: () => ({ isCoach: false, loading: false }),
}));

const acceptInvite = vi.fn();
vi.mock('../../services/coach/inviteService', () => ({
  acceptInvite: (code: string) => acceptInvite(code),
}));
vi.mock('../../services/analytics/funnel', () => ({ trackFunnel: vi.fn() }));

const rememberInviteContinuation = vi.fn((code: string) => `/join?code=${code}`);
vi.mock('../../services/authContinuation', () => ({
  clearInviteContinuation: vi.fn(),
  getPendingInviteCode: () => null,
  rememberInviteContinuation: (code: string) => rememberInviteContinuation(code),
}));

import JoinPage from '../JoinPage';

const renderAt = (url: string) =>
  render(
    <MemoryRouter initialEntries={[url]}>
      <Routes>
        <Route path="/join" element={<JoinPage />} />
        <Route path="/login" element={<p>מסך התחברות</p>} />
        <Route path="/" element={<p>מסך הבית</p>} />
      </Routes>
    </MemoryRouter>
  );

beforeEach(() => {
  vi.clearAllMocks();
  auth.status = 'guest';
});

describe('JoinPage for a guest', () => {
  it('asks to sign up instead of trying (and failing) to accept', () => {
    renderAt('/join?code=ABCD2345');

    expect(screen.getByText('הוזמנתם להתחבר למאמן')).toBeInTheDocument();
    expect(acceptInvite).not.toHaveBeenCalled();
    expect(rememberInviteContinuation).not.toHaveBeenCalled();
  });

  it('remembers the invite and leaves guest mode on sign up', async () => {
    renderAt('/join?code=ABCD2345');

    await userEvent.click(screen.getByRole('button', { name: 'הרשמה / התחברות' }));

    expect(rememberInviteContinuation).toHaveBeenCalledWith('ABCD2345');
    expect(auth.clearGuest).toHaveBeenCalledTimes(1);
    expect(screen.getByText('מסך התחברות')).toBeInTheDocument();
  });

  it('lets the guest leave with "לא עכשיו"', async () => {
    renderAt('/join?code=ABCD2345');

    await userEvent.click(screen.getByRole('button', { name: 'לא עכשיו' }));

    expect(screen.getByText('מסך הבית')).toBeInTheDocument();
    expect(auth.clearGuest).not.toHaveBeenCalled();
  });

  it('still remembers the invite at once for a signed-out visitor, with no "not now"', () => {
    auth.status = 'unauthenticated';
    renderAt('/join?code=ABCD2345');

    expect(rememberInviteContinuation).toHaveBeenCalledWith('ABCD2345');
    expect(screen.queryByRole('button', { name: 'לא עכשיו' })).not.toBeInTheDocument();
  });
});
