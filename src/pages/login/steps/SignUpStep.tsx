/**
 * STEP: SIGN UP (NEW USER)
 */

import { m } from 'framer-motion';
import { AlertCircle, Check, ChevronRight, Mail, MailOpen, User, UserPlus } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { AnnualInput } from '../../../components/ui/AnnualInput';
import { AnnualPasswordInput } from '../../../components/ui/AnnualPasswordInput';
import { Button } from '../../../components/ui/Button';
import { useReducedMotion } from '../../../hooks/useReducedMotion';
import { type AuthErrorKind, authErrorMessage } from '../../../services/authErrors';
import {
  passwordRuleError,
  resendSignUpConfirmation,
  signUp,
} from '../../../services/supabaseAuth';
import { logger } from '../../../utils/logger';
import { pageVariants, slideFromRight, staggerContainer, staggerItem } from '../animations';
import { GhostLink } from '../components/GhostLink';
import { PrimaryActionRow } from '../components/PrimaryActionRow';
import type { SignUpFormData, ValidationErrors } from '../types';

interface SignUpStepProps {
  onBack: () => void;
  /** The account is ready and signed in — same exit as a successful sign-in. */
  onSuccess: () => void;
  onSwitchToSignIn?: () => void;
  isSupabaseConfigured: boolean;
}

const RESEND_FAILED_TEXT = 'השליחה נכשלה. נסו שוב בעוד רגע.';

// Resend throttle: block repeat taps for a short window after a successful send.
const RESEND_COOLDOWN_SECONDS = 30;
const RESEND_TICK_MS = 1000;

export function SignUpStep({
  onBack,
  onSuccess,
  onSwitchToSignIn,
  isSupabaseConfigured,
}: SignUpStepProps) {
  const [form, setForm] = useState<SignUpFormData>({
    fullName: '',
    email: '',
    password: '',
    confirmPassword: '',
    showPassword: false,
    showConfirmPassword: false,
  });
  const [errors, setErrors] = useState<ValidationErrors>({});
  const [loading, setLoading] = useState(false);
  const [generalError, setGeneralError] = useState('');
  const [confirmSent, setConfirmSent] = useState(false);
  // Resend recovery for the confirm dead-end: a short cooldown throttles repeat
  // taps; `resendStatus` drives an aria-live confirmation/error line.
  const [resendCooldown, setResendCooldown] = useState(0);
  const [resendStatus, setResendStatus] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle');
  const [resendErrorKind, setResendErrorKind] = useState<AuthErrorKind | null>(null);
  const reducedMotion = useReducedMotion();

  const validate = useCallback((): boolean => {
    const newErrors: ValidationErrors = {};
    if (!form.fullName.trim()) {
      newErrors.fullName = 'שם מלא הוא שדה חובה';
    } else if (form.fullName.trim().length < 2) {
      newErrors.fullName = 'שם חייב להכיל לפחות 2 תווים';
    }
    if (!form.email.trim()) {
      newErrors.email = 'אימייל הוא שדה חובה';
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email)) {
      newErrors.email = 'כתובת אימייל לא תקינה';
    }
    if (!form.password) {
      newErrors.password = 'סיסמה היא שדה חובה';
    } else {
      // The same rule the password-reset page applies, so an account is never
      // created with a password it could not be reset to.
      const ruleError = passwordRuleError(form.password);
      if (ruleError) newErrors.password = ruleError;
    }
    if (!form.confirmPassword) {
      newErrors.confirmPassword = 'נא לאמת את הסיסמה';
    } else if (form.password !== form.confirmPassword) {
      newErrors.confirmPassword = 'הסיסמאות אינן תואמות';
    }
    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  }, [form]);

  const handleSubmit = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      if (!validate()) return;

      if (!isSupabaseConfigured) {
        setGeneralError('ההרשמה אינה זמינה כרגע. אפשר להמשיך במצב אורח ולהירשם מאוחר יותר.');
        return;
      }

      setLoading(true);
      setGeneralError('');

      // finally: whatever happens below, the button must not keep spinning.
      try {
        const { session, error, errorKind } = await signUp(form.email.trim(), form.password, {
          full_name: form.fullName.trim(),
        });
        if (error) {
          if (errorKind === 'unknown') logger.auth.warn('Unrecognized sign-up error', error);
          setGeneralError(authErrorMessage(errorKind));
          return;
        }
        // A project that confirms addresses automatically signs the user in
        // right away and sends no email at all — "check your inbox" with a
        // resend button would be a dead end. Only a sign-up WITHOUT a session
        // genuinely waits on the confirmation link.
        if (session) {
          onSuccess();
          return;
        }
        setConfirmSent(true);
      } finally {
        setLoading(false);
      }
    },
    [form, validate, isSupabaseConfigured, onSuccess]
  );

  // Tick the resend cooldown down to zero. One interval per active cooldown.
  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = setInterval(() => {
      setResendCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, RESEND_TICK_MS);
    return () => clearInterval(timer);
  }, [resendCooldown]);

  const handleResend = useCallback(async () => {
    if (resendCooldown > 0 || resendStatus === 'sending') return;
    setResendStatus('sending');
    setResendErrorKind(null);
    try {
      const { error, errorKind } = await resendSignUpConfirmation(form.email.trim());
      if (error) {
        logger.auth.warn('Resend confirmation failed', error);
        setResendErrorKind(errorKind);
        setResendStatus('error');
        return;
      }
      setResendStatus('sent');
      setResendCooldown(RESEND_COOLDOWN_SECONDS);
    } catch (err) {
      // The service does not throw; this only keeps 'sending' from sticking.
      logger.auth.warn('Resend confirmation threw', err);
      setResendErrorKind('unreachable');
      setResendStatus('error');
    }
  }, [form.email, resendCooldown, resendStatus]);

  if (confirmSent) {
    return (
      <m.div
        key="confirm-sent"
        {...pageVariants}
        className="flex flex-col items-center justify-center flex-1 px-5 py-8 text-center"
      >
        <m.div
          initial={reducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.94 }}
          animate={reducedMotion ? { opacity: 1 } : { opacity: 1, scale: 1 }}
          transition={
            reducedMotion ? { duration: 0 } : { type: 'spring', bounce: 0, duration: 0.3 }
          }
          className="w-18 h-18 flex items-center justify-center mb-5"
          style={{
            width: 72,
            height: 72,
            background: 'var(--fs-accent)',
            borderRadius: 18,
            boxShadow: 'var(--shadow-glow-accent)',
          }}
        >
          <MailOpen size={34} style={{ color: 'var(--color-ink-on-accent)' }} aria-hidden="true" />
        </m.div>

        <m.h2
          initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={reducedMotion ? { duration: 0 } : { duration: 0.24, delay: 0.06 }}
          style={{
            fontFamily: 'var(--font-display)',
            fontWeight: 700,
            fontSize: '26px',
            color: 'var(--fs-ink)',
            letterSpacing: '-0.015em',
            marginBottom: '12px',
          }}
        >
          בדקו את המייל
        </m.h2>

        <m.p
          initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={reducedMotion ? { duration: 0 } : { duration: 0.24, delay: 0.1 }}
          style={{
            fontFamily: 'var(--font-body)',
            fontSize: '15px',
            color: 'var(--fs-muted)',
            lineHeight: 1.6,
            marginBottom: '8px',
          }}
        >
          שלחנו קישור אימות אל
        </m.p>

        <m.p
          initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={reducedMotion ? { duration: 0 } : { duration: 0.24, delay: 0.14 }}
          style={{
            fontFamily: 'var(--font-mono)',
            fontSize: '13px',
            color: 'var(--fs-ink)',
            fontWeight: 600,
            marginBottom: '28px',
            wordBreak: 'break-all',
          }}
        >
          <span dir="ltr">{form.email}</span>
        </m.p>

        <m.p
          initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={reducedMotion ? { duration: 0 } : { duration: 0.24, delay: 0.18 }}
          style={{
            fontFamily: 'var(--font-body)',
            fontSize: '14px',
            color: 'var(--fs-muted)',
            lineHeight: 1.5,
          }}
        >
          לחצו על הקישור במייל כדי להפעיל את החשבון. לא מוצאים אותו? הציצו בתיקיית הספאם.
        </m.p>

        {/* Resend recovery — for an email that never arrived. aria-live so the
            screen reader announces the confirmation/error without a visual jump. */}
        <m.div
          initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={reducedMotion ? { duration: 0 } : { duration: 0.24, delay: 0.22 }}
          className="mt-7 w-full flex flex-col items-center gap-3"
        >
          <button
            type="button"
            onClick={handleResend}
            disabled={resendCooldown > 0 || resendStatus === 'sending'}
            className="focus-ring active:scale-[0.98] motion-reduce:active:scale-100 transition-transform disabled:active:scale-100"
            style={{
              minHeight: '44px',
              minWidth: '44px',
              paddingInline: '8px',
              background: 'none',
              border: 'none',
              cursor: resendCooldown > 0 || resendStatus === 'sending' ? 'default' : 'pointer',
              fontFamily: 'var(--font-body)',
              fontSize: '13px',
              fontWeight: 600,
              color: resendCooldown > 0 ? 'var(--fs-muted)' : 'var(--fs-accent-text)',
              opacity: resendStatus === 'sending' ? 0.6 : 1,
            }}
          >
            {resendStatus === 'sending' ? (
              'שולחים…'
            ) : resendCooldown > 0 ? (
              <>
                שליחה חוזרת בעוד{' '}
                <span className="kinetic-number" dir="ltr">
                  {resendCooldown}
                </span>{' '}
                שנ׳
              </>
            ) : (
              'לא קיבלתם? שלחו שוב'
            )}
          </button>

          <p
            aria-live="polite"
            className="min-h-[18px]"
            style={{
              fontFamily: 'var(--font-body)',
              fontSize: '13px',
              color: resendStatus === 'error' ? 'var(--color-error-fg)' : 'var(--fs-muted)',
              margin: 0,
            }}
          >
            {resendStatus === 'sent'
              ? 'הקישור נשלח שוב'
              : resendStatus === 'error'
                ? resendErrorKind && resendErrorKind !== 'unknown'
                  ? authErrorMessage(resendErrorKind)
                  : RESEND_FAILED_TEXT
                : ''}
          </p>

          <Button variant="editorial-secondary" type="button" onClick={onBack} fullWidth={false}>
            חזרה
          </Button>
        </m.div>
      </m.div>
    );
  }

  return (
    <m.div key="signup" {...slideFromRight} className="flex flex-col">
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
            {/* Icon badge — critically damped, starts from scale(0.94) */}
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
              <UserPlus
                size={23}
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
              חשבון חדש
            </h2>
            <p
              style={{
                fontFamily: 'var(--font-body)',
                fontSize: '14px',
                color: 'var(--fs-muted)',
                margin: '6px 0 0',
              }}
            >
              כמה פרטים ומתחילים
            </p>
          </m.div>

          {/* Chapter-style section marker */}
          <m.div variants={staggerItem} className="flex items-center gap-3 mt-1">
            <span
              style={{
                fontFamily: 'var(--font-body)',
                fontSize: '11.5px',
                fontWeight: 700,
                color: 'var(--fs-muted)',
              }}
            >
              פרופיל
            </span>
            <div className="flex-1" style={{ height: '1px', background: 'var(--color-border)' }} />
          </m.div>

          <m.div variants={staggerItem}>
            <AnnualInput
              label="שם מלא"
              type="text"
              value={form.fullName}
              onChange={(val) => {
                setForm((f) => ({ ...f, fullName: val }));
                if (errors.fullName) setErrors((prev) => ({ ...prev, fullName: undefined }));
                if (generalError) setGeneralError('');
              }}
              placeholder="ישראל ישראלי"
              icon={<User size={16} aria-hidden="true" />}
              error={errors.fullName}
              autoComplete="name"
              enterKeyHint="next"
              autoFocus
            />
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
            />
          </m.div>

          {/* Password section */}
          <m.div variants={staggerItem} className="flex items-center gap-3 mt-1">
            <span
              style={{
                fontFamily: 'var(--font-body)',
                fontSize: '11.5px',
                fontWeight: 700,
                color: 'var(--fs-muted)',
              }}
            >
              אבטחה
            </span>
            <div className="flex-1" style={{ height: '1px', background: 'var(--color-border)' }} />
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
              placeholder="לפחות 8 תווים, אות וספרה"
              error={errors.password}
              autoComplete="new-password"
              enterKeyHint="next"
              showStrength
            />
            {form.password.length > 0 && (
              <ul
                aria-label="דרישות סיסמה"
                className="flex flex-wrap gap-x-4 gap-y-1.5 mt-2.5 px-1 list-none m-0"
              >
                {[
                  { ok: form.password.length >= 8, label: 'לפחות 8 תווים' },
                  { ok: /[a-zA-Z\u0590-\u05FF]/.test(form.password), label: 'אות אחת' },
                  { ok: /[0-9]/.test(form.password), label: 'ספרה אחת' },
                ].map((rule) => (
                  <li
                    key={rule.label}
                    className="inline-flex items-center gap-1.5 text-xs"
                    style={{
                      fontFamily: 'var(--font-body)',
                      fontWeight: rule.ok ? 600 : 400,
                      color: rule.ok ? 'var(--fs-accent-text)' : 'var(--fs-muted)',
                    }}
                  >
                    <Check
                      size={12}
                      strokeWidth={rule.ok ? 3 : 2}
                      style={{ opacity: rule.ok ? 1 : 0.4 }}
                      aria-hidden="true"
                    />
                    {rule.label}
                  </li>
                ))}
              </ul>
            )}
          </m.div>

          <m.div variants={staggerItem}>
            <AnnualPasswordInput
              label="אישור סיסמה"
              value={form.confirmPassword}
              onChange={(val) => {
                setForm((f) => ({ ...f, confirmPassword: val }));
                if (errors.confirmPassword)
                  setErrors((prev) => ({ ...prev, confirmPassword: undefined }));
                if (generalError) setGeneralError('');
              }}
              placeholder="הקלידו שוב את הסיסמה"
              error={errors.confirmPassword}
              autoComplete="new-password"
              enterKeyHint="go"
            />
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
            יצירת חשבון
          </Button>
          {onSwitchToSignIn && (
            <p
              className="text-center m-0"
              style={{ fontFamily: 'var(--font-body)', fontSize: 13.5, color: 'var(--fs-muted)' }}
            >
              כבר יש חשבון?{' '}
              <button
                type="button"
                onClick={onSwitchToSignIn}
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
                התחברות
              </button>
            </p>
          )}
        </PrimaryActionRow>
      </form>
    </m.div>
  );
}
