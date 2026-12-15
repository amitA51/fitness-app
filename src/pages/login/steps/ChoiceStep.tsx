/**
 * STEP: CHOICE (Sign In vs Sign Up)
 */

import { m } from 'framer-motion';
import { Lock, ShieldAlert, User } from 'lucide-react';
import { useEffect, useState } from 'react';
import { logger } from '../../../utils/logger';
import { slideFromRight, staggerItem } from '../animations';
import { ChoiceMethodCard } from '../components/ChoiceMethodCard';
import { OAuthProviderButtons } from '../components/OAuthProviderButtons';
import '../login.css';

interface ChoiceStepProps {
  onSignIn: () => void;
  onSignUp: () => void;
  onGuest: () => void;
}

export function ChoiceStep({ onSignIn, onSignUp, onGuest }: ChoiceStepProps) {
  // Data-safety nudge: if local workout data already exists (a guest who built
  // up real data), surface a one-line banner pointing at Sign-Up so the data
  // gets a home before it can be lost. Best-effort — never blocks the screen.
  const [hasLocalData, setHasLocalData] = useState(false);

  useEffect(() => {
    let cancelled = false;
    import('../../../services/sessionDb')
      .then(({ getAllWorkoutSessions }) => getAllWorkoutSessions())
      .then((sessions) => {
        if (!cancelled) setHasLocalData(sessions.length > 0);
      })
      .catch((err) => {
        logger.app.warn('ChoiceStep: local session check failed', err);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <m.div key="choice" {...slideFromRight} className="flex flex-col gap-4 px-5 py-6 lg:py-7">
      {/* Guest data-safety conversion nudge */}
      {hasLocalData && (
        <m.button
          variants={staggerItem}
          initial="initial"
          animate="animate"
          type="button"
          onClick={onSignUp}
          className="login-nudge-btn focus-ring flex items-center gap-3 text-start active:scale-[0.98] motion-reduce:active:scale-100 transition-[background-color,transform] duration-150"
        >
          <ShieldAlert size={18} className="login-accent-text shrink-0" aria-hidden="true" />
          <span className="login-nudge-text">
            אתם מתאמנים כאורח. צרו חשבון כדי לשמור את הנתונים שלכם.
          </span>
        </m.button>
      )}

      {/* Sign In Card */}
      <ChoiceMethodCard
        title="כניסה עם חשבון"
        subtitle="כבר יש חשבון?"
        icon={Lock}
        emphasis="standard"
        onSelect={onSignIn}
      />

      {/* Sign Up Card — primary path, full accent treatment */}
      <ChoiceMethodCard
        title="הרשמה"
        subtitle="יצירת חשבון חדש"
        icon={User}
        emphasis="primary"
        onSelect={onSignUp}
      />

      {/* Divider */}
      <div className="flex items-center gap-4 my-1">
        <div className="login-divider-line flex-1" />
        <span className="login-divider-text">או</span>
        <div className="login-divider-line flex-1" />
      </div>

      {/* Guest Button — quieter than the accent Sign-Up card so the data-safe
          path stays the clear primary choice (muted border + body font). */}
      <m.button
        type="button"
        variants={staggerItem}
        initial="initial"
        animate="animate"
        onClick={onGuest}
        className="login-guest-btn focus-ring w-full h-12 flex items-center justify-center gap-3 transition-ui hover:bg-[var(--fs-surface-2)] active:scale-[0.98] motion-reduce:active:scale-100"
      >
        המשיכו כאורח
      </m.button>

      <OAuthProviderButtons />
    </m.div>
  );
}
