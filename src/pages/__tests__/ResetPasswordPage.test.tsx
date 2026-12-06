import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import ResetPasswordPage from '../ResetPasswordPage';

let mockConfigured = true;
let mockPendingCallback = false;
let authChangeCallback: ((event: string, session: unknown) => void) | null = null;
const mockUnsubscribe = vi.fn();
const mockGetSession = vi.fn<[], Promise<{ data: { session: unknown } }>>();
const mockUpdatePassword = vi.fn();

vi.mock('../../lib/supabase', () => ({
  isSupabaseConfigured: () => mockConfigured,
  hasPendingAuthCallback: () => mockPendingCallback,
  get supabase() {
    if (!mockConfigured) return null;
    return {
      auth: {
        onAuthStateChange: (cb: (event: string, session: unknown) => void) => {
          authChangeCallback = cb;
          return { data: { subscription: { unsubscribe: mockUnsubscribe } } };
        },
        getSession: () => mockGetSession(),
      },
    };
  },
}));

vi.mock('../../services/supabaseAuth', () => ({
  passwordRuleError: (pwd: string) => (pwd.length < 8 ? 'הסיסמה חייבת להכיל לפחות 8 תווים' : null),
  updatePassword: (pwd: string) => mockUpdatePassword(pwd),
}));

describe('ResetPasswordPage', () => {
  beforeEach(() => {
    mockConfigured = true;
    mockPendingCallback = false;
    authChangeCallback = null;
    mockUnsubscribe.mockReset();
    mockGetSession.mockReset().mockResolvedValue({ data: { session: null } });
    mockUpdatePassword.mockReset().mockResolvedValue({ error: null, errorKind: null });
    window.history.replaceState(null, '', '/reset-password');
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    window.history.replaceState(null, '', '/');
  });

  it('shows invalid state immediately when URL hash carries an expired recovery error', () => {
    window.history.replaceState(
      null,
      '',
      '/reset-password#error=access_denied&error_code=otp_expired'
    );
    render(<ResetPasswordPage />);
    expect(screen.getByText('לא ניתן לאפס את הסיסמה')).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('תוקף הקישור פג');
  });

  it('shows invalid state when Supabase is not configured', () => {
    mockConfigured = false;
    render(<ResetPasswordPage />);
    expect(screen.getByText('לא ניתן לאפס את הסיסמה')).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('איפוס סיסמה דורש חיבור לחשבון בענן');
  });

  it('transitions from verifying to invalid after grace timeout when no recovery link exists', () => {
    vi.useFakeTimers();
    render(<ResetPasswordPage />);
    expect(screen.getByRole('status')).toHaveTextContent('מאמתים את קישור האיפוס');

    act(() => {
      vi.advanceTimersByTime(2600);
    });
    expect(screen.getByText('לא ניתן לאפס את הסיסמה')).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('לא זיהינו קישור איפוס תקין');
  });

  it('validates password fields, surfaces server error, and completes reset on PASSWORD_RECOVERY', async () => {
    render(<ResetPasswordPage />);
    act(() => {
      authChangeCallback?.('PASSWORD_RECOVERY', { user: { id: 'u1' } });
    });

    const submit = await screen.findByRole('button', { name: 'שמירת הסיסמה' });
    const inputs = document.querySelectorAll('input[type="password"]');
    const pwdInput = inputs[0] as HTMLInputElement;
    const confirmInput = inputs[1] as HTMLInputElement;

    // Empty password
    fireEvent.click(submit);
    expect(screen.getByText('יש להזין סיסמה חדשה')).toBeInTheDocument();

    // Mismatched confirm
    fireEvent.change(pwdInput, { target: { value: 'StrongPass1' } });
    fireEvent.change(confirmInput, { target: { value: 'OtherPass1' } });
    fireEvent.click(submit);
    expect(screen.getByText('הסיסמאות אינן זהות')).toBeInTheDocument();

    // Weak password rule error
    fireEvent.change(pwdInput, { target: { value: 'short' } });
    fireEvent.change(confirmInput, { target: { value: 'short' } });
    fireEvent.click(submit);
    expect(screen.getByText('הסיסמה חייבת להכיל לפחות 8 תווים')).toBeInTheDocument();

    // Server error
    mockUpdatePassword.mockResolvedValueOnce({ error: 'failed', errorKind: 'weak_password' });
    fireEvent.change(pwdInput, { target: { value: 'StrongPass1' } });
    fireEvent.change(confirmInput, { target: { value: 'StrongPass1' } });
    fireEvent.click(submit);
    await waitFor(() => {
      expect(screen.getByRole('alert')).toBeInTheDocument();
    });

    // Success -> done state
    mockUpdatePassword.mockResolvedValueOnce({ error: null, errorKind: null });
    fireEvent.click(submit);
    await waitFor(() => {
      expect(screen.getByText('הסיסמה עודכנה')).toBeInTheDocument();
    });
  });
});
