// ActionChip — compact tool button used across the active-workout exercise surface.

import type React from 'react';
import { memo } from 'react';

export interface ActionChipProps {
  icon: React.ReactNode;
  label?: string;
  onClick: () => void;
  active?: boolean;
  ariaLabel: string;
  dot?: boolean;
}

const ActionChip = memo<ActionChipProps>(({ icon, label, onClick, active, ariaLabel, dot }) => (
  <button
    type="button"
    onClick={(e) => {
      e.stopPropagation();
      onClick();
    }}
    aria-label={ariaLabel}
    aria-pressed={active}
    className={`workout-action-chip relative flex items-center justify-center gap-1.5 lg:gap-1 rounded-full text-[13px] lg:text-xs font-semibold tracking-[-0.01em] cursor-pointer transition-ui active:scale-95 motion-reduce:active:scale-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fs-accent)] focus-visible:ring-offset-1 [font-family:var(--font-body)] ${
      label ? 'px-3.5 lg:px-2.5 py-2' : 'px-3 py-2'
    } ${
      active
        ? 'border-0 shadow-[0_4px_12px_color-mix(in_srgb,var(--fs-accent)_24%,transparent)]'
        : 'border border-[color-mix(in_srgb,var(--color-border)_90%,transparent)] shadow-[var(--elevation-1)]'
    }`}
    style={{
      background: active ? 'var(--fs-accent)' : 'var(--fs-surface)',
      color: active ? 'var(--color-ink-on-accent)' : 'var(--fs-ink)',
      minHeight: 44,
      minWidth: label ? undefined : 44,
      flexShrink: 0,
      scrollSnapAlign: 'start',
      whiteSpace: 'nowrap',
    }}
  >
    <span className="inline-flex items-center justify-center size-[15px] shrink-0">{icon}</span>
    {label && <span>{label}</span>}
    {dot && (
      <span
        aria-hidden="true"
        className="absolute top-1 size-1.5 rounded-full"
        style={{
          insetInlineEnd: 4,
          background: active ? 'var(--color-ink-on-accent)' : 'var(--fs-accent)',
        }}
      />
    )}
  </button>
));

ActionChip.displayName = 'ActionChip';

export default ActionChip;
