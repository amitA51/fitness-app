// ============================================================================
// COACH HOME — calm "all trainees on track" banner
// ============================================================================

import { Check } from 'lucide-react';
import { FadeIn } from '../../components/motion/FadeIn';

export function AllActiveState() {
  return (
    <FadeIn className="flex items-center gap-3 px-4 py-3.5 bg-[var(--fs-surface)] border border-[var(--color-border)] rounded-[var(--radius-xl)] shadow-[var(--elevation-1)]">
      <span
        aria-hidden="true"
        className="shrink-0 size-8 rounded-full inline-flex items-center justify-center text-[var(--fs-accent-text)] bg-[color-mix(in_srgb,var(--fs-accent)_16%,transparent)] border border-[color-mix(in_srgb,var(--fs-accent)_32%,var(--color-border))]"
      >
        <Check size={18} strokeWidth={3} />
      </span>
      <div className="min-w-0">
        <div className="font-body text-sm font-semibold text-[var(--fs-ink)]">
          כל המתאמנים על המסלול
        </div>
        <div className="mt-0.5 font-body text-xs text-[var(--fs-muted)]">
          אין מי שדורש טיפול כרגע
        </div>
      </div>
    </FadeIn>
  );
}
