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
      className={`min-h-[48px] px-4 transition-[background-color,border-color,color,box-shadow,transform] duration-150 ease-out flex items-center justify-center gap-1.5 focus-ring active:scale-[0.97] motion-reduce:active:scale-100 ${
        selected ? '' : 'hover:bg-[var(--fs-overlay-hover)] hover:border-[var(--fs-edge)]'
      }`}
      style={{
        fontFamily: 'var(--font-body)',
        fontWeight: 600,
        fontSize: 15,
        background: selected ? 'var(--fs-accent)' : 'var(--fs-surface)',
        // Selected fills with --fs-accent: the on-accent ink keeps AA in both
        // themes (--fs-ink is near-white in dark and fails on mint).
        color: selected ? 'var(--color-ink-on-accent)' : 'var(--fs-ink)',
        border: selected ? '2px solid var(--fs-accent)' : '1px solid var(--color-border-strong)',
        boxShadow: selected
          ? '0 2px 10px color-mix(in srgb, var(--fs-accent) 26%, transparent)'
          : 'inset 0 0.5px 0 var(--fs-surface-shine-subtle)',
        borderRadius: 14,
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
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={selected}
      className={`w-full min-h-[68px] px-4 py-3.5 transition-[background-color,border-color,box-shadow,transform] duration-150 ease-out flex items-center gap-3.5 text-start focus-ring active:scale-[0.98] motion-reduce:active:scale-100 ${
        selected
          ? 'accent-glow'
          : 'hover:bg-[var(--fs-overlay-hover)] hover:border-[var(--color-border-strong)]'
      }`}
      style={{
        background: selected ? 'var(--fs-accent)' : 'var(--fs-surface)',
        border: selected ? '2px solid var(--fs-accent)' : '1px solid var(--color-border)',
        borderRadius: 'var(--radius-xl)',
        cursor: 'pointer',
        // Not `.template-card`: that class is display:grid with a 112px floor,
        // which stacked icon / title / check vertically and pushed the fifth
        // goal card below the fold at 390×844.
        boxShadow: selected
          ? 'var(--shadow-glow-accent), inset 0 0.5px 0 var(--fs-surface-shine-subtle)'
          : 'var(--elevation-1), inset 0 0.5px 0 var(--fs-surface-shine-subtle)',
      }}
    >
      <span
        className="w-11 h-11 flex items-center justify-center shrink-0"
        aria-hidden="true"
        style={{
          background: selected ? 'var(--color-ink-on-accent)' : 'var(--fs-surface-2)',
          border: selected ? '1px solid transparent' : '1px solid var(--color-border)',
          color: selected ? 'var(--fs-accent)' : 'var(--fs-ink)',
          borderRadius: 12,
        }}
      >
        {icon}
      </span>
      <span className="flex-1 min-w-0 flex flex-col">
        <span
          style={{
            fontFamily: 'var(--font-body)',
            fontWeight: 700,
            fontSize: 15.5,
            lineHeight: 1.25,
            color: selected ? 'var(--color-ink-on-accent)' : 'var(--fs-ink)',
          }}
        >
          {title}
        </span>
        {description && (
          <span
            style={{
              fontFamily: 'var(--font-body)',
              fontSize: 13.5,
              lineHeight: 1.4,
              marginTop: 2,
              color: selected ? 'var(--color-ink-on-accent)' : 'var(--fs-muted)',
              opacity: selected ? 0.9 : 1,
            }}
          >
            {description}
          </span>
        )}
      </span>
      {selected && (
        <span
          className="w-7 h-7 flex items-center justify-center shrink-0 rounded-full"
          aria-hidden="true"
          style={{
            background: 'var(--color-ink-on-accent)',
            color: 'var(--fs-accent)',
          }}
        >
          <Check size={15} strokeWidth={3} />
        </span>
      )}
    </button>
  );
}

/** Small muted heading above a chip group, wired to it with aria-labelledby. */
export function GroupLabel({ id, children }: { id: string; children: React.ReactNode }) {
  return (
    <h3
      id={id}
      className="block mb-2.5 px-1"
      style={{
        fontFamily: 'var(--font-body)',
        fontSize: 13,
        fontWeight: 700,
        color: 'var(--fs-muted)',
        margin: 0,
        marginBottom: 10,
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
