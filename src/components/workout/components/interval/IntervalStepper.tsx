// Numeric stepper row & shared header for IntervalTimer.

import { X as CloseIcon, Minus, Plus } from 'lucide-react';
import type React from 'react';
import { memo } from 'react';
import { triggerHaptic } from '../../../../utils/haptics';
import { INTERVAL_BTN_STYLE } from './intervalUiConstants';

const stepperRowStyle: React.CSSProperties = {
  background: 'var(--fs-surface)',
  border: '1px solid var(--fs-steel)',
  borderRadius: 14,
};

const stepperValueStyle: React.CSSProperties = {
  minWidth: 64,
  fontFamily: 'var(--font-display)',
  fontVariantNumeric: 'tabular-nums',
  color: 'var(--fs-ink)',
};

export interface IntervalStepperProps {
  label: string;
  value: number;
  unit?: string;
  step: number;
  min: number;
  max: number;
  onChange: (v: number) => void;
  format?: (v: number) => string;
}

export const IntervalStepper = memo<IntervalStepperProps>(
  ({ label, value, unit, step, min, max, onChange, format }) => {
    const applyValue = (next: number) => {
      triggerHaptic('light');
      onChange(Math.min(max, Math.max(min, next)));
    };

    return (
      <div className="flex items-center justify-between gap-3 py-2 px-3" style={stepperRowStyle}>
        <span
          className="font-semibold"
          style={{ fontFamily: 'var(--font-body)', color: 'var(--fs-ink)' }}
        >
          {label}
        </span>
        <div className="flex items-center gap-2">
          <button
            type="button"
            aria-label={`פחות ${label}`}
            disabled={value <= min}
            onClick={() => applyValue(value - step)}
            className="focus-ring"
            style={{
              ...INTERVAL_BTN_STYLE,
              width: 44,
              minHeight: 44,
              borderRadius: 9999,
              background: 'var(--fs-surface-2)',
              color: 'var(--fs-ink)',
              opacity: value <= min ? 0.45 : 1,
            }}
          >
            <Minus size={18} strokeWidth={2.5} aria-hidden="true" />
          </button>
          <output dir="ltr" className="text-center font-bold text-xl" style={stepperValueStyle}>
            {format ? format(value) : value}
            {unit && (
              <span className="text-xs ms-1" style={{ color: 'var(--fs-muted)' }}>
                {unit}
              </span>
            )}
          </output>
          <button
            type="button"
            aria-label={`יותר ${label}`}
            disabled={value >= max}
            onClick={() => applyValue(value + step)}
            className="focus-ring"
            style={{
              ...INTERVAL_BTN_STYLE,
              width: 44,
              minHeight: 44,
              borderRadius: 9999,
              background: 'color-mix(in srgb, var(--fs-accent) 18%, var(--fs-surface))',
              color: 'var(--fs-ink)',
              opacity: value >= max ? 0.45 : 1,
            }}
          >
            <Plus size={18} strokeWidth={2.5} aria-hidden="true" />
          </button>
        </div>
      </div>
    );
  }
);
IntervalStepper.displayName = 'IntervalStepper';

export const IntervalTimerHeader = memo<{ onClose: () => void }>(({ onClose }) => (
  <div className="flex items-center justify-between py-3 px-4">
    <h2
      className="m-0 font-bold text-xl"
      style={{ fontFamily: 'var(--font-display)', color: 'var(--fs-heading)' }}
    >
      טיימר אינטרוולים
    </h2>
    <button
      type="button"
      onClick={onClose}
      aria-label="סגירת הטיימר"
      className="focus-ring"
      style={{
        ...INTERVAL_BTN_STYLE,
        width: 44,
        minHeight: 44,
        borderRadius: 9999,
        background: 'var(--fs-surface-2)',
        color: 'var(--fs-ink)',
      }}
    >
      <CloseIcon size={20} aria-hidden="true" />
    </button>
  </div>
));
IntervalTimerHeader.displayName = 'IntervalTimerHeader';
