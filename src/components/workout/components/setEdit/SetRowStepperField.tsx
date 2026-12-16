import type React from 'react';
import { memo } from 'react';
import {
  EDIT_INPUT_STYLE,
  EDIT_LABEL_STYLE,
  STEPPER_ACCENT_STYLE,
  STEPPER_NEUTRAL_STYLE,
} from './setEditUtils';

export interface SetRowStepperFieldProps {
  id: string;
  label: string;
  inputAriaLabel: string;
  decrementAriaLabel: string;
  incrementAriaLabel: string;
  inputMode: 'decimal' | 'numeric';
  step?: string | undefined;
  value: number;
  onDecrement: () => void;
  onIncrement: () => void;
  onInputChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onSubmit: () => void;
}

export const SetRowStepperField = memo(function SetRowStepperField({
  id,
  label,
  inputAriaLabel,
  decrementAriaLabel,
  incrementAriaLabel,
  inputMode,
  step,
  value,
  onDecrement,
  onIncrement,
  onInputChange,
  onSubmit,
}: SetRowStepperFieldProps) {
  return (
    <div>
      <label htmlFor={id} style={EDIT_LABEL_STYLE}>
        {label}
      </label>
      <div className="flex items-center gap-1" dir="ltr">
        <button
          type="button"
          onClick={onDecrement}
          disabled={value <= 0}
          className="transition-transform duration-150 active:scale-[0.97] motion-reduce:active:scale-100 disabled:opacity-40 focus-ring touch-manipulation"
          style={STEPPER_NEUTRAL_STYLE}
          aria-label={decrementAriaLabel}
        >
          −
        </button>
        <input
          id={id}
          type="number"
          inputMode={inputMode}
          dir="ltr"
          min={0}
          step={step}
          value={value}
          onChange={onInputChange}
          onClick={(e) => e.stopPropagation()}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              onSubmit();
            }
          }}
          aria-label={inputAriaLabel}
          className="kinetic-number focus-ring [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
          style={EDIT_INPUT_STYLE}
        />
        <button
          type="button"
          onClick={onIncrement}
          className="transition-transform duration-150 active:scale-[0.97] motion-reduce:active:scale-100 focus-ring touch-manipulation"
          style={STEPPER_ACCENT_STYLE}
          aria-label={incrementAriaLabel}
        >
          +
        </button>
      </div>
    </div>
  );
});
