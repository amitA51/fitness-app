// Input body (display, mode toggle, presets, keypad / stepper views) for NumpadOverlay.

import { AnimatePresence, m } from 'framer-motion';
import type React from 'react';
import { memo } from 'react';
import type { PlateLoadResult } from '../../../utils/plateCalculator';
import { LiveRegion } from '../../ui/Accessible';
import {
  AnimatedValue,
  BarbellPlatePill,
  GhostValue,
  NumpadButton,
  PresetButton,
  ValueStepper,
} from './NumpadSubComponents';
import type { KeypadRow } from './numpadTypes';

const clearBtnStyle: React.CSSProperties = {
  minWidth: 44,
  minHeight: 44,
  fontFamily: 'var(--font-body)',
  color: 'var(--fs-warn)',
};

export interface NumpadInputBodyProps {
  mode: 'numpad' | 'stepper';
  target: 'weight' | 'reps' | null;
  value: string;
  announcement: string;
  hasTypedValue: boolean;
  parsedValue: number;
  numericValue: number;
  previousValue?: number;
  lastWorkoutValue?: number;
  platePill: { load: PlateLoadResult; formatted: string } | null;
  presets: readonly number[];
  increments: readonly number[];
  keypadRows: readonly KeypadRow[];
  shouldReduceMotion: boolean;
  slideOffset: number;
  ghostEntryX: number;
  canClear: boolean;
  onClearValue: () => void;
  onOpenPlateCalc?: () => void;
  onSwitchToNumpad: () => void;
  onSwitchToStepper: () => void;
  onPresetPick: (preset: number) => void;
  onDigitInput: (digit: string) => void;
  onBackspace: () => void;
  onStepAdjust: (delta: number) => void;
}

export const NumpadInputBody = memo<NumpadInputBodyProps>(
  ({
    mode,
    target,
    value,
    announcement,
    hasTypedValue,
    parsedValue,
    numericValue,
    previousValue,
    lastWorkoutValue,
    platePill,
    presets,
    increments,
    keypadRows,
    shouldReduceMotion,
    slideOffset,
    ghostEntryX,
    canClear,
    onClearValue,
    onOpenPlateCalc,
    onSwitchToNumpad,
    onSwitchToStepper,
    onPresetPick,
    onDigitInput,
    onBackspace,
    onStepAdjust,
  }) => (
    <>
      <div className="px-6 pt-5 pb-4 text-center relative">
        {canClear && value !== '' && (
          <button
            type="button"
            onClick={onClearValue}
            className="focus-ring absolute top-2 start-6 bg-transparent border-0 text-xs font-bold cursor-pointer transition-transform duration-150 active:scale-95 motion-reduce:active:scale-100"
            style={clearBtnStyle}
            aria-label="ניקוי הערך"
          >
            ניקוי
          </button>
        )}
        <div className="flex justify-center mb-3">
          <AnimatedValue value={value} target={target} />
        </div>

        <LiveRegion message={announcement} politeness="polite" />

        <div className="flex justify-center gap-2 flex-wrap">
          {previousValue !== undefined && (
            <GhostValue value={previousValue} label="קודם" entryX={ghostEntryX} />
          )}
          {lastWorkoutValue !== undefined && (
            <GhostValue value={lastWorkoutValue} label="אימון קודם" entryX={ghostEntryX} />
          )}
        </div>

        {platePill && (
          <BarbellPlatePill
            load={platePill.load}
            formatted={platePill.formatted}
            {...(onOpenPlateCalc ? { onOpenPlateCalc } : {})}
          />
        )}
      </div>

      <div className="flex justify-center mb-4 px-6">
        <div className="tab-row">
          <button
            type="button"
            onClick={onSwitchToNumpad}
            className={`tab focus-ring transition-transform duration-150 active:scale-[0.97] motion-reduce:active:scale-100${mode === 'numpad' ? ' active' : ''}`}
            style={{ minHeight: 44 }}
            aria-label="מקלדת מספרים"
            aria-pressed={mode === 'numpad'}
          >
            מקלדת
          </button>
          <button
            type="button"
            onClick={onSwitchToStepper}
            className={`tab focus-ring transition-transform duration-150 active:scale-[0.97] motion-reduce:active:scale-100${mode === 'stepper' ? ' active' : ''}`}
            style={{ minHeight: 44 }}
            aria-label="כפתורי עלייה וירידה"
            aria-pressed={mode === 'stepper'}
          >
            כפתורי +/-
          </button>
        </div>
      </div>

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
              onPresetPick={onPresetPick}
              isPrevious={preset === previousValue}
            />
          ))}
        </div>
      </div>

      <AnimatePresence mode="sync">
        {mode === 'numpad' ? (
          <m.div
            key="numpad"
            initial={
              shouldReduceMotion
                ? { opacity: 0 }
                : { opacity: 0, transform: `translateX(${slideOffset}px)` }
            }
            animate={{ opacity: 1, transform: 'translateX(0px)' }}
            exit={
              shouldReduceMotion
                ? { opacity: 0 }
                : { opacity: 0, transform: `translateX(${-slideOffset}px)` }
            }
            className="px-6 pb-4"
          >
            <div className="flex flex-col items-center gap-2" dir="ltr">
              {keypadRows.map((row) => (
                <div key={row.id} className="flex gap-2">
                  {row.cells.map((cell) => (
                    <NumpadButton
                      key={cell.id}
                      value={cell.value}
                      onDigitInput={onDigitInput}
                      onBackspace={onBackspace}
                      variant={cell.value === '⌫' ? 'delete' : 'number'}
                    />
                  ))}
                </div>
              ))}
            </div>
          </m.div>
        ) : (
          <m.div
            key="stepper"
            initial={
              shouldReduceMotion
                ? { opacity: 0 }
                : { opacity: 0, transform: `translateX(${-slideOffset}px)` }
            }
            animate={{ opacity: 1, transform: 'translateX(0px)' }}
            exit={
              shouldReduceMotion
                ? { opacity: 0 }
                : { opacity: 0, transform: `translateX(${slideOffset}px)` }
            }
            className="px-6 pb-4 flex justify-center"
          >
            <ValueStepper
              currentValue={numericValue}
              increments={increments}
              onStepAdjust={onStepAdjust}
            />
          </m.div>
        )}
      </AnimatePresence>
    </>
  )
);
NumpadInputBody.displayName = 'NumpadInputBody';
