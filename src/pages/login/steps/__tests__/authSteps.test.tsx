// ============================================================================
// Login steps — what the user sees when sign-up / sign-in meet a real server.
// ============================================================================
// The live project confirms addresses automatically: signUp returns a session
// and sends NO email. The step used to show "check your email" with a resend
// button anyway — a dead end. And every server failure that was not a wrong
// password read "unexpected error", even when the server simply did not answer.
// ============================================================================

import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { signUp, signIn, resendSignUpConfirmation } = vi.hoisted(() => {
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
  return { signUp: vi.fn(), signIn: vi.fn(), resendSignUpConfirmation: vi.fn() };
});

vi.mock('../../../../services/supabaseAuth', async (importOriginal) => {
  // The password rule is pure and shared with the reset page; keep it real.
  const actual = await importOriginal<typeof import('../../../../services/supabaseAuth')>();
  return {
    signUp,
    signIn,
    resendSignUpConfirmation,
    passwordRuleError: actual.passwordRuleError,
  };
});
vi.mock('../../../../utils/logger', () => ({
  logger: { auth: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() } },
}));

import { SignInStep } from '../SignInStep';
import { SignUpStep } from '../SignUpStep';

const fillSignUp = async (password = 'Strong1234') => {
  const user = userEvent.setup();
  await user.type(screen.getByLabelText('שם מלא'), 'דנה כהן');
  await user.type(screen.getByLabelText('דוא"ל'), 'dana@example.com');
  await user.type(screen.getByLabelText('סיסמה'), password);
  await user.type(screen.getByLabelText('אישור סיסמה'), password);
  await user.click(screen.getByRole('button', { name: 'יצירת חשבון' }));
};

beforeEach(() => {
  vi.clearAllMocks();
});

describe('SignUpStep', () => {
  it('goes straight into the app when sign-up already signed the user in', async () => {
    signUp.mockResolvedValue({
      user: { id: 'u1' },
      session: { access_token: 't', user: { id: 'u1' } },
      error: null,
      errorKind: null,
    });
    const onSuccess = vi.fn();
    render(<SignUpStep onBack={vi.fn()} onSuccess={onSuccess} isSupabaseConfigured />);

    await fillSignUp();

    await waitFor(() => expect(onSuccess).toHaveBeenCalledTimes(1));
    expect(screen.queryByText('בדקו את המייל')).not.toBeInTheDocument();
  });

  it('asks to check the inbox only when the account still needs confirming', async () => {
    signUp.mockResolvedValue({ user: { id: 'u1' }, session: null, error: null, errorKind: null });
    const onSuccess = vi.fn();
    render(<SignUpStep onBack={vi.fn()} onSuccess={onSuccess} isSupabaseConfigured />);

    await fillSignUp();

    expect(await screen.findByText('בדקו את המייל')).toBeInTheDocument();
    expect(onSuccess).not.toHaveBeenCalled();
  });

  it('asks for a letter and a digit, as the reset page does, before calling the server', async () => {
    render(<SignUpStep onBack={vi.fn()} onSuccess={vi.fn()} isSupabaseConfigured />);

    await fillSignUp('onlyletters');

    expect(await screen.findByText('הסיסמה חייבת להכיל לפחות ספרה אחת')).toBeInTheDocument();
    expect(signUp).not.toHaveBeenCalled();
  });

  it('says the address is taken instead of promising an email', async () => {
    signUp.mockResolvedValue({
      user: null,
      session: null,
      error: 'User already registered',
      errorKind: 'already_registered',
    });
    render(<SignUpStep onBack={vi.fn()} onSuccess={vi.fn()} isSupabaseConfigured />);

    await fillSignUp();

    expect(await screen.findByRole('alert')).toHaveTextContent('כתובת אימייל זו כבר רשומה');
  });
});

describe('SignInStep', () => {
  const signInWith = async () => {
    const user = userEvent.setup();
    render(
      <SignInStep
        onBack={vi.fn()}
        onForgotPassword={vi.fn()}
        onSuccess={vi.fn()}
        isSupabaseConfigured
      />
    );
    await user.type(screen.getByLabelText('דוא"ל'), 'dana@example.com');
    await user.type(screen.getByLabelText('סיסמה'), 'whatever1');
    await user.click(screen.getByRole('button', { name: 'התחברות' }));
  };

  it('tells a server outage apart from a wrong password, and stops spinning', async () => {
    signIn.mockResolvedValue({ user: null, error: 'Failed to fetch', errorKind: 'unreachable' });

    await signInWith();

    expect(await screen.findByRole('alert')).toHaveTextContent('השרת לא עונה כרגע');
    expect(screen.getByRole('button', { name: 'התחברות' })).not.toBeDisabled();
  });

  it('keeps the wrong-password wording', async () => {
    signIn.mockResolvedValue({
      user: null,
      error: 'Invalid login credentials',
      errorKind: 'invalid_credentials',
    });

    await signInWith();

    expect(await screen.findByRole('alert')).toHaveTextContent('אימייל או סיסמה שגויים');
    expect(screen.queryByRole('button', { name: 'שלחו לי קישור אימות חדש' })).toBeNull();
  });

  it('offers a new confirmation link when the address was never confirmed', async () => {
    signIn.mockResolvedValue({
      user: null,
      error: 'Email not confirmed',
      errorKind: 'email_not_confirmed',
    });
    resendSignUpConfirmation.mockResolvedValue({ error: null, errorKind: null });

    await signInWith();
    const resend = await screen.findByRole('button', { name: 'שלחו לי קישור אימות חדש' });
    await userEvent.setup().click(resend);

    expect(resendSignUpConfirmation).toHaveBeenCalledWith('dana@example.com');
    expect(await screen.findByText(/שלחנו קישור אימות חדש/)).toBeInTheDocument();
    expect(resend).toBeDisabled();
  });

  it('names the email rate limit when the resend is refused', async () => {
    signIn.mockResolvedValue({
      user: null,
      error: 'Email not confirmed',
      errorKind: 'email_not_confirmed',
    });
    resendSignUpConfirmation.mockResolvedValue({
      error: 'email rate limit exceeded',
      errorKind: 'email_rate_limited',
    });

    await signInWith();
    await userEvent
      .setup()
      .click(await screen.findByRole('button', { name: 'שלחו לי קישור אימות חדש' }));

    expect(await screen.findByText(/נשלחו יותר מדי מיילים/)).toBeInTheDocument();
  });

  it('sends one request however many times the button is tapped', async () => {
    signIn.mockReturnValue(new Promise(() => {})); // the server is slow

    const user = userEvent.setup();
    render(
      <SignInStep
        onBack={vi.fn()}
        onForgotPassword={vi.fn()}
        onSuccess={vi.fn()}
        isSupabaseConfigured
      />
    );
    await user.type(screen.getByLabelText('דוא"ל'), 'dana@example.com');
    await user.type(screen.getByLabelText('סיסמה'), 'whatever1');
    const submit = screen.getByRole('button', { name: 'התחברות' });
    await user.click(submit);
    await user.click(submit);
    await user.keyboard('{Enter}');

    expect(signIn).toHaveBeenCalledTimes(1);
  });
});
