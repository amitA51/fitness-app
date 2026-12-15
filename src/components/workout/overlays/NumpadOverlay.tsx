// NumpadOverlay - Fresh Steel / Obsidian numpad for weight/reps
// Dark masthead (drag handle + grabber cue), surface body, oversized display numerals.
// Uses Portal rendering via ModalOverlay for proper z-index stacking and focus management.

import type React from 'react';
import { memo, useCallback, useEffect, useEffectEvent, useMemo, useState } from 'react';
import { useIsRTL } from '../../../hooks/useIsRTL';
import { useReducedMotion } from '../../../hooks/useReducedMotion';
import { triggerHaptic } from '../../../utils/haptics';
import {
  DEFAULT_BAR_WEIGHT_KG,
  calculateBarbellPlateLoad,
  formatPlateLoad,
  isBarbellExercise,
} from '../../../utils/plateCalculator';
import { ModalOverlay } from '../../ui/ModalOverlay';
import { NumpadFooter, NumpadMasthead } from './NumpadChrome';
import { NumpadInputBody } from './NumpadInputBody';
import {
  EMPTY_RECENT_VALUES,
  NUMPAD_REPS_ROWS,
  NUMPAD_WEIGHT_ROWS,
  type NumpadOverlayProps,
  REPS_INCREMENTS,
  WEIGHT_INCREMENTS,
  computeSmartPresets,
  dispatchNumpadKeyboardEvent,
} from './numpadTypes';

const sheetShellStyle: React.CSSProperties = {
  backgroundColor: 'var(--fs-bg)',
  borderTop: '2px solid var(--fs-edge)',
  borderRadius: '24px 24px 0 0',
  boxShadow: '0 -12px 32px rgba(11,26,43,0.2)',
};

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
    recentValues = EMPTY_RECENT_VALUES,
    exerciseName,
    lastWorkoutValue,
    currentValue,
    equipment,
    barWeight,
    onOpenPlateCalc,
  }) => {
    const [mode, setMode] = useState<'numpad' | 'stepper'>('numpad');
    const shouldReduceMotion = useReducedMotion();
    const isRTL = useIsRTL();

    const slideOffset = shouldReduceMotion ? 0 : isRTL ? 20 : -20;
    const ghostEntryX = shouldReduceMotion ? 0 : isRTL ? 10 : -10;

    const parsedValue = Number.parseFloat(value);
    const hasTypedValue = value !== '' && !Number.isNaN(parsedValue);
    const baseCurrentValue =
      typeof currentValue === 'number' && Number.isFinite(currentValue) ? currentValue : 0;
    const numericValue = hasTypedValue ? parsedValue : baseCurrentValue;

    const effectiveBarWeight = barWeight ?? DEFAULT_BAR_WEIGHT_KG;
    const platePill = useMemo(() => {
      if (target !== 'weight' || numericValue <= effectiveBarWeight) return null;
      if (!exerciseName && !equipment) return null;
      if (!isBarbellExercise({ name: exerciseName ?? '', equipment })) return null;
      const load = calculateBarbellPlateLoad(numericValue, { barWeight: effectiveBarWeight });
      const formatted = formatPlateLoad(load);
      return load && formatted ? { load, formatted } : null;
    }, [target, numericValue, effectiveBarWeight, exerciseName, equipment]);

    const presets = useMemo(
      () =>
        computeSmartPresets(
          target,
          recentValues,
          baseCurrentValue,
          previousValue,
          lastWorkoutValue
        ),
      [target, recentValues, baseCurrentValue, previousValue, lastWorkoutValue]
    );

    const increments = target === 'weight' ? WEIGHT_INCREMENTS : REPS_INCREMENTS;
    const keypadRows = target === 'weight' ? NUMPAD_WEIGHT_ROWS : NUMPAD_REPS_ROWS;

    const handleSwitchToNumpad = useCallback(() => setMode('numpad'), []);

    const handleSwitchToStepper = useCallback(() => {
      setMode('stepper');
      if (value === '' && baseCurrentValue > 0) {
        onSetValue(String(baseCurrentValue));
      }
    }, [value, baseCurrentValue, onSetValue]);

    const handlePresetPick = useCallback(
      (preset: number) => onSetValue(String(preset)),
      [onSetValue]
    );

    const handleStepAdjust = useCallback(
      (delta: number) => {
        const next = Math.max(0, numericValue + delta);
        const formatted =
          target === 'weight' ? String(Math.round(next * 100) / 100) : String(Math.round(next));
        onSetValue(formatted);
      },
      [numericValue, target, onSetValue]
    );

    const handleDigitInput = useCallback((digit: string) => onInput(digit), [onInput]);
    const handleBackspace = useCallback(() => onDelete(), [onDelete]);

    const handleConfirmValue = useCallback(() => {
      triggerHaptic('light');
      onSubmit();
    }, [onSubmit]);

    const handleClearValue = useCallback(() => {
      triggerHaptic('light');
      onClear?.();
    }, [onClear]);

    const handleConfirmAndAdvance = useCallback(() => {
      triggerHaptic('light');
      onSubmitAdvance?.();
    }, [onSubmitAdvance]);

    const isConfirmDisabled =
      value === '' || (target === 'reps' && (hasTypedValue ? parsedValue : 0) <= 0);
    const showAdvance = target === 'weight' && onSubmitAdvance !== undefined;

    const handleGlobalKeyDown = useEffectEvent((e: KeyboardEvent) => {
      dispatchNumpadKeyboardEvent(e, {
        target,
        canClear: Boolean(onClear),
        showAdvance,
        isConfirmDisabled,
        onDigitInput: handleDigitInput,
        onBackspace: handleBackspace,
        onClear: handleClearValue,
        onStepAdjust: handleStepAdjust,
        onConfirmAndAdvance: handleConfirmAndAdvance,
        onConfirmValue: handleConfirmValue,
      });
    });

    // biome-ignore lint/correctness/useExhaustiveDependencies: useEffectEvent callback is non-reactive by React 19.2 spec
    useEffect(() => {
      if (!isOpen) return;
      window.addEventListener('keydown', handleGlobalKeyDown);
      return () => window.removeEventListener('keydown', handleGlobalKeyDown);
    }, [isOpen]);

    const label = target === 'weight' ? 'משקל' : 'חזרות';
    const announcement = `${value || '0'} ${target === 'weight' ? 'ק״ג' : 'חזרות'}`;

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
        <div
          className="w-full max-w-md mx-auto overflow-hidden glass-surface-dark lg:rounded-[24px]"
          style={sheetShellStyle}
        >
          <NumpadMasthead
            {...(exerciseName !== undefined ? { exerciseName } : {})}
            label={label}
            shouldReduceMotion={shouldReduceMotion}
          />

          <NumpadInputBody
            mode={mode}
            target={target}
            value={value}
            announcement={announcement}
            hasTypedValue={hasTypedValue}
            parsedValue={parsedValue}
            numericValue={numericValue}
            {...(previousValue !== undefined ? { previousValue } : {})}
            {...(lastWorkoutValue !== undefined ? { lastWorkoutValue } : {})}
            platePill={platePill}
            presets={presets}
            increments={increments}
            keypadRows={keypadRows}
            shouldReduceMotion={shouldReduceMotion}
            slideOffset={slideOffset}
            ghostEntryX={ghostEntryX}
            canClear={Boolean(onClear)}
            onClearValue={handleClearValue}
            {...(onOpenPlateCalc ? { onOpenPlateCalc } : {})}
            onSwitchToNumpad={handleSwitchToNumpad}
            onSwitchToStepper={handleSwitchToStepper}
            onPresetPick={handlePresetPick}
            onDigitInput={handleDigitInput}
            onBackspace={handleBackspace}
            onStepAdjust={handleStepAdjust}
          />

          <NumpadFooter
            isConfirmDisabled={isConfirmDisabled}
            showAdvance={showAdvance}
            onConfirm={handleConfirmValue}
            onConfirmAdvance={handleConfirmAndAdvance}
          />
        </div>
      </ModalOverlay>
    );
  }
);

NumpadOverlay.displayName = 'NumpadOverlay';

export default NumpadOverlay;
