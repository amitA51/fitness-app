// ============================================================================
// COACH HOME — first-time coach onboarding empty state
// ============================================================================

import { Dumbbell, LineChart, UserPlus } from 'lucide-react';
import type React from 'react';
import { FadeIn } from '../../components/motion/FadeIn';
import { Button } from '../../components/ui/Button';
import { Section } from './_shared';

const ONBOARD_STEPS: readonly {
  id: string;
  stepNum: number;
  icon: React.ReactNode;
  title: string;
  body: string;
}[] = [
  {
    id: 'invite',
    stepNum: 1,
    icon: <UserPlus size={18} aria-hidden="true" />,
    title: 'הזמינו מתאמן',
    body: 'שלחו קוד וקישור בוואטסאפ.',
  },
  {
    id: 'program',
    stepNum: 2,
    icon: <Dumbbell size={18} aria-hidden="true" />,
    title: 'בנו תוכנית',
    body: 'תוכנית אחת אפשר לשייך לכל מתאמן.',
  },
  {
    id: 'track',
    stepNum: 3,
    icon: <LineChart size={18} aria-hidden="true" />,
    title: 'עקבו אחר ההתקדמות',
    body: 'האימונים והצ׳ק-אינים של המתאמנים מגיעים אליכם.',
  },
];

export function CoachEmptyState({
  onInvite,
  onBuildProgram,
}: {
  onInvite: () => void;
  onBuildProgram: () => void;
}) {
  return (
    <Section>
      <FadeIn>
        <div className="px-[18px] py-5 mb-3 bg-[var(--fs-surface)] border border-[var(--color-border)] rounded-[var(--radius-2xl)] shadow-[var(--elevation-1)]">
          <h2 className="m-0 font-display text-[22px] font-semibold tracking-[-0.01em] text-[var(--fs-heading)]">
            בואו נתחיל
          </h2>
          <p className="mt-1.5 mb-[18px] font-body text-[13px] text-[var(--fs-muted)] leading-[1.6]">
            הזמינו את המתאמן הראשון. ההצטרפות לוקחת פחות מדקה.
          </p>

          <ol className="list-none m-0 p-0 grid gap-3.5">
            {ONBOARD_STEPS.map((step) => (
              <li key={step.id} className="flex items-start gap-3">
                <span
                  aria-hidden="true"
                  className="shrink-0 size-9 rounded-full inline-flex items-center justify-center bg-[var(--btn-primary-bg)] text-[var(--btn-primary-text)]"
                >
                  {step.icon}
                </span>
                <div className="min-w-0">
                  <div className="flex items-baseline gap-1.5 font-body text-[15px] font-bold text-[var(--fs-ink)]">
                    <span dir="ltr" className="font-mono text-xs font-bold text-[var(--fs-muted)]">
                      {step.stepNum}
                    </span>
                    {step.title}
                  </div>
                  <div className="mt-0.5 font-body text-[13px] text-[var(--fs-muted)] leading-[1.55]">
                    {step.body}
                  </div>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </FadeIn>

      <Button type="button" variant="primary" fullWidth onClick={onInvite} className="min-h-[48px]">
        <UserPlus size={18} aria-hidden="true" />
        הזמנת מתאמן
      </Button>
      <Button
        type="button"
        variant="ghost"
        fullWidth
        onClick={onBuildProgram}
        className="mt-2 min-h-[48px]"
      >
        <Dumbbell size={18} aria-hidden="true" />
        בניית תוכנית
      </Button>
    </Section>
  );
}
