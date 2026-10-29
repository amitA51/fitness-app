/**
 * STEP: WELCOME — the first screen of a brand-new install.
 *
 * One primary action that starts onboarding as a guest, and one that takes a
 * returning user to the sign-in choice. Sign-up is offered later, after the
 * user has seen their first workout (research §2.2: plan first, account later).
 */

import { m } from 'framer-motion';
import { slideFromRight, staggerContainer, staggerItem } from '../animations';
import { PrimaryActionRow } from '../components/PrimaryActionRow';

interface WelcomeStepProps {
  onStart: () => void;
  onHaveAccount: () => void;
}

export function WelcomeStep({ onStart, onHaveAccount }: WelcomeStepProps) {
  return (
    <m.div key="welcome" {...slideFromRight} className="flex flex-col flex-1">
      <m.div
        variants={staggerContainer}
        initial="initial"
        animate="animate"
        className="flex flex-col flex-1"
      >
        <m.p
          variants={staggerItem}
          className="text-center px-5 pt-8"
          style={{
            fontFamily: 'var(--font-body)',
            fontSize: 16,
            lineHeight: 1.6,
            color: 'var(--fs-ink)',
            margin: '0 auto',
            maxWidth: 360,
          }}
        >
          כמה שאלות קצרות, ואימון ראשון מחכה לכם. אין צורך להירשם עכשיו.
        </m.p>

        {/* Pushes the actions into the thumb zone. */}
        <div className="flex-1 min-h-6" aria-hidden="true" />

        <PrimaryActionRow className="flex flex-col gap-4">
          <m.button
            variants={staggerItem}
            type="button"
            onClick={onStart}
            className="start-workout-btn focus-ring w-full"
            style={{ minHeight: 56 }}
          >
            בואו נתחיל
          </m.button>
          <m.button
            variants={staggerItem}
            type="button"
            onClick={onHaveAccount}
            className="cta-secondary focus-ring w-full"
            style={{ minHeight: 48 }}
          >
            כבר יש לי חשבון
          </m.button>
        </PrimaryActionRow>
      </m.div>
    </m.div>
  );
}
