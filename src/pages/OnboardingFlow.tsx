/**
 * Onboarding Flow - Mobile-optimized multi-step wizard for new users
 *
 * Who are you → goal → what you train → experience/days/length → where you
 * train → about you → the first workout. Every question is optional except the
 * name; "הבא" with nothing picked skips a screen. A coach-to-be answers only
 * who-are-you and the name; a trainee with an invite code ends at /join.
 * Every answer has a consumer — see the comment block in onboarding/types.ts.
 *
 * Mobile-First Design Principles Applied:
 * - Minimum touch targets: 48px (iOS) / 48dp (Android)
 * - Thumb zone: Primary CTAs at bottom
 * - Safe area handling for notched devices
 * - No horizontal scrolling
 * - Optimized typography for readability
 * - Smooth animations with reduced-motion support
 */

import { AnimatePresence, MotionConfig, m } from 'framer-motion';
import { ChevronLeft, ChevronRight } from 'lucide-react';
// RTL direction note: in Hebrew, "forward/next" points LEFT and "back" points
// RIGHT. Back button uses ChevronRight; the next/finish CTA uses ChevronLeft.
import { useEffect, useId, useMemo, useRef, useState } from 'react';

import { postOnboardingDestination, setPostOnboardingPath } from '../appOnboarding';
import { Button } from '../components/ui/Button';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { getBuiltInWorkoutTemplates } from '../data/builtInWorkoutTemplates';
import { useMotionConfigMode } from '../hooks/useReducedMotion';
import { type FirstWorkoutPick, pickFirstWorkout } from '../services/trainingProfile';
import { JoinedCoachLine } from './onboarding/components/JoinedCoachLine';
import { OnboardingDesktopRail } from './onboarding/components/OnboardingDesktopRail';
import { ProgressDots } from './onboarding/components/ProgressDots';
import { answersFrom, routeForPick } from './onboarding/firstWorkout';
import { EquipmentStep } from './onboarding/steps/EquipmentStep';
import { FirstWorkoutStep } from './onboarding/steps/FirstWorkoutStep';
import { GoalsStep } from './onboarding/steps/GoalsStep';
import { InterestsStep } from './onboarding/steps/InterestsStep';
import { ProfileStep } from './onboarding/steps/ProfileStep';
import { ScheduleStep } from './onboarding/steps/ScheduleStep';
import { WhoStep } from './onboarding/steps/WhoStep';
import type { OnboardingData, OnboardingProps, OnboardingStepId } from './onboarding/types';
import { useOnboardingWizard } from './onboarding/useOnboardingWizard';

// Re-export types for consumers
export type { OnboardingData, OnboardingProps } from './onboarding/types';

interface OnboardingStepContentProps {
  stepId: OnboardingStepId;
  data: OnboardingData;
  direction: number;
  pick: FirstWorkoutPick | null;
  starting: boolean;
  onChange: (updates: Partial<OnboardingData>) => void;
  onSelectGoal: (goal: OnboardingData['primaryGoal']) => void;
  onStart: () => void;
  onLater: () => void;
  onBack: () => void;
}

/** Named step router component for clean reconciliation under AnimatePresence. */
function OnboardingStepContent({
  stepId,
  data,
  direction,
  pick,
  starting,
  onChange,
  onSelectGoal,
  onStart,
  onLater,
  onBack,
}: OnboardingStepContentProps) {
  switch (stepId) {
    case 'who':
      return <WhoStep data={data} onChange={onChange} direction={direction} />;
    case 'goals':
      return <GoalsStep data={data} onSelect={onSelectGoal} direction={direction} />;
    case 'interests':
      return <InterestsStep data={data} onChange={onChange} direction={direction} />;
    case 'schedule':
      return <ScheduleStep data={data} onChange={onChange} direction={direction} />;
    case 'equipment':
      return <EquipmentStep data={data} onChange={onChange} direction={direction} />;
    case 'about':
      return <ProfileStep data={data} onChange={onChange} direction={direction} />;
    case 'first-workout':
      return (
        <FirstWorkoutStep
          pick={pick}
          name={data.name}
          busy={starting}
          onStart={onStart}
          onLater={onLater}
          onBack={onBack}
          direction={direction}
        />
      );
    default:
      return null;
  }
}

export default function OnboardingFlow({
  onComplete,
  onSkip,
  joinedCoach = null,
}: OnboardingProps) {
  const {
    currentStep,
    stepId,
    activeSteps,
    data,
    direction,
    updateData,
    goNext,
    goBack,
    canProceed,
    validationHint,
  } = useOnboardingWizard(onComplete, joinedCoach);
  const [showSkipConfirm, setShowSkipConfirm] = useState(false);
  // True while "התחילו עכשיו" resolves the template's stored id (IndexedDB).
  const [starting, setStarting] = useState(false);
  const hintId = useId();
  const stepPanelRef = useRef<HTMLDivElement>(null);
  const prevStepRef = useRef(stepId);
  // Onboarding mounts its own MotionConfig, so it needs the combined
  // OS + in-app reduced-motion signal explicitly.
  const motionConfigMode = useMotionConfigMode();

  const hint = validationHint();
  const isEndScreen = stepId === 'first-workout';
  const isLastStep = currentStep === activeSteps.length - 1;
  // The end screen is not a question: the dots count questions only.
  const questionCount = activeSteps.filter((s) => s.id !== 'first-workout').length;

  // Live workout recommendation updates as the user answers so the desktop
  // side rail can show their tailored first workout taking shape in real time.
  const previewPick = useMemo(
    () =>
      data.persona === 'coach'
        ? null
        : pickFirstWorkout(answersFrom(data), getBuiltInWorkoutTemplates()),
    [data]
  );
  const pick = isEndScreen ? previewPick : null;

  // Move keyboard & screen-reader focus to the new step heading on step transitions.
  useEffect(() => {
    if (prevStepRef.current === stepId) return;
    prevStepRef.current = stepId;
    const rafId = window.requestAnimationFrame(() => {
      const heading = stepPanelRef.current?.querySelector<HTMLElement>('[data-step-heading]');
      heading?.focus({ preventScroll: true });
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [stepId]);

  // Keyboard navigation: Enter advances when ready; Alt+ArrowRight (RTL back)
  // and Alt+ArrowLeft (RTL next) step cleanly without trapping text inputs.
  useEffect(() => {
    if (isEndScreen || showSkipConfirm) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey) {
        if (e.key === 'ArrowRight' && currentStep > 0) {
          e.preventDefault();
          goBack();
          return;
        }
        if (e.key === 'ArrowLeft' && canProceed()) {
          e.preventDefault();
          if (isLastStep) {
            setPostOnboardingPath(postOnboardingDestination(data, joinedCoach));
          }
          goNext();
          return;
        }
      }
      if (e.key !== 'Enter' || e.shiftKey || e.ctrlKey || e.metaKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (tag === 'button' || tag === 'textarea' || tag === 'a') return;
      if (!canProceed()) return;
      e.preventDefault();
      if (isLastStep) {
        setPostOnboardingPath(postOnboardingDestination(data, joinedCoach));
        goNext();
      } else {
        goNext();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    isEndScreen,
    showSkipConfirm,
    currentStep,
    goBack,
    canProceed,
    isLastStep,
    data,
    joinedCoach,
    goNext,
  ]);

  // Where a finish lands: /my-coach for a trainee already linked to a coach,
  // /join?code= for an invite code, home otherwise. Pre-seeded BEFORE the
  // finish so the BrowserRouter that mounts right after reads it
  // (setPostOnboardingPath).
  const finish = (updates?: Partial<OnboardingData>) => {
    setPostOnboardingPath(postOnboardingDestination({ ...data, ...updates }, joinedCoach));
    goNext(updates);
  };

  // A goal-card tap answers and advances in one action (single-tap kept).
  const handleGoalSelected = (primaryGoal: OnboardingData['primaryGoal']) => {
    goNext({ primaryGoal });
  };

  const handleStart = async () => {
    if (!pick || starting) return;
    setStarting(true);
    const route = await routeForPick(pick);
    setPostOnboardingPath(route);
    goNext();
  };

  const handleNext = () => {
    if (isLastStep) finish();
    else goNext();
  };

  const handleLater = () => {
    finish();
  };

  return (
    <MotionConfig reducedMotion={motionConfigMode}>
      <div
        className="fixed inset-0 min-h-screen min-h-[100dvh] z-overlay flex flex-col"
        style={{
          background: 'var(--fs-bg)',
        }}
        dir="rtl"
      >
        {/* Top row: skip on every question screen (the end screen has its own
            "אחר כך"), and for a trainee who joined a coach, the line that says
            so, on every screen. */}
        {(!isEndScreen || joinedCoach) && (
          <div className="absolute top-0 inset-x-0 z-10 pt-[calc(0.75rem+env(safe-area-inset-top))] px-4 lg:px-8">
            <div className="w-full lg:max-w-5xl mx-auto flex items-center gap-3">
              {!isEndScreen && (
                <button
                  type="button"
                  onClick={() => setShowSkipConfirm(true)}
                  className="focus-ring shrink-0 rounded-xl hover:bg-[var(--fs-overlay-hover)] hover:text-[var(--fs-ink)] active:scale-[0.97] motion-reduce:active:scale-100 transition-[background-color,color,transform] duration-150"
                  style={{
                    fontFamily: 'var(--font-body)',
                    fontSize: 14,
                    fontWeight: 600,
                    color: 'var(--fs-muted)',
                    background: 'none',
                    border: 'none',
                    cursor: 'pointer',
                    minHeight: '44px',
                    minWidth: '44px',
                    paddingInline: 12,
                  }}
                >
                  דלגו
                </button>
              )}
              {joinedCoach && (
                <div className="ms-auto min-w-0">
                  <JoinedCoachLine name={joinedCoach.name} />
                </div>
              )}
            </div>
          </div>
        )}

        {/* Content + desktop live-preview side rail */}
        <div className="flex-1 overflow-hidden pt-[calc(3.75rem+env(safe-area-inset-top))] lg:pt-20 lg:pb-8 lg:px-8 w-full lg:max-w-5xl mx-auto flex flex-col lg:grid lg:grid-cols-12 lg:gap-8 lg:items-stretch">
          <div className="hidden lg:flex lg:col-span-4 lg:flex-col">
            <OnboardingDesktopRail
              activeSteps={activeSteps}
              currentStep={currentStep}
              data={data}
              previewPick={previewPick}
            />
          </div>

          <div
            ref={stepPanelRef}
            className="flex-1 flex flex-col overflow-hidden w-full max-w-xl mx-auto lg:max-w-none lg:col-span-8 lg:rounded-3xl lg:p-6 lg:bg-[var(--fs-surface)] lg:border lg:border-[var(--color-border)] lg:shadow-[var(--shadow-elevated)]"
          >
            {/* RTL-safe step progress bar filling from inline-start */}
            {!isEndScreen && <ProgressDots currentStep={currentStep} totalSteps={questionCount} />}

            <div className="flex-1 overflow-hidden">
              <AnimatePresence mode="sync" initial={false}>
                <OnboardingStepContent
                  key={stepId}
                  stepId={stepId}
                  data={data}
                  direction={direction}
                  pick={pick}
                  starting={starting}
                  onChange={updateData}
                  onSelectGoal={handleGoalSelected}
                  onStart={handleStart}
                  onLater={handleLater}
                  onBack={goBack}
                />
              </AnimatePresence>
            </div>

            {/* Navigation - thumb zone optimized. The end screen renders its own. */}
            {!isEndScreen && (
              <div
                className="px-4 pb-4 pt-2 w-full"
                style={{ paddingBottom: 'calc(1rem + env(safe-area-inset-bottom))' }}
              >
                {/* Validation hint — explains why "הבא" is disabled. Polite live
                    region so screen readers announce the requirement when it changes. */}
                <div aria-live="polite" className="min-h-[20px] mb-2 px-1">
                  {hint && (
                    <m.p
                      id={hintId}
                      initial={{ opacity: 0, y: -4 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.16, ease: [0.23, 1, 0.32, 1] }}
                      style={{
                        fontFamily: 'var(--font-body)',
                        fontSize: 13,
                        color: 'var(--fs-muted)',
                        textAlign: 'center',
                        margin: 0,
                      }}
                    >
                      {hint}
                    </m.p>
                  )}
                </div>
                <div className="flex items-center gap-3">
                  {currentStep > 0 && (
                    <Button
                      variant="secondary"
                      onClick={goBack}
                      aria-label="חזרה לשלב הקודם"
                      className="shrink-0 !px-0"
                      style={{
                        width: 56,
                        height: 56,
                        minHeight: 56,
                        borderRadius: 'var(--radius-full)',
                      }}
                    >
                      <ChevronRight size={24} className="ltr:rotate-180" aria-hidden="true" />
                    </Button>
                  )}
                  <Button
                    variant="editorial"
                    onClick={handleNext}
                    disabled={!canProceed()}
                    aria-describedby={hint ? hintId : undefined}
                    fullWidth
                    className="flex-1"
                    style={{ minHeight: '56px', height: '56px' }}
                  >
                    {isLastStep ? 'סיום' : 'הבא'}
                    <ChevronLeft size={22} className="ltr:rotate-180" aria-hidden="true" />
                  </Button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      <ConfirmDialog
        isOpen={showSkipConfirm}
        variant="warning"
        title="לדלג בינתיים?"
        description='אפשר להשלים את הפרטים בכל רגע בהגדרות, במקטע "פרטים אישיים".'
        confirmLabel="דלגו"
        cancelLabel="נמשיך"
        onConfirm={() => {
          setShowSkipConfirm(false);
          // An invite code typed before skipping still reaches /join, and a
          // joined trainee still lands on /my-coach.
          setPostOnboardingPath(postOnboardingDestination(data, joinedCoach));
          // Thread the partial wizard data through so whatever the user already
          // typed is preserved (the dialog promises they can finish later).
          onSkip(data);
        }}
        onCancel={() => setShowSkipConfirm(false)}
      />
    </MotionConfig>
  );
}
