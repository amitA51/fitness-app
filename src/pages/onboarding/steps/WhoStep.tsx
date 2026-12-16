import { Check, ClipboardList, Ticket, UserRound } from 'lucide-react';
import { Input } from '../../../components/ui/Input';
import { cn } from '../../../utils/styles';
import { StepFrame } from '../components/Choice';
import { StepHeader } from '../components/ProgressDots';
import '../onboarding.css';
import type { OnboardingData } from '../types';

interface WhoStepProps {
  data: OnboardingData;
  onChange: (updates: Partial<OnboardingData>) => void;
  direction?: number | undefined;
}

const SOLO_PERSONA = {
  value: 'solo' as const,
  title: 'מתאמן/ת לבד',
  pill: 'מומלץ לשימוש אישי',
  description: 'נבנה לכם אימון ראשון לפי מה שתספרו',
};

const COACHING_PERSONAS = [
  {
    value: 'invited' as const,
    title: 'יש לי מאמן',
    description: 'יש לי קוד הזמנה מהמאמן',
    icon: <Ticket size={18} />,
  },
  {
    value: 'coach' as const,
    title: 'אני מאמן/ת',
    description: 'אני רוצה ללוות מתאמנים',
    icon: <ClipboardList size={18} />,
  },
] as const;

const MOTION_PARITY_CLASS =
  'transition-[background-color,border-color,box-shadow,transform] duration-150 ease-out ' +
  'active:scale-[0.98] motion-reduce:transition-none motion-reduce:active:scale-100 ' +
  '[html.reduce-motion_&]:transition-none [html.reduce-motion_&]:active:scale-100 ' +
  '[html.a11y-reduce-motion_&]:transition-none [html.a11y-reduce-motion_&]:active:scale-100';

/**
 * First question, and the only one that changes the route through the flow:
 * an invite code ends at /join, a coach-to-be skips the trainee questions.
 * Unanswered = trainee, same as "מתאמן/ת לבד".
 */
export function WhoStep({ data, onChange, direction = 1 }: WhoStepProps) {
  const isSoloSelected = data.persona === 'solo';

  return (
    <StepFrame direction={direction}>
      <StepHeader
        title={
          <>
            ברוכים הבאים ל־<bdi dir="ltr">SparkOS</bdi>
          </>
        }
        subtitle="איך תשתמשו באפליקציה?"
      />

      <div className="flex-1 px-4 space-y-3.5 overflow-y-auto pb-4">
        {/* Bold solo-first primary choice */}
        <button
          type="button"
          onClick={() => onChange({ persona: SOLO_PERSONA.value })}
          aria-pressed={isSoloSelected}
          className={cn(
            'onboarding-choice-card w-full min-h-[88px] px-4 py-4 flex items-center gap-3.5 text-start focus-ring',
            MOTION_PARITY_CLASS,
            isSoloSelected
              ? 'onboarding-choice-card--selected accent-glow'
              : 'border-[color-mix(in_srgb,var(--fs-accent)_40%,var(--color-border))] bg-[color-mix(in_srgb,var(--fs-accent)_6%,var(--fs-surface))] hover:bg-[color-mix(in_srgb,var(--fs-accent)_11%,var(--fs-surface))] hover:border-[color-mix(in_srgb,var(--fs-accent)_58%,var(--color-border))] [html.high-contrast_&]:bg-[var(--fs-surface)] [html.high-contrast_&]:border-[var(--fs-accent)] [html.a11y-contrast-high_&]:bg-[var(--fs-surface)] [html.a11y-contrast-high_&]:border-[var(--fs-accent)]'
          )}
        >
          <span
            className={cn(
              'onboarding-choice-card-icon size-12 flex items-center justify-center shrink-0',
              isSoloSelected
                ? 'onboarding-choice-card-icon--selected'
                : 'bg-[color-mix(in_srgb,var(--fs-accent)_16%,var(--fs-surface-2))] text-[var(--fs-accent-text)] border-[color-mix(in_srgb,var(--fs-accent)_32%,var(--color-border))] [html.high-contrast_&]:bg-[var(--fs-surface)] [html.high-contrast_&]:border-[var(--fs-accent)] [html.a11y-contrast-high_&]:bg-[var(--fs-surface)] [html.a11y-contrast-high_&]:border-[var(--fs-accent)]'
            )}
            aria-hidden="true"
          >
            <UserRound size={24} />
          </span>
          <span className="flex-1 min-w-0 flex flex-col gap-1">
            <span className="flex items-center flex-wrap gap-2">
              <span
                className={cn(
                  'onboarding-choice-card-title text-[17px]',
                  isSoloSelected && 'onboarding-choice-card-title--selected'
                )}
              >
                {SOLO_PERSONA.title}
              </span>
              <span
                className={cn(
                  'inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold leading-tight whitespace-nowrap border',
                  isSoloSelected
                    ? 'bg-[color-mix(in_srgb,var(--color-ink-on-accent)_14%,transparent)] text-[var(--color-ink-on-accent)] border-[color-mix(in_srgb,var(--color-ink-on-accent)_28%,transparent)] [html.high-contrast_&]:bg-[var(--color-ink-on-accent)] [html.high-contrast_&]:text-[var(--fs-accent)] [html.high-contrast_&]:border-transparent [html.a11y-contrast-high_&]:bg-[var(--color-ink-on-accent)] [html.a11y-contrast-high_&]:text-[var(--fs-accent)] [html.a11y-contrast-high_&]:border-transparent'
                    : 'bg-[color-mix(in_srgb,var(--fs-accent)_16%,var(--fs-surface))] text-[var(--fs-accent-text)] border-[color-mix(in_srgb,var(--fs-accent)_38%,transparent)] [html.high-contrast_&]:bg-[var(--fs-surface)] [html.high-contrast_&]:border-[var(--fs-accent)] [html.a11y-contrast-high_&]:bg-[var(--fs-surface)] [html.a11y-contrast-high_&]:border-[var(--fs-accent)]'
                )}
              >
                {SOLO_PERSONA.pill}
              </span>
            </span>
            <span
              className={cn(
                'onboarding-choice-card-desc',
                isSoloSelected && 'onboarding-choice-card-desc--selected'
              )}
            >
              {SOLO_PERSONA.description}
            </span>
          </span>
          {isSoloSelected && (
            <span
              className="onboarding-choice-card-check size-7 flex items-center justify-center shrink-0 rounded-full"
              aria-hidden="true"
            >
              <Check size={15} strokeWidth={3} />
            </span>
          )}
        </button>

        {/* Quiet hairline separator for coaching options */}
        <div className="flex items-center gap-3 pt-2 pb-0.5">
          <span aria-hidden="true" className="h-px flex-1 bg-[var(--color-separator)]" />
          <span className="text-xs font-medium text-[var(--fs-muted)] whitespace-nowrap">
            עובדים עם מאמן או מאמנים אחרים?
          </span>
          <span aria-hidden="true" className="h-px flex-1 bg-[var(--color-separator)]" />
        </div>

        {/* Compact secondary coaching personas */}
        <div className="space-y-2">
          {COACHING_PERSONAS.map((p) => {
            const selected = data.persona === p.value;
            return (
              <button
                key={p.value}
                type="button"
                onClick={() => onChange({ persona: p.value })}
                aria-pressed={selected}
                className={cn(
                  'onboarding-choice-card w-full min-h-[56px] px-3.5 py-2.5 flex items-center gap-3 text-start focus-ring',
                  MOTION_PARITY_CLASS,
                  selected
                    ? 'onboarding-choice-card--selected accent-glow'
                    : 'bg-[color-mix(in_srgb,var(--fs-surface-2)_55%,var(--fs-surface))] shadow-none hover:bg-[var(--fs-overlay-hover)] hover:border-[var(--color-border-strong)] [html.high-contrast_&]:bg-[var(--fs-surface)] [html.a11y-contrast-high_&]:bg-[var(--fs-surface)]'
                )}
              >
                <span
                  className={cn(
                    'onboarding-choice-card-icon size-9 flex items-center justify-center shrink-0',
                    selected && 'onboarding-choice-card-icon--selected'
                  )}
                  aria-hidden="true"
                >
                  {p.icon}
                </span>
                <span className="flex-1 min-w-0 flex flex-col">
                  <span
                    className={cn(
                      'onboarding-choice-card-title text-[14.5px] font-semibold',
                      selected && 'onboarding-choice-card-title--selected'
                    )}
                  >
                    {p.title}
                  </span>
                  <span
                    className={cn(
                      'onboarding-choice-card-desc text-[12.5px]',
                      selected && 'onboarding-choice-card-desc--selected'
                    )}
                  >
                    {p.description}
                  </span>
                </span>
                {selected && (
                  <span
                    className="onboarding-choice-card-check size-6 flex items-center justify-center shrink-0 rounded-full"
                    aria-hidden="true"
                  >
                    <Check size={14} strokeWidth={3} />
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {data.persona === 'invited' && (
          <div className="pt-1 space-y-2">
            <Input
              type="text"
              dir="ltr"
              value={data.inviteCode}
              onChange={(e) => onChange({ inviteCode: e.target.value.toUpperCase() })}
              placeholder="AB12CD"
              label="קוד ההזמנה"
              autoCapitalize="characters"
              autoCorrect="off"
              spellCheck={false}
            />
            <p className="onboarding-hint-text px-1">
              אין לכם קוד עדיין? אפשר להמשיך בלעדיו ולהצטרף למאמן גם אחר כך מהקישור שיישלח.
            </p>
          </div>
        )}

        {data.persona === 'coach' && (
          <p className="onboarding-hint-text px-1 pt-1">
            חשבון מאמן נפתח באישור הצוות. נשאל רק איך לקרוא לכם, ואת הבקשה לחשבון מאמן תוכלו לשלוח
            מההגדרות.
          </p>
        )}
      </div>
    </StepFrame>
  );
}
