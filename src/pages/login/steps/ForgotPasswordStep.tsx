/**
 * STEP: FORGOT PASSWORD
 */

import { m } from 'framer-motion';
import { AlertCircle, Check, ChevronRight, Mail } from 'lucide-react';
import { useCallback, useState } from 'react';
import { AnnualInput } from '../../../components/ui/AnnualInput';
import { Button } from '../../../components/ui/Button';
import { useReducedMotion } from '../../../hooks/useReducedMotion';
import { authErrorMessage } from '../../../services/authErrors';
import { resetPassword } from '../../../services/supabaseAuth';
import { pageVariants, slideFromLeft, staggerContainer, staggerItem } from '../animations';
import { GhostLink } from '../components/GhostLink';
import { PrimaryActionRow } from '../components/PrimaryActionRow';
import type { ForgotPasswordFormData, ValidationErrors } from '../types';

interface ForgotPasswordStepProps {
  onBack: () => void;
}

export function ForgotPasswordStep({ onBack }: ForgotPasswordStepProps) {
  const [form, setForm] = useState<ForgotPasswordFormData>({ email: '' });
  const [errors, setErrors] = useState<ValidationErrors>({});
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);
  const reducedMotion = useReducedMotion();

  const validate = useCallback((): boolean => {
    const newErrors: ValidationErrors = {};
    if (!form.email.trim()) {
      newErrors.email = 'אימייל הוא שדה חובה';
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email)) {
      newErrors.email = 'כתובת אימייל לא תקינה';
    }
    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  }, [form]);

  const handleSubmit = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      if (!validate()) return;

      setLoading(true);
      // finally: whatever happens below, the button must not keep spinning.
      try {
        const { error, errorKind } = await resetPassword(form.email.trim());
        if (error) {
          // The server's own text is English and was shown as-is.
          setErrors({ general: authErrorMessage(errorKind) });
          return;
        }
        setSent(true);
      } finally {
        setLoading(false);
      }
    },
    [form, validate]
  );

  if (sent) {
    return (
      <m.div
        key="reset-sent"
        {...pageVariants}
        className="flex flex-col items-center justify-center flex-1 px-5 py-8 text-center"
      >
        <m.div
          initial={reducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.94 }}
          animate={reducedMotion ? { opacity: 1 } : { opacity: 1, scale: 1 }}
          transition={
            reducedMotion ? { duration: 0 } : { type: 'spring', bounce: 0, duration: 0.3 }
          }
          className="flex items-center justify-center mb-5"
          style={{
            width: 72,
            height: 72,
            background: 'var(--fs-accent)',
            borderRadius: 18,
            boxShadow: 'var(--shadow-glow-accent)',
          }}
        >
          <Check size={34} style={{ color: 'var(--color-ink-on-accent)' }} aria-hidden="true" />
        </m.div>

        <m.h2
          initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={reducedMotion ? { duration: 0 } : { duration: 0.24, delay: 0.06 }}
          style={{
            fontFamily: 'var(--font-display)',
            fontWeight: 700,
            fontSize: '26px',
            letterSpacing: '-0.015em',
            color: 'var(--fs-ink)',
            marginBottom: '12px',
          }}
        >
          הקישור נשלח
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
          }}
        >
          שלחנו קישור לאיפוס סיסמה אל
          <br />
          <span
            dir="ltr"
            style={{ fontFamily: 'var(--font-mono)', color: 'var(--fs-ink)', fontWeight: 600 }}
          >
            {form.email}
          </span>
        </m.p>

        <m.p
          initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={reducedMotion ? { duration: 0 } : { duration: 0.24, delay: 0.14 }}
          style={{
            fontFamily: 'var(--font-body)',
            fontSize: '14px',
            color: 'var(--fs-muted)',
            lineHeight: 1.5,
            marginTop: '12px',
          }}
        >
          הקישור תקף לשעה. לא מוצאים אותו? הציצו בתיקיית הספאם.
        </m.p>

        <m.div
          initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={reducedMotion ? { duration: 0 } : { duration: 0.24, delay: 0.18 }}
          className="mt-7"
        >
          <Button variant="editorial-secondary" type="button" onClick={onBack} fullWidth={false}>
            חזרה להתחברות
          </Button>
        </m.div>
      </m.div>
    );
  }

  return (
    <m.div key="forgot" {...slideFromLeft} className="flex flex-col">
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
              שכחתם את הסיסמה?
            </h2>
            <p
              style={{
                fontFamily: 'var(--font-body)',
                fontSize: '14px',
                color: 'var(--fs-muted)',
                marginTop: '8px',
                lineHeight: 1.5,
              }}
            >
              נשלח לכם קישור לאיפוס הסיסמה במייל
            </p>
          </m.div>

          <m.div variants={staggerItem}>
            <AnnualInput
              label="דוא״ל"
              type="email"
              inputMode="email"
              value={form.email}
              onChange={(val) => {
                setForm((f) => ({ ...f, email: val }));
                if (errors.email || errors.general) setErrors({});
              }}
              placeholder="name@example.co.il"
              icon={<Mail size={16} aria-hidden="true" />}
              error={errors.email}
              autoComplete="email"
              autoFocus
            />
          </m.div>

          {errors.general && (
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
                size={16}
                style={{ color: 'var(--color-error-fg)', flexShrink: 0 }}
                aria-hidden="true"
              />
              <p
                style={{
                  fontFamily: 'var(--font-body)',
                  fontSize: '14px',
                  color: 'var(--color-error-fg)',
                }}
              >
                {errors.general}
              </p>
            </m.div>
          )}
        </m.div>

        <PrimaryActionRow>
          <Button
            variant="editorial"
            type="submit"
            isLoading={loading}
            disabled={loading}
            fullWidth
          >
            שליחת קישור לאיפוס
          </Button>
        </PrimaryActionRow>
      </form>
    </m.div>
  );
}
