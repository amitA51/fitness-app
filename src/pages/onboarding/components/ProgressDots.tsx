import { m } from 'framer-motion';
import type React from 'react';

export interface ProgressDotsProps {
  currentStep: number;
  totalSteps: number;
}

export function ProgressDots({ currentStep, totalSteps }: ProgressDotsProps) {
  const safeTotal = Math.max(1, totalSteps);
  const stepNum = Math.min(safeTotal, Math.max(1, currentStep + 1));
  const progress = stepNum / safeTotal;

  return (
    // biome-ignore lint/a11y/useFocusableInteractive: a progressbar is a read-only status indicator (WAI-ARIA APG); a keyboard tab stop here would be non-actionable and harm focus order (WCAG 2.4.3).
    <div
      className="px-4 pt-1 pb-3 space-y-2"
      role="progressbar"
      aria-valuemin={1}
      aria-valuemax={safeTotal}
      aria-valuenow={stepNum}
      aria-label={`שלב ${stepNum} מתוך ${safeTotal}`}
    >
      <div className="flex items-center justify-between gap-2">
        <span
          style={{
            fontFamily: 'var(--font-body)',
            fontSize: 12.5,
            fontWeight: 600,
            color: 'var(--fs-muted)',
          }}
        >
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
          {Array.from({ length: safeTotal }).map((_, i) => (
            <span
              // biome-ignore lint/suspicious/noArrayIndexKey: positional step dots derived from a count, never reordered
              key={i}
              className="h-1.5 rounded-full transition-[background-color,opacity,transform] duration-200 motion-reduce:transition-none"
              style={{
                width: i === currentStep ? 16 : 6,
                backgroundColor: i <= currentStep ? 'var(--fs-accent)' : 'var(--fs-surface-2)',
                border: i <= currentStep ? 'none' : '1px solid var(--color-border)',
              }}
            />
          ))}
        </div>
      </div>

      {/* Continuous RTL-safe progress bar filling from inline-start */}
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
            transform: `scaleX(${progress})`,
            transformOrigin: 'var(--progress-fill-origin-inline-start, 100% center)',
          }}
        />
      </div>
    </div>
  );
}

export interface StepHeaderProps {
  title: string;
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
          className="w-12 h-12 lg:w-14 lg:h-14 flex items-center justify-center mx-auto mb-3 lg:mb-4"
          style={{
            background: 'var(--fs-panel)',
            color: 'var(--fs-accent)',
            border: '1px solid var(--color-border)',
            borderRadius: 16,
            boxShadow: 'inset 0 0.5px 0 var(--fs-surface-shine-subtle)',
          }}
        >
          {icon}
        </m.div>
      )}
      <h2
        data-step-heading=""
        tabIndex={-1}
        className="focus:outline-none"
        style={{
          fontFamily: 'var(--font-display)',
          fontWeight: 700,
          fontSize: '25px',
          lineHeight: 1.15,
          color: 'var(--fs-ink)',
          // No textTransform:uppercase — a no-op on Hebrew glyphs and a Latin-
          // display leftover; it would only ever uppercase an interpolated Latin
          // name, which is more correct left as typed.
          letterSpacing: '-0.015em',
          textWrap: 'balance',
          margin: 0,
          marginBottom: subtitle ? '6px' : 0,
        }}
      >
        {title}
      </h2>
      {subtitle && (
        <p
          style={{
            fontFamily: 'var(--font-body)',
            fontSize: '14.5px',
            lineHeight: 1.5,
            color: 'var(--fs-muted)',
            margin: 0,
          }}
        >
          {subtitle}
        </p>
      )}
    </m.div>
  );
}
