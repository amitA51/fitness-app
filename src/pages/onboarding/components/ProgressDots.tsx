import { m } from 'framer-motion';
import type React from 'react';
import { cn } from '../../../utils/styles';
import '../onboarding.css';

export interface ProgressDotsProps {
  currentStep: number;
  totalSteps: number;
}

export function ProgressDots({ currentStep, totalSteps }: ProgressDotsProps) {
  const safeTotal = Math.max(1, totalSteps);
  const stepNum = Math.min(safeTotal, Math.max(1, currentStep + 1));
  const progress = stepNum / safeTotal;
  const stepNumbers = Array.from({ length: safeTotal }, (_, i) => i + 1);
  const progressLabel = `שלב ${stepNum} מתוך ${safeTotal}`;

  return (
    <div className="px-4 pt-1 pb-3 space-y-2">
      <progress
        className="sr-only"
        value={stepNum}
        max={safeTotal}
        aria-label={progressLabel}
        aria-valuetext={progressLabel}
      />
      <div className="flex items-center justify-between gap-2">
        <span className="onboarding-progress-label">
          שלב{' '}
          <span className="kinetic-number" dir="ltr">
            {stepNum}
          </span>{' '}
          מתוך{' '}
          <span className="kinetic-number" dir="ltr">
            {safeTotal}
          </span>
        </span>
        <div className="flex items-center gap-1.5" aria-hidden="true">
          {stepNumbers.map((dotStep) => (
            <span
              key={dotStep}
              className={cn(
                'onboarding-progress-dot h-1.5 rounded-full transition-[background-color,opacity,transform] duration-200 motion-reduce:transition-none',
                dotStep === stepNum
                  ? 'onboarding-progress-dot--active'
                  : dotStep < stepNum
                    ? 'onboarding-progress-dot--done'
                    : ''
              )}
            />
          ))}
        </div>
      </div>

      {/* Continuous RTL-safe progress bar filling from inline-start */}
      <div
        aria-hidden="true"
        className="onboarding-progress-track w-full h-1.5 rounded-full overflow-hidden"
      >
        <div
          className="onboarding-progress-fill h-full w-full rounded-full transition-transform duration-300 motion-reduce:transition-none"
          style={{ transform: `scaleX(${progress})` }}
        />
      </div>
    </div>
  );
}

export interface StepHeaderProps {
  title: React.ReactNode;
  /** Omitted when the title already asks the whole question (see GoalsStep). */
  subtitle?: string;
  icon?: React.ReactNode;
}

export function StepHeader({ title, subtitle, icon }: StepHeaderProps) {
  return (
    <m.div
      initial={{ opacity: 0, y: -8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: 6 }}
      transition={{ duration: 0.22, ease: [0.23, 1, 0.32, 1] }}
      className="text-center mb-4 lg:mb-6 px-2"
    >
      {icon && (
        <m.div
          initial={{ opacity: 0, scale: 0.94 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.22, ease: [0.23, 1, 0.32, 1] }}
          className="onboarding-step-icon size-12 lg:size-14 flex items-center justify-center mx-auto mb-3 lg:mb-4"
          aria-hidden="true"
        >
          {icon}
        </m.div>
      )}
      <h2
        data-step-heading=""
        tabIndex={-1}
        className={cn(
          'focus-ring onboarding-step-heading rounded-lg',
          subtitle && 'onboarding-step-heading--with-sub'
        )}
      >
        {title}
      </h2>
      {subtitle && <p className="onboarding-step-subtitle">{subtitle}</p>}
    </m.div>
  );
}
