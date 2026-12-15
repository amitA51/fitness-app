import { Check, ClipboardList, Clock, Dumbbell, Sparkles, Target } from 'lucide-react';
import type { FirstWorkoutPick } from '../../../services/trainingProfile';
import { cardioActivityConfig } from '../../../utils/cardio/activities';
import { cn } from '../../../utils/styles';
import '../onboarding.css';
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
      className="onboarding-rail hidden lg:flex lg:flex-col lg:justify-between p-7 rounded-3xl"
    >
      <div className="space-y-6">
        {/* Brand header */}
        <div className="flex items-center gap-3">
          <div className="onboarding-rail-brand-icon size-10 rounded-xl flex items-center justify-center shrink-0">
            <Dumbbell size={20} aria-hidden="true" />
          </div>
          <div>
            <p className="onboarding-rail-brand-title">
              <bdi dir="ltr">SparkOS</bdi>
            </p>
            <p className="onboarding-rail-brand-sub">
              {isCoachPersona ? 'הקמת פרופיל המאמן שלכם' : 'התאמת תוכנית האימונים שלכם'}
            </p>
          </div>
        </div>

        {/* RTL-safe desktop step progress bar */}
        <div
          aria-hidden="true"
          className="onboarding-progress-track w-full h-1.5 rounded-full overflow-hidden"
        >
          <div
            className="onboarding-progress-fill h-full w-full rounded-full transition-transform duration-300 motion-reduce:transition-none"
            style={{ transform: `scaleX(${progressRatio})` }}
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
                aria-current={current ? 'step' : undefined}
                className={cn(
                  'onboarding-rail-step relative flex items-center gap-3 px-3 py-2 rounded-xl transition-colors',
                  current && 'onboarding-rail-step--current'
                )}
              >
                {current && <span aria-hidden="true" className="onboarding-rail-indicator" />}
                <span
                  className={cn(
                    'onboarding-rail-badge size-6 rounded-full flex items-center justify-center shrink-0 text-xs font-bold',
                    done && 'onboarding-rail-badge--done',
                    current && 'onboarding-rail-badge--current'
                  )}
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
                  className={cn(
                    'onboarding-rail-step-label',
                    done && 'onboarding-rail-step-label--done',
                    current && 'onboarding-rail-step-label--current'
                  )}
                >
                  {STEP_LABELS[step.id]}
                </span>
              </li>
            );
          })}
        </ol>
      </div>

      {/* Live tailored summary card */}
      <div className="onboarding-rail-summary p-4 rounded-2xl space-y-3 mt-6">
        {isCoachPersona ? (
          <>
            <div className="flex items-center gap-2">
              <ClipboardList size={15} className="onboarding-rail-accent-icon" aria-hidden="true" />
              <span className="onboarding-rail-summary-title">פתיחת חשבון מאמן</span>
            </div>
            <p className="onboarding-rail-summary-copy">
              חשבונות מאמן נפתחים באישור הצוות. בסיום השלב הבא תוכלו לשלוח בקשה מההגדרות, ולהזמין
              מתאמנים לבניית תוכניות ומעקב.
            </p>
          </>
        ) : (
          <>
            <div className="flex items-center gap-2">
              <Sparkles size={15} className="onboarding-rail-accent-icon" aria-hidden="true" />
              <span className="onboarding-rail-summary-title">האימון הראשון שלכם נבנה</span>
            </div>

            {hasSummary ? (
              <div className="onboarding-rail-summary-body space-y-2 text-xs">
                {goalLabel && (
                  <div className="flex items-center gap-2">
                    <Target size={13} className="onboarding-rail-accent-icon" aria-hidden="true" />
                    <span>מטרה: {goalLabel}</span>
                  </div>
                )}
                {(data.daysPerWeek || data.sessionMinutes) && (
                  <div className="flex items-center gap-2">
                    <Clock size={13} className="onboarding-rail-accent-icon" aria-hidden="true" />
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
                      className="onboarding-rail-accent-icon"
                      aria-hidden="true"
                    />
                    <span>ציוד: {equipmentLabel}</span>
                  </div>
                )}
                {previewPick && (
                  <div className="onboarding-rail-pick-divider pt-2 mt-2">
                    <span className="onboarding-rail-pick-eyebrow">המלצה מותאמת:</span>
                    <span className="onboarding-rail-pick-name">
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
              <p className="onboarding-rail-summary-copy">
                ענו על כמה שאלות קצרות ונתאים לכם אימון פתיחה מדויק לציוד ולזמן שלכם.
              </p>
            )}
          </>
        )}
      </div>
    </aside>
  );
}
