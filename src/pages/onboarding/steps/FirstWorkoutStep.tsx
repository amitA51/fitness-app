import { m } from 'framer-motion';
import { ChevronRight, Clock, Dumbbell, ListChecks, Play } from 'lucide-react';
import { useId, useState } from 'react';
import { ActivityIcon } from '../../../components/cardio/ActivityIcon';
import { isSupabaseConfigured } from '../../../lib/supabase';
import type { FirstWorkoutPick } from '../../../services/trainingProfile';
import { cardioActivityConfig } from '../../../utils/cardio';
import { isGuestDevice, requestSignUpForm } from '../../login/firstLaunch';
import { StepFrame } from '../components/Choice';
import { StepHeader } from '../components/ProgressDots';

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

const meta = {
  fontFamily: 'var(--font-body)',
  fontSize: 14,
  color: 'var(--fs-muted)',
} as const;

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
  const title = firstName ? `${firstName}, הכול מוכן` : 'הכול מוכן';
  const titleId = useId();
  // Read once: guest mode cannot change while this screen is up, and the
  // screen renders outside AuthProvider in tests.
  const [offerAccount] = useState(() => isGuestDevice() && isSupabaseConfigured());

  return (
    <StepFrame direction={direction}>
      <StepHeader title={title} subtitle="בחרנו לכם אימון ראשון לפי מה שסיפרתם." />

      <div className="flex-1 px-4 overflow-y-auto pb-4">
        {pick && (
          <m.section
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            aria-labelledby={titleId}
            className="p-5"
            style={{
              background: 'var(--fs-surface)',
              border: '1px solid var(--fs-surface-2)',
              borderRadius: 'var(--radius-card)',
            }}
          >
            <p
              style={{
                fontFamily: 'var(--font-body)',
                fontSize: 13,
                fontWeight: 600,
                color: 'var(--fs-muted)',
                margin: 0,
              }}
            >
              האימון הראשון שלכם
            </p>
            <div className="flex items-center gap-3 mt-3">
              <span
                className="w-12 h-12 flex items-center justify-center shrink-0"
                aria-hidden="true"
                style={{
                  background: 'var(--fs-primary)',
                  color: 'var(--fs-accent)',
                  borderRadius: 12,
                }}
              >
                {pick.kind === 'cardio' ? (
                  <ActivityIcon activity={pick.activity} />
                ) : (
                  <Dumbbell size={24} />
                )}
              </span>
              <h3
                id={titleId}
                style={{
                  fontFamily: 'var(--font-display)',
                  fontWeight: 600,
                  fontSize: 22,
                  color: 'var(--fs-ink)',
                  margin: 0,
                }}
              >
                {pick.kind === 'cardio' ? cardioActivityConfig(pick.activity).label : pick.name}
              </h3>
            </div>

            {pick.kind === 'template' ? (
              <div className="flex items-center gap-4 mt-4" style={meta}>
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
            ) : (
              <p className="mt-4" style={{ ...meta, margin: 0, marginTop: 16 }}>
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
            <p style={{ ...meta, margin: 0 }}>האימונים נשמרים כרגע רק במכשיר הזה.</p>
            <button
              type="button"
              onClick={() => {
                requestSignUpForm();
                onLater();
              }}
              disabled={busy}
              className="focus-ring"
              style={{
                minHeight: 44,
                padding: 0,
                background: 'none',
                border: 'none',
                fontFamily: 'var(--font-body)',
                fontSize: 15,
                fontWeight: 700,
                color: 'var(--fs-accent-text)',
                cursor: busy ? 'default' : 'pointer',
              }}
            >
              שמרו את ההתקדמות בחשבון
            </button>
          </div>
        )}
      </div>

      <div
        className="px-4 pt-2 flex flex-col gap-2"
        style={{ paddingBottom: 'calc(1rem + env(safe-area-inset-bottom))' }}
      >
        {pick && (
          <div className="flex gap-3">
            {/* Back stays reachable so an answer can still be changed. RTL:
                back points right. */}
            <button
              type="button"
              onClick={() => onBack()}
              disabled={busy}
              aria-label="חזרה לשלב הקודם"
              className="cta-secondary focus-ring shrink-0"
              style={{ width: 64, minHeight: 56, padding: 0 }}
            >
              <ChevronRight size={28} aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => onStart()}
              disabled={busy}
              aria-busy={busy}
              className="start-workout-btn focus-ring flex-1"
              style={{ minHeight: 56 }}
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
          className="cta-secondary focus-ring"
          style={{ minHeight: 48 }}
        >
          אחר כך
        </button>
      </div>
    </StepFrame>
  );
}
