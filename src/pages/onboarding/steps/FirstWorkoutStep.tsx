import { m } from 'framer-motion';
import { ChevronRight, Clock, Dumbbell, ListChecks, Play } from 'lucide-react';
import { useId, useMemo, useState } from 'react';
import { ActivityIcon } from '../../../components/cardio/ActivityIcon';
import { getBuiltInWorkoutTemplates } from '../../../data/builtInWorkoutTemplates';
import { isSupabaseConfigured } from '../../../lib/supabase';
import type { FirstWorkoutPick } from '../../../services/trainingProfile';
import { cardioActivityConfig } from '../../../utils/cardio/activities';
import { isGuestDevice, requestSignUpForm } from '../../login/firstLaunch';
import { StepFrame } from '../components/Choice';
import { StepHeader } from '../components/ProgressDots';
import '../onboarding.css';

interface FirstWorkoutStepProps {
  /** null = no built-in template to offer; only "אחר כך" is shown. */
  pick: FirstWorkoutPick | null;
  /** Greets by the name just typed, when there is one. */
  name: string;
  busy: boolean;
  onStart: () => void;
  onLater: () => void;
  onBack: () => void;
  direction?: number;
}

/**
 * The end of onboarding is a workout to start, not a recap. One card, one
 * primary action. "אחר כך" lands on home, which still has the guided first-run
 * surface.
 */
export function FirstWorkoutStep({
  pick,
  name,
  busy,
  onStart,
  onLater,
  onBack,
  direction = 1,
}: FirstWorkoutStepProps) {
  const firstName = name.trim().split(/\s+/)[0] ?? '';
  const title = firstName ? (
    <>
      <bdi>{firstName}</bdi>, הכול מוכן
    </>
  ) : (
    'הכול מוכן'
  );
  const titleId = useId();
  // Read once: guest mode cannot change while this screen is up, and the
  // screen renders outside AuthProvider in tests.
  const [offerAccount] = useState(() => isGuestDevice() && isSupabaseConfigured());
  const previewExercises = useMemo(() => {
    if (!pick || pick.kind !== 'template') return [];
    const matched = getBuiltInWorkoutTemplates().find((t) => t.id === pick.builtinId);
    return (matched?.exercises ?? []).map((ex) => ex.name.split('|')[0]?.trim() || ex.name);
  }, [pick]);

  return (
    <StepFrame direction={direction}>
      <StepHeader title={title} subtitle="בחרנו לכם אימון ראשון לפי מה שסיפרתם." />

      <div className="flex-1 px-4 overflow-y-auto pb-4">
        {pick && (
          <m.section
            initial={{ opacity: 0, y: 10, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ duration: 0.26, ease: [0.23, 1, 0.32, 1] }}
            aria-labelledby={titleId}
            className="onboarding-workout-card p-5"
          >
            <p className="onboarding-workout-eyebrow">האימון הראשון שלכם</p>
            <div className="flex items-center gap-3 mt-3">
              <span
                className="onboarding-workout-icon size-12 flex items-center justify-center shrink-0"
                aria-hidden="true"
              >
                {pick.kind === 'cardio' ? (
                  <ActivityIcon activity={pick.activity} />
                ) : (
                  <Dumbbell size={24} />
                )}
              </span>
              <h3 id={titleId} className="onboarding-workout-title">
                {pick.kind === 'cardio' ? cardioActivityConfig(pick.activity).label : pick.name}
              </h3>
            </div>

            {pick.kind === 'template' ? (
              <div className="space-y-3 mt-4">
                <div className="onboarding-workout-meta flex items-center gap-4">
                  <span className="flex items-center gap-1.5">
                    <ListChecks size={16} aria-hidden="true" />
                    <span className="kinetic-number" dir="ltr">
                      {pick.exerciseCount}
                    </span>
                    תרגילים
                  </span>
                  <span className="flex items-center gap-1.5">
                    <Clock size={16} aria-hidden="true" />
                    {/* "כ־41 דק׳": a Hebrew approximation prefix, so no Latin
                        tilde has to survive the bidi algorithm next to a number. */}
                    <span>
                      כ־
                      <span className="kinetic-number" dir="ltr">
                        {pick.minutes}
                      </span>{' '}
                      דק׳
                    </span>
                  </span>
                </div>
                {previewExercises.length > 0 && (
                  <div
                    className="onboarding-workout-preview-list flex flex-wrap gap-1.5 pt-3"
                    aria-label="תצוגה מקדימה של תרגילים באימון"
                  >
                    {previewExercises.slice(0, 4).map((exName) => (
                      <span
                        key={exName}
                        className="onboarding-workout-pill px-2.5 py-1 rounded-lg text-xs font-medium"
                      >
                        {exName}
                      </span>
                    ))}
                    {previewExercises.length > 4 && (
                      <span
                        className="onboarding-workout-pill-more kinetic-number px-2 py-1 rounded-lg text-xs font-semibold"
                        dir="ltr"
                      >
                        +{previewExercises.length - 4}
                      </span>
                    )}
                  </div>
                )}
              </div>
            ) : (
              <p className="onboarding-workout-meta mt-4 mb-0">
                נמדוד זמן ומרחק. אפשר לעצור ולשמור בכל רגע.
              </p>
            )}
          </m.section>
        )}

        {/* Soft account offer — guests only, one line and one button, never a
            dialog. It finishes onboarding like "אחר כך" (the answers are kept)
            and opens the sign-up form; skipping it costs nothing. */}
        {offerAccount && (
          <div className="mt-4 px-1 flex flex-col items-start gap-1">
            <p className="onboarding-workout-meta m-0">האימונים נשמרים כרגע רק במכשיר הזה.</p>
            <button
              type="button"
              onClick={() => {
                requestSignUpForm();
                onLater();
              }}
              disabled={busy}
              className="onboarding-soft-offer-btn focus-ring active:scale-[0.98] motion-reduce:active:scale-100"
            >
              שמרו את ההתקדמות בחשבון
            </button>
          </div>
        )}
      </div>

      <div className="onboarding-nav-bar px-4 pt-2 flex flex-col gap-2">
        {pick && (
          <div className="flex gap-3">
            {/* Back stays reachable so an answer can still be changed. RTL:
                back points right. */}
            <button
              type="button"
              onClick={() => onBack()}
              disabled={busy}
              aria-label="חזרה לשלב הקודם"
              className="cta-secondary focus-ring shrink-0 size-14 !p-0 active:scale-[0.98] motion-reduce:active:scale-100"
            >
              <ChevronRight size={24} className="ltr:rotate-180" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => onStart()}
              disabled={busy}
              aria-busy={busy}
              className="start-workout-btn focus-ring flex-1 min-h-[56px] active:scale-[0.98] motion-reduce:active:scale-100"
            >
              <Play size={20} aria-hidden="true" />
              התחילו עכשיו
            </button>
          </div>
        )}
        <button
          type="button"
          onClick={() => onLater()}
          disabled={busy}
          className="cta-secondary focus-ring min-h-[48px] active:scale-[0.98] motion-reduce:active:scale-100"
        >
          אחר כך
        </button>
      </div>
    </StepFrame>
  );
}
