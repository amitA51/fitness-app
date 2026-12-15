import { AnimatePresence, m } from 'framer-motion';
import { Calculator } from 'lucide-react';
// NumpadOverlay - Fresh Steel / Obsidian numpad for weight/reps
// Dark masthead, surface body, sharp corners, oversized display numerals.
// Uses Portal rendering via ModalOverlay for proper z-index stacking and focus management
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useReducedMotion } from '../../../hooks/useReducedMotion';
import { triggerHaptic } from '../../../utils/haptics';
import {
  DEFAULT_BAR_WEIGHT_KG,
  calculateBarbellPlateLoad,
  formatPlateLoad,
  isBarbellExercise,
} from '../../../utils/plateCalculator';
import { LiveRegion } from '../../ui/Accessible';
import { ModalOverlay } from '../../ui/ModalOverlay';
import { splitExerciseName } from '../core/exerciseDisplayName';

// ============================================================
// TYPES
// ============================================================

interface NumpadOverlayProps {
  isOpen: boolean;
  target: 'weight' | 'reps' | null;
  value: string;
  onInput: (digit: string) => void;
  onSetValue: (value: string) => void;
  onDelete: () => void;
  onSubmit: () => void;
  /** Clear the whole value in one tap (calculator "C"). */
  onClear?: () => void;
  /** Submit weight and re-target the numpad to reps without closing. */
  onSubmitAdvance?: () => void;
  onClose: () => void;
  /** Previous value for this set (ghost value) */
  previousValue?: number;
  /** Recent values used for this exercise */
  recentValues?: number[];
  /** Exercise name for context */
  exerciseName?: string;
  /** Last workout's value for comparison */
  lastWorkoutValue?: number;
  /** Live value of the active set when opened (seeds stepper mode when value === '') */
  currentValue?: number;
  /** Catalogue equipment key for barbell plate-pill detection */
  equipment?: string;
  /** Barbell weight in kg (defaults to 20 kg) */
  barWeight?: number;
  /** Opens PlateCalculatorOverlay in 1 tap from the inline barbell plate pill */
  onOpenPlateCalc?: () => void;
}

// ============================================================
// CONSTANTS
// ============================================================

const WEIGHT_PRESETS = [20, 40, 60, 80, 100, 120];
const REPS_PRESETS = [6, 8, 10, 12, 15, 20];
const WEIGHT_INCREMENTS = [1.25, 2.5, 5, 10];
const REPS_INCREMENTS = [1, 2, 3, 5];

// ============================================================
// SUB-COMPONENTS
// ============================================================

/** Animated display — big navy number on bone */
const AnimatedValue = memo<{ value: string; target: 'weight' | 'reps' | null }>(
  ({ value, target }) => {
    const shouldReduceMotion = useReducedMotion();
    const displayValue = value || '0';
    const prevValueRef = useRef(displayValue);
    const [isChanging, setIsChanging] = useState(false);

    useEffect(() => {
      if (prevValueRef.current !== displayValue) {
        setIsChanging(true);
        prevValueRef.current = displayValue;
        const timer = setTimeout(() => setIsChanging(false), 150);
        return () => clearTimeout(timer);
      }
      return undefined;
    }, [displayValue]);

    return (
      <div className="inline-flex items-baseline justify-center gap-2">
        <m.div
          className="tabular-nums kinetic-number"
          dir="ltr"
          style={{
            fontFamily: 'var(--font-display)',
            fontSize: 'clamp(52px, 16vw, 84px)',
            fontWeight: 700,
            lineHeight: 0.9,
            letterSpacing: '-0.03em',
            color: 'var(--fs-heading)',
          }}
          animate={shouldReduceMotion ? {} : { scale: isChanging ? [1, 1.04, 1] : 1 }}
          transition={{ duration: 0.15 }}
        >
          {displayValue.split('').map((char, i) => (
            <m.span
              key={`${i}-${char}`}
              initial={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, y: -12 }}
              animate={shouldReduceMotion ? { opacity: 1 } : { opacity: 1, y: 0 }}
              className="inline-block"
              transition={
                shouldReduceMotion
                  ? { duration: 0 }
                  : {
                      type: 'spring',
                      stiffness: 500,
                      damping: 30,
                      delay: i * 0.02,
                    }
              }
            >
              {char}
            </m.span>
          ))}
        </m.div>

        {/* Unit suffix — baseline-aligned, never clipped */}
        <m.span
          style={{
            fontFamily: 'var(--font-body)',
            fontSize: '15px',
            fontWeight: 600,
            letterSpacing: '-0.01em',
            color: 'var(--fs-muted)',
          }}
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
const NumpadButton = memo<{
  value: string | number | null;
  onInput: (digit: string) => void;
  onDelete: () => void;
  variant?: 'number' | 'action' | 'delete' | 'submit';
  disabled?: boolean;
  label?: string;
}>(({ value, onInput, onDelete, variant = 'number', disabled = false, label }) => {
  const shouldReduceMotion = useReducedMotion();
  // True once pointerDown has already fired the per-press haptic for this press
  // (touch/pen), so the follow-up click doesn't double-buzz.
  const buzzedOnDownRef = useRef(false);

  const emit = useCallback(() => {
    if (disabled || value === null) return;
    if (value === '⌫') {
      onDelete();
    } else {
      onInput(String(value));
    }
  }, [value, onInput, onDelete, disabled]);

  // Per-digit feedback fires on pointerDown for the snappiest feel, BUT only for
  // touch/pen — a mouse gets neither the tap haptic nor the press-scale (both
  // suppressed when pointerType === 'mouse'). The value emit still happens on
  // click so keyboard/AT activation (detail === 0, no pointer event) works.
  const handlePointerDown = useCallback(
    (e: React.PointerEvent<HTMLButtonElement>) => {
      if (disabled || value === null || e.pointerType === 'mouse') return;
      // Single soft tap is owned here. The parent handleInput/handleDelete do NOT
      // also fire a haptic, so each keypress buzzes exactly once.
      triggerHaptic('light');
      buzzedOnDownRef.current = true;
      if (shouldReduceMotion) return;
      e.currentTarget.style.transform = 'scale(0.92)';
    },
    [value, disabled, shouldReduceMotion]
  );

  const releasePress = useCallback((e: React.PointerEvent<HTMLButtonElement>) => {
    e.currentTarget.style.transform = '';
  }, []);

  const handleClick = useCallback(() => {
    if (disabled || value === null) return;
    // Touch/pen already buzzed on pointerDown — consume that flag and skip.
    // Mouse and keyboard/AT (no preceding pointerdown buzz) buzz here instead.
    if (buzzedOnDownRef.current) {
      buzzedOnDownRef.current = false;
    } else {
      triggerHaptic('light');
    }
    emit();
  }, [emit, value, disabled]);

  if (value === null) {
    return <div className="w-20 h-20" />;
  }

  // Fresh Steel / Obsidian — sharp edges, heading-on-surface, accent submit
  const baseStyle: React.CSSProperties = {
    minWidth: 72,
    minHeight: 72,
    width: 72,
    height: 72,
    borderRadius: 12,
    border: '1px solid var(--fs-edge)',
    fontFamily: 'var(--font-display)',
    fontWeight: 600,
    fontSize: variant === 'number' ? 32 : 20,
    letterSpacing: '-0.01em',
  };

  const variantStyle: Record<string, React.CSSProperties> = {
    number: { backgroundColor: 'var(--fs-surface)', color: 'var(--fs-heading)' },
    action: { backgroundColor: 'var(--fs-surface-2)', color: 'var(--fs-heading)' },
    delete: { backgroundColor: 'var(--fs-surface)', color: 'var(--fs-warn)' },
    submit: { backgroundColor: 'var(--fs-accent)', color: 'var(--color-ink-on-accent)' },
  };

  const getAriaLabel = (): string => {
    if (label) return label;
    if (variant === 'delete') return 'מחיקה';
    if (variant === 'submit') return 'אישור';
    return String(value);
  };

  const extraClass =
    variant === 'number' || variant === 'action'
      ? ' magnetic-card'
      : variant === 'submit'
        ? ' accent-glow'
        : '';

  return (
    <button
      type="button"
      onPointerDown={handlePointerDown}
      onPointerUp={releasePress}
      onPointerLeave={releasePress}
      onPointerCancel={releasePress}
      onClick={handleClick}
      disabled={disabled}
      className={`focus-ring relative flex items-center justify-center transition-transform duration-100${extraClass}`}
      style={{
        ...baseStyle,
        ...variantStyle[variant],
        opacity: disabled ? 0.3 : 1,
        cursor: disabled ? 'not-allowed' : 'pointer',
      }}
      aria-label={getAriaLabel()}
    >
      {value}
    </button>
  );
});

NumpadButton.displayName = 'NumpadButton';

/** Preset chip — surface, accent fill when selected */
const PresetButton = memo<{
  value: number;
  isSelected: boolean;
  onSelect: (value: number) => void;
  isPrevious?: boolean;
}>(({ value, isSelected, onSelect, isPrevious }) => {
  const shouldReduceMotion = useReducedMotion();
  return (
    <m.button
      whileTap={{ scale: shouldReduceMotion ? 1 : 0.96 }}
      onClick={() => {
        triggerHaptic();
        onSelect(value);
      }}
      className="focus-ring relative transition-ui"
      style={{
        minWidth: 44,
        minHeight: 44,
        padding: '8px 14px',
        borderRadius: 999,
        border: isSelected ? '2px solid var(--color-ink-on-accent)' : '2px solid var(--fs-edge)',
        backgroundColor: isSelected ? 'var(--fs-accent)' : 'var(--fs-surface)',
        // Selected chip sits on the mint accent fill — use ink-on-accent so it
        // stays legible in dark mode (where --fs-heading is light text).
        color: isSelected ? 'var(--color-ink-on-accent)' : 'var(--fs-heading)',
        fontFamily: 'var(--font-mono)',
        fontSize: '12px',
        letterSpacing: '-0.01em',
        fontWeight: 600,
      }}
      aria-label={`ערך ${value}`}
    >
      {value}
      {isPrevious && (
        <m.div
          className="absolute -top-1 -end-1"
          style={{
            width: 8,
            height: 8,
            backgroundColor: 'var(--fs-accent)',
            border: '1px solid var(--fs-edge)',
            borderRadius: 12,
          }}
          animate={shouldReduceMotion ? {} : { scale: [1, 1.2, 1] }}
          transition={
            shouldReduceMotion
              ? { duration: 0 }
              : { duration: 1.5, repeat: Number.POSITIVE_INFINITY }
          }
        />
      )}
    </m.button>
  );
});

PresetButton.displayName = 'PresetButton';

/** Increment/Decrement stepper — 390px-safe 2-row 4-col thumb grid (zero horizontal overflow) */
const ValueStepper = memo<{
  currentValue: number;
  increments: number[];
  onAdjust: (delta: number) => void;
}>(({ currentValue, increments, onAdjust }) => {
  const shouldReduceMotion = useReducedMotion();
  return (
    <div className="flex flex-col gap-2.5 w-full" dir="ltr">
      {/* Increase row — 4 equal >=48px touch buttons */}
      <div className="grid grid-cols-4 gap-2">
        {increments.map((inc) => (
          <m.button
            key={`inc-${inc}`}
            type="button"
            whileTap={{ scale: shouldReduceMotion ? 1 : 0.94 }}
            onClick={() => {
              triggerHaptic();
              onAdjust(inc);
            }}
            className="focus-ring flex items-center justify-center transition-ui"
            style={{
              minHeight: 48,
              backgroundColor: 'var(--fs-accent)',
              border: '1.5px solid var(--fs-edge)',
              color: 'var(--color-ink-on-accent)',
              fontFamily: 'var(--font-mono)',
              fontSize: '14px',
              fontWeight: 700,
              borderRadius: 12,
              cursor: 'pointer',
            }}
            aria-label={`הוספת ${inc}`}
          >
            <span dir="ltr" className="kinetic-number">
              +{inc}
            </span>
          </m.button>
        ))}
      </div>

      {/* Decrease row — 4 equal >=48px touch buttons */}
      <div className="grid grid-cols-4 gap-2">
        {increments.map((inc) => (
          <m.button
            key={`dec-${inc}`}
            type="button"
            disabled={currentValue <= 0}
            whileTap={{ scale: shouldReduceMotion ? 1 : 0.94 }}
            onClick={() => {
              triggerHaptic();
              onAdjust(-inc);
            }}
            className="focus-ring flex items-center justify-center transition-ui disabled:opacity-40"
            style={{
              minHeight: 48,
              backgroundColor: 'var(--fs-surface)',
              border: '1.5px solid var(--fs-warn)',
              color: 'var(--fs-warn)',
              fontFamily: 'var(--font-mono)',
              fontSize: '14px',
              fontWeight: 700,
              borderRadius: 12,
              cursor: currentValue <= 0 ? 'not-allowed' : 'pointer',
            }}
            aria-label={`הפחתת ${inc}`}
          >
            <span dir="ltr" className="kinetic-number">
              −{inc}
            </span>
          </m.button>
        ))}
      </div>
    </div>
  );
});

ValueStepper.displayName = 'ValueStepper';

/** Previous value ghost indicator — mono editorial chip */
const GhostValue = memo<{ value: number; label: string; entryX?: number }>(
  ({ value, label, entryX = -10 }) => {
    const shouldReduceMotion = useReducedMotion();
    return (
      <m.div
        className="flex items-center gap-2 px-3 py-1.5"
        style={{
          backgroundColor: 'var(--fs-surface-2)',
          borderRadius: 12,
        }}
        initial={shouldReduceMotion ? { opacity: 1 } : { opacity: 0, x: entryX }}
        animate={shouldReduceMotion ? { opacity: 1 } : { opacity: 1, x: 0 }}
      >
        <span
          style={{
            fontFamily: 'var(--font-body)',
            fontSize: '11px',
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

// ============================================================
// MAIN COMPONENT
// ============================================================

/**
 * NumpadOverlay - Fresh Steel / Obsidian numpad for precise input
 *
 * Features:
 * - Smart presets based on exercise history
 * - Increment/decrement steppers
 * - Previous value ghost indicator
 * - Animated digit display
 * - Haptic feedback on every interaction
 * - Spring-based animations
 * - Portal rendering for proper z-index stacking
 * - Focus trap and scroll lock
 */
const NumpadOverlay = memo<NumpadOverlayProps>(
  ({
    isOpen,
    target,
    value,
    onInput,
    onSetValue,
    onDelete,
    onSubmit,
    onClear,
    onSubmitAdvance,
    onClose,
    previousValue,
    recentValues = [],
    exerciseName,
    lastWorkoutValue,
    currentValue,
    equipment,
    barWeight,
    onOpenPlateCalc,
  }) => {
    const [mode, setMode] = useState<'numpad' | 'stepper'>('numpad');
    const shouldReduceMotion = useReducedMotion();
    // Read document direction reactively rather than during render (SSR-safe, updates if dir flips)
    const [isRTL, setIsRTL] = useState(false);
    useEffect(() => {
      setIsRTL(document.dir === 'rtl');
    }, []);

    // RTL-aware animation values
    const numpadEntryX = shouldReduceMotion ? 0 : isRTL ? 20 : -20;
    const numpadExitX = shouldReduceMotion ? 0 : isRTL ? -20 : 20;
    const stepperEntryX = shouldReduceMotion ? 0 : isRTL ? -20 : 20;
    const stepperExitX = shouldReduceMotion ? 0 : isRTL ? 20 : -20;
    const ghostEntryX = shouldReduceMotion ? 0 : isRTL ? 10 : -10;

    // Initialize stepper & adjustments from the active set's live currentValue
    // when the user hasn't typed fresh digits yet (instead of starting at 0).
    const parsedValue = Number.parseFloat(value);
    const hasTypedValue = value !== '' && !Number.isNaN(parsedValue);
    const baseCurrentValue =
      typeof currentValue === 'number' && Number.isFinite(currentValue) ? currentValue : 0;
    const numericValue = hasTypedValue ? parsedValue : baseCurrentValue;

    // Inline barbell plate-load summary when editing a barbell weight > barWeight.
    const effectiveBarWeight = barWeight ?? DEFAULT_BAR_WEIGHT_KG;
    const platePill = useMemo(() => {
      if (target !== 'weight' || numericValue <= effectiveBarWeight) return null;
      if (!exerciseName && !equipment) return null;
      if (!isBarbellExercise({ name: exerciseName ?? '', equipment })) return null;
      const load = calculateBarbellPlateLoad(numericValue, { barWeight: effectiveBarWeight });
      const formatted = formatPlateLoad(load);
      if (!load || !formatted) return null;
      return { load, formatted };
    }, [target, numericValue, effectiveBarWeight, exerciseName, equipment]);

    // Smart presets: prefer exercise history or nearby steps around the active/previous
    // load before falling back to generic presets.
    const presets = useMemo(() => {
      const defaults = target === 'weight' ? WEIGHT_PRESETS : REPS_PRESETS;
      if (target === 'weight') {
        const anchor = baseCurrentValue || previousValue || lastWorkoutValue || 0;
        const aroundAnchor =
          anchor > 0
            ? [-5, -2.5, 0, 2.5, 5, 10]
                .map((delta) => Math.round((anchor + delta) * 100) / 100)
                .filter((w) => w > 0)
            : [];
        const pool =
          recentValues.length > 0
            ? [...recentValues, ...aroundAnchor, ...defaults]
            : aroundAnchor.length > 0
              ? [...aroundAnchor, ...defaults]
              : [...defaults];
        const unique = [...new Set(pool.filter((v) => Number.isFinite(v) && v > 0))]
          .slice(0, 6)
          .sort((a, b) => a - b);
        return unique;
      }
      const unique = [
        ...new Set([...recentValues, ...defaults].filter((v) => Number.isFinite(v) && v > 0)),
      ]
        .slice(0, 6)
        .sort((a, b) => a - b);
      return unique;
    }, [target, recentValues, baseCurrentValue, previousValue, lastWorkoutValue]);

    const increments = target === 'weight' ? WEIGHT_INCREMENTS : REPS_INCREMENTS;

    const handleSelectStepperMode = useCallback(() => {
      setMode('stepper');
      if (value === '' && baseCurrentValue > 0) {
        onSetValue(String(baseCurrentValue));
      }
    }, [value, baseCurrentValue, onSetValue]);

    // Handle preset selection
    const handlePresetSelect = useCallback(
      (preset: number) => {
        // Replace value entirely (not append)
        onSetValue(String(preset));
      },
      [onSetValue]
    );

    // Handle stepper adjustment
    const handleAdjust = useCallback(
      (delta: number) => {
        const newValue = Math.max(0, numericValue + delta);
        // Format appropriately
        const formatted =
          target === 'weight'
            ? String(Math.round(newValue * 100) / 100)
            : String(Math.round(newValue));
        onSetValue(formatted);
      },
      [numericValue, target, onSetValue]
    );

    const handleInput = useCallback(
      (digit: string) => {
        // Haptic is fired once by NumpadButton; firing here too double-buzzed.
        onInput(digit);
      },
      [onInput]
    );

    const handleDelete = useCallback(() => {
      // Haptic is fired once by NumpadButton; firing here too double-buzzed.
      onDelete();
    }, [onDelete]);

    const handleSubmit = useCallback(() => {
      // Confirming a value is a soft commit, not a set completion — keep it a
      // light tick; the heavier 'success' buzz is reserved for COMPLETE_SET.
      triggerHaptic('light');
      onSubmit();
    }, [onSubmit]);

    // Confirm is dead with no value, and for reps also at 0 (0 reps is never a
    // valid set; stepper mode holds value '0' so the empty-check alone misses it).
    // Weight stays submittable at 0 — bodyweight exercises are real.
    const isConfirmDisabled =
      value === '' || (target === 'reps' && (hasTypedValue ? parsedValue : 0) <= 0);

    const handleClear = useCallback(() => {
      triggerHaptic('light');
      onClear?.();
    }, [onClear]);

    const handleSubmitAdvance = useCallback(() => {
      triggerHaptic('light');
      onSubmitAdvance?.();
    }, [onSubmitAdvance]);

    // The advance flow only makes sense from weight → reps.
    const showAdvance = target === 'weight' && onSubmitAdvance !== undefined;

    // Physical keyboard support while the numpad overlay is open: lets desktop
    // and tablet-keyboard users enter numbers, Tab to reps, and Enter to confirm.
    useEffect(() => {
      if (!isOpen) return;
      const onKeyDown = (e: KeyboardEvent) => {
        if (e.metaKey || e.ctrlKey || e.altKey) return;
        if (e.key >= '0' && e.key <= '9') {
          e.preventDefault();
          handleInput(e.key);
        } else if ((e.key === '.' || e.key === ',') && target === 'weight') {
          e.preventDefault();
          handleInput('.');
        } else if (e.key === 'Backspace') {
          e.preventDefault();
          handleDelete();
        } else if (
          (e.key === 'Delete' || e.code === 'KeyC' || e.key.toLowerCase() === 'c') &&
          onClear
        ) {
          e.preventDefault();
          handleClear();
        } else if (e.key === 'ArrowUp') {
          e.preventDefault();
          handleAdjust(target === 'weight' ? 2.5 : 1);
        } else if (e.key === 'ArrowDown') {
          e.preventDefault();
          handleAdjust(target === 'weight' ? -2.5 : -1);
        } else if (e.key === 'Tab' && !e.shiftKey && showAdvance && !isConfirmDisabled) {
          e.preventDefault();
          handleSubmitAdvance();
        } else if (e.key === 'Enter' && !isConfirmDisabled) {
          e.preventDefault();
          handleSubmit();
        }
      };
      window.addEventListener('keydown', onKeyDown);
      return () => window.removeEventListener('keydown', onKeyDown);
    }, [
      isOpen,
      target,
      onClear,
      showAdvance,
      isConfirmDisabled,
      handleInput,
      handleDelete,
      handleClear,
      handleAdjust,
      handleSubmitAdvance,
      handleSubmit,
    ]);

    // Number pad keys - weight allows decimal, reps doesn't
    const keys: (number | string | null)[][] = useMemo(
      () =>
        target === 'weight'
          ? [
              [1, 2, 3],
              [4, 5, 6],
              [7, 8, 9],
              ['.', 0, '⌫'],
            ]
          : [
              [1, 2, 3],
              [4, 5, 6],
              [7, 8, 9],
              [null, 0, '⌫'],
            ],
      [target]
    );

    const label = target === 'weight' ? 'משקל' : 'חזרות';

    // Announce the current value + unit to screen readers on change
    const announcement = useMemo(() => {
      const unit = target === 'weight' ? 'ק״ג' : 'חזרות';
      return `${value || '0'} ${unit}`;
    }, [value, target]);

    return (
      <ModalOverlay
        isOpen={isOpen}
        onClose={onClose}
        variant="bottomSheet"
        zLevel="ultra"
        backdropOpacity={50}
        blur="sm"
        trapFocus
        lockScroll
        closeOnBackdropClick
        closeOnEscape
        ariaLabel={label}
      >
        {/* The sheet slide-in and the drag-to-dismiss both belong to
            ModalOverlay's bottomSheet variant now (1:1 downward finger tracking,
            rubber-band upward, momentum projection on release). This element used
            to hand-roll the entry spring at damping 28 / stiffness 350 — an
            unearned overshoot on a sheet opened by a tap — and carried no drag
            prop at all, so the most-touched surface in the product could only be
            dismissed by button, backdrop or Escape. */}
        <div
          className="w-full max-w-md mx-auto overflow-hidden glass-surface-dark lg:rounded-[24px]"
          style={{
            backgroundColor: 'var(--fs-bg)',
            // --fs-edge, not --fs-primary: this 2px rule is the sheet's only
            // separation from the page, because the fill (--fs-bg) IS the page
            // colour. --fs-primary is #0a0a0a on a #000 page in dark, so the edge
            // of the region you are meant to grab measured 1.06:1 — invisible.
            // --fs-edge is the app's control-edge token and clears 1.4.11 in every
            // state (light 13.48:1 unchanged, dark 3.95:1, HC 21:1). The token
            // itself must not move: it is also the ink on --fs-signal.
            borderTop: '2px solid var(--fs-edge)',
            borderRadius: '24px 24px 0 0',
            boxShadow: '0 -12px 32px rgba(11,26,43,0.2)',
          }}
        >
          {/* Navy Masthead — exercise + label. Doubles as the drag handle: it is
              pure chrome (no controls), it spans the full sheet width, and it is
              the one region a downward drag cannot be confused with a keypad
              press. `touch-action: none` lets the drag win over scroll here. */}
          <div
            data-sheet-drag-handle
            className="px-6 py-4"
            style={{
              // --fs-panel is the token for exactly this (mastheads, hero bands,
              // full-bleed dark chrome) over a page/card backdrop, which --fs-bg
              // is. --fs-primary sat at 1.06:1 against the sheet body in dark, so
              // the grab region had no visible bounds. Light is byte-identical:
              // :root aliases --fs-panel to --fs-primary.
              backgroundColor: 'var(--fs-panel)',
              touchAction: 'none',
              cursor: 'grab',
            }}
          >
            {/* Grab cue — the shared Sheet's 36x4 pill (ui/Sheet.tsx), so both
                sheet shapes advertise the gesture identically. It cannot use
                --color-drag-handle: that token is tuned against --fs-surface and
                is dark ink in light, which on this navy masthead is 1.02:1. The
                masthead is dark chrome in ALL FOUR states, and the ink token for
                dark chrome is --color-ink-on-dark (11.2-15.1:1 here). Decorative
                only — the whole masthead is the handle. */}
            <div className="flex justify-center mb-3" aria-hidden="true">
              <div
                data-numpad-grabber
                style={{
                  width: 36,
                  height: 4,
                  borderRadius: 'var(--radius-full)',
                  background: 'var(--color-ink-on-dark)',
                }}
              />
            </div>
            {exerciseName && (
              <m.div
                className="text-center mb-1"
                style={{
                  fontFamily: 'var(--font-body)',
                  fontSize: '12px',
                  fontWeight: 600,
                  letterSpacing: '-0.01em',
                  color: 'rgba(255,255,255,0.85)',
                }}
                initial={shouldReduceMotion ? { opacity: 1, y: 0 } : { opacity: 0, y: -10 }}
                animate={{ opacity: 1, y: 0 }}
              >
                {splitExerciseName(exerciseName).primary}
              </m.div>
            )}
            <div
              className="text-center"
              style={{
                fontFamily: 'var(--font-body)',
                fontSize: '13px',
                letterSpacing: '-0.01em',
                color: 'var(--fs-accent)',
                fontWeight: 700,
              }}
            >
              {label}
            </div>
          </div>

          {/* Value Display on bone */}
          <div className="px-6 pt-5 pb-4 text-center relative">
            {/* Clear-all — calculator "C" affordance; beats 5 backspaces on a typo */}
            {onClear && value !== '' && (
              <m.button
                whileTap={{ scale: shouldReduceMotion ? 1 : 0.95 }}
                onClick={handleClear}
                className="absolute top-2 start-6"
                style={{
                  minWidth: 44,
                  minHeight: 44,
                  fontFamily: 'var(--font-body)',
                  fontSize: '12px',
                  fontWeight: 700,
                  color: 'var(--fs-warn)',
                  background: 'transparent',
                  border: 'none',
                  cursor: 'pointer',
                }}
                aria-label="ניקוי הערך"
              >
                ניקוי
              </m.button>
            )}
            <div className="flex justify-center mb-3">
              <AnimatedValue value={value} target={target} />
            </div>

            {/* Screen-reader announcement of the current value + unit */}
            <LiveRegion message={announcement} politeness="polite" />

            {/* Ghost values row */}
            <div className="flex justify-center gap-2 flex-wrap">
              {previousValue !== undefined && (
                <GhostValue value={previousValue} label="קודם" entryX={ghostEntryX} />
              )}
              {lastWorkoutValue !== undefined && (
                <GhostValue value={lastWorkoutValue} label="אימון קודם" entryX={ghostEntryX} />
              )}
            </div>

            {/* Inline barbell plate-load pill (1-tap open PlateCalculatorOverlay) */}
            {platePill && (
              <div className="flex justify-center mt-2">
                {onOpenPlateCalc ? (
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic('light');
                      onOpenPlateCalc();
                    }}
                    aria-label={`מחשבון פלטות: ${platePill.formatted}`}
                    style={{
                      minHeight: 44,
                      padding: '6px 14px',
                      borderRadius: 999,
                      border: '1px solid var(--fs-edge)',
                      backgroundColor: 'var(--fs-surface-2)',
                      color: 'var(--fs-accent-text)',
                      fontFamily: 'var(--font-body)',
                      fontSize: '12px',
                      fontWeight: 700,
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 6,
                      cursor: 'pointer',
                    }}
                  >
                    <Calculator size={14} aria-hidden="true" />
                    <span dir="ltr" className="kinetic-number">
                      {platePill.load.platesPerSide.join(' + ')}
                    </span>
                    <span>
                      כל צד
                      {!platePill.load.isExact && (
                        <>
                          {' '}
                          · בפועל{' '}
                          <span dir="ltr" className="kinetic-number">
                            {platePill.load.loadedWeight}
                          </span>{' '}
                          ק״ג
                        </>
                      )}
                    </span>
                  </button>
                ) : (
                  <div
                    style={{
                      padding: '6px 12px',
                      borderRadius: 999,
                      border: '1px solid var(--fs-edge)',
                      backgroundColor: 'var(--fs-surface-2)',
                      color: 'var(--fs-accent-text)',
                      fontFamily: 'var(--font-body)',
                      fontSize: '12px',
                      fontWeight: 700,
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 6,
                    }}
                  >
                    <Calculator size={14} aria-hidden="true" />
                    <span dir="ltr" className="kinetic-number">
                      {platePill.load.platesPerSide.join(' + ')}
                    </span>
                    <span>
                      כל צד
                      {!platePill.load.isExact && (
                        <>
                          {' '}
                          · בפועל{' '}
                          <span dir="ltr" className="kinetic-number">
                            {platePill.load.loadedWeight}
                          </span>{' '}
                          ק״ג
                        </>
                      )}
                    </span>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Mode Toggle — sharp tabs (>=44px touch targets) */}
          <div className="flex justify-center mb-4 px-6">
            <div className="tab-row">
              <m.button
                type="button"
                onClick={() => setMode('numpad')}
                className={`tab focus-ring${mode === 'numpad' ? ' active' : ''}`}
                style={{ minHeight: 44 }}
                whileTap={shouldReduceMotion ? {} : { scale: 0.97 }}
                aria-label="מקלדת מספרים"
                aria-pressed={mode === 'numpad'}
              >
                מקלדת
              </m.button>
              <m.button
                type="button"
                onClick={handleSelectStepperMode}
                className={`tab focus-ring${mode === 'stepper' ? ' active' : ''}`}
                style={{ minHeight: 44 }}
                whileTap={shouldReduceMotion ? {} : { scale: 0.97 }}
                aria-label="כפתורי עלייה וירידה"
                aria-pressed={mode === 'stepper'}
              >
                כפתורי +/-
              </m.button>
            </div>
          </div>

          {/* Quick Presets — 3×2 balanced grid when 6 presets (zero 5+1 orphan wrap on 390px) */}
          <div className="px-6 mb-4">
            <div
              className={
                presets.length === 6
                  ? 'grid grid-cols-3 gap-2 max-w-[276px] mx-auto'
                  : 'flex gap-2 justify-center flex-wrap'
              }
              dir="ltr"
            >
              {presets.map((preset) => (
                <PresetButton
                  key={preset}
                  value={preset}
                  isSelected={hasTypedValue && parsedValue === preset}
                  onSelect={handlePresetSelect}
                  isPrevious={preset === previousValue}
                />
              ))}
            </div>
          </div>

          <AnimatePresence mode="sync">
            {mode === 'numpad' ? (
              /* Number Grid */
              <m.div
                key="numpad"
                initial={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, x: numpadEntryX }}
                animate={shouldReduceMotion ? { opacity: 1 } : { opacity: 1, x: 0 }}
                exit={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, x: numpadExitX }}
                className="px-6 pb-4"
              >
                <div className="flex flex-col items-center gap-2" dir="ltr">
                  {keys.map((row, rowIndex) => (
                    // biome-ignore lint/suspicious/noArrayIndexKey: fixed numpad layout, static rows, never reordered
                    <div key={rowIndex} className="flex gap-2">
                      {row.map((key, keyIndex) => (
                        <NumpadButton
                          // biome-ignore lint/suspicious/noArrayIndexKey: fixed numpad layout, static keys (may include null), never reordered
                          key={`${rowIndex}-${keyIndex}`}
                          value={key}
                          onInput={handleInput}
                          onDelete={handleDelete}
                          variant={key === '⌫' ? 'delete' : 'number'}
                        />
                      ))}
                    </div>
                  ))}
                </div>
              </m.div>
            ) : (
              /* Stepper Mode */
              <m.div
                key="stepper"
                initial={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, x: stepperEntryX }}
                animate={shouldReduceMotion ? { opacity: 1 } : { opacity: 1, x: 0 }}
                exit={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, x: stepperExitX }}
                className="px-6 pb-4 flex justify-center"
              >
                <ValueStepper
                  currentValue={numericValue}
                  increments={increments}
                  onAdjust={handleAdjust}
                />
              </m.div>
            )}
          </AnimatePresence>

          {/* Confirm Button — sticky at bottom so it stays reachable on small screens */}
          <div
            className="px-6 pb-6 pt-3"
            style={{
              position: 'sticky',
              bottom: 0,
              background: 'var(--fs-bg)',
              borderTop: '1px solid var(--fs-surface-2)',
              zIndex: 2,
            }}
          >
            <div className="flex gap-2">
              <m.button
                whileTap={{ scale: shouldReduceMotion ? 1 : 0.98 }}
                onClick={handleSubmit}
                disabled={isConfirmDisabled}
                className={`btn-primary flex-1${isConfirmDisabled ? '' : ' accent-glow'}`}
                style={{
                  opacity: isConfirmDisabled ? 0.4 : 1,
                  cursor: isConfirmDisabled ? 'not-allowed' : 'pointer',
                  minHeight: 56,
                }}
                aria-label="אישור ערך"
              >
                אישור
              </m.button>
              {/* Submit-and-advance: write the weight, jump straight to reps on
                  the SAME set — halves the taps on the most-repeated action */}
              {showAdvance && (
                <m.button
                  whileTap={{ scale: shouldReduceMotion ? 1 : 0.98 }}
                  onClick={handleSubmitAdvance}
                  disabled={isConfirmDisabled}
                  style={{
                    minHeight: 56,
                    paddingInline: 24,
                    borderRadius: 12,
                    border: '2px solid var(--fs-edge)',
                    backgroundColor: 'var(--fs-surface-2)',
                    color: 'var(--fs-heading)',
                    fontFamily: 'var(--font-display)',
                    fontWeight: 600,
                    fontSize: 18,
                    opacity: isConfirmDisabled ? 0.4 : 1,
                    cursor: isConfirmDisabled ? 'not-allowed' : 'pointer',
                  }}
                  aria-label="אישור ומעבר לחזרות"
                >
                  הבא
                </m.button>
              )}
            </div>
            <div
              className="hidden lg:flex items-center justify-center gap-3 mt-2.5 text-[11px]"
              style={{ color: 'var(--fs-muted)', fontFamily: 'var(--font-body)' }}
            >
              <span>הקלידו מספרים מהמקלדת</span>
              <span>·</span>
              <span>
                <kbd dir="ltr" className="font-mono">
                  Tab
                </kbd>{' '}
                הבא
              </span>
              <span>·</span>
              <span>
                <kbd dir="ltr" className="font-mono">
                  Enter
                </kbd>{' '}
                אישור
              </span>
            </div>
          </div>
        </div>
      </ModalOverlay>
    );
  }
);

NumpadOverlay.displayName = 'NumpadOverlay';

export default NumpadOverlay;
