// ============================================================================
// ResetPasswordPage — /reset-password
// ============================================================================
// Landing page for the Supabase recovery email. `resetPassword()` sends the user
// to `${origin}/reset-password` (src/services/supabaseAuth.ts), and the Supabase
// client exchanges the URL fragment for a short-lived recovery session on load
// (detectSessionInUrl defaults to true). Until this page existed the link was a
// dead end: the route was missing, so every password reset ended on a 404-ish
// redirect back into the app shell.
//
// Four states, all reachable:
//   verifying — the client is still exchanging the recovery token
//   ready     — a recovery session exists, show the new-password form
//   invalid   — expired/reused/malformed link, offer to request a new one
//   done      — password updated, offer to enter the app
// ============================================================================

import { m } from 'framer-motion';
import { AlertCircle, Check, Lock } from 'lucide-react';
import { useCallback, useEffect, useReducer } from 'react';
import { AnnualInput } from '../components/ui/AnnualInput';
import { Button } from '../components/ui/Button';
import { useReducedMotion } from '../hooks/useReducedMotion';
import { hasPendingAuthCallback, isSupabaseConfigured, supabase } from '../lib/supabase';
import { authErrorMessage } from '../services/authErrors';
import { passwordRuleError, updatePassword } from '../services/supabaseAuth';
import { logger } from '../utils/logger';

type ScreenState = 'verifying' | 'ready' | 'invalid' | 'done';

const NO_LINK_GRACE_MS = 2_500;
const RECOVERY_EXCHANGE_WAIT_MS = 20_000;

interface ResetState {
  screen: ScreenState;
  password: string;
  confirm: string;
  fieldError: string | null;
  confirmError: string | null;
  generalError: string | null;
  saving: boolean;
}

type ResetAction =
  | { type: 'markReady' }
  | { type: 'markInvalid'; error: string }
  | { type: 'markDone' }
  | { type: 'setPassword'; value: string }
  | { type: 'setConfirm'; value: string }
  | { type: 'setFieldError'; error: string }
  | { type: 'setConfirmError'; error: string }
  | { type: 'setGeneralError'; error: string }
  | { type: 'startSaving' }
  | { type: 'stopSaving' };

/**
 * Recovery errors arrive in the URL fragment (`#error=...&error_description=...`)
 * rather than the query string, so they must be read before the client strips it.
 */
function readLinkError(): string | null {
  if (typeof window === 'undefined') return null;
  const hash = window.location.hash.startsWith('#')
    ? window.location.hash.slice(1)
    : window.location.hash;
  const params = new URLSearchParams(hash);
  const code = params.get('error_code') ?? params.get('error');
  if (!code) return null;
  if (code.includes('expired') || code === 'otp_expired') {
    return 'תוקף הקישור פג. בקשו קישור חדש והשתמשו בו תוך שעה.';
  }
  return 'הקישור אינו תקין או שכבר נעשה בו שימוש. בקשו קישור חדש.';
}

function createInitialResetState(): ResetState {
  const base: ResetState = {
    screen: 'verifying',
    password: '',
    confirm: '',
    fieldError: null,
    confirmError: null,
    generalError: null,
    saving: false,
  };
  const linkError = readLinkError();
  if (linkError) {
    return { ...base, screen: 'invalid', generalError: linkError };
  }
  if (!isSupabaseConfigured() || !supabase) {
    return {
      ...base,
      screen: 'invalid',
      generalError: 'איפוס סיסמה דורש חיבור לחשבון בענן. נסו שוב מהמכשיר שבו נרשמתם.',
    };
  }
  return base;
}

function resetReducer(state: ResetState, action: ResetAction): ResetState {
  switch (action.type) {
    case 'markReady':
      return { ...state, screen: 'ready' };
    case 'markInvalid':
      return { ...state, screen: 'invalid', generalError: action.error };
    case 'markDone':
      return { ...state, screen: 'done', saving: false };
    case 'setPassword':
      return { ...state, password: action.value };
    case 'setConfirm':
      return { ...state, confirm: action.value };
    case 'setFieldError':
      return { ...state, fieldError: action.error, confirmError: null, generalError: null };
    case 'setConfirmError':
      return { ...state, fieldError: null, confirmError: action.error, generalError: null };
    case 'setGeneralError':
      return { ...state, generalError: action.error, saving: false };
    case 'startSaving':
      return { ...state, fieldError: null, confirmError: null, generalError: null, saving: true };
    case 'stopSaving':
      return { ...state, saving: false };
  }
}

function VerifyingView() {
  return (
    <output
      aria-live="polite"
      className="block text-center"
      style={{
        fontFamily: 'var(--font-body)',
        fontSize: 15,
        color: 'var(--fs-muted)',
      }}
    >
      מאמתים את קישור האיפוס…
    </output>
  );
}

function InvalidLinkView({ error }: { error: string | null }) {
  return (
    <div className="flex flex-col items-center gap-4 text-center">
      <div
        className="flex items-center justify-center size-14"
        style={{
          borderRadius: 'var(--radius-asymmetric)',
          background: 'var(--color-error-muted)',
        }}
        aria-hidden="true"
      >
        <AlertCircle size={26} style={{ color: 'var(--color-error)' }} />
      </div>
      <h1
        style={{
          fontFamily: 'var(--font-display)',
          fontWeight: 600,
          fontSize: 24,
          color: 'var(--fs-ink)',
          margin: 0,
        }}
      >
        לא ניתן לאפס את הסיסמה
      </h1>
      <p
        role="alert"
        style={{
          fontFamily: 'var(--font-body)',
          fontSize: 15,
          color: 'var(--fs-muted)',
          lineHeight: 1.6,
          margin: 0,
        }}
      >
        {error}
      </p>
      <Button variant="editorial" fullWidth onClick={() => window.location.assign('/')}>
        חזרה למסך ההתחברות
      </Button>
    </div>
  );
}

function ResetDoneView() {
  const reducedMotion = useReducedMotion();
  return (
    <div className="flex flex-col items-center gap-4 text-center">
      <m.div
        initial={reducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.96 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={
          reducedMotion
            ? { duration: 0.15 }
            : { type: 'spring', stiffness: 400, damping: 30, mass: 1 }
        }
        className="flex items-center justify-center size-14"
        style={{
          borderRadius: 'var(--radius-asymmetric)',
          background: 'var(--fs-accent)',
        }}
        aria-hidden="true"
      >
        <Check size={26} style={{ color: 'var(--color-ink-on-accent)' }} />
      </m.div>
      <h1
        style={{
          fontFamily: 'var(--font-display)',
          fontWeight: 600,
          fontSize: 24,
          color: 'var(--fs-ink)',
          margin: 0,
        }}
      >
        הסיסמה עודכנה
      </h1>
      <output
        aria-live="polite"
        className="block"
        style={{
          fontFamily: 'var(--font-body)',
          fontSize: 15,
          color: 'var(--fs-muted)',
          lineHeight: 1.6,
        }}
      >
        אפשר להמשיך לאפליקציה עם הסיסמה החדשה.
      </output>
      <Button variant="editorial" fullWidth onClick={() => window.location.assign('/')}>
        המשך לאפליקציה
      </Button>
    </div>
  );
}

interface NewPasswordFormProps {
  state: ResetState;
  onPasswordChange: (value: string) => void;
  onConfirmChange: (value: string) => void;
  onSubmit: (e: React.FormEvent) => void;
}

function NewPasswordForm({
  state,
  onPasswordChange,
  onConfirmChange,
  onSubmit,
}: NewPasswordFormProps) {
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-5">
      <div>
        <h1
          style={{
            fontFamily: 'var(--font-display)',
            fontWeight: 600,
            fontSize: 28,
            color: 'var(--fs-ink)',
            letterSpacing: '-0.02em',
            lineHeight: 1.1,
            margin: 0,
          }}
        >
          סיסמה חדשה
        </h1>
        <p
          style={{
            fontFamily: 'var(--font-body)',
            fontSize: 14,
            color: 'var(--fs-muted)',
            marginTop: 8,
            marginBottom: 0,
            lineHeight: 1.5,
          }}
        >
          לפחות 8 תווים, הכוללים אות וספרה.
        </p>
      </div>

      <AnnualInput
        label="סיסמה חדשה"
        type="password"
        value={state.password}
        onChange={onPasswordChange}
        icon={<Lock size={16} aria-hidden="true" />}
        error={state.fieldError ?? undefined}
        autoComplete="new-password"
      />

      <AnnualInput
        label="אימות סיסמה"
        type="password"
        value={state.confirm}
        onChange={onConfirmChange}
        icon={<Lock size={16} aria-hidden="true" />}
        error={state.confirmError ?? undefined}
        autoComplete="new-password"
        enterKeyHint="done"
      />

      {state.generalError && (
        <div
          role="alert"
          className="p-4 flex items-start gap-3"
          style={{
            background: 'var(--color-error-muted)',
            border: '1px solid var(--color-error)',
            borderRadius: 12,
          }}
        >
          <AlertCircle
            size={16}
            aria-hidden="true"
            style={{ color: 'var(--color-error)', flexShrink: 0, marginTop: 2 }}
          />
          <p
            style={{
              fontFamily: 'var(--font-body)',
              fontSize: 14,
              color: 'var(--color-error)',
              margin: 0,
            }}
          >
            {state.generalError}
          </p>
        </div>
      )}

      <Button
        variant="editorial"
        type="submit"
        isLoading={state.saving}
        disabled={state.saving}
        fullWidth
      >
        שמירת הסיסמה
      </Button>
    </form>
  );
}

export default function ResetPasswordPage() {
  const [state, dispatch] = useReducer(resetReducer, undefined, createInitialResetState);

  // Resolve the recovery session once when still verifying. The Supabase client
  // may still be parsing the fragment when this component mounts, so we listen
  // for the auth event as well as checking the current session.
  useEffect(() => {
    if (state.screen !== 'verifying' || !isSupabaseConfigured() || !supabase) {
      return;
    }

    const client = supabase;
    let settled = false;
    const markReady = () => {
      if (settled) return;
      settled = true;
      dispatch({ type: 'markReady' });
    };

    const {
      data: { subscription },
    } = client.auth.onAuthStateChange((event, session) => {
      if (event === 'PASSWORD_RECOVERY' || session) markReady();
    });

    client.auth
      .getSession()
      .then(({ data }) => {
        if (data.session) markReady();
      })
      .catch((err) => {
        logger.auth.warn('Recovery session lookup failed', err);
      });

    // Without a token in the URL a short grace period is enough to tell "still
    // parsing" from "no token". WITH one, the SDK asks the server who the token
    // belongs to before it reports the session — on an overloaded day that took
    // longer than the grace period, and a valid link was called invalid. Auth
    // requests give up after 15 s (src/lib/supabase.ts), so wait past that and
    // then say what actually happened.
    const linkInUrl = hasPendingAuthCallback();
    const timeout = window.setTimeout(
      () => {
        if (settled) return;
        settled = true;
        dispatch({
          type: 'markInvalid',
          error: linkInUrl
            ? authErrorMessage('unreachable')
            : 'לא זיהינו קישור איפוס תקין. בקשו קישור חדש ופתחו אותו מאותו מכשיר.',
        });
      },
      linkInUrl ? RECOVERY_EXCHANGE_WAIT_MS : NO_LINK_GRACE_MS
    );

    return () => {
      subscription.unsubscribe();
      window.clearTimeout(timeout);
    };
  }, [state.screen]);

  const handleSubmit = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();

      if (!state.password) {
        dispatch({ type: 'setFieldError', error: 'יש להזין סיסמה חדשה' });
        return;
      }
      if (state.password !== state.confirm) {
        dispatch({ type: 'setConfirmError', error: 'הסיסמאות אינן זהות' });
        return;
      }
      // The shared strength rule names the exact rule broken, in Hebrew, beside
      // the field. updatePassword() applies the same rule again.
      const ruleError = passwordRuleError(state.password);
      if (ruleError) {
        dispatch({ type: 'setFieldError', error: ruleError });
        return;
      }

      dispatch({ type: 'startSaving' });
      // finally: whatever happens below, the button must not keep spinning.
      try {
        const { error, errorKind } = await updatePassword(state.password);
        if (error) {
          // Server text is English ("New password should be different…"), so
          // the screen shows the Hebrew for its kind instead.
          dispatch({ type: 'setGeneralError', error: authErrorMessage(errorKind) });
          return;
        }
        dispatch({ type: 'markDone' });
      } finally {
        dispatch({ type: 'stopSaving' });
      }
    },
    [state.password, state.confirm]
  );

  const handlePasswordChange = useCallback(
    (value: string) => dispatch({ type: 'setPassword', value }),
    []
  );
  const handleConfirmChange = useCallback(
    (value: string) => dispatch({ type: 'setConfirm', value }),
    []
  );

  return (
    <div
      className="min-h-screen min-h-[100dvh] flex flex-col"
      style={{ background: 'var(--fs-bg)' }}
      dir="rtl"
      lang="he"
    >
      <main
        id="main-content"
        className="flex-1 flex flex-col items-center justify-center px-5 py-8"
      >
        <div
          className="w-full"
          style={{
            maxWidth: 420,
            background: 'var(--fs-surface)',
            border: '1px solid var(--color-border)',
            borderRadius: 'var(--radius-asymmetric)',
            boxShadow: 'var(--shadow-card)',
            padding: '28px 24px',
          }}
        >
          {state.screen === 'verifying' && <VerifyingView />}
          {state.screen === 'invalid' && <InvalidLinkView error={state.generalError} />}
          {state.screen === 'done' && <ResetDoneView />}
          {state.screen === 'ready' && (
            <NewPasswordForm
              state={state}
              onPasswordChange={handlePasswordChange}
              onConfirmChange={handleConfirmChange}
              onSubmit={handleSubmit}
            />
          )}
        </div>
      </main>
    </div>
  );
}
