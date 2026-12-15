// WelcomeGuideSheet — one-time first-use guidance, three paged steps on top of
// the canonical <Sheet>. Sheet (→ ModalOverlay) already provides the focus
// trap, scroll lock, Esc-to-close, backdrop dismiss and prefers-reduced-motion
// handling, so this component only owns the paging + content.
//
// Dismissal (any of: finish, skip, Esc, backdrop, close button) marks the
// welcome as seen via the context so it never auto-opens again.

import { ChevronLeft, ChevronRight } from 'lucide-react';
// RTL note: in Hebrew "next" points LEFT and "back" points RIGHT — Back uses
// ChevronRight, Next/Finish uses ChevronLeft (mirrors OnboardingFlow).
import { useCallback, useState } from 'react';
import { useGuidance } from '../../contexts/GuidanceContext';
import { Button } from '../ui/Button';
import { Sheet } from '../ui/Sheet';
import './guidance.css';
import { GUIDANCE_STEPS, WELCOME_SHEET_TITLE } from './guidanceSteps';

const TOTAL = GUIDANCE_STEPS.length;

export function WelcomeGuideSheet() {
  const { isWelcomeOpen, closeWelcomeAndMark } = useGuidance();
  const [stepIndex, setStepIndex] = useState(0);

  const dismissWelcome = useCallback(() => {
    setStepIndex(0);
    closeWelcomeAndMark();
  }, [closeWelcomeAndMark]);

  const isFirst = stepIndex === 0;
  const isLast = stepIndex === TOTAL - 1;
  const step = GUIDANCE_STEPS[stepIndex];
  if (!step) return null;
  const StepIcon = step.icon;

  const goBack = () => setStepIndex((i) => Math.max(0, i - 1));
  const goNext = () => {
    if (isLast) {
      dismissWelcome();
      return;
    }
    setStepIndex((i) => Math.min(TOTAL - 1, i + 1));
  };

  const footer = (
    <div className="welcome-guide__footer">
      {/* Step dots + counter */}
      <div className="welcome-guide__progress-row">
        <div className="welcome-guide__dots" aria-hidden="true">
          {/* Logical margin reserves the active pill's footprint in one state update;
              only visual scale/color animates per frame in the RTL inline direction. */}
          {GUIDANCE_STEPS.map((s, i) => {
            const isActive = i === stepIndex;
            return (
              <span
                key={s.title}
                className="welcome-guide__dot-slot"
                data-active={isActive ? 'true' : undefined}
              >
                <span className="welcome-guide__dot-fill" />
              </span>
            );
          })}
        </div>
        <output
          dir="ltr"
          className="welcome-guide__counter kinetic-number"
          aria-label={`שלב ${stepIndex + 1} מתוך ${TOTAL}`}
        >
          {stepIndex + 1} / {TOTAL}
        </output>
      </div>

      {/* Navigation row */}
      <div className="welcome-guide__actions">
        {!isFirst && (
          <Button
            variant="secondary"
            onClick={goBack}
            aria-label="חזרה לשלב הקודם"
            className="shrink-0"
          >
            <ChevronRight size={18} aria-hidden="true" />
            חזרה
          </Button>
        )}
        <Button variant="primary" onClick={goNext} fullWidth className="flex-1">
          {isLast ? 'הבנתי, בואו נתחיל' : 'הבא'}
          {!isLast && <ChevronLeft size={18} aria-hidden="true" />}
        </Button>
      </div>

      {/* Skip — present on every step, low emphasis */}
      <Button variant="ghost" onClick={dismissWelcome} fullWidth>
        דילוג
      </Button>
    </div>
  );

  return (
    <Sheet
      isOpen={isWelcomeOpen}
      onClose={dismissWelcome}
      title={WELCOME_SHEET_TITLE}
      ariaLabel={WELCOME_SHEET_TITLE}
      footer={footer}
    >
      <div className="welcome-guide__body">
        <div aria-hidden="true" className="welcome-guide__badge">
          <StepIcon size={34} strokeWidth={2} aria-hidden="true" />
        </div>

        <h3 className="welcome-guide__title">{step.title}</h3>
        <p className="welcome-guide__copy">{step.body}</p>
      </div>
    </Sheet>
  );
}

export default WelcomeGuideSheet;
