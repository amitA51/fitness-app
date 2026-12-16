/**
 * MASTHEAD — SparkOS brand lockup
 *
 * Opened from a coach's invite (a continuation is stored, authContinuation.ts),
 * the tagline talks about the invite instead of the generic pitch, so the
 * sign-in and sign-up forms below it read as the way to the coach. The coach's
 * name cannot be shown here: before the account exists the invite row is
 * readable by its coach only.
 */

import { m } from 'framer-motion';
import { Dumbbell } from 'lucide-react';
import { useState } from 'react';
import { useReducedMotion } from '../../../hooks/useReducedMotion';
import { getPendingInviteCode, getPendingInviteRedirect } from '../../../services/authContinuation';
import '../login.css';

/** The stored invite code, only while a valid invite continuation is pending. */
function pendingInvite(): string | null {
  return getPendingInviteRedirect() ? getPendingInviteCode() : null;
}

export function Masthead() {
  const reducedMotion = useReducedMotion();
  // Read once: the login screen never changes the stored invite.
  const [inviteCode] = useState(pendingInvite);
  return (
    <m.div
      initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: -10 }}
      animate={reducedMotion ? { opacity: 1 } : { opacity: 1, y: 0 }}
      transition={reducedMotion ? { duration: 0.1 } : { duration: 0.28, ease: [0.23, 1, 0.32, 1] }}
      className="login-masthead w-full px-5 pt-7 pb-5 text-center"
    >
      {/* Unified SparkOS Brand Mark (matches DesktopSidebar) */}
      <div className="flex items-center justify-center gap-3 mb-3" aria-hidden="true">
        <div className="login-masthead-mark size-[52px] flex items-center justify-center">
          <Dumbbell size={26} strokeWidth={2.2} className="login-masthead-mark-icon" />
        </div>
      </div>

      {/* Tagline — the focal word carries the mint accent */}
      <m.p
        initial={reducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.98 }}
        animate={
          reducedMotion
            ? { opacity: 1 }
            : { opacity: 1, scale: 1, transition: { duration: 0.28, ease: [0.23, 1, 0.32, 1] } }
        }
        className="login-masthead-tagline leading-snug m-0"
      >
        {inviteCode ? (
          <>
            קוד ההזמנה <span className="login-accent-text">מהמאמן</span> מחכה לכם.
          </>
        ) : (
          <>
            כתבו סטים. ראו <span className="login-accent-text">התקדמות</span>.
          </>
        )}
      </m.p>

      {/* Brief description */}
      {inviteCode ? (
        <>
          <p className="login-masthead-sub mt-3 max-w-[300px] mx-auto">
            אחרי ההרשמה או הכניסה תחוברו למאמן אוטומטית, בלי להקליד שום קוד.
          </p>
          <p className="login-masthead-sub login-masthead-sub--code mt-2">
            קוד ההזמנה:{' '}
            <bdi dir="ltr" className="login-invite-code">
              {inviteCode}
            </bdi>
          </p>
        </>
      ) : (
        <p className="login-masthead-sub mt-3 max-w-[280px] mx-auto">
          רשמו אימונים, עקבו אחר משקלים וגלו איך הגוף שלכם מתפתח עם הזמן
        </p>
      )}
    </m.div>
  );
}
