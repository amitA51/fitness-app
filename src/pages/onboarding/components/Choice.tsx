import { m } from 'framer-motion';
import { Check } from 'lucide-react';
import type React from 'react';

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
      className="min-h-[48px] px-4 transition-ui flex items-center justify-center gap-1.5 focus-ring active:scale-[0.98] motion-reduce:active:scale-100"
      style={{
        fontFamily: 'var(--font-body)',
        fontWeight: 600,
        fontSize: 15,
        background: selected ? 'var(--fs-accent)' : 'var(--fs-surface)',
        // Selected fills with --fs-accent: the on-accent ink keeps AA in both
        // themes (--fs-ink is near-white in dark and fails on mint).
        color: selected ? 'var(--color-ink-on-accent)' : 'var(--fs-ink)',
        border: selected ? '2px solid var(--fs-accent)' : '1px solid var(--color-border-strong)',
        borderRadius: 12,
        cursor: 'pointer',
        fontVariantNumeric: numeric ? 'tabular-nums' : undefined,
      }}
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
    <m.button
      type="button"
      whileTap={{ scale: 0.98 }}
      onClick={onSelect}
      aria-pressed={selected}
      className={`w-full min-h-[72px] p-4 transition-ui flex items-center gap-4 text-start focus-ring active:scale-[0.98] motion-reduce:active:scale-100 ${
        selected ? 'accent-glow' : ''
      }`}
      style={{
        background: selected ? 'var(--fs-accent)' : 'var(--fs-surface)',
        border: selected ? '2px solid var(--fs-accent)' : '1px solid var(--color-border)',
        borderRadius: 'var(--radius-card)',
        cursor: 'pointer',
        // Not `.template-card`: that class is display:grid with a 112px floor,
        // which stacked icon / title / check vertically and pushed the fifth
        // goal card below the fold at 390×844.
        boxShadow: selected ? undefined : 'var(--elevation-1)',
      }}
    >
      <span
        className="w-12 h-12 flex items-center justify-center shrink-0"
        aria-hidden="true"
        style={{
          background: selected ? 'var(--color-ink-on-accent)' : 'var(--fs-surface-2)',
          color: selected ? 'var(--fs-accent)' : 'var(--fs-muted)',
          borderRadius: 12,
        }}
      >
        {icon}
      </span>
      <span className="flex-1 flex flex-col">
        <span
          style={{
            fontFamily: 'var(--font-body)',
            fontWeight: 600,
            fontSize: 16,
            color: selected ? 'var(--color-ink-on-accent)' : 'var(--fs-ink)',
          }}
        >
          {title}
        </span>
        {description && (
          <span
            style={{
              fontFamily: 'var(--font-body)',
              fontSize: 14,
              marginTop: 2,
              color: selected ? 'var(--color-ink-on-accent)' : 'var(--fs-muted)',
              opacity: selected ? 0.88 : 1,
            }}
          >
            {description}
          </span>
        )}
      </span>
      {selected && (
        <span
          className="w-7 h-7 flex items-center justify-center shrink-0"
          aria-hidden="true"
          style={{
            background: 'var(--color-ink-on-accent)',
            color: 'var(--fs-accent)',
            borderRadius: 12,
          }}
        >
          <Check size={16} strokeWidth={3} />
        </span>
      )}
    </m.button>
  );
}

/** Small muted heading above a chip group, wired to it with aria-labelledby. */
export function GroupLabel({ id, children }: { id: string; children: React.ReactNode }) {
  return (
    <h3
      id={id}
      className="block mb-3 px-1"
      style={{
        fontFamily: 'var(--font-body)',
        fontSize: 13,
        fontWeight: 600,
        letterSpacing: '-0.01em',
        color: 'var(--fs-muted)',
        margin: 0,
        marginBottom: 12,
      }}
    >
      {children}
    </h3>
  );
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
      initial={{ opacity: 0, x: direction >= 0 ? -20 : 20 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: direction >= 0 ? 20 : -20 }}
      className="flex flex-col h-full"
    >
      {children}
    </m.div>
  );
}
