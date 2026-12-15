import { m } from 'framer-motion';
import { MailOpen } from 'lucide-react';
import { useCallback, useEffect, useReducer } from 'react';
import { Button } from '../../../components/ui/Button';
import { useReducedMotion } from '../../../hooks/useReducedMotion';
import { type AuthErrorKind, authErrorMessage } from '../../../services/authErrors';
import { resendSignUpConfirmation } from '../../../services/supabaseAuth';
import { logger } from '../../../utils/logger';
import { cn } from '../../../utils/styles';
import { pageVariants } from '../animations';
import '../login.css';

const RESEND_FAILED_TEXT = 'השליחה נכשלה. נסו שוב בעוד רגע.';
// Resend throttle: block repeat taps for a short window after a successful send.
const RESEND_COOLDOWN_SECONDS = 30;
const RESEND_TICK_MS = 1000;

interface ResendState {
  cooldown: number;
  status: 'idle' | 'sending' | 'sent' | 'error';
  errorKind: AuthErrorKind | null;
}

type ResendAction =
  | { type: 'start' }
  | { type: 'sent' }
  | { type: 'error'; errorKind: AuthErrorKind | null }
  | { type: 'tick' };

function resendReducer(state: ResendState, action: ResendAction): ResendState {
  switch (action.type) {
    case 'start':
      return { ...state, status: 'sending', errorKind: null };
    case 'sent':
      return { cooldown: RESEND_COOLDOWN_SECONDS, status: 'sent', errorKind: null };
    case 'error':
      return { ...state, status: 'error', errorKind: action.errorKind };
    case 'tick':
      return { ...state, cooldown: state.cooldown <= 1 ? 0 : state.cooldown - 1 };
    default:
      return state;
  }
}

interface SignUpConfirmViewProps {
  email: string;
  onBack: () => void;
}

export function SignUpConfirmView({ email, onBack }: SignUpConfirmViewProps) {
  const reducedMotion = useReducedMotion();
  const [resend, dispatchResend] = useReducer(resendReducer, {
    cooldown: 0,
    status: 'idle',
    errorKind: null,
  });

  // Tick the resend cooldown down to zero. One interval per active cooldown.
  useEffect(() => {
    if (resend.cooldown <= 0) return;
    const timer = setInterval(() => {
      dispatchResend({ type: 'tick' });
    }, RESEND_TICK_MS);
    return () => clearInterval(timer);
  }, [resend.cooldown]);

  const handleResendConfirmation = useCallback(async () => {
    if (resend.cooldown > 0 || resend.status === 'sending') return;
    dispatchResend({ type: 'start' });
    try {
      const { error, errorKind } = await resendSignUpConfirmation(email.trim());
      if (error) {
        logger.auth.warn('Resend confirmation failed', error);
        dispatchResend({ type: 'error', errorKind });
        return;
      }
      dispatchResend({ type: 'sent' });
    } catch (err) {
      // The service does not throw; this only keeps 'sending' from sticking.
      logger.auth.warn('Resend confirmation threw', err);
      dispatchResend({ type: 'error', errorKind: 'unreachable' });
    }
  }, [email, resend.cooldown, resend.status]);

  return (
    <m.div
      key="confirm-sent"
      {...pageVariants}
      className="flex flex-col items-center justify-center flex-1 px-5 py-8 text-center"
    >
      <m.div
        initial={reducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.94 }}
        animate={reducedMotion ? { opacity: 1 } : { opacity: 1, scale: 1 }}
        transition={reducedMotion ? { duration: 0 } : { type: 'spring', bounce: 0, duration: 0.3 }}
        className="login-step-badge login-step-badge--hero size-[72px] flex items-center justify-center mb-5"
      >
        <MailOpen size={34} aria-hidden="true" />
      </m.div>

      <m.h2
        initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={reducedMotion ? { duration: 0 } : { duration: 0.24, delay: 0.06 }}
        className="login-step-title mb-3"
      >
        בדקו את המייל
      </m.h2>

      <m.p
        initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={reducedMotion ? { duration: 0 } : { duration: 0.24, delay: 0.1 }}
        className="login-confirm-lead mb-2 mt-0"
      >
        שלחנו קישור אימות אל
      </m.p>

      <m.p
        initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={reducedMotion ? { duration: 0 } : { duration: 0.24, delay: 0.14 }}
        className="login-confirm-email mb-7 mt-0"
      >
        <bdi dir="ltr">{email}</bdi>
      </m.p>

      <m.p
        initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={reducedMotion ? { duration: 0 } : { duration: 0.24, delay: 0.18 }}
        className="login-confirm-hint m-0"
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
          onClick={() => void handleResendConfirmation()}
          disabled={resend.cooldown > 0 || resend.status === 'sending'}
          className={cn(
            'login-resend-btn login-resend-btn--compact focus-ring active:scale-[0.98] motion-reduce:active:scale-100 transition-transform disabled:active:scale-100',
            resend.cooldown > 0 && 'login-resend-btn--muted',
            resend.status === 'sending' && 'login-resend-btn--sending'
          )}
        >
          {resend.status === 'sending' ? (
            'שולחים…'
          ) : resend.cooldown > 0 ? (
            <>
              שליחה חוזרת בעוד{' '}
              <span className="kinetic-number" dir="ltr">
                {resend.cooldown}
              </span>{' '}
              שנ׳
            </>
          ) : (
            'לא קיבלתם? שלחו שוב'
          )}
        </button>

        <p
          aria-live="polite"
          className={cn(
            'login-resend-status min-h-[18px]',
            resend.status === 'error' && 'login-resend-status--error'
          )}
        >
          {resend.status === 'sent'
            ? 'הקישור נשלח שוב'
            : resend.status === 'error'
              ? resend.errorKind && resend.errorKind !== 'unknown'
                ? authErrorMessage(resend.errorKind)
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
