/**
 * STEP: FORGOT PASSWORD
 */

import { m } from 'framer-motion';
import { Check, ChevronRight, Mail } from 'lucide-react';
import { useCallback, useState } from 'react';
import { AnnualInput } from '../../../components/ui/AnnualInput';
import { Button } from '../../../components/ui/Button';
import { useReducedMotion } from '../../../hooks/useReducedMotion';
import { authErrorMessage } from '../../../services/authErrors';
import { resetPassword } from '../../../services/supabaseAuth';
import { pageVariants, slideFromLeft, staggerContainer, staggerItem } from '../animations';
import { AuthErrorBanner } from '../components/AuthErrorBanner';
import { AuthStepHeader } from '../components/AuthStepHeader';
import { GhostLink } from '../components/GhostLink';
import { PrimaryActionRow } from '../components/PrimaryActionRow';
import '../login.css';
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

  const handleResetSubmit = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      if (loading || !validate()) return;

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
    [loading, form, validate]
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
          className="login-step-badge login-step-badge--hero size-[72px] flex items-center justify-center mb-5"
        >
          <Check size={34} aria-hidden="true" />
        </m.div>

        <m.h2
          initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={reducedMotion ? { duration: 0 } : { duration: 0.24, delay: 0.06 }}
          className="login-step-title mb-3"
        >
          הקישור נשלח
        </m.h2>

        <m.p
          initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={reducedMotion ? { duration: 0 } : { duration: 0.24, delay: 0.1 }}
          className="login-confirm-lead m-0"
        >
          שלחנו קישור לאיפוס סיסמה אל
          <br />
          <bdi dir="ltr" className="login-confirm-email">
            {form.email}
          </bdi>
        </m.p>

        <m.p
          initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={reducedMotion ? { duration: 0 } : { duration: 0.24, delay: 0.14 }}
          className="login-confirm-hint mt-3 mb-0"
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

      <form onSubmit={handleResetSubmit} noValidate className="flex flex-col flex-1">
        <m.div
          variants={staggerContainer}
          initial="initial"
          animate="animate"
          className="flex flex-col gap-5 p-5 flex-1"
        >
          <AuthStepHeader title="שכחתם את הסיסמה?" subtitle="נשלח לכם קישור לאיפוס הסיסמה במייל" />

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

          {errors.general && <AuthErrorBanner message={errors.general} />}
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
