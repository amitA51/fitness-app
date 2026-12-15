/**
 * STEP: SIGN IN CREDENTIALS
 */

import { m } from 'framer-motion';
import { AlertCircle, ChevronRight, LogIn, Mail } from 'lucide-react';
import { useCallback, useState } from 'react';
import { AnnualInput } from '../../../components/ui/AnnualInput';
import { AnnualPasswordInput } from '../../../components/ui/AnnualPasswordInput';
import { Button } from '../../../components/ui/Button';
import { useReducedMotion } from '../../../hooks/useReducedMotion';
import { type AuthErrorKind, authErrorMessage } from '../../../services/authErrors';
import { resendSignUpConfirmation, signIn } from '../../../services/supabaseAuth';
import { logger } from '../../../utils/logger';
import { slideFromRight, staggerContainer, staggerItem } from '../animations';
import { GhostLink } from '../components/GhostLink';
import { PrimaryActionRow } from '../components/PrimaryActionRow';
import type { SignInFormData, ValidationErrors } from '../types';

const RESEND_SENT_TEXT = 'שלחנו קישור אימות חדש. פתחו את המייל ולחצו על הקישור.';
const RESEND_FAILED_TEXT = 'השליחה נכשלה. נסו שוב בעוד רגע.';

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
  const [form, setForm] = useState<SignInFormData>({
    email: '',
    password: '',
    showPassword: false,
  });
  const [errors, setErrors] = useState<ValidationErrors>({});
  const [loading, setLoading] = useState(false);
  const [generalError, setGeneralError] = useState('');
  // Signed up, never confirmed: the sign-in screen is where such a user comes
  // back, often after the first email expired or got lost. It was a dead end —
  // "the email is not confirmed yet" with no way to get a new link.
  const [unconfirmedEmail, setUnconfirmedEmail] = useState<string | null>(null);
  const [resendStatus, setResendStatus] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle');
  const [resendErrorKind, setResendErrorKind] = useState<AuthErrorKind | null>(null);
  const reducedMotion = useReducedMotion();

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
    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  }, [form]);

  const handleSubmit = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      if (!validate()) return;

      if (!isSupabaseConfigured) {
        setGeneralError('ההתחברות לחשבון אינה זמינה כרגע. אפשר להמשיך במצב אורח.');
        return;
      }

      setLoading(true);
      setGeneralError('');
      setUnconfirmedEmail(null);
      setResendStatus('idle');

      // finally: whatever happens below, the button must not keep spinning.
      try {
        const email = form.email.trim();
        const { error, errorKind } = await signIn(email, form.password);
        if (error) {
          if (errorKind === 'unknown') logger.auth.warn('Unrecognized sign-in error', error);
          setGeneralError(authErrorMessage(errorKind));
          if (errorKind === 'email_not_confirmed') setUnconfirmedEmail(email);
          return;
        }
        onSuccess();
      } finally {
        setLoading(false);
      }
    },
    [form, validate, isSupabaseConfigured, onSuccess]
  );

  const handleResend = useCallback(async () => {
    if (!unconfirmedEmail || resendStatus === 'sending' || resendStatus === 'sent') return;
    setResendStatus('sending');
    setResendErrorKind(null);
    const { error, errorKind } = await resendSignUpConfirmation(unconfirmedEmail);
    if (error) {
      logger.auth.warn('Resend confirmation from sign-in failed', error);
      setResendErrorKind(errorKind);
      setResendStatus('error');
      return;
    }
    setResendStatus('sent');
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

      <form onSubmit={handleSubmit} noValidate className="flex flex-col flex-1">
        <m.div
          variants={staggerContainer}
          initial="initial"
          animate="animate"
          className="flex flex-col gap-5 px-5 py-5 flex-1"
        >
          <m.div variants={staggerItem}>
            {/* Icon badge — Emil's rule: never scale(0), settle critically damped */}
            <m.div
              initial={reducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.94 }}
              animate={reducedMotion ? { opacity: 1 } : { opacity: 1, scale: 1 }}
              transition={
                reducedMotion ? { duration: 0 } : { type: 'spring', bounce: 0, duration: 0.28 }
              }
              className="w-12 h-12 flex items-center justify-center mb-3.5"
              style={{
                background: 'var(--fs-accent)',
                borderRadius: 14,
                boxShadow: 'inset 0 0.5px 0 var(--fs-surface-shine-subtle)',
              }}
            >
              <LogIn
                size={23}
                className="rtl:-scale-x-100"
                style={{ color: 'var(--color-ink-on-accent)' }}
                aria-hidden="true"
              />
            </m.div>
            <h2
              style={{
                fontFamily: 'var(--font-display)',
                fontWeight: 700,
                fontSize: '26px',
                color: 'var(--fs-ink)',
                letterSpacing: '-0.015em',
                lineHeight: 1.15,
                margin: 0,
              }}
            >
              התחברות
            </h2>
            <p
              style={{
                fontFamily: 'var(--font-body)',
                fontSize: '14px',
                color: 'var(--fs-muted)',
                margin: '6px 0 0',
                lineHeight: 1.5,
              }}
            >
              הזינו דוא״ל וסיסמה כדי להיכנס לחשבון.
            </p>
          </m.div>

          <m.div variants={staggerItem}>
            <AnnualInput
              label={'דוא"ל'}
              type="email"
              inputMode="email"
              value={form.email}
              onChange={(val) => {
                setForm((f) => ({ ...f, email: val }));
                if (errors.email) setErrors((prev) => ({ ...prev, email: undefined }));
                if (generalError) setGeneralError('');
              }}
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
              onChange={(val) => {
                setForm((f) => ({ ...f, password: val }));
                if (errors.password) setErrors((prev) => ({ ...prev, password: undefined }));
                if (generalError) setGeneralError('');
              }}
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
              className="focus-ring inline-flex items-center transition-[opacity,transform] duration-150 hover:opacity-80 active:scale-[0.98] motion-reduce:active:scale-100"
              style={{
                minHeight: '44px',
                minWidth: '44px',
                fontFamily: 'var(--font-body)',
                fontSize: '13px',
                fontWeight: 600,
                color: 'var(--fs-link)',
                background: 'none',
                border: 'none',
                cursor: 'pointer',
                padding: '8px 0',
              }}
            >
              שכחתי סיסמה
            </button>
          </m.div>

          {/* General error — crisp semantic surface card */}
          {generalError && (
            <m.div
              variants={staggerItem}
              role="alert"
              className="p-3.5 flex items-start gap-3"
              style={{
                background: 'var(--color-error-muted)',
                border: '1px solid var(--color-error)',
                borderRadius: 'var(--radius-lg)',
              }}
            >
              <AlertCircle
                size={18}
                style={{ color: 'var(--color-error-fg)', flexShrink: 0, marginTop: '1px' }}
                aria-hidden="true"
              />
              <div className="flex-1 flex flex-col gap-1">
                <p
                  style={{
                    fontFamily: 'var(--font-body)',
                    fontSize: '14px',
                    color: 'var(--color-error-fg)',
                    lineHeight: 1.5,
                  }}
                >
                  {generalError}
                </p>
                {unconfirmedEmail && (
                  <>
                    <button
                      type="button"
                      onClick={() => void handleResend()}
                      disabled={resendStatus === 'sending' || resendStatus === 'sent'}
                      className="focus-ring self-start transition-[opacity,transform] duration-150 hover:opacity-80 active:scale-[0.98] motion-reduce:active:scale-100 disabled:hover:opacity-100 disabled:active:scale-100"
                      style={{
                        minHeight: '44px',
                        minWidth: '44px',
                        background: 'none',
                        border: 'none',
                        padding: 0,
                        fontFamily: 'var(--font-body)',
                        fontSize: '14px',
                        fontWeight: 600,
                        color:
                          resendStatus === 'sent' ? 'var(--fs-muted)' : 'var(--fs-accent-text)',
                        cursor:
                          resendStatus === 'sending' || resendStatus === 'sent'
                            ? 'default'
                            : 'pointer',
                      }}
                    >
                      {resendStatus === 'sending' ? 'שולחים…' : 'שלחו לי קישור אימות חדש'}
                    </button>
                    {/* The outcome of the resend, announced without moving focus. */}
                    <p
                      aria-live="polite"
                      style={{
                        fontFamily: 'var(--font-body)',
                        fontSize: '13px',
                        color:
                          resendStatus === 'error' ? 'var(--color-error-fg)' : 'var(--fs-muted)',
                        lineHeight: 1.5,
                        margin: 0,
                      }}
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
              </div>
            </m.div>
          )}

          {/* Cloud sign-in unavailable. Deliberately says nothing about which
              environment variables are missing: that is an operator detail and
              belongs in the console, not in a customer-facing screen. */}
          {!isSupabaseConfigured && (
            <m.div
              variants={staggerItem}
              className="p-4"
              role="status"
              style={{
                background: 'var(--fs-accent)',
                color: 'var(--color-ink-on-accent)',
                borderRadius: 12,
              }}
            >
              <p
                style={{
                  fontFamily: 'var(--font-hebrew)',
                  fontSize: '13px',
                  lineHeight: 1.5,
                }}
              >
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
            <p
              className="text-center m-0"
              style={{ fontFamily: 'var(--font-body)', fontSize: 13.5, color: 'var(--fs-muted)' }}
            >
              חדשים כאן?{' '}
              <button
                type="button"
                onClick={onSwitchToSignUp}
                className="focus-ring font-semibold hover:underline active:scale-[0.98] motion-reduce:active:scale-100"
                style={{
                  background: 'none',
                  border: 'none',
                  padding: '6px 4px',
                  minHeight: 44,
                  color: 'var(--fs-accent-text)',
                  cursor: 'pointer',
                }}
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
