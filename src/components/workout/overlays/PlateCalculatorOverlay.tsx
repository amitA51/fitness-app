// PlateCalculatorOverlay - barbell plate-per-side breakdown using plateCalculator SSOT.
// Supports visual proportional barbell sleeve diagram, bar-weight presets, unit switch,
// and an optional Apply-to-Set CTA. Hebrew/RTL + Fresh Steel / Obsidian tokens.

import { Check, X as CloseIcon } from 'lucide-react';
import type React from 'react';
import { memo, useCallback, useEffect, useId, useMemo, useState } from 'react';
import { DEFAULT_BAR_WEIGHT_KG, calculateBarbellPlateLoad } from '../../../utils/plateCalculator';
import { ModalOverlay } from '../../ui/ModalOverlay';

export interface PlateCalculatorOverlayProps {
  isOpen: boolean;
  onClose: () => void;
  initialTarget?: number;
  initialBar?: number;
  initialUnit?: 'kg' | 'lb';
  /** Optional callback to write the computed loadable weight back to the active set. */
  onApplyWeight?: (loadedWeight: number) => void;
}

interface PlateRow {
  weight: number;
  count: number;
}

interface PlateVisualSpec {
  height: number;
  width: number;
  background: string;
  color: string;
  bordered?: boolean;
}

const PLATES_KG = [25, 20, 15, 10, 5, 2.5, 1.25] as const;
const PLATES_LB = [45, 35, 25, 10, 5, 2.5] as const;

const BAR_PRESETS_KG = [20, 15, 10, 7.5] as const;
const BAR_PRESETS_LB = [45, 35, 25, 15] as const;

const formatWeightNumber = (value: number): string => String(Math.round(value * 100) / 100);

/**
 * Proportional plate dimensions and Fresh Steel token colors for the sleeve
 * diagram (IWF-inspired visual differentiation without hardcoded brand hex).
 */
function getPlateVisual(weight: number, unit: 'kg' | 'lb'): PlateVisualSpec {
  const kgEquiv = unit === 'kg' ? weight : weight * 0.453592;
  if (kgEquiv >= 22) {
    return {
      height: 64,
      width: 18,
      background: 'var(--fs-warn)',
      color: 'var(--color-ink-on-dark)',
    };
  }
  if (kgEquiv >= 17) {
    return {
      height: 58,
      width: 16,
      background: 'var(--fs-accent-2)',
      color: 'var(--color-ink-on-dark)',
    };
  }
  if (kgEquiv >= 12) {
    return {
      height: 50,
      width: 15,
      background: 'var(--fs-signal)',
      color: 'var(--color-on-mustard)',
    };
  }
  if (kgEquiv >= 7) {
    return {
      height: 44,
      width: 14,
      background: 'var(--fs-accent)',
      color: 'var(--color-ink-on-accent)',
    };
  }
  if (kgEquiv >= 4) {
    return {
      height: 36,
      width: 12,
      background: 'var(--fs-panel)',
      color: 'var(--color-ink-on-dark)',
    };
  }
  if (kgEquiv >= 2) {
    return {
      height: 30,
      width: 11,
      background: 'var(--fs-surface-2)',
      color: 'var(--fs-heading)',
      bordered: true,
    };
  }
  return {
    height: 24,
    width: 10,
    background: 'var(--fs-surface)',
    color: 'var(--fs-heading)',
    bordered: true,
  };
}

function groupPlates(platesPerSide: readonly number[]): PlateRow[] {
  const rows: PlateRow[] = [];
  for (const weight of platesPerSide) {
    const last = rows[rows.length - 1];
    if (last && last.weight === weight) {
      last.count += 1;
    } else {
      rows.push({ weight, count: 1 });
    }
  }
  return rows;
}

const PlateCalculatorOverlay = memo<PlateCalculatorOverlayProps>(
  ({ isOpen, onClose, initialTarget = 60, initialBar, initialUnit = 'kg', onApplyWeight }) => {
    const idPrefix = useId();
    const targetInputId = `${idPrefix}-target-weight`;
    const barInputId = `${idPrefix}-bar-weight`;

    const [unit, setUnit] = useState<'kg' | 'lb'>(initialUnit);
    const defaultBar = unit === 'kg' ? DEFAULT_BAR_WEIGHT_KG : 45;
    const [target, setTarget] = useState<number>(initialTarget);
    const [bar, setBar] = useState<number>(initialBar ?? defaultBar);

    // Sync target & bar whenever the modal opens or initialTarget changes.
    useEffect(() => {
      if (!isOpen) return;
      setTarget(initialTarget);
      if (initialBar !== undefined) {
        setBar(initialBar);
      }
    }, [isOpen, initialTarget, initialBar]);

    const availablePlates = unit === 'kg' ? PLATES_KG : PLATES_LB;
    const barPresets = unit === 'kg' ? BAR_PRESETS_KG : BAR_PRESETS_LB;
    const unitLabel = unit === 'kg' ? 'ק״ג' : 'ליברות';
    const stepSize = unit === 'kg' ? 2.5 : 5;

    const load = useMemo(
      () => calculateBarbellPlateLoad(target, { barWeight: bar, availablePlates }),
      [target, bar, availablePlates]
    );

    const rows = useMemo(() => (load ? groupPlates(load.platesPerSide) : []), [load]);
    const perSideLoaded = useMemo(
      () => (load ? Math.round(load.platesPerSide.reduce((sum, p) => sum + p, 0) * 100) / 100 : 0),
      [load]
    );
    const loadedWeight = load ? load.loadedWeight : target >= bar ? bar : 0;
    const residualPerSide = load ? Math.round((load.remainderKg / 2) * 100) / 100 : 0;

    const handleUnitChange = useCallback((next: 'kg' | 'lb') => {
      setUnit(next);
      setBar(next === 'kg' ? DEFAULT_BAR_WEIGHT_KG : 45);
    }, []);

    const adjustTarget = useCallback((delta: number) => {
      setTarget((prev) => Math.max(0, Math.round((prev + delta) * 100) / 100));
    }, []);

    const adjustBar = useCallback((delta: number) => {
      setBar((prev) => Math.max(0, Math.round((prev + delta) * 100) / 100));
    }, []);

    const handleApply = useCallback(() => {
      if (!onApplyWeight || loadedWeight <= 0) return;
      onApplyWeight(loadedWeight);
      onClose();
    }, [onApplyWeight, loadedWeight, onClose]);

    if (!isOpen) return null;

    const canApply = Boolean(onApplyWeight) && loadedWeight > 0 && target >= bar;

    return (
      <ModalOverlay isOpen={isOpen} onClose={onClose} ariaLabel="מחשבון פלטות">
        {/* No role="dialog" here: ModalOverlay already renders the dialog
            (role + aria-modal + focus trap). */}
        <div
          dir="rtl"
          style={{
            background: 'var(--fs-surface)',
            border: '1px solid var(--fs-edge)',
            borderRadius: '20px 12px 20px 12px',
            padding: '20px 22px',
            width: 'min(420px, 92vw)',
            maxHeight: '88vh',
            overflowY: 'auto',
            color: 'var(--fs-ink)',
          }}
        >
          {/* Header */}
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              marginBottom: 14,
            }}
          >
            <h2
              style={{
                fontFamily: 'var(--font-display)',
                fontWeight: 600,
                fontSize: 20,
                letterSpacing: '-0.02em',
                color: 'var(--fs-heading)',
                margin: 0,
              }}
            >
              מחשבון פלטות
            </h2>
            <button
              type="button"
              onClick={onClose}
              aria-label="סגירת מחשבון פלטות"
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                minWidth: 44,
                minHeight: 44,
                background: 'transparent',
                border: '1px solid transparent',
                borderRadius: 'var(--radius-control)',
                color: 'var(--fs-muted)',
                cursor: 'pointer',
              }}
            >
              <CloseIcon size={20} aria-hidden="true" />
            </button>
          </div>

          {/* Unit Toggle */}
          <div
            style={{ display: 'flex', gap: 6, marginBottom: 14 }}
            role="group"
            aria-label="יחידת משקל"
          >
            {(
              [
                { key: 'kg', label: 'ק״ג' },
                { key: 'lb', label: 'ליברות' },
              ] as const
            ).map(({ key, label }) => (
              <button
                key={key}
                type="button"
                onClick={() => handleUnitChange(key)}
                aria-pressed={unit === key}
                style={{
                  flex: 1,
                  minHeight: 44,
                  background: unit === key ? 'var(--fs-accent)' : 'var(--fs-bg)',
                  border: unit === key ? '1px solid var(--fs-edge)' : '1px solid var(--fs-steel)',
                  borderRadius: 'var(--radius-control)',
                  fontFamily: 'var(--font-body)',
                  fontSize: 13,
                  fontWeight: 700,
                  color: unit === key ? 'var(--color-ink-on-accent)' : 'var(--fs-ink)',
                  cursor: 'pointer',
                }}
              >
                {label}
              </button>
            ))}
          </div>

          {/* Target Weight */}
          <FieldRow htmlFor={targetInputId} label="משקל יעד">
            <NumericStepper
              id={targetInputId}
              fieldLabel="משקל יעד"
              value={target}
              onChange={setTarget}
              onIncrement={() => adjustTarget(stepSize)}
              onDecrement={() => adjustTarget(-stepSize)}
              unitLabel={unitLabel}
            />
          </FieldRow>

          {/* Bar Weight + Presets */}
          <FieldRow htmlFor={barInputId} label="משקל מוט">
            <NumericStepper
              id={barInputId}
              fieldLabel="משקל מוט"
              value={bar}
              onChange={setBar}
              onIncrement={() => adjustBar(2.5)}
              onDecrement={() => adjustBar(-2.5)}
              unitLabel={unitLabel}
            />
            <div
              role="group"
              aria-label="בחירה מהירה למשקל מוט"
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(4, 1fr)',
                gap: 6,
                marginTop: 8,
              }}
            >
              {barPresets.map((preset) => {
                const selected = Math.abs(bar - preset) < 0.001;
                return (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setBar(preset)}
                    aria-pressed={selected}
                    aria-label={`מוט ${preset} ${unitLabel}`}
                    style={{
                      minHeight: 44,
                      paddingInline: 6,
                      background: selected ? 'var(--fs-accent)' : 'var(--fs-bg)',
                      border: selected ? '1px solid var(--fs-edge)' : '1px solid var(--fs-steel)',
                      borderRadius: 'var(--radius-control)',
                      fontFamily: 'var(--font-body)',
                      fontSize: 12,
                      fontWeight: 700,
                      color: selected ? 'var(--color-ink-on-accent)' : 'var(--fs-ink)',
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 3,
                    }}
                  >
                    <span dir="ltr" className="kinetic-number">
                      {preset}
                    </span>
                    <span>{unitLabel}</span>
                  </button>
                );
              })}
            </div>
          </FieldRow>

          {/* Visual Proportional Barbell Sleeve Diagram (decorative; readout below is accessible) */}
          <div
            aria-hidden="true"
            dir="ltr"
            style={{
              marginTop: 14,
              padding: '14px 12px',
              background: 'var(--fs-bg)',
              border: '1px solid var(--fs-steel)',
              borderRadius: 'var(--radius-panel)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              minHeight: 88,
              overflowX: 'auto',
            }}
          >
            {/* Inner bar shaft */}
            <div
              style={{
                width: 28,
                height: 10,
                background: 'var(--fs-steel)',
                borderRadius: '4px 0 0 4px',
                flexShrink: 0,
              }}
            />
            {/* Inside collar stop */}
            <div
              style={{
                width: 8,
                height: 28,
                background: 'var(--fs-edge)',
                borderRadius: 2,
                flexShrink: 0,
                marginInlineEnd: 2,
              }}
            />
            {/* Loaded plates on sleeve (heaviest near collar -> lightest outside) */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 2 }}>
              {load?.platesPerSide.map((plate, index) => {
                const spec = getPlateVisual(plate, unit);
                return (
                  <div
                    // biome-ignore lint/suspicious/noArrayIndexKey: identical plate weights repeat intentionally in load order
                    key={`${plate}-${index}`}
                    style={{
                      height: spec.height,
                      minWidth: spec.width,
                      paddingInline: 3,
                      borderRadius: 4,
                      background: spec.background,
                      color: spec.color,
                      border: spec.bordered ? '1px solid var(--fs-edge)' : 'none',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontFamily: 'var(--font-mono)',
                      fontSize: 9,
                      fontWeight: 700,
                      lineHeight: 1,
                      flexShrink: 0,
                    }}
                  >
                    {formatWeightNumber(plate)}
                  </div>
                );
              })}
            </div>
            {/* Remaining outer sleeve */}
            <div
              style={{
                width: load && load.platesPerSide.length > 0 ? 30 : 96,
                height: 12,
                background: 'var(--fs-steel)',
                borderRadius: '0 4px 4px 0',
                flexShrink: 0,
                marginInlineStart: 2,
              }}
            />
          </div>

          {/* Live Accessible Breakdown */}
          <div aria-live="polite" aria-atomic="true">
            <div
              style={{
                marginTop: 12,
                padding: '12px 14px',
                background: 'var(--fs-bg)',
                border: '1px solid var(--fs-steel)',
                borderRadius: 'var(--radius-panel)',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'baseline',
              }}
            >
              <span
                style={{
                  fontFamily: 'var(--font-body)',
                  fontSize: 12,
                  fontWeight: 600,
                  color: 'var(--fs-muted)',
                }}
              >
                לכל צד
              </span>
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'baseline',
                  gap: 6,
                }}
              >
                <span
                  dir="ltr"
                  className="kinetic-number"
                  style={{
                    fontFamily: 'var(--font-display)',
                    fontWeight: 700,
                    fontSize: 28,
                    color: 'var(--fs-heading)',
                  }}
                >
                  {formatWeightNumber(perSideLoaded)}
                </span>
                <span
                  style={{
                    fontFamily: 'var(--font-body)',
                    fontSize: 13,
                    fontWeight: 600,
                    color: 'var(--fs-muted)',
                  }}
                >
                  {unitLabel}
                </span>
              </span>
            </div>

            <div style={{ marginTop: 12 }}>
              {rows.length === 0 ? (
                <p
                  style={{
                    textAlign: 'center',
                    color: 'var(--fs-muted)',
                    fontSize: 13,
                    fontFamily: 'var(--font-body)',
                    padding: '10px 0',
                    margin: 0,
                  }}
                >
                  {target < bar ? 'משקל היעד קטן ממשקל המוט' : 'מוט ריק — אין צורך בפלטות'}
                </p>
              ) : (
                <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'grid', gap: 6 }}>
                  {rows.map((row) => {
                    const spec = getPlateVisual(row.weight, unit);
                    return (
                      <li
                        key={row.weight}
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          padding: '10px 14px',
                          background: 'var(--fs-bg)',
                          border: '1px solid var(--fs-steel)',
                          borderRadius: 'var(--radius-chip)',
                        }}
                      >
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                          <span
                            aria-hidden="true"
                            style={{
                              width: 10,
                              height: 10,
                              borderRadius: 'var(--radius-full)',
                              background: spec.background,
                              border: spec.bordered ? '1px solid var(--fs-edge)' : 'none',
                              flexShrink: 0,
                            }}
                          />
                          <span
                            dir="ltr"
                            className="kinetic-number"
                            style={{
                              fontFamily: 'var(--font-mono)',
                              fontWeight: 700,
                              fontSize: 14,
                              color: 'var(--fs-heading)',
                            }}
                          >
                            {row.count}× {formatWeightNumber(row.weight)}
                          </span>
                          <span
                            style={{
                              fontFamily: 'var(--font-body)',
                              fontSize: 12,
                              fontWeight: 600,
                              color: 'var(--fs-muted)',
                            }}
                          >
                            {unitLabel}
                          </span>
                        </span>
                        <span
                          style={{
                            fontFamily: 'var(--font-body)',
                            fontSize: 12,
                            fontWeight: 500,
                            color: 'var(--fs-muted)',
                          }}
                        >
                          לכל צד
                        </span>
                      </li>
                    );
                  })}
                </ul>
              )}

              {load && !load.isExact && residualPerSide > 0.001 && (
                <p
                  style={{
                    marginTop: 10,
                    marginBottom: 0,
                    fontSize: 12,
                    color: 'var(--fs-warn)',
                    fontFamily: 'var(--font-body)',
                    fontWeight: 600,
                    textAlign: 'center',
                  }}
                >
                  בפועל{' '}
                  <span dir="ltr" className="kinetic-number">
                    {formatWeightNumber(load.loadedWeight)}
                  </span>{' '}
                  {unitLabel} (שארית של{' '}
                  <span dir="ltr" className="kinetic-number">
                    {formatWeightNumber(residualPerSide)}
                  </span>{' '}
                  {unitLabel} לכל צד)
                </p>
              )}
            </div>
          </div>

          {/* Primary Apply-to-Set CTA */}
          {onApplyWeight && (
            <button
              type="button"
              onClick={handleApply}
              disabled={!canApply}
              style={{
                marginTop: 16,
                width: '100%',
                minHeight: 48,
                padding: '12px 16px',
                borderRadius: 'var(--radius-control)',
                border: '1px solid var(--fs-edge)',
                background: 'var(--fs-accent)',
                color: 'var(--color-ink-on-accent)',
                fontFamily: 'var(--font-body)',
                fontSize: 15,
                fontWeight: 700,
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 8,
                cursor: canApply ? 'pointer' : 'not-allowed',
                opacity: canApply ? 1 : 0.45,
              }}
            >
              <Check size={18} aria-hidden="true" />
              <span>
                החל משקל (
                <span dir="ltr" className="kinetic-number">
                  {formatWeightNumber(loadedWeight)}
                </span>{' '}
                {unitLabel})
              </span>
            </button>
          )}
        </div>
      </ModalOverlay>
    );
  }
);

PlateCalculatorOverlay.displayName = 'PlateCalculatorOverlay';

export default PlateCalculatorOverlay;

const FieldRow = memo<{ htmlFor: string; label: string; children: React.ReactNode }>(
  ({ htmlFor, label, children }) => (
    <div style={{ marginBottom: 12 }}>
      <label
        htmlFor={htmlFor}
        style={{
          display: 'block',
          fontFamily: 'var(--font-body)',
          fontSize: 12,
          fontWeight: 600,
          color: 'var(--fs-muted)',
          marginBottom: 6,
        }}
      >
        {label}
      </label>
      {children}
    </div>
  )
);
FieldRow.displayName = 'FieldRow';

interface NumericStepperProps {
  id: string;
  fieldLabel: string;
  value: number;
  onChange: (next: number) => void;
  onIncrement: () => void;
  onDecrement: () => void;
  unitLabel: string;
}

const stepperBtn: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  minWidth: 44,
  minHeight: 44,
  background: 'var(--fs-surface)',
  border: '1px solid var(--fs-edge)',
  borderRadius: 'var(--radius-control)',
  fontFamily: 'var(--font-display)',
  fontWeight: 600,
  fontSize: 22,
  color: 'var(--fs-ink)',
  cursor: 'pointer',
};

const NumericStepper = memo<NumericStepperProps>(
  ({ id, fieldLabel, value, onChange, onIncrement, onDecrement, unitLabel }) => {
    const handleInput = (e: React.ChangeEvent<HTMLInputElement>) => {
      const raw = e.target.value;
      if (raw === '') {
        onChange(0);
        return;
      }
      const next = Number.parseFloat(raw);
      if (!Number.isNaN(next)) onChange(Math.max(0, next));
    };
    return (
      <div style={{ display: 'grid', gridTemplateColumns: '44px 1fr 44px', gap: 6 }}>
        <button
          type="button"
          onClick={onDecrement}
          aria-label={`הפחתת ${fieldLabel}`}
          style={stepperBtn}
        >
          −
        </button>
        <div
          style={{
            display: 'flex',
            alignItems: 'baseline',
            justifyContent: 'center',
            gap: 4,
            minHeight: 44,
            background: 'var(--fs-bg)',
            border: '1px solid var(--fs-steel)',
            borderRadius: 'var(--radius-control)',
            paddingInline: 8,
          }}
        >
          <input
            id={id}
            type="number"
            value={value}
            onChange={handleInput}
            inputMode="decimal"
            step={0.5}
            min={0}
            aria-label={`${fieldLabel} (${unitLabel})`}
            style={{
              width: '68%',
              textAlign: 'center',
              background: 'transparent',
              border: 'none',
              outline: 'none',
              fontFamily: 'var(--font-display)',
              fontWeight: 600,
              fontSize: 22,
              color: 'var(--fs-ink)',
              direction: 'ltr',
            }}
          />
          <span
            style={{
              fontFamily: 'var(--font-body)',
              fontSize: 12,
              fontWeight: 600,
              color: 'var(--fs-muted)',
            }}
          >
            {unitLabel}
          </span>
        </div>
        <button
          type="button"
          onClick={onIncrement}
          aria-label={`הגדלת ${fieldLabel}`}
          style={{
            ...stepperBtn,
            background: 'var(--fs-accent)',
            color: 'var(--color-ink-on-accent)',
          }}
        >
          +
        </button>
      </div>
    );
  }
);
NumericStepper.displayName = 'NumericStepper';
