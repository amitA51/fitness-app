/**
 * STEP: WELCOME — the first screen of a brand-new install.
 *
 * One primary action that starts onboarding as a guest, and one that takes a
 * returning user to the sign-in choice. Sign-up is offered later, after the
 * user has seen their first workout (research §2.2: plan first, account later).
 */

import { m } from 'framer-motion';
import { Dumbbell, TrendingUp, WifiOff } from 'lucide-react';
import { slideFromRight, staggerContainer, staggerItem } from '../animations';
import { PrimaryActionRow } from '../components/PrimaryActionRow';

interface WelcomeStepProps {
  onStart: () => void;
  onHaveAccount: () => void;
}

const PROOF_POINTS = [
  { icon: Dumbbell, text: 'מעקב משקלים, סטים ושיאים אישיים' },
  { icon: TrendingUp, text: 'תוכניות ותבניות מוכנות להתקדמות אמיתית' },
  { icon: WifiOff, text: 'עובד גם אופליין וכאפליקציה במחשב ובנייד' },
] as const;

export function WelcomeStep({ onStart, onHaveAccount }: WelcomeStepProps) {
  return (
    <m.div key="welcome" {...slideFromRight} className="flex flex-col flex-1">
      <m.div
        variants={staggerContainer}
        initial="initial"
        animate="animate"
        className="flex flex-col flex-1"
      >
        <m.div variants={staggerItem} className="text-center px-5 pt-5 lg:pt-6">
          <h2
            className="hidden lg:block mb-2"
            style={{
              fontFamily: 'var(--font-display)',
              fontWeight: 700,
              fontSize: 26,
              letterSpacing: '-0.02em',
              color: 'var(--fs-heading)',
              textWrap: 'balance',
              margin: '0 0 8px',
            }}
          >
            ברוכים הבאים ל-SparkOS
          </h2>
          <p
            style={{
              fontFamily: 'var(--font-body)',
              fontSize: 15.5,
              lineHeight: 1.55,
              color: 'var(--fs-ink)',
              margin: '0 auto',
              maxWidth: 360,
            }}
          >
            כמה שאלות קצרות, ואימון ראשון מחכה לכם. אין צורך להירשם עכשיו.
          </p>
        </m.div>

        {/* Concrete value bullets on mobile (desktop displays the full showcase pane) */}
        <m.ul
          variants={staggerItem}
          className="lg:hidden mt-4 px-5 space-y-2 list-none m-0 max-w-sm mx-auto w-full"
        >
          {PROOF_POINTS.map(({ icon: Icon, text }) => (
            <li
              key={text}
              className="flex items-center gap-3 px-3.5 py-2.5 rounded-xl"
              style={{
                background: 'var(--fs-bg)',
                border: '1px solid var(--color-border)',
              }}
            >
              <span
                className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0"
                style={{
                  background: 'color-mix(in srgb, var(--fs-accent) 14%, transparent)',
                  border: '1px solid color-mix(in srgb, var(--fs-accent) 26%, transparent)',
                  color: 'var(--fs-accent-text)',
                }}
                aria-hidden="true"
              >
                <Icon size={16} />
              </span>
              <span
                style={{
                  fontFamily: 'var(--font-body)',
                  fontSize: 13.5,
                  fontWeight: 500,
                  color: 'var(--fs-ink)',
                }}
              >
                {text}
              </span>
            </li>
          ))}
        </m.ul>

        {/* Pushes the actions into the thumb zone on mobile; stays compact on desktop. */}
        <div className="flex-1 min-h-4 lg:flex-none lg:h-6" aria-hidden="true" />

        <PrimaryActionRow className="flex flex-col gap-3 pb-5 lg:pb-6">
          <m.button
            variants={staggerItem}
            type="button"
            onClick={onStart}
            className="start-workout-btn focus-ring w-full active:scale-[0.98] motion-reduce:active:scale-100"
            style={{ minHeight: 56 }}
          >
            בואו נתחיל
          </m.button>
          <m.button
            variants={staggerItem}
            type="button"
            onClick={onHaveAccount}
            className="cta-secondary focus-ring w-full active:scale-[0.98] motion-reduce:active:scale-100"
            style={{ minHeight: 48 }}
          >
            כבר יש לי חשבון
          </m.button>
          <p
            className="hidden lg:block text-center text-xs pt-1 m-0"
            style={{ color: 'var(--fs-muted)', fontFamily: 'var(--font-body)' }}
          >
            מתחילים תוך דקה · שמירה מקומית מיידית, סנכרון לענן מתי שתרצו
          </p>
        </PrimaryActionRow>
      </m.div>
    </m.div>
  );
}
