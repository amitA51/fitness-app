import type { LucideIcon } from 'lucide-react';
import type { JSX } from 'react';

export interface AccessibilityToggleTileProps {
  icon: LucideIcon;
  label: string;
  active: boolean;
  /** Displayed value for cycling controls; also included in aria-label. */
  valueLabel?: string;
  /** Whether the value pill is numeric/LTR (isolated with dir="ltr"). */
  ltrValue?: boolean;
  /** True for multi-state cycling controls — omits aria-pressed per ARIA spec. */
  cycling?: boolean;
  onClick: () => void;
}

export function AccessibilityToggleTile({
  icon: Icon,
  label,
  active,
  valueLabel,
  ltrValue = false,
  cycling = false,
  onClick,
}: AccessibilityToggleTileProps): JSX.Element {
  const accessibleName = cycling && valueLabel ? `${label}: ${valueLabel}` : label;

  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={cycling ? undefined : active}
      aria-label={accessibleName}
      className="focus-ring flex flex-col items-center justify-center gap-1.5 text-center transition-ui active:scale-[0.98] motion-reduce:active:scale-100 min-h-[92px] min-w-[44px] px-2 py-3 rounded-[var(--radius-xl)] cursor-pointer"
      style={{
        background: active ? 'var(--fs-accent)' : 'var(--fs-surface-2)',
        color: active ? 'var(--color-ink-on-accent)' : 'var(--fs-ink)',
        border: active ? '2px solid var(--fs-edge)' : '1px solid var(--color-border)',
      }}
    >
      <Icon size={20} aria-hidden="true" strokeWidth={2.1} />
      <span
        className="text-[13px] font-semibold leading-tight"
        style={{ fontFamily: 'var(--font-body)' }}
      >
        {label}
      </span>
      {valueLabel ? (
        <span
          aria-hidden="true"
          dir={ltrValue ? 'ltr' : undefined}
          className={`${ltrValue ? 'kinetic-number ' : ''}text-xs font-bold leading-tight`}
          style={{
            fontFamily: 'var(--font-body)',
            color: active ? 'var(--color-ink-on-accent)' : 'var(--fs-muted)',
            opacity: active ? 0.9 : 1,
          }}
        >
          {valueLabel}
        </span>
      ) : (
        <span
          aria-hidden="true"
          className="text-xs font-semibold leading-tight"
          style={{
            fontFamily: 'var(--font-body)',
            color: active ? 'var(--color-ink-on-accent)' : 'var(--fs-muted)',
            opacity: active ? 0.9 : 1,
          }}
        >
          {active ? 'פעיל' : 'כבוי'}
        </span>
      )}
    </button>
  );
}
