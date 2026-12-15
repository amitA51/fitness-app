// Cohesive visual sub-components for NumpadOverlay:
// AnimatedValue, NumpadButton, PresetButton, ValueStepper, GhostValue, BarbellPlatePill.

import { m } from 'framer-motion';
import { Calculator } from 'lucide-react';
import type React from 'react';
import { memo, useCallback, useMemo, useRef } from 'react';
import { useReducedMotion } from '../../../hooks/useReducedMotion';
import { triggerHaptic } from '../../../utils/haptics';
import type { PlateLoadResult } from '../../../utils/plateCalculator';
import { toDigitSlots } from './numpadTypes';

const displayValueStyle: React.CSSProperties = {
  fontFamily: 'var(--font-display)',
  fontSize: 'clamp(52px, 16vw, 84px)',
  fontWeight: 700,
  lineHeight: 0.9,
  letterSpacing: '-0.03em',
  color: 'var(--fs-heading)',
};

const unitSuffixStyle: React.CSSProperties = {
  fontFamily: 'var(--font-body)',
  fontSize: '15px',
  fontWeight: 600,
  letterSpacing: '-0.01em',
  color: 'var(--fs-muted)',
};

const numpadKeyBaseStyle: React.CSSProperties = {
  minWidth: 72,
  minHeight: 72,
  width: 72,
  height: 72,
  borderRadius: 12,
  border: '1px solid var(--fs-edge)',
  fontFamily: 'var(--font-display)',
  fontWeight: 600,
  letterSpacing: '-0.01em',
};

const numpadVariantStyle: Record<string, React.CSSProperties> = {
  number: { backgroundColor: 'var(--fs-surface)', color: 'var(--fs-heading)' },
  action: { backgroundColor: 'var(--fs-surface-2)', color: 'var(--fs-heading)' },
  delete: { backgroundColor: 'var(--fs-surface)', color: 'var(--fs-warn)' },
  submit: { backgroundColor: 'var(--fs-accent)', color: 'var(--color-ink-on-accent)' },
};

const presetBaseStyle: React.CSSProperties = {
  minWidth: 44,
  minHeight: 44,
  padding: '8px 14px',
  borderRadius: 999,
  fontFamily: 'var(--font-mono)',
  fontSize: '12px',
  letterSpacing: '-0.01em',
  fontWeight: 600,
};

const previousDotStyle: React.CSSProperties = {
  width: 8,
  height: 8,
  backgroundColor: 'var(--fs-accent)',
  border: '1px solid var(--fs-edge)',
  borderRadius: 12,
};

const stepperIncStyle: React.CSSProperties = {
  minHeight: 48,
  backgroundColor: 'var(--fs-accent)',
  border: '1.5px solid var(--fs-edge)',
  color: 'var(--color-ink-on-accent)',
  fontFamily: 'var(--font-mono)',
  borderRadius: 12,
};

const stepperDecStyle: React.CSSProperties = {
  minHeight: 48,
  backgroundColor: 'var(--fs-surface)',
  border: '1.5px solid var(--fs-warn)',
  color: 'var(--fs-warn)',
  fontFamily: 'var(--font-mono)',
  borderRadius: 12,
};

const platePillStyle: React.CSSProperties = {
  padding: '6px 14px',
  borderRadius: 999,
  border: '1px solid var(--fs-edge)',
  backgroundColor: 'var(--fs-surface-2)',
  color: 'var(--fs-accent-text)',
  fontFamily: 'var(--font-body)',
  fontSize: '12px',
  fontWeight: 700,
};

/** Animated display — big heading numeral on background surface */
export const AnimatedValue = memo<{ value: string; target: 'weight' | 'reps' | null }>(
  ({ value, target }) => {
    const shouldReduceMotion = useReducedMotion();
    const displayValue = value || '0';
    const slots = useMemo(() => toDigitSlots(displayValue), [displayValue]);

    return (
      <div className="inline-flex items-baseline justify-center gap-2">
        <m.div
          key={displayValue}
          className="tabular-nums kinetic-number"
          dir="ltr"
          style={displayValueStyle}
          initial={shouldReduceMotion ? false : { transform: 'scale(1.03)' }}
          animate={{ transform: 'scale(1)' }}
          transition={{ duration: shouldReduceMotion ? 0 : 0.14 }}
        >
          {slots.map((slot) => (
            <m.span
              key={slot.slotId}
              initial={
                shouldReduceMotion ? { opacity: 1 } : { opacity: 0, transform: 'translateY(-10px)' }
              }
              animate={{ opacity: 1, transform: 'translateY(0px)' }}
              className="inline-block"
              transition={
                shouldReduceMotion
                  ? { duration: 0 }
                  : {
                      type: 'spring',
                      stiffness: 500,
                      damping: 30,
                      delay: slot.delaySec,
                    }
              }
            >
              {slot.char}
            </m.span>
          ))}
        </m.div>

        <m.span
          style={unitSuffixStyle}
          initial={shouldReduceMotion ? { opacity: 1 } : { opacity: 0 }}
          animate={{ opacity: 1 }}
        >
          {target === 'weight' ? 'ק״ג' : 'חזרות'}
        </m.span>
      </div>
    );
  }
);
AnimatedValue.displayName = 'AnimatedValue';

/** Numpad key — sharp surface square with heading-color text */
export const NumpadButton = memo<{
  value: string | number | null;
  onDigitInput: (digit: string) => void;
  onBackspace: () => void;
  variant?: 'number' | 'action' | 'delete' | 'submit';
  disabled?: boolean;
  label?: string;
}>(({ value, onDigitInput, onBackspace, variant = 'number', disabled = false, label }) => {
  const shouldReduceMotion = useReducedMotion();
  const buzzedOnDownRef = useRef(false);

  const emitKeyAction = useCallback(() => {
    if (disabled || value === null) return;
    if (value === '⌫') {
      onBackspace();
    } else {
      onDigitInput(String(value));
    }
  }, [value, onDigitInput, onBackspace, disabled]);

  const handleKeyPointerDown = useCallback(
    (e: React.PointerEvent<HTMLButtonElement>) => {
      if (disabled || value === null || e.pointerType === 'mouse') return;
      triggerHaptic('light');
      buzzedOnDownRef.current = true;
      if (shouldReduceMotion) return;
      e.currentTarget.style.transform = 'scale(0.92)';
    },
    [value, disabled, shouldReduceMotion]
  );

  const handleKeyPointerRelease = useCallback((e: React.PointerEvent<HTMLButtonElement>) => {
    e.currentTarget.style.transform = '';
  }, []);

  const handleKeyPress = useCallback(() => {
    if (disabled || value === null) return;
    if (buzzedOnDownRef.current) {
      buzzedOnDownRef.current = false;
    } else {
      triggerHaptic('light');
    }
    emitKeyAction();
  }, [emitKeyAction, value, disabled]);

  if (value === null) {
    return <div className="size-20" />;
  }

  const ariaLabel =
    label ?? (variant === 'delete' ? 'מחיקה' : variant === 'submit' ? 'אישור' : String(value));

  const extraClass =
    variant === 'number' || variant === 'action'
      ? ' magnetic-card'
      : variant === 'submit'
        ? ' accent-glow'
        : '';

  return (
    <button
      type="button"
      onPointerDown={handleKeyPointerDown}
      onPointerUp={handleKeyPointerRelease}
      onPointerLeave={handleKeyPointerRelease}
      onPointerCancel={handleKeyPointerRelease}
      onClick={handleKeyPress}
      disabled={disabled}
      className={`focus-ring relative flex items-center justify-center transition-transform duration-100${extraClass}`}
      style={{
        ...numpadKeyBaseStyle,
        ...numpadVariantStyle[variant],
        fontSize: variant === 'number' ? 32 : 20,
        opacity: disabled ? 0.3 : 1,
        cursor: disabled ? 'not-allowed' : 'pointer',
      }}
      aria-label={ariaLabel}
    >
      {value}
    </button>
  );
});
NumpadButton.displayName = 'NumpadButton';

/** Preset chip — surface, accent fill when selected */
export const PresetButton = memo<{
  value: number;
  isSelected: boolean;
  onPresetPick: (value: number) => void;
  isPrevious?: boolean;
}>(({ value, isSelected, onPresetPick, isPrevious }) => {
  const shouldReduceMotion = useReducedMotion();
  return (
    <button
      type="button"
      onClick={() => {
        triggerHaptic();
        onPresetPick(value);
      }}
      className="focus-ring relative cursor-pointer transition-[transform,background-color,border-color] duration-150 active:scale-[0.96] motion-reduce:active:scale-100"
      style={{
        ...presetBaseStyle,
        border: isSelected ? '2px solid var(--color-ink-on-accent)' : '2px solid var(--fs-edge)',
        backgroundColor: isSelected ? 'var(--fs-accent)' : 'var(--fs-surface)',
        color: isSelected ? 'var(--color-ink-on-accent)' : 'var(--fs-heading)',
      }}
      aria-label={`ערך ${value}`}
    >
      {value}
      {isPrevious && (
        <m.div
          aria-hidden="true"
          className="absolute -top-1 -end-1"
          style={previousDotStyle}
          animate={
            shouldReduceMotion
              ? { opacity: 1 }
              : { transform: ['scale(1)', 'scale(1.2)', 'scale(1)'] }
          }
          transition={
            shouldReduceMotion
              ? { duration: 0 }
              : { duration: 1.5, repeat: Number.POSITIVE_INFINITY }
          }
        />
      )}
    </button>
  );
});
PresetButton.displayName = 'PresetButton';

/** Increment/Decrement stepper — 390px-safe 2-row 4-col thumb grid */
export const ValueStepper = memo<{
  currentValue: number;
  increments: readonly number[];
  onStepAdjust: (delta: number) => void;
}>(({ currentValue, increments, onStepAdjust }) => (
  <div className="flex flex-col gap-2.5 w-full" dir="ltr">
    <div className="grid grid-cols-4 gap-2">
      {increments.map((inc) => (
        <button
          key={`inc-${inc}`}
          type="button"
          onClick={() => {
            triggerHaptic();
            onStepAdjust(inc);
          }}
          className="focus-ring flex items-center justify-center text-sm font-bold cursor-pointer transition-transform duration-150 active:scale-[0.94] motion-reduce:active:scale-100"
          style={stepperIncStyle}
          aria-label={`הוספת ${inc}`}
        >
          <span dir="ltr" className="kinetic-number">
            +{inc}
          </span>
        </button>
      ))}
    </div>

    <div className="grid grid-cols-4 gap-2">
      {increments.map((inc) => (
        <button
          key={`dec-${inc}`}
          type="button"
          disabled={currentValue <= 0}
          onClick={() => {
            triggerHaptic();
            onStepAdjust(-inc);
          }}
          className="focus-ring flex items-center justify-center text-sm font-bold cursor-pointer transition-transform duration-150 active:scale-[0.94] motion-reduce:active:scale-100 disabled:opacity-40 disabled:cursor-not-allowed"
          style={stepperDecStyle}
          aria-label={`הפחתת ${inc}`}
        >
          <span dir="ltr" className="kinetic-number">
            −{inc}
          </span>
        </button>
      ))}
    </div>
  </div>
));
ValueStepper.displayName = 'ValueStepper';

/** Previous value ghost indicator — mono editorial chip */
export const GhostValue = memo<{ value: number; label: string; entryX?: number }>(
  ({ value, label, entryX = -10 }) => {
    const shouldReduceMotion = useReducedMotion();
    return (
      <m.div
        className="flex items-center gap-2 px-3 py-1.5 rounded-xl"
        style={{ backgroundColor: 'var(--fs-surface-2)' }}
        initial={
          shouldReduceMotion ? { opacity: 1 } : { opacity: 0, transform: `translateX(${entryX}px)` }
        }
        animate={{ opacity: 1, transform: 'translateX(0px)' }}
      >
        <span
          style={{
            fontFamily: 'var(--font-body)',
            fontSize: '12px',
            color: 'var(--fs-muted)',
            fontWeight: 600,
          }}
        >
          {label}
        </span>
        <span
          dir="ltr"
          className="tabular-nums kinetic-number"
          style={{
            fontFamily: 'var(--font-mono)',
            fontSize: '13px',
            color: 'var(--fs-heading)',
            fontWeight: 700,
          }}
        >
          {value}
        </span>
      </m.div>
    );
  }
);
GhostValue.displayName = 'GhostValue';

/** Inline barbell plate-load summary pill (1-tap open PlateCalculatorOverlay when wired) */
export const BarbellPlatePill = memo<{
  load: PlateLoadResult;
  formatted: string;
  onOpenPlateCalc?: () => void;
}>(({ load, formatted, onOpenPlateCalc }) => {
  const pillContent = (
    <>
      <Calculator size={14} aria-hidden="true" />
      <span dir="ltr" className="kinetic-number">
        {load.platesPerSide.join(' + ')}
      </span>
      <span>
        כל צד
        {!load.isExact && (
          <>
            {' '}
            · בפועל{' '}
            <span dir="ltr" className="kinetic-number">
              {load.loadedWeight}
            </span>{' '}
            ק״ג
          </>
        )}
      </span>
    </>
  );

  return (
    <div className="flex justify-center mt-2">
      {onOpenPlateCalc ? (
        <button
          type="button"
          onClick={() => {
            triggerHaptic('light');
            onOpenPlateCalc();
          }}
          aria-label={`מחשבון פלטות: ${formatted}`}
          className="focus-ring inline-flex items-center gap-1.5 cursor-pointer"
          style={{ ...platePillStyle, minHeight: 44 }}
        >
          {pillContent}
        </button>
      ) : (
        <div className="inline-flex items-center gap-1.5" style={platePillStyle}>
          {pillContent}
        </div>
      )}
    </div>
  );
});
BarbellPlatePill.displayName = 'BarbellPlatePill';
