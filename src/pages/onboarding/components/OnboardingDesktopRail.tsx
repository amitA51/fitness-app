import { Check, ClipboardList, Clock, Dumbbell, Sparkles, Target } from 'lucide-react';
import type { FirstWorkoutPick } from '../../../services/trainingProfile';
import { cardioActivityConfig } from '../../../utils/cardio';
import type { OnboardingData, OnboardingStep, OnboardingStepId } from '../types';

const STEP_LABELS: Record<OnboardingStepId, string> = {
  who: 'מי אתם',
  goals: 'מטרה מרכזית',
  interests: 'סוגי אימון',
  schedule: 'תדירות ומשך',
  equipment: 'ציוד זמין',
  about: 'פרטים אישיים',
  'first-workout': 'האימון הראשון',
};

const GOAL_LABELS: Record<Exclude<OnboardingData['primaryGoal'], ''>, string> = {
  strength: 'בניית כוח',
  muscle: 'בניית שריר',
  endurance: 'סיבולת וכושר',
  weight_loss: 'חיטוב וירידה במשקל',
  general: 'כושר ובריאות כללית',
};

const EQUIPMENT_LABELS: Record<string, string> = {
  gym: 'חדר כושר מלא',
  home_full: 'בית עם ספסל ומשקולות',
  home_minimal: 'בית עם משקולות',
  bodyweight: 'משקל גוף בלבד',
};

interface OnboardingDesktopRailProps {
  activeSteps: OnboardingStep[];
  currentStep: number;
  data: OnboardingData;
  previewPick: FirstWorkoutPick | null;
}

export function OnboardingDesktopRail({
  activeSteps,
  currentStep,
  data,
  previewPick,
}: OnboardingDesktopRailProps) {
  const isCoachPersona = data.persona === 'coach';
  const goalLabel = data.primaryGoal ? GOAL_LABELS[data.primaryGoal] : null;
  const equipmentLabel = data.equipment ? (EQUIPMENT_LABELS[data.equipment] ?? null) : null;
  const hasSummary = Boolean(
    goalLabel || data.daysPerWeek || data.sessionMinutes || equipmentLabel || previewPick
  );
  const progressRatio = Math.min(
    1,
    Math.max(0, (currentStep + 1) / Math.max(1, activeSteps.length))
  );

  return (
    <aside
      aria-label="התקדמות ההתאמה האישית"
      className="hidden lg:flex lg:flex-col lg:justify-between p-7 rounded-3xl"
      style={{
        background: 'var(--fs-surface)',
        border: '1px solid var(--color-border)',
        boxShadow: 'var(--shadow-card), inset 0 0.5px 0 var(--fs-surface-shine-subtle)',
      }}
    >
      <div className="space-y-6">
        {/* Brand header */}
        <div className="flex items-center gap-3">
          <div
            className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
            style={{ background: 'var(--fs-accent)', color: 'var(--color-ink-on-accent)' }}
          >
            <Dumbbell size={20} aria-hidden="true" />
          </div>
          <div>
            <p
              style={{
                fontFamily: 'var(--font-display)',
                fontWeight: 700,
                fontSize: 16,
                color: 'var(--fs-heading)',
                margin: 0,
              }}
            >
              SparkOS
            </p>
            <p style={{ fontSize: 12, color: 'var(--fs-muted)', margin: 0 }}>
              {isCoachPersona ? 'הקמת פרופיל המאמן שלכם' : 'התאמת תוכנית האימונים שלכם'}
            </p>
          </div>
        </div>

        {/* RTL-safe desktop step progress bar */}
        <div
          aria-hidden="true"
          className="w-full h-1.5 rounded-full overflow-hidden"
          style={{
            background: 'var(--fs-surface-2)',
            border: '1px solid var(--color-border)',
          }}
        >
          <div
            className="h-full w-full rounded-full transition-transform duration-300 motion-reduce:transition-none"
            style={{
              background: 'linear-gradient(270deg, var(--fs-accent), var(--fs-accent-2))',
              transitionTimingFunction: 'var(--ease-spring-snappy)',
              transform: `scaleX(${progressRatio})`,
              transformOrigin: 'var(--progress-fill-origin-inline-start, 100% center)',
            }}
          />
        </div>

        {/* Stepper outline */}
        <ol className="space-y-1.5 list-none p-0 m-0">
          {activeSteps.map((step, idx) => {
            const done = idx < currentStep;
            const current = idx === currentStep;
            return (
              <li
                key={step.id}
                className="relative flex items-center gap-3 px-3 py-2 rounded-xl transition-colors"
                style={{
                  background: current
                    ? 'color-mix(in srgb, var(--fs-accent) 12%, transparent)'
                    : 'transparent',
                  border: current
                    ? '1px solid color-mix(in srgb, var(--fs-accent) 26%, transparent)'
                    : '1px solid transparent',
                }}
              >
                {current && (
                  <span
                    aria-hidden="true"
                    style={{
                      position: 'absolute',
                      insetInlineStart: 2,
                      top: 8,
                      bottom: 8,
                      width: 3,
                      borderRadius: 999,
                      background: 'var(--fs-accent)',
                    }}
                  />
                )}
                <span
                  className="w-6 h-6 rounded-full flex items-center justify-center shrink-0 text-xs font-bold"
                  style={{
                    background: done
                      ? 'var(--fs-accent)'
                      : current
                        ? 'var(--fs-heading)'
                        : 'var(--fs-surface-2)',
                    color: done
                      ? 'var(--color-ink-on-accent)'
                      : current
                        ? 'var(--fs-surface)'
                        : 'var(--fs-muted)',
                    fontFamily: 'var(--font-mono)',
                  }}
                >
                  {done ? (
                    <Check size={13} strokeWidth={3} aria-hidden="true" />
                  ) : (
                    <span className="kinetic-number" dir="ltr">
                      {idx + 1}
                    </span>
                  )}
                </span>
                <span
                  style={{
                    fontFamily: 'var(--font-body)',
                    fontSize: 14,
                    fontWeight: current ? 700 : done ? 600 : 400,
                    color: current
                      ? 'var(--fs-heading)'
                      : done
                        ? 'var(--fs-ink)'
                        : 'var(--fs-muted)',
                  }}
                >
                  {STEP_LABELS[step.id]}
                </span>
              </li>
            );
          })}
        </ol>
      </div>

      {/* Live tailored summary card */}
      <div
        className="p-4 rounded-2xl space-y-3 mt-6"
        style={{
          background: 'var(--fs-surface-2)',
          border: '1px solid var(--color-border)',
        }}
      >
        {isCoachPersona ? (
          <>
            <div className="flex items-center gap-2">
              <ClipboardList
                size={15}
                style={{ color: 'var(--fs-accent-text)' }}
                aria-hidden="true"
              />
              <span
                style={{
                  fontFamily: 'var(--font-body)',
                  fontSize: 12,
                  fontWeight: 700,
                  color: 'var(--fs-heading)',
                }}
              >
                פתיחת חשבון מאמן
              </span>
            </div>
            <p
              style={{
                fontFamily: 'var(--font-body)',
                fontSize: 12,
                color: 'var(--fs-muted)',
                margin: 0,
                lineHeight: 1.55,
              }}
            >
              חשבונות מאמן נפתחים באישור הצוות. בסיום השלב הבא תוכלו לשלוח בקשה מההגדרות, ולהזמין
              מתאמנים לבניית תוכניות ומעקב.
            </p>
          </>
        ) : (
          <>
            <div className="flex items-center gap-2">
              <Sparkles size={15} style={{ color: 'var(--fs-accent-text)' }} aria-hidden="true" />
              <span
                style={{
                  fontFamily: 'var(--font-body)',
                  fontSize: 12,
                  fontWeight: 700,
                  color: 'var(--fs-heading)',
                }}
              >
                האימון הראשון שלכם נבנה
              </span>
            </div>

            {hasSummary ? (
              <div className="space-y-2 text-xs" style={{ color: 'var(--fs-ink)' }}>
                {goalLabel && (
                  <div className="flex items-center gap-2">
                    <Target
                      size={13}
                      style={{ color: 'var(--fs-accent-text)' }}
                      aria-hidden="true"
                    />
                    <span>מטרה: {goalLabel}</span>
                  </div>
                )}
                {(data.daysPerWeek || data.sessionMinutes) && (
                  <div className="flex items-center gap-2">
                    <Clock
                      size={13}
                      style={{ color: 'var(--fs-accent-text)' }}
                      aria-hidden="true"
                    />
                    <span>
                      {data.daysPerWeek ? (
                        <>
                          <span dir="ltr" className="kinetic-number">
                            {data.daysPerWeek}
                          </span>{' '}
                          אימונים בשבוע
                        </>
                      ) : null}
                      {data.daysPerWeek && data.sessionMinutes ? ' · ' : ''}
                      {data.sessionMinutes ? (
                        <>
                          <span dir="ltr" className="kinetic-number">
                            {data.sessionMinutes}
                          </span>{' '}
                          דק׳ לאימון
                        </>
                      ) : null}
                    </span>
                  </div>
                )}
                {equipmentLabel && (
                  <div className="flex items-center gap-2">
                    <Dumbbell
                      size={13}
                      style={{ color: 'var(--fs-accent-text)' }}
                      aria-hidden="true"
                    />
                    <span>ציוד: {equipmentLabel}</span>
                  </div>
                )}
                {previewPick && (
                  <div
                    className="pt-2 mt-2"
                    style={{ borderTop: '1px solid var(--color-separator)' }}
                  >
                    <span style={{ color: 'var(--fs-muted)', display: 'block', marginBottom: 2 }}>
                      המלצה מותאמת:
                    </span>
                    <span style={{ fontWeight: 700, color: 'var(--fs-heading)' }}>
                      {previewPick.kind === 'cardio' ? (
                        cardioActivityConfig(previewPick.activity).label
                      ) : (
                        <>
                          {previewPick.name} (
                          <span dir="ltr" className="kinetic-number">
                            {previewPick.exerciseCount}
                          </span>{' '}
                          תרגילים)
                        </>
                      )}
                    </span>
                  </div>
                )}
              </div>
            ) : (
              <p style={{ fontSize: 12, color: 'var(--fs-muted)', margin: 0, lineHeight: 1.5 }}>
                ענו על כמה שאלות קצרות ונתאים לכם אימון פתיחה מדויק לציוד ולזמן שלכם.
              </p>
            )}
          </>
        )}
      </div>
    </aside>
  );
}
