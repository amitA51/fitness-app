/**
 * STEP: SIGN IN CREDENTIALS
 */

import { m } from 'framer-motion';
import { ChevronRight, LogIn, Mail } from 'lucide-react';
import { useCallback, useReducer } from 'react';
import { AnnualInput } from '../../../components/ui/AnnualInput';
import { AnnualPasswordInput } from '../../../components/ui/AnnualPasswordInput';
import { Button } from '../../../components/ui/Button';
import { type AuthErrorKind, authErrorMessage } from '../../../services/authErrors';
import { resendSignUpConfirmation, signIn } from '../../../services/supabaseAuth';
import { logger } from '../../../utils/logger';
import { cn } from '../../../utils/styles';
import { slideFromRight, staggerContainer, staggerItem } from '../animations';
import { AuthErrorBanner } from '../components/AuthErrorBanner';
import { AuthStepHeader } from '../components/AuthStepHeader';
import { GhostLink } from '../components/GhostLink';
import { PrimaryActionRow } from '../components/PrimaryActionRow';
import '../login.css';
import type { SignInFormData, ValidationErrors } from '../types';

const RESEND_SENT_TEXT = 'שלחנו קישור אימות חדש. פתחו את המייל ולחצו על הקישור.';
const RESEND_FAILED_TEXT = 'השליחה נכשלה. נסו שוב בעוד רגע.';

interface SignInState {
  form: SignInFormData;
  errors: ValidationErrors;
  loading: boolean;
  generalError: string;
  // Signed up, never confirmed: the sign-in screen is where such a user comes
  // back, often after the first email expired or got lost.
  unconfirmedEmail: string | null;
  resendStatus: 'idle' | 'sending' | 'sent' | 'error';
  resendErrorKind: AuthErrorKind | null;
}

type SignInAction =
  | { type: 'setField'; field: 'email' | 'password'; value: string }
  | { type: 'setValidationErrors'; errors: ValidationErrors }
  | { type: 'setGeneralError'; message: string }
  | { type: 'submitStart' }
  | { type: 'submitFailed'; message: string; unconfirmedEmail: string | null }
  | { type: 'submitFinish' }
  | { type: 'resendStart' }
  | { type: 'resendSent' }
  | { type: 'resendError'; errorKind: AuthErrorKind | null };

const INITIAL_STATE: SignInState = {
  form: { email: '', password: '', showPassword: false },
  errors: {},
  loading: false,
  generalError: '',
  unconfirmedEmail: null,
  resendStatus: 'idle',
  resendErrorKind: null,
};

function signInReducer(state: SignInState, action: SignInAction): SignInState {
  switch (action.type) {
    case 'setField': {
      const nextErrors = { ...state.errors };
      delete nextErrors[action.field];
      return {
        ...state,
        form: { ...state.form, [action.field]: action.value },
        errors: nextErrors,
        generalError: '',
      };
    }
    case 'setValidationErrors':
      return { ...state, errors: action.errors };
    case 'setGeneralError':
      return { ...state, generalError: action.message };
    case 'submitStart':
      return {
        ...state,
        loading: true,
        generalError: '',
        unconfirmedEmail: null,
        resendStatus: 'idle',
        resendErrorKind: null,
      };
    case 'submitFailed':
      return {
        ...state,
        generalError: action.message,
        unconfirmedEmail: action.unconfirmedEmail,
      };
    case 'submitFinish':
      return { ...state, loading: false };
    case 'resendStart':
      return { ...state, resendStatus: 'sending', resendErrorKind: null };
    case 'resendSent':
      return { ...state, resendStatus: 'sent' };
    case 'resendError':
      return { ...state, resendStatus: 'error', resendErrorKind: action.errorKind };
    default:
      return state;
  }
}

interface SignInStepProps {
  onBack: () => void;
  onForgotPassword: () => void;
  onSuccess: () => void;
  onSwitchToSignUp?: () => void;
  isSupabaseConfigured: boolean;
}

export function SignInStep({
  onBack,
  onForgotPassword,
  onSuccess,
  onSwitchToSignUp,
  isSupabaseConfigured,
}: SignInStepProps) {
  const [state, dispatch] = useReducer(signInReducer, INITIAL_STATE);
  const { form, errors, loading, generalError, unconfirmedEmail, resendStatus, resendErrorKind } =
    state;

  const validate = useCallback((): boolean => {
    const newErrors: ValidationErrors = {};
    if (!form.email.trim()) {
      newErrors.email = 'אימייל הוא שדה חובה';
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email)) {
      newErrors.email = 'כתובת אימייל לא תקינה';
    }
    if (!form.password) {
      newErrors.password = 'סיסמה היא שדה חובה';
    }
    dispatch({ type: 'setValidationErrors', errors: newErrors });
    return Object.keys(newErrors).length === 0;
  }, [form.email, form.password]);

  const handleSignInSubmit = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      if (loading || !validate()) return;

      if (!isSupabaseConfigured) {
        dispatch({
          type: 'setGeneralError',
          message: 'ההתחברות לחשבון אינה זמינה כרגע. אפשר להמשיך במצב אורח.',
        });
        return;
      }

      dispatch({ type: 'submitStart' });
      // finally: whatever happens below, the button must not keep spinning.
      try {
        const email = form.email.trim();
        const { error, errorKind } = await signIn(email, form.password);
        if (error) {
          if (errorKind === 'unknown') logger.auth.warn('Unrecognized sign-in error', error);
          dispatch({
            type: 'submitFailed',
            message: authErrorMessage(errorKind),
            unconfirmedEmail: errorKind === 'email_not_confirmed' ? email : null,
          });
          return;
        }
        onSuccess();
      } finally {
        dispatch({ type: 'submitFinish' });
      }
    },
    [loading, form.email, form.password, validate, isSupabaseConfigured, onSuccess]
  );

  const handleResendConfirmation = useCallback(async () => {
    if (!unconfirmedEmail || resendStatus === 'sending' || resendStatus === 'sent') return;
    dispatch({ type: 'resendStart' });
    const { error, errorKind } = await resendSignUpConfirmation(unconfirmedEmail);
    if (error) {
      logger.auth.warn('Resend confirmation from sign-in failed', error);
      dispatch({ type: 'resendError', errorKind });
      return;
    }
    dispatch({ type: 'resendSent' });
  }, [unconfirmedEmail, resendStatus]);

  return (
    <m.div key="signin" {...slideFromRight} className="flex flex-col">
      {/* Back button */}
      <div className="px-5 pt-5">
        <GhostLink onClick={onBack}>
          <ChevronRight size={16} aria-hidden="true" className="ltr:rotate-180" />
          חזרה
        </GhostLink>
      </div>

      <form onSubmit={handleSignInSubmit} noValidate className="flex flex-col flex-1">
        <m.div
          variants={staggerContainer}
          initial="initial"
          animate="animate"
          className="flex flex-col gap-5 p-5 flex-1"
        >
          <AuthStepHeader
            icon={LogIn}
            iconClassName="rtl:-scale-x-100"
            title="התחברות"
            subtitle="הזינו דוא״ל וסיסמה כדי להיכנס לחשבון."
          />

          <m.div variants={staggerItem}>
            <AnnualInput
              label="דוא״ל"
              type="email"
              inputMode="email"
              value={form.email}
              onChange={(value) => dispatch({ type: 'setField', field: 'email', value })}
              placeholder="name@example.co.il"
              icon={<Mail size={16} aria-hidden="true" />}
              error={errors.email}
              autoComplete="email"
              enterKeyHint="next"
              autoFocus
            />
          </m.div>

          <m.div variants={staggerItem}>
            <AnnualPasswordInput
              label="סיסמה"
              value={form.password}
              onChange={(value) => dispatch({ type: 'setField', field: 'password', value })}
              placeholder="••••••••"
              error={errors.password}
              autoComplete="current-password"
              enterKeyHint="go"
            />
          </m.div>

          {/* Forgot password link */}
          <m.div variants={staggerItem}>
            <button
              type="button"
              onClick={onForgotPassword}
              className="login-link-btn focus-ring inline-flex items-center transition-[opacity,transform] duration-150 hover:opacity-80 active:scale-[0.98] motion-reduce:active:scale-100"
            >
              שכחתי סיסמה
            </button>
          </m.div>

          {/* General error — crisp semantic surface card */}
          {generalError && (
            <AuthErrorBanner message={generalError}>
              {unconfirmedEmail && (
                <>
                  <button
                    type="button"
                    onClick={() => void handleResendConfirmation()}
                    disabled={resendStatus === 'sending' || resendStatus === 'sent'}
                    className={cn(
                      'login-resend-btn focus-ring self-start transition-[opacity,transform] duration-150 hover:opacity-80 active:scale-[0.98] motion-reduce:active:scale-100 disabled:hover:opacity-100 disabled:active:scale-100',
                      resendStatus === 'sent' && 'login-resend-btn--muted'
                    )}
                  >
                    {resendStatus === 'sending' ? 'שולחים…' : 'שלחו לי קישור אימות חדש'}
                  </button>
                  {/* The outcome of the resend, announced without moving focus. */}
                  <p
                    aria-live="polite"
                    className={cn(
                      'login-resend-status',
                      resendStatus === 'error' && 'login-resend-status--error'
                    )}
                  >
                    {resendStatus === 'sent'
                      ? RESEND_SENT_TEXT
                      : resendStatus === 'error'
                        ? resendErrorKind && resendErrorKind !== 'unknown'
                          ? authErrorMessage(resendErrorKind)
                          : RESEND_FAILED_TEXT
                        : ''}
                  </p>
                </>
              )}
            </AuthErrorBanner>
          )}

          {/* Cloud sign-in unavailable. Deliberately says nothing about which
              environment variables are missing: that is an operator detail and
              belongs in the console, not in a customer-facing screen. */}
          {!isSupabaseConfigured && (
            <m.div variants={staggerItem} className="login-offline-notice p-4" role="status">
              <p className="login-offline-text">
                ההתחברות לחשבון אינה זמינה כרגע. אפשר להמשיך במצב אורח ולהתחבר מאוחר יותר, או לפנות
                לתמיכה אם זה נמשך.
              </p>
            </m.div>
          )}
        </m.div>

        {/* Submit button */}
        <PrimaryActionRow className="flex flex-col gap-3">
          <Button
            variant="editorial"
            type="submit"
            isLoading={loading}
            disabled={loading}
            fullWidth
          >
            התחברות
          </Button>
          {onSwitchToSignUp && (
            <p className="login-switch-prompt text-center m-0">
              חדשים כאן?{' '}
              <button
                type="button"
                onClick={onSwitchToSignUp}
                className="login-switch-btn focus-ring font-semibold hover:underline active:scale-[0.98] motion-reduce:active:scale-100"
              >
                יצירת חשבון חדש
              </button>
            </p>
          )}
        </PrimaryActionRow>
      </form>
    </m.div>
  );
}
