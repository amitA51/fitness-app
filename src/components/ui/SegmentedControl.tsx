// ============================================================================
// SegmentedControl — Canonical RTL-aware segmented tablist primitive.
//
// Craft invariants:
//   - >= 44px touch targets on every segment (HIG / WCAG 2.5.8).
//   - Single-line label safety (whitespace-nowrap + truncate) so Hebrew labels
//     never wrap onto two lines inside a pill.
//   - Instant pointer-down scale(0.97) press feedback (suppressed under
//     prefers-reduced-motion / html.reduce-motion).
//   - RTL-aware roving-tabindex keyboard navigation (ArrowLeft advances in RTL,
//     ArrowRight goes back; Home / End jump to visual first / last segment).
//   - Critically damped active pill glide (bounce: 0, duration: 0.24s) via
//     Framer Motion shared layoutId; instant swap under reduced motion.
//   - Tokenized glass rail (.liquid-glass-rail / .liquid-glass-active-pill)
//     with automatic High-Contrast and prefers-reduced-transparency fallbacks.
// ============================================================================

import { m } from 'framer-motion';
import type React from 'react';
import { memo, useCallback, useId } from 'react';
import { useIsRTL } from '../../hooks/useIsRTL';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { triggerHapticEffect } from '../../utils/haptics';

export interface SegmentOption<T extends string> {
  key: T;
  label: string;
  icon?: React.ReactNode;
  disabled?: boolean;
}

export interface SegmentedControlProps<T extends string> {
  options: readonly SegmentOption<T>[];
  value: T;
  onChange: (next: T) => void;
  /** Accessible Hebrew label for the tablist. */
  ariaLabel: string;
  /** Optional stable prefix for tab/panel ids. */
  idPrefix?: string;
  /** Stretch across full container width (default true). */
  fullWidth?: boolean;
  /** Extra classes on the rail container. */
  className?: string;
}

/**
 * Resolve keyboard arrow / Home / End navigation in visual order:
 * in RTL, ArrowLeft advances and ArrowRight moves back.
 * Returns `null` for non-navigation keys so the browser handles them normally.
 */
export function resolveSegmentKeyIndex(
  key: string,
  isRTL: boolean,
  currentIndex: number,
  count: number
): number | null {
  if (count <= 0) return null;
  if (key === 'Home') return 0;
  if (key === 'End') return count - 1;
  if (key !== 'ArrowRight' && key !== 'ArrowLeft') return null;
  const forward = isRTL ? key === 'ArrowLeft' : key === 'ArrowRight';
  return (currentIndex + (forward ? 1 : -1) + count) % count;
}

export const SegmentedControl = memo(function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
  idPrefix,
  fullWidth = true,
  className = '',
}: SegmentedControlProps<T>) {
  const autoId = useId();
  const prefix = idPrefix ?? `seg-${autoId}`;
  const isRTL = useIsRTL();
  const prefersReduced = useReducedMotion();
  const isReducedMotion =
    prefersReduced ||
    (typeof document !== 'undefined' &&
      document.documentElement.classList.contains('a11y-reduce-motion'));

  const select = useCallback(
    (next: T) => {
      if (next === value) return;
      triggerHapticEffect('selection', 'light');
      onChange(next);
    },
    [onChange, value]
  );

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLButtonElement>, idx: number) => {
      const targetIdx = resolveSegmentKeyIndex(e.key, isRTL, idx, options.length);
      if (targetIdx === null) return;
      e.preventDefault();

      // Skip disabled options safely if any exist.
      let candidateIdx = targetIdx;
      const step = e.key === 'Home' ? 1 : e.key === 'End' ? -1 : targetIdx >= idx ? 1 : -1;
      for (let hops = 0; hops < options.length; hops++) {
        const opt = options[candidateIdx];
        if (opt && !opt.disabled) {
          select(opt.key);
          document.getElementById(`${prefix}-tab-${opt.key}`)?.focus();
          return;
        }
        candidateIdx = (candidateIdx + step + options.length) % options.length;
      }
    },
    [options, isRTL, prefix, select]
  );

  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className={`liquid-glass-rail relative isolate ${
        fullWidth ? 'flex w-full' : 'inline-flex'
      } items-center gap-0.5 p-1 rounded-full ${className}`.trim()}
    >
      {options.map((opt, idx) => {
        const active = opt.key === value;
        return (
          <button
            type="button"
            key={opt.key}
            role="tab"
            id={`${prefix}-tab-${opt.key}`}
            aria-selected={active}
            aria-controls={`${prefix}-panel-${opt.key}`}
            disabled={opt.disabled}
            tabIndex={active ? 0 : -1}
            onClick={() => !opt.disabled && select(opt.key)}
            onKeyDown={(e) => handleKeyDown(e, idx)}
            className={`relative ${
              fullWidth ? 'flex-1 min-w-0' : 'shrink-0'
            } min-h-[44px] px-3 rounded-full inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer touch-manipulation bg-transparent border-0 ui-btn-base focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fs-accent)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--fs-surface)] disabled:opacity-40 disabled:cursor-not-allowed`}
            style={{
              color: active ? 'var(--fs-ink)' : 'var(--fs-muted)',
              fontFamily: 'var(--font-body)',
              fontSize: 13,
              fontWeight: active ? 700 : 500,
              letterSpacing: 'normal',
            }}
          >
            {active && (
              <m.span
                layoutId={`${prefix}-active-pill`}
                aria-hidden="true"
                transition={
                  isReducedMotion ? { duration: 0 } : { type: 'spring', bounce: 0, duration: 0.24 }
                }
                className="liquid-glass-active-pill absolute inset-0 rounded-full"
              />
            )}
            {opt.icon ? <span className="relative z-10 shrink-0">{opt.icon}</span> : null}
            <span className="relative z-10 truncate">{opt.label}</span>
          </button>
        );
      })}
    </div>
  );
}) as <T extends string>(props: SegmentedControlProps<T>) => React.ReactElement;

export default SegmentedControl;
