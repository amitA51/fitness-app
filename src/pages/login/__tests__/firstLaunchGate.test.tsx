// ============================================================================
// Login — which screen a visitor lands on (T-155)
// ============================================================================
// A brand-new install opens on the welcome ("בואו נתחיל" starts onboarding as
// a guest). Anyone coming back to SIGN IN lands on the sign-in choice instead:
// a signed-out user, a session that ended, a guest who asked to sign in from
// inside the app, an invite link. The soft offer at the end of onboarding opens
// the sign-up form directly.
// ============================================================================

import { fireEvent, render, screen } from '@testing-library/react';
import { LazyMotion, domMax } from 'framer-motion';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.hoisted(() => {
  // login/animations reads prefers-reduced-motion at import time; jsdom has no
  // matchMedia.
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

const auth = vi.hoisted(() => ({ skipAuth: vi.fn() }));
vi.mock('../../../contexts/AuthContext', () => ({ useAuth: () => auth }));

const back = vi.hoisted(() => ({ handler: undefined as (() => void) | undefined, enabled: false }));
vi.mock('../../../platform/useDismissible', () => ({
  useBackHandler: (handler: () => void, enabled = true) => {
    back.handler = handler;
    back.enabled = enabled;
  },
}));

vi.mock('../../../services/supabaseAuth', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../services/supabaseAuth')>()),
  initSupabaseAuth: vi.fn(),
}));
vi.mock('../../../services/sessionDb', () => ({ getAllWorkoutSessions: async () => [] }));

import {
  getPendingInviteRedirect,
  rememberInviteContinuation,
} from '../../../services/authContinuation';
import { markGuestClaimPending } from '../../../services/guestClaim';
import { LAST_SIGNED_IN_USER_ID_KEY } from '../../../services/userScopedLocalData';
import LoginPage from '../../Login';
import {
  SIGN_UP_INTENT_KEY,
  WELCOME_SEEN_KEY,
  requestSignUpForm,
  shouldShowWelcome,
} from '../firstLaunch';

const renderLogin = () =>
  render(
    <LazyMotion features={domMax}>
      <MemoryRouter>
        <LoginPage />
      </MemoryRouter>
    </LazyMotion>
  );

const START = { name: 'בואו נתחיל' };
const HAVE_ACCOUNT = { name: 'כבר יש לי חשבון' };
const SIGN_IN_CARD = { name: /כניסה עם חשבון/ };

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  auth.skipAuth.mockClear();
  back.handler = undefined;
  back.enabled = false;
});

describe('first launch', () => {
  it('opens on the welcome, not on sign-in / sign-up', () => {
    renderLogin();

    expect(screen.getByRole('button', START)).toBeInTheDocument();
    expect(screen.getByRole('button', HAVE_ACCOUNT)).toBeInTheDocument();
    expect(screen.queryByRole('button', SIGN_IN_CARD)).not.toBeInTheDocument();
    // The welcome is the first screen: Android back leaves the app.
    expect(back.enabled).toBe(false);
  });

  it('"בואו נתחיל" enters guest mode (onboarding follows) and remembers the welcome', () => {
    renderLogin();

    fireEvent.click(screen.getByRole('button', START));

    expect(auth.skipAuth).toHaveBeenCalledTimes(1);
    expect(localStorage.getItem(WELCOME_SEEN_KEY)).toBe('true');
  });

  it('"כבר יש לי חשבון" reaches every sign-in method in one tap; back returns to the welcome', async () => {
    renderLogin();

    fireEvent.click(screen.getByRole('button', HAVE_ACCOUNT));

    expect(await screen.findByRole('button', SIGN_IN_CARD)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'המשיכו עם Google' })).toBeInTheDocument();
    expect(auth.skipAuth).not.toHaveBeenCalled();
    expect(localStorage.getItem(WELCOME_SEEN_KEY)).toBe('true');

    expect(back.enabled).toBe(true);
    back.handler?.();
    expect(await screen.findByRole('button', START)).toBeInTheDocument();
  });
});

describe('returning visitors land on the sign-in choice', () => {
  it('a user who signed out (device has seen the welcome / had an account)', () => {
    localStorage.setItem(WELCOME_SEEN_KEY, 'true');
    renderLogin();

    expect(screen.getByRole('button', SIGN_IN_CARD)).toBeInTheDocument();
    expect(screen.queryByRole('button', START)).not.toBeInTheDocument();
    expect(back.enabled).toBe(false);
  });

  it('a session that ended (owner marker kept)', () => {
    localStorage.setItem(LAST_SIGNED_IN_USER_ID_KEY, 'user-a');
    expect(shouldShowWelcome()).toBe(false);
  });

  it('a guest who tapped sign-in from inside the app', () => {
    markGuestClaimPending();
    expect(shouldShowWelcome()).toBe(false);
  });

  it('an invite link on its way to sign-up', () => {
    rememberInviteContinuation('ABC123');
    expect(getPendingInviteRedirect()).not.toBeNull();
    renderLogin();

    expect(screen.getByRole('button', SIGN_IN_CARD)).toBeInTheDocument();
    expect(screen.queryByRole('button', START)).not.toBeInTheDocument();
  });
});

describe('the soft offer at the end of onboarding', () => {
  it('opens the sign-up form once, then the choice on a later visit', () => {
    requestSignUpForm();
    localStorage.setItem(WELCOME_SEEN_KEY, 'true');
    const first = renderLogin();

    expect(screen.getByLabelText('שם מלא')).toBeInTheDocument();
    expect(sessionStorage.getItem(SIGN_UP_INTENT_KEY)).toBeNull();

    first.unmount();
    renderLogin();
    expect(screen.getByRole('button', SIGN_IN_CARD)).toBeInTheDocument();
  });
});

describe('login footer accessibility layout', () => {
  it('keeps the mandatory accessibility statement link and hides desktop Alt+A trigger on mobile', () => {
    renderLogin();

    expect(screen.getByRole('link', { name: 'הצהרת נגישות' })).toHaveAttribute(
      'href',
      '/accessibility'
    );
    const footerA11yBtn = screen.getByRole('button', { name: /נגישות/ });
    expect(footerA11yBtn).toHaveClass('hidden', 'lg:inline-flex');
    expect(footerA11yBtn.querySelector('span.hidden.lg\\:inline')).toHaveTextContent('Alt+A');
  });
});
