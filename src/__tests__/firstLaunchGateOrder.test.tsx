// ============================================================================
// AppRouter gate order on a first launch (T-155)
// ============================================================================
// First launch: welcome -> (בואו נתחיל = guest) -> onboarding -> app. Sign-up is
// offered after the first-workout screen, not before it. A signed-out user goes
// back to the sign-in choice; an invite link reaches /join, which asks for an
// account as before.
// ============================================================================

import { fireEvent, render, screen } from '@testing-library/react';
import { LazyMotion, domMax } from 'framer-motion';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.hoisted(() => {
  window.matchMedia ??= ((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  })) as typeof window.matchMedia;
});

type Status = 'loading' | 'authenticated' | 'guest' | 'unauthenticated';
const auth = vi.hoisted(() => ({
  status: 'unauthenticated' as Status,
  user: null as { id: string } | null,
  skipAuth: vi.fn(),
  clearGuest: vi.fn(),
}));
vi.mock('../contexts/AuthContext', () => ({
  useAuth: () => ({ ...auth, isGuest: auth.status === 'guest', session: null, notice: null }),
}));

// The wizard itself has its own tests; here it only has to finish, and show
// which coach (if any) the router told it the account already joined.
vi.mock('../pages/OnboardingFlow', () => ({
  default: ({
    onComplete,
    joinedCoach,
  }: {
    onComplete: (data: unknown) => void;
    joinedCoach?: { name: string | null; hasPlan: boolean } | null;
  }) => (
    <div>
      <p>
        {joinedCoach
          ? `JOINED:${joinedCoach.name ?? '-'}:${joinedCoach.hasPlan ? 'plan' : 'no-plan'}`
          : 'NOT-JOINED'}
      </p>
      <button type="button" onClick={() => onComplete({ name: 'דנה', persona: 'solo' })}>
        ONBOARDING-FINISH
      </button>
    </div>
  ),
}));
const peekLinkedCoach = vi.hoisted(() => vi.fn());
vi.mock('../services/coach/invitePeek', () => ({
  peekLinkedCoach: (opts: unknown) => peekLinkedCoach(opts),
}));
vi.mock('../appOnboarding', () => ({
  saveOnboardingData: () => localStorage.setItem('onboarding_completed', 'true'),
  savePartialOnboardingData: vi.fn(),
  getWeightGoalFromOnboarding: () => 'maintain',
}));
vi.mock('../services/analytics/funnel', () => ({ trackFunnel: vi.fn() }));
vi.mock('../services/supabaseAuth', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../services/supabaseAuth')>()),
  initSupabaseAuth: vi.fn(),
}));

import { AppRouter } from '../AppRouter';
import { WELCOME_SEEN_KEY, requestSignUpForm } from '../pages/login/firstLaunch';
import { getJoinedCoach, rememberJoinedCoach } from '../services/authContinuation';

const renderRouter = (path = '/') => {
  window.history.replaceState(null, '', path);
  return render(
    <LazyMotion features={domMax}>
      <AppRouter />
    </LazyMotion>
  );
};

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  auth.status = 'unauthenticated';
  auth.user = null;
  auth.skipAuth.mockClear();
  auth.clearGuest.mockClear();
  peekLinkedCoach.mockReset().mockResolvedValue(null);
});

describe('onboarding for an account that already joined a coach (T-163)', () => {
  const signIn = () => {
    auth.status = 'authenticated';
    auth.user = { id: 'user-1' };
  };

  it('an invite accepted before onboarding: onboarding knows the coach, no server ask', async () => {
    signIn();
    rememberJoinedCoach({ userId: 'user-1', coachId: 'c1', coachName: 'יעל ברק' });
    renderRouter('/my-coach');

    expect(await screen.findByText('JOINED:יעל ברק:no-plan')).toBeInTheDocument();
    expect(peekLinkedCoach).not.toHaveBeenCalled();
  });

  it('another account’s note is ignored on a shared phone', async () => {
    signIn();
    rememberJoinedCoach({ userId: 'someone-else', coachId: 'c1', coachName: 'יעל ברק' });
    renderRouter();

    expect(await screen.findByText('NOT-JOINED')).toBeInTheDocument();
    expect(peekLinkedCoach).toHaveBeenCalledTimes(1);
  });

  it('an account linked earlier: the server answer reaches onboarding, plan included', async () => {
    signIn();
    peekLinkedCoach.mockResolvedValue({ coachId: 'c1', name: 'יעל ברק', hasPlan: true });
    renderRouter();

    expect(await screen.findByText('JOINED:יעל ברק:plan')).toBeInTheDocument();
    expect(peekLinkedCoach).toHaveBeenCalledWith({ checkPlan: true });
  });

  it('waits for that answer instead of showing the who question first', async () => {
    signIn();
    let answer: (v: unknown) => void = () => {};
    peekLinkedCoach.mockReturnValue(
      new Promise((resolve) => {
        answer = resolve;
      })
    );
    renderRouter();

    await Promise.resolve();
    expect(screen.queryByRole('button', { name: 'ONBOARDING-FINISH' })).not.toBeInTheDocument();
    answer(null);
    expect(await screen.findByText('NOT-JOINED')).toBeInTheDocument();
  });

  it('a guest is never asked', async () => {
    auth.status = 'guest';
    renderRouter();

    expect(await screen.findByText('NOT-JOINED')).toBeInTheDocument();
    expect(peekLinkedCoach).not.toHaveBeenCalled();
  });

  it('finishing onboarding deletes the note', async () => {
    signIn();
    rememberJoinedCoach({ userId: 'user-1', coachId: 'c1', coachName: null });
    renderRouter();

    expect(await screen.findByText('JOINED:-:no-plan')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'ONBOARDING-FINISH' }));
    expect(getJoinedCoach('user-1')).toBeNull();
  });
});

describe('gate order', () => {
  it('first launch: the welcome, with no sign-up wall in front of it', async () => {
    renderRouter();

    expect(await screen.findByRole('button', { name: 'בואו נתחיל' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /כניסה עם חשבון/ })).not.toBeInTheDocument();
  });

  it('a guest who has not finished onboarding goes straight to onboarding', async () => {
    auth.status = 'guest';
    renderRouter();

    expect(await screen.findByRole('button', { name: 'ONBOARDING-FINISH' })).toBeInTheDocument();
  });

  it('a signed-out user returns to the sign-in choice, not to the welcome or onboarding', async () => {
    localStorage.setItem(WELCOME_SEEN_KEY, 'true');
    renderRouter();

    expect(await screen.findByRole('button', { name: /כניסה עם חשבון/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'בואו נתחיל' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'ONBOARDING-FINISH' })).not.toBeInTheDocument();
  });

  it('an invite link opens /join, which still asks for an account', async () => {
    renderRouter('/join?code=ABC123');

    expect(await screen.findByText('הוזמנתם להתחבר למאמן')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'בואו נתחיל' })).not.toBeInTheDocument();
  });

  it('a signed-in account marks the device, so a later sign-out lands on the choice', async () => {
    auth.status = 'authenticated';
    auth.user = { id: 'user-1' };
    renderRouter();

    await screen.findByRole('button', { name: 'ONBOARDING-FINISH' });
    expect(localStorage.getItem(WELCOME_SEEN_KEY)).toBe('true');
  });
});

describe('soft sign-up offer at the end of onboarding', () => {
  it('a guest who tapped it leaves guest mode after the answers are saved', async () => {
    auth.status = 'guest';
    renderRouter();
    requestSignUpForm();

    fireEvent.click(await screen.findByRole('button', { name: 'ONBOARDING-FINISH' }));

    expect(localStorage.getItem('onboarding_completed')).toBe('true');
    expect(auth.clearGuest).toHaveBeenCalledTimes(1);
  });

  it('a guest who skipped it stays a guest', async () => {
    auth.status = 'guest';
    renderRouter();

    fireEvent.click(await screen.findByRole('button', { name: 'ONBOARDING-FINISH' }));

    expect(auth.clearGuest).not.toHaveBeenCalled();
  });
});
