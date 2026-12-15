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
              className="h-1.5 rounded-full transition-[width,background-color] duration-300 motion-reduce:transition-none"
              style={{
                width: i === currentStep ? 18 : 6,
                backgroundColor: i <= currentStep ? 'var(--fs-accent)' : 'var(--fs-surface-2)',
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
          className="h-full w-full rounded-full transition-transform duration-300 ease-out motion-reduce:transition-none"
          style={{
            background: 'var(--fs-accent)',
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
      initial={{ opacity: 0, y: -20 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: 20 }}
      className="text-center mb-6 px-2"
    >
      {icon && (
        <m.div
          initial={{ scale: 0.8 }}
          animate={{ scale: 1 }}
          className="w-14 h-14 flex items-center justify-center mx-auto mb-4"
          style={{
            background: 'var(--fs-panel)',
            color: 'var(--fs-accent)',
            border: '1px solid var(--color-border)',
            borderRadius: 'var(--radius-card)',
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
          fontWeight: 600,
          fontSize: '26px',
          color: 'var(--fs-ink)',
          // No textTransform:uppercase — a no-op on Hebrew glyphs and a Latin-
          // display leftover; it would only ever uppercase an interpolated Latin
          // name, which is more correct left as typed.
          letterSpacing: '-0.02em',
          marginBottom: '8px',
        }}
      >
        {title}
      </h2>
      {subtitle && (
        <p style={{ fontFamily: 'var(--font-body)', fontSize: '15px', color: 'var(--fs-muted)' }}>
          {subtitle}
        </p>
      )}
    </m.div>
  );
}
