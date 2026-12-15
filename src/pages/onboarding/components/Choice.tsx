import { m } from 'framer-motion';
import { Check } from 'lucide-react';
import type React from 'react';
import { cn } from '../../../utils/styles';
import '../onboarding.css';

/**
 * The two answer controls every onboarding question uses, so selected state,
 * contrast and touch size are decided once: a compact chip (multi- or
 * single-select rows) and a big card (who-are-you, where-you-train).
 * Both are toggle buttons — `aria-pressed` carries the selected state.
 */

interface ChoiceChipProps {
  label: string;
  selected: boolean;
  onToggle: () => void;
  /** Rendered `dir="ltr"` so numbers keep their order inside Hebrew. */
  numeric?: boolean;
}

export function ChoiceChip({ label, selected, onToggle, numeric = false }: ChoiceChipProps) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-pressed={selected}
      className={cn(
        'onboarding-choice-chip min-h-[48px] px-4 transition-[background-color,border-color,color,box-shadow,transform] duration-150 ease-out flex items-center justify-center gap-1.5 focus-ring active:scale-[0.97] motion-reduce:active:scale-100',
        selected
          ? 'onboarding-choice-chip--selected'
          : 'hover:bg-[var(--fs-overlay-hover)] hover:border-[var(--fs-edge)]',
        numeric && 'onboarding-choice-chip--numeric'
      )}
    >
      {selected && <Check size={16} strokeWidth={3} aria-hidden="true" />}
      {numeric ? (
        <span className="kinetic-number" dir="ltr">
          {label}
        </span>
      ) : (
        label
      )}
    </button>
  );
}

interface ChoiceCardProps {
  title: string;
  description?: string;
  icon: React.ReactNode;
  selected: boolean;
  onSelect: () => void;
}

export function ChoiceCard({ title, description, icon, selected, onSelect }: ChoiceCardProps) {
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={selected}
      className={cn(
        'onboarding-choice-card w-full min-h-[68px] px-4 py-3.5 transition-[background-color,border-color,box-shadow,transform] duration-150 ease-out flex items-center gap-3.5 text-start focus-ring active:scale-[0.98] motion-reduce:active:scale-100',
        selected
          ? 'onboarding-choice-card--selected accent-glow'
          : 'hover:bg-[var(--fs-overlay-hover)] hover:border-[var(--color-border-strong)]'
      )}
    >
      <span
        className={cn(
          'onboarding-choice-card-icon size-11 flex items-center justify-center shrink-0',
          selected && 'onboarding-choice-card-icon--selected'
        )}
        aria-hidden="true"
      >
        {icon}
      </span>
      <span className="flex-1 min-w-0 flex flex-col">
        <span
          className={cn(
            'onboarding-choice-card-title',
            selected && 'onboarding-choice-card-title--selected'
          )}
        >
          {title}
        </span>
        {description && (
          <span
            className={cn(
              'onboarding-choice-card-desc',
              selected && 'onboarding-choice-card-desc--selected'
            )}
          >
            {description}
          </span>
        )}
      </span>
      {selected && (
        <span
          className="onboarding-choice-card-check size-7 flex items-center justify-center shrink-0 rounded-full"
          aria-hidden="true"
        >
          <Check size={15} strokeWidth={3} />
        </span>
      )}
    </button>
  );
}

/** Small muted legend above a chip fieldset. */
export function GroupLabel({ children }: { children: React.ReactNode }) {
  return <legend className="onboarding-group-legend">{children}</legend>;
}

/** Shared step slide: RTL-forward enters from the inline-start (left). */
export function StepFrame({
  direction,
  children,
}: {
  direction: number;
  children: React.ReactNode;
}) {
  return (
    <m.div
      initial={{ opacity: 0, x: direction >= 0 ? -16 : 16 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, transition: { duration: 0.08 } }}
      transition={{ duration: 0.22, ease: [0.23, 1, 0.32, 1] }}
      className="flex flex-col h-full"
    >
      {children}
    </m.div>
  );
}
