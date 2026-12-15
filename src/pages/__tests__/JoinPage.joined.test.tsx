import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

// JoinPage for a SIGNED-IN trainee (T-163). A brand-new account accepts its
// invite before onboarding, and clearing the continuation hands the screen to
// onboarding, unmounting the toast host. So the join is left as a note for
// onboarding (with the coach's name), and the toast is kept for an account that
// already finished onboarding and stays in the app shell.

vi.mock('../../contexts/AuthContext', () => ({
  useAuth: () => ({ status: 'authenticated', user: { id: 'new-user' } }),
}));
vi.mock('../../contexts/CoachContext', () => ({
  useCoach: () => ({ isCoach: false, loading: false }),
}));

const acceptInvite = vi.fn();
vi.mock('../../services/coach/inviteService', () => ({
  acceptInvite: (code: string) => acceptInvite(code),
}));
const peekLinkedCoach = vi.fn();
vi.mock('../../services/coach/invitePeek', () => ({
  peekLinkedCoach: (opts: unknown) => peekLinkedCoach(opts),
}));
vi.mock('../../services/analytics/funnel', () => ({ trackFunnel: vi.fn() }));
const showToast = vi.fn();
vi.mock('../../components/ui/GlobalToast', () => ({
  showToast: (...args: unknown[]) => showToast(...args),
}));

import {
  getJoinedCoach,
  getPendingInviteRedirect,
  rememberInviteContinuation,
} from '../../services/authContinuation';
import JoinPage from '../JoinPage';

const renderAt = (url: string) =>
  render(
    <MemoryRouter initialEntries={[url]}>
      <Routes>
        <Route path="/join" element={<JoinPage />} />
        <Route path="/my-coach" element={<p>המאמן שלי</p>} />
      </Routes>
    </MemoryRouter>
  );

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  acceptInvite.mockResolvedValue({ ok: true, coachId: 'coach-1' });
  peekLinkedCoach.mockResolvedValue({ coachId: 'coach-1', name: 'יעל ברק', hasPlan: false });
});

describe('JoinPage accepting for a signed-in trainee', () => {
  it('first run: leaves onboarding the coach it joined, then clears the invite', async () => {
    rememberInviteContinuation('AB12CD');
    renderAt('/join?code=AB12CD');

    expect(await screen.findByText('המאמן שלי')).toBeInTheDocument();
    expect(acceptInvite).toHaveBeenCalledWith('AB12CD');
    expect(peekLinkedCoach).toHaveBeenCalledWith({ coachId: 'coach-1' });
    expect(getJoinedCoach('new-user')).toEqual({
      userId: 'new-user',
      coachId: 'coach-1',
      coachName: 'יעל ברק',
    });
    expect(getPendingInviteRedirect()).toBeNull();
    // The toast would have no host once onboarding takes over.
    expect(showToast).not.toHaveBeenCalled();
  });

  it('first run with no name in time: the join is still remembered, nameless', async () => {
    peekLinkedCoach.mockResolvedValue(null);
    renderAt('/join?code=AB12CD');

    await screen.findByText('המאמן שלי');
    expect(getJoinedCoach('new-user')).toEqual({
      userId: 'new-user',
      coachId: 'coach-1',
      coachName: null,
    });
  });

  it('after onboarding: no note, the toast confirms the join in the app shell', async () => {
    localStorage.setItem('onboarding_completed', 'true');
    renderAt('/join?code=AB12CD');

    await screen.findByText('המאמן שלי');
    expect(peekLinkedCoach).not.toHaveBeenCalled();
    expect(getJoinedCoach('new-user')).toBeNull();
    expect(showToast).toHaveBeenCalledWith('התחברתם למאמן', 'success');
  });

  it('a failed accept leaves no note and shows the error', async () => {
    acceptInvite.mockResolvedValue({ ok: false, error: 'invalid' });
    renderAt('/join?code=AB12CD');

    await waitFor(() => expect(screen.getByRole('button', { name: 'נסו שוב' })).toBeVisible());
    expect(getJoinedCoach('new-user')).toBeNull();
    expect(peekLinkedCoach).not.toHaveBeenCalled();
  });
});
