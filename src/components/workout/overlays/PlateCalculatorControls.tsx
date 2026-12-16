// Target weight steppers, quick jumps, and barbell weight selector for PlateCalculatorOverlay.

import { SlidersHorizontal } from 'lucide-react';
import type React from 'react';
import { memo } from 'react';
import { formatWeightNumber } from './plateCalculatorLogic';

const mutedFieldLabelStyle: React.CSSProperties = {
  fontFamily: 'var(--font-body)',
  fontSize: 12,
  fontWeight: 600,
  color: 'var(--fs-muted)',
};

const targetStepBaseStyle: React.CSSProperties = {
  minWidth: 44,
  minHeight: 50,
  border: '1px solid var(--fs-edge)',
  borderRadius: 'var(--radius-lg)',
  fontFamily: 'var(--font-mono)',
  fontSize: 14,
};

const targetInputBoxStyle: React.CSSProperties = {
  minHeight: 50,
  background: 'var(--fs-bg)',
  border: '1.5px solid var(--fs-edge)',
  borderRadius: 'var(--radius-lg)',
  paddingInline: 10,
};

const targetInputBaseStyle: React.CSSProperties = {
  maxWidth: '72%',
  textAlign: 'center',
  background: 'transparent',
  border: 'none',
  fontFamily: 'var(--font-display)',
  fontWeight: 700,
  fontSize: 28,
  letterSpacing: '-0.025em',
  color: 'var(--fs-heading)',
  direction: 'ltr',
};

const barPresetBaseStyle: React.CSSProperties = {
  minHeight: 44,
  paddingInline: 8,
  borderRadius: 'var(--radius-full)',
  fontFamily: 'var(--font-body)',
  fontSize: 13,
  fontWeight: 700,
};

const customBarStepBaseStyle: React.CSSProperties = {
  minWidth: 44,
  minHeight: 44,
  borderRadius: 'var(--radius-control)',
  border: '1px solid var(--fs-edge)',
  fontFamily: 'var(--font-display)',
  fontSize: 20,
  fontWeight: 700,
};

const customBarInputBoxStyle: React.CSSProperties = {
  minHeight: 44,
  background: 'var(--fs-bg)',
  border: '1px solid var(--fs-steel)',
  borderRadius: 'var(--radius-control)',
  paddingInline: 8,
};

const customBarInputBaseStyle: React.CSSProperties = {
  maxWidth: '68%',
  textAlign: 'center',
  background: 'transparent',
  border: 'none',
  fontFamily: 'var(--font-display)',
  fontWeight: 700,
  fontSize: 19,
  color: 'var(--fs-ink)',
  direction: 'ltr',
};

const fieldsetResetStyle: React.CSSProperties = {
  border: 0,
  padding: 0,
  margin: 0,
};

export interface TargetWeightControlsProps {
  targetInputId: string;
  target: number;
  stepSize: number;
  unitLabel: string;
  quickDeltas: readonly number[];
  onAdjustTarget: (delta: number) => void;
  onTargetInput: (e: React.ChangeEvent<HTMLInputElement>) => void;
}

export const TargetWeightControls = memo<TargetWeightControlsProps>(
  ({ targetInputId, target, stepSize, unitLabel, quickDeltas, onAdjustTarget, onTargetInput }) => (
    <div className="mb-3">
      <label htmlFor={targetInputId} className="block mb-1.5" style={mutedFieldLabelStyle}>
        משקל יעד
      </label>

      <div
        dir="ltr"
        className="grid items-stretch gap-2"
        style={{ gridTemplateColumns: '64px 1fr 64px' }}
      >
        <button
          type="button"
          onClick={() => onAdjustTarget(-stepSize)}
          disabled={target <= 0}
          aria-label={`הפחתת משקל יעד ב-${stepSize} ${unitLabel}`}
          className="focus-ring inline-flex items-center justify-center font-bold transition-[transform,background-color,opacity] duration-150 active:scale-[0.96] motion-reduce:active:scale-100 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
          style={{
            ...targetStepBaseStyle,
            background: 'var(--fs-surface-2)',
            color: 'var(--fs-ink)',
          }}
        >
          <span dir="ltr" className="kinetic-number">
            −{stepSize}
          </span>
        </button>

        <div
          className="flex items-center justify-center transition-colors focus-within:border-[var(--fs-accent)]"
          style={targetInputBoxStyle}
        >
          <span className="inline-flex items-baseline gap-1.5">
            <input
              id={targetInputId}
              type="number"
              value={target}
              onChange={onTargetInput}
              inputMode="decimal"
              step={0.5}
              min={0}
              aria-label={`משקל יעד (${unitLabel})`}
              className="focus-ring rounded-md kinetic-number [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
              style={{
                ...targetInputBaseStyle,
                width: `${Math.min(7, Math.max(3, String(target).length + 0.8))}ch`,
              }}
            />
            <span style={{ ...mutedFieldLabelStyle, fontSize: 12.5 }}>{unitLabel}</span>
          </span>
        </div>

        <button
          type="button"
          onClick={() => onAdjustTarget(stepSize)}
          aria-label={`הגדלת משקל יעד ב-${stepSize} ${unitLabel}`}
          className="focus-ring inline-flex items-center justify-center font-extrabold cursor-pointer transition-[transform,filter] duration-150 hover:brightness-[0.97] active:scale-[0.96] motion-reduce:active:scale-100"
          style={{
            ...targetStepBaseStyle,
            background: 'var(--fs-accent)',
            color: 'var(--color-ink-on-accent)',
          }}
        >
          <span dir="ltr" className="kinetic-number">
            +{stepSize}
          </span>
        </button>
      </div>

      <fieldset
        dir="ltr"
        aria-label="קפיצות משקל מהירות"
        className="grid grid-cols-4 gap-1.5 mt-2"
        style={fieldsetResetStyle}
      >
        {quickDeltas.map((delta) => {
          const isAdd = delta > 0;
          const disabled = !isAdd && target <= 0;
          return (
            <button
              key={delta}
              type="button"
              disabled={disabled}
              onClick={() => onAdjustTarget(delta)}
              aria-label={
                isAdd ? `הוספת ${delta} ${unitLabel}` : `הפחתת ${Math.abs(delta)} ${unitLabel}`
              }
              className="focus-ring font-bold cursor-pointer transition-[background-color,transform] duration-150 active:scale-[0.96] motion-reduce:active:scale-100 disabled:opacity-40 disabled:cursor-not-allowed"
              style={{
                minHeight: 44,
                borderRadius: 'var(--radius-full)',
                background: isAdd
                  ? 'color-mix(in srgb, var(--fs-accent) 12%, var(--fs-bg))'
                  : 'var(--fs-bg)',
                border: isAdd
                  ? '1px solid color-mix(in srgb, var(--fs-accent) 34%, var(--color-border))'
                  : '1px solid var(--color-border)',
                color: isAdd ? 'var(--fs-accent-text)' : 'var(--fs-ink)',
                fontFamily: 'var(--font-mono)',
                fontSize: 12.5,
              }}
            >
              <span dir="ltr" className="kinetic-number">
                {isAdd ? `+${delta}` : `−${Math.abs(delta)}`}
              </span>
            </button>
          );
        })}
      </fieldset>
    </div>
  )
);
TargetWeightControls.displayName = 'TargetWeightControls';

export interface BarbellWeightSelectorProps {
  barInputId: string;
  bar: number;
  barPresets: readonly number[];
  unitLabel: string;
  showCustomBar: boolean;
  isCustomBarActive: boolean;
  onSelectBarPreset: (preset: number) => void;
  onToggleCustomBar: () => void;
  onAdjustBar: (delta: number) => void;
  onBarInput: (e: React.ChangeEvent<HTMLInputElement>) => void;
}

export const BarbellWeightSelector = memo<BarbellWeightSelectorProps>(
  ({
    barInputId,
    bar,
    barPresets,
    unitLabel,
    showCustomBar,
    isCustomBarActive,
    onSelectBarPreset,
    onToggleCustomBar,
    onAdjustBar,
    onBarInput,
  }) => (
    <div>
      <div className="flex items-center justify-between mb-1.5">
        <span style={mutedFieldLabelStyle}>משקל מוט</span>
        <span style={mutedFieldLabelStyle}>
          נבחר:{' '}
          <span
            dir="ltr"
            className="kinetic-number font-bold"
            style={{ color: 'var(--fs-heading)' }}
          >
            {formatWeightNumber(bar)}
          </span>{' '}
          {unitLabel}
        </span>
      </div>

      <fieldset
        aria-label="בחירה מהירה למשקל מוט"
        className="grid gap-1.5"
        style={{
          ...fieldsetResetStyle,
          gridTemplateColumns: 'repeat(3, minmax(0, 1fr)) 44px',
        }}
      >
        {barPresets.map((preset) => {
          const selected = !showCustomBar && Math.abs(bar - preset) < 0.001;
          return (
            <button
              key={preset}
              type="button"
              onClick={() => onSelectBarPreset(preset)}
              aria-pressed={selected}
              aria-label={`מוט ${preset} ${unitLabel}`}
              className="focus-ring inline-flex items-center justify-center gap-1 cursor-pointer transition-[background-color,border-color,transform] duration-150 active:scale-[0.97] motion-reduce:active:scale-100 whitespace-nowrap"
              style={{
                ...barPresetBaseStyle,
                background: selected ? 'var(--fs-accent)' : 'var(--fs-bg)',
                border: selected ? '1px solid var(--fs-edge)' : '1px solid var(--fs-steel)',
                color: selected ? 'var(--color-ink-on-accent)' : 'var(--fs-ink)',
              }}
            >
              <span dir="ltr" className="kinetic-number">
                {preset}
              </span>
              <span>{unitLabel}</span>
            </button>
          );
        })}

        <button
          type="button"
          onClick={onToggleCustomBar}
          aria-expanded={isCustomBarActive}
          aria-label="משקל מוט מותאם אישית"
          title="משקל מוט מותאם אישית"
          className="focus-ring inline-flex items-center justify-center cursor-pointer transition-[background-color,border-color,transform] duration-150 active:scale-95 motion-reduce:active:scale-100"
          style={{
            minWidth: 44,
            minHeight: 44,
            borderRadius: 'var(--radius-full)',
            background: isCustomBarActive ? 'var(--fs-surface-2)' : 'var(--fs-bg)',
            border: isCustomBarActive ? '1px solid var(--fs-accent)' : '1px solid var(--fs-steel)',
            color: isCustomBarActive ? 'var(--fs-accent-text)' : 'var(--fs-muted)',
          }}
        >
          <SlidersHorizontal size={16} strokeWidth={2.2} aria-hidden="true" />
        </button>
      </fieldset>

      {isCustomBarActive && (
        <div
          dir="ltr"
          className="grid gap-1.5 mt-2"
          style={{ gridTemplateColumns: '44px 1fr 44px' }}
        >
          <button
            type="button"
            onClick={() => onAdjustBar(-2.5)}
            disabled={bar <= 0}
            aria-label="הפחתת משקל מוט"
            className="focus-ring cursor-pointer active:scale-95 motion-reduce:active:scale-100 disabled:opacity-40 disabled:cursor-not-allowed"
            style={{
              ...customBarStepBaseStyle,
              background: 'var(--fs-surface-2)',
              color: 'var(--fs-ink)',
            }}
          >
            −
          </button>
          <div
            className="flex items-center justify-center transition-colors focus-within:border-[var(--fs-accent)]"
            style={customBarInputBoxStyle}
          >
            <span className="inline-flex items-baseline gap-1">
              <input
                id={barInputId}
                type="number"
                value={bar}
                onChange={onBarInput}
                inputMode="decimal"
                step={0.5}
                min={0}
                aria-label={`משקל מוט (${unitLabel})`}
                className="focus-ring rounded-md kinetic-number [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                style={{
                  ...customBarInputBaseStyle,
                  width: `${Math.min(6, Math.max(3, String(bar).length + 0.8))}ch`,
                }}
              />
              <span style={mutedFieldLabelStyle}>{unitLabel}</span>
            </span>
          </div>
          <button
            type="button"
            onClick={() => onAdjustBar(2.5)}
            aria-label="הגדלת משקל מוט"
            className="focus-ring cursor-pointer active:scale-95 motion-reduce:active:scale-100"
            style={{
              ...customBarStepBaseStyle,
              background: 'var(--fs-accent)',
              color: 'var(--color-ink-on-accent)',
            }}
          >
            +
          </button>
        </div>
      )}
    </div>
  )
);
BarbellWeightSelector.displayName = 'BarbellWeightSelector';
