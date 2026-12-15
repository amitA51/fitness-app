// ============================================================================
// SegmentedControlView — secondary in-tab navigation (Workouts: history/strength,
// Body: weight/measurements/photos).
// ============================================================================

import type React from 'react';
import { memo, useCallback } from 'react';
import { GlassLens } from '../../../components/liquid-glass/glass-lens';
import { useIsRTL } from '../../../hooks/useIsRTL';
import { useReducedMotion } from '../../../hooks/useReducedMotion';
import { triggerHapticEffect } from '../../../utils/haptics';
import '../progress.css';
import { type SegmentOption, arrowKeyTargetIndex } from './segmentedControlUtils';

interface SegmentedControlProps<T extends string> {
  options: readonly SegmentOption<T>[];
  value: T;
  onChange: (next: T) => void;
  /** Accessible label for the tablist. */
  ariaLabel: string;
  /** Stable prefix for the tab/panel ids. */
  idPrefix: string;
}

export const SegmentedControl = memo(function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
  idPrefix,
}: SegmentedControlProps<T>) {
  const isRTL = useIsRTL();
  const reduced = useReducedMotion();

  const select = useCallback(
    (next: T) => {
      if (next === value) return;
      triggerHapticEffect('selection', 'light');
      onChange(next);
    },
    [onChange, value]
  );

  const onKeyDown = useCallback(
    (e: React.KeyboardEvent, idx: number) => {
      const targetIdx = arrowKeyTargetIndex(e.key, isRTL, idx, options.length);
      if (targetIdx === null) return;
      e.preventDefault();
      const next = options[targetIdx];
      if (!next) return;
      select(next.key);
      document.getElementById(`${idPrefix}-tab-${next.key}`)?.focus();
    },
    [options, select, idPrefix, isRTL]
  );

  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      data-glass-host
      className="liquid-glass-rail relative isolate flex gap-0.5 p-1 rounded-full"
    >
      <GlassLens value={value} disabled={reduced} />
      {options.map((opt, idx) => {
        const active = opt.key === value;
        return (
          <button
            type="button"
            key={opt.key}
            role="tab"
            id={`${idPrefix}-tab-${opt.key}`}
            aria-selected={active}
            aria-controls={`${idPrefix}-panel-${opt.key}`}
            tabIndex={active ? 0 : -1}
            onClick={() => select(opt.key)}
            onKeyDown={(e) => onKeyDown(e, idx)}
            className="pg-seg-btn focus-ring rounded-full active:scale-[0.97] motion-reduce:active:scale-100"
          >
            {active && (
              <span
                data-glass-highlight
                aria-hidden="true"
                className="liquid-glass-active-pill absolute inset-0 rounded-full"
              />
            )}
            <span className="relative z-20">{opt.label}</span>
          </button>
        );
      })}
    </div>
  );
}) as <T extends string>(props: SegmentedControlProps<T>) => React.ReactElement;

export default SegmentedControl;
