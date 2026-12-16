import { Minus, Plus } from 'lucide-react';
import { memo } from 'react';

export interface SetStepperPillProps {
  currentValue: number;
  displayValue: number;
  unit: string;
  valueAriaLabel: string;
  decrementAriaLabel: string;
  incrementAriaLabel: string;
  isGhost: boolean;
  showQuickButtons: boolean;
  onTapValue: () => void;
  onIncrement: () => void;
  onDecrement: () => void;
}

const STEPPER_BTN_STYLE = {
  width: 44,
  height: 44,
  minWidth: 44,
  minHeight: 44,
  background: 'var(--fs-surface)',
  border: '1px solid var(--color-border)',
  color: 'var(--fs-ink)',
} as const;

export const SetStepperPill = memo(function SetStepperPill({
  currentValue,
  displayValue,
  unit,
  valueAriaLabel,
  decrementAriaLabel,
  incrementAriaLabel,
  isGhost,
  showQuickButtons,
  onTapValue,
  onIncrement,
  onDecrement,
}: SetStepperPillProps) {
  return (
    <div className="set-stepper-pill" dir="ltr" style={{ minHeight: 52 }}>
      {showQuickButtons && (
        <button
          type="button"
          onClick={onDecrement}
          disabled={currentValue <= 0}
          aria-label={decrementAriaLabel}
          className="set-stepper-btn workout-stepper-pill-btn focus-ring touch-manipulation motion-reduce:active:scale-100"
          style={STEPPER_BTN_STYLE}
        >
          <Minus size={17} strokeWidth={2.4} aria-hidden="true" />
        </button>
      )}

      <button
        type="button"
        dir="rtl"
        onClick={onTapValue}
        aria-label={valueAriaLabel}
        className="focus-ring touch-manipulation flex-1 min-w-0 flex items-baseline justify-center gap-1.5 py-1.5 rounded-lg transition-[transform,background-color] duration-150 hover:bg-[var(--fs-overlay-hover)] active:scale-[0.97] motion-reduce:active:scale-100"
        style={{
          minHeight: 44,
          background: 'transparent',
          border: 'none',
          cursor: 'pointer',
        }}
      >
        <span
          dir="ltr"
          className="kinetic-number"
          style={{
            fontFamily: 'var(--font-display)',
            fontWeight: 700,
            fontSize: 22,
            lineHeight: 1,
            color: isGhost ? 'var(--fs-muted)' : 'var(--fs-ink)',
          }}
        >
          {displayValue}
        </span>
        <span
          style={{
            fontFamily: 'var(--font-body)',
            fontSize: 12,
            fontWeight: 600,
            color: 'var(--fs-muted)',
          }}
        >
          {unit}
        </span>
      </button>

      {showQuickButtons && (
        <button
          type="button"
          onClick={onIncrement}
          aria-label={incrementAriaLabel}
          className="set-stepper-btn workout-stepper-pill-btn focus-ring touch-manipulation motion-reduce:active:scale-100"
          style={STEPPER_BTN_STYLE}
        >
          <Plus size={17} strokeWidth={2.4} aria-hidden="true" />
        </button>
      )}
    </div>
  );
});
