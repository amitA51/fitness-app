/**
 * MASTHEAD — FS brand lockup
 *
 * Opened from a coach's invite (a continuation is stored, authContinuation.ts),
 * the tagline talks about the invite instead of the generic pitch, so the
 * sign-in and sign-up forms below it read as the way to the coach. The coach's
 * name cannot be shown here: before the account exists the invite row is
 * readable by its coach only.
 */

import { m } from 'framer-motion';
import { useState } from 'react';
import { useReducedMotion } from '../../../hooks/useReducedMotion';
import { getPendingInviteCode, getPendingInviteRedirect } from '../../../services/authContinuation';

/** The stored invite code, only while a valid invite continuation is pending. */
function pendingInvite(): string | null {
  return getPendingInviteRedirect() ? getPendingInviteCode() : null;
}

const taglineStyle = {
  fontFamily: '"Bricolage Grotesque", var(--font-display)',
  fontWeight: 700,
  fontSize: '28px',
  color: 'var(--fs-ink)',
  letterSpacing: '-0.02em',
  textWrap: 'balance' as const,
} as const;

const subStyle = {
  fontFamily: 'var(--font-body)',
  fontSize: '14px',
  // fs-muted, not text-on-navy — this masthead sits on fs-bg, which is
  // LIGHT in light mode (text-on-navy made the line invisible there)
  color: 'var(--fs-muted)',
  lineHeight: 1.5,
} as const;

export function Masthead() {
  const reducedMotion = useReducedMotion();
  // Read once: the login screen never changes the stored invite.
  const [inviteCode] = useState(pendingInvite);
  return (
    <m.div
      initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: -10 }}
      animate={reducedMotion ? { opacity: 1 } : { opacity: 1, y: 0 }}
      transition={reducedMotion ? { duration: 0.1 } : { duration: 0.28, ease: [0.23, 1, 0.32, 1] }}
      className="w-full px-5 pt-7 pb-5 text-center"
      style={{
        background: 'var(--fs-bg)',
        paddingTop: 'max(28px, calc(env(safe-area-inset-top, 0px) + 18px))',
      }}
    >
      {/* FS Brand Mark */}
      <div className="flex items-center justify-center gap-3 mb-3">
        <div
          className="w-13 h-13 flex items-center justify-center"
          style={{
            width: 52,
            height: 52,
            background: 'var(--fs-accent)',
            borderRadius: 14,
            boxShadow: 'var(--shadow-glow-accent), inset 0 0.5px 0 var(--fs-surface-shine-subtle)',
          }}
        >
          <span
            style={{
              fontFamily: '"Bricolage Grotesque", var(--font-display)',
              fontWeight: 700,
              fontSize: '25px',
              // ink-on-accent, not fs-heading — fs-heading is near-white in dark
              // mode and vanishes on the bright mint accent block
              color: 'var(--color-ink-on-accent)',
              lineHeight: 1,
            }}
          >
            FS
          </span>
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
        className="leading-snug m-0"
        style={taglineStyle}
      >
        {inviteCode ? (
          <>
            קוד ההזמנה <span style={{ color: 'var(--fs-accent-text)' }}>מהמאמן</span> מחכה לכם.
          </>
        ) : (
          <>
            כתבו סטים. ראו <span style={{ color: 'var(--fs-accent-text)' }}>התקדמות</span>.
          </>
        )}
      </m.p>

      {/* Brief description */}
      {inviteCode ? (
        <>
          <p className="mt-3 max-w-[300px] mx-auto" style={subStyle}>
            אחרי ההרשמה או הכניסה תחוברו למאמן אוטומטית, בלי להקליד שום קוד.
          </p>
          <p className="mt-2" style={{ ...subStyle, fontSize: '13px' }}>
            קוד ההזמנה:{' '}
            <bdi
              dir="ltr"
              style={{ fontFamily: 'var(--font-mono)', color: 'var(--fs-ink)', fontWeight: 600 }}
            >
              {inviteCode}
            </bdi>
          </p>
        </>
      ) : (
        <p className="mt-3 max-w-[280px] mx-auto" style={subStyle}>
          רשמו אימונים, עקבו אחר משקלים וגלו איך הגוף שלכם מתפתח עם הזמן
        </p>
      )}
    </m.div>
  );
}
