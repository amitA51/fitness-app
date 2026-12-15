// PlateCalculatorOverlay - interactive machined athletic SVG barbell plate loader.
// Orchestrates plateCalculator SSOT math, BarbellSleeveSvg visualizer,
// PlateCalculatorControls, and PlateBreakdownSummary.

import { X as CloseIcon } from 'lucide-react';
import type React from 'react';
import { memo, useCallback, useId, useMemo, useState } from 'react';
import { useReducedMotion } from '../../../hooks/useReducedMotion';
import { triggerHaptic } from '../../../utils/haptics';
import { DEFAULT_BAR_WEIGHT_KG, calculateBarbellPlateLoad } from '../../../utils/plateCalculator';
import { ModalOverlay } from '../../ui/ModalOverlay';
import { BarbellSleeveSvg } from './BarbellSleeveSvg';
import { PlateBreakdownSummary } from './PlateBreakdownSummary';
import { BarbellWeightSelector, TargetWeightControls } from './PlateCalculatorControls';
import {
  BAR_PRESETS_KG,
  BAR_PRESETS_LB,
  EMPTY_PLATES,
  PLATES_KG,
  PLATES_LB,
  type PlateUnit,
  QUICK_DELTAS_KG,
  QUICK_DELTAS_LB,
  UNIT_OPTIONS,
  groupPlates,
} from './plateCalculatorLogic';

export interface PlateCalculatorOverlayProps {
  isOpen: boolean;
  onClose: () => void;
  initialTarget?: number;
  initialBar?: number;
  initialUnit?: PlateUnit;
  /** Optional callback to write the computed loadable weight back to the active set. */
  onApplyWeight?: (loadedWeight: number) => void;
}

const panelStyle: React.CSSProperties = {
  background: 'var(--fs-surface)',
  border: '1px solid var(--fs-edge)',
  borderRadius: '24px 18px 24px 18px',
  padding: '18px 20px 20px',
  width: 'min(436px, 94vw)',
  maxHeight: '90dvh',
  color: 'var(--fs-ink)',
  boxShadow: 'var(--shadow-deep)',
};

const unitGroupStyle: React.CSSProperties = {
  padding: 3,
  margin: 0,
  background: 'var(--fs-bg)',
  border: '1px solid var(--color-border)',
  borderRadius: 'var(--radius-full)',
};

const unitPillBaseStyle: React.CSSProperties = {
  minHeight: 44,
  minWidth: 48,
  paddingInline: 11,
  marginBlock: -3,
  borderRadius: 'var(--radius-full)',
  fontFamily: 'var(--font-body)',
};

const closeBtnStyle: React.CSSProperties = {
  minWidth: 44,
  minHeight: 44,
  background: 'var(--fs-surface-2)',
  border: '1px solid var(--color-border)',
  borderRadius: 'var(--radius-full)',
  color: 'var(--fs-ink)',
};

const PlateCalculatorContent = memo<{
  onClose: () => void;
  initialTarget: number;
  initialBar: number | undefined;
  initialUnit: PlateUnit;
  onApplyWeight: ((loadedWeight: number) => void) | undefined;
}>(({ onClose, initialTarget, initialBar, initialUnit, onApplyWeight }) => {
  const idPrefix = useId();
  const targetInputId = `${idPrefix}-target-weight`;
  const barInputId = `${idPrefix}-bar-weight`;
  const reduced = useReducedMotion();

  const [unit, setUnit] = useState<PlateUnit>(initialUnit);
  const [target, setTarget] = useState<number>(initialTarget);
  const [bar, setBar] = useState<number>(
    () => initialBar ?? (initialUnit === 'kg' ? DEFAULT_BAR_WEIGHT_KG : 45)
  );
  const [showCustomBar, setShowCustomBar] = useState<boolean>(() => {
    if (initialBar === undefined) return false;
    const presets: readonly number[] = initialUnit === 'kg' ? BAR_PRESETS_KG : BAR_PRESETS_LB;
    return !presets.some((p) => Math.abs(p - initialBar) < 0.001);
  });

  const availablePlates = unit === 'kg' ? PLATES_KG : PLATES_LB;
  const barPresets = unit === 'kg' ? BAR_PRESETS_KG : BAR_PRESETS_LB;
  const quickDeltas = unit === 'kg' ? QUICK_DELTAS_KG : QUICK_DELTAS_LB;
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

  const handleUnitChange = useCallback((next: PlateUnit) => {
    triggerHaptic('light');
    setUnit(next);
    setBar(next === 'kg' ? DEFAULT_BAR_WEIGHT_KG : 45);
    setShowCustomBar(false);
  }, []);

  const adjustTarget = useCallback((delta: number) => {
    triggerHaptic('light');
    setTarget((prev) => Math.max(0, Math.round((prev + delta) * 100) / 100));
  }, []);

  const adjustBar = useCallback((delta: number) => {
    triggerHaptic('light');
    setBar((prev) => Math.max(0, Math.round((prev + delta) * 100) / 100));
  }, []);

  const handleSelectBarPreset = useCallback((preset: number) => {
    triggerHaptic('light');
    setBar(preset);
    setShowCustomBar(false);
  }, []);

  const handleToggleCustomBar = useCallback(() => {
    triggerHaptic('light');
    setShowCustomBar((prev) => !prev);
  }, []);

  const handleApply = useCallback(() => {
    if (!onApplyWeight || loadedWeight <= 0) return;
    triggerHaptic('success');
    onApplyWeight(loadedWeight);
    onClose();
  }, [onApplyWeight, loadedWeight, onClose]);

  const handleTargetInput = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value;
    if (raw === '') {
      setTarget(0);
      return;
    }
    const next = Number.parseFloat(raw);
    if (!Number.isNaN(next)) setTarget(Math.max(0, next));
  }, []);

  const handleBarInput = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value;
    if (raw === '') {
      setBar(0);
      return;
    }
    const next = Number.parseFloat(raw);
    if (!Number.isNaN(next)) setBar(Math.max(0, next));
  }, []);

  const canApply = Boolean(onApplyWeight) && loadedWeight > 0 && target >= bar;
  const isCustomBarActive =
    showCustomBar || !barPresets.some((preset) => Math.abs(bar - preset) < 0.001);

  return (
    <ModalOverlay isOpen onClose={onClose} ariaLabel="מחשבון פלטות">
      <div dir="rtl" className="overflow-y-auto" style={panelStyle}>
        {/* Header: Title + Inline Unit Toggle + Close */}
        <div className="flex justify-between items-center gap-2 mb-3.5">
          <h2
            className="m-0 font-bold text-xl"
            style={{
              fontFamily: 'var(--font-display)',
              letterSpacing: '-0.02em',
              color: 'var(--fs-heading)',
            }}
          >
            מחשבון פלטות
          </h2>

          <div className="flex items-center gap-1.5">
            <fieldset
              aria-label="יחידת משקל"
              className="inline-flex gap-0.5"
              style={unitGroupStyle}
            >
              {UNIT_OPTIONS.map(({ key, label }) => {
                const active = unit === key;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => handleUnitChange(key)}
                    aria-pressed={active}
                    className="focus-ring border-0 text-xs font-bold cursor-pointer transition-[background-color,color,transform] duration-150 active:scale-[0.97] motion-reduce:active:scale-100 whitespace-nowrap"
                    style={{
                      ...unitPillBaseStyle,
                      background: active ? 'var(--fs-accent)' : 'transparent',
                      color: active ? 'var(--color-ink-on-accent)' : 'var(--fs-muted)',
                    }}
                  >
                    {label}
                  </button>
                );
              })}
            </fieldset>

            <button
              type="button"
              onClick={onClose}
              aria-label="סגירת מחשבון פלטות"
              className="focus-ring flex items-center justify-center cursor-pointer transition-[background-color,transform] duration-150 hover:bg-[var(--fs-surface-2)] active:scale-95 motion-reduce:active:scale-100"
              style={closeBtnStyle}
            >
              <CloseIcon size={18} strokeWidth={2.4} aria-hidden="true" />
            </button>
          </div>
        </div>

        <TargetWeightControls
          targetInputId={targetInputId}
          target={target}
          stepSize={stepSize}
          unitLabel={unitLabel}
          quickDeltas={quickDeltas}
          onAdjustTarget={adjustTarget}
          onTargetInput={handleTargetInput}
        />

        <BarbellWeightSelector
          barInputId={barInputId}
          bar={bar}
          barPresets={barPresets}
          unitLabel={unitLabel}
          showCustomBar={showCustomBar}
          isCustomBarActive={isCustomBarActive}
          onSelectBarPreset={handleSelectBarPreset}
          onToggleCustomBar={handleToggleCustomBar}
          onAdjustBar={adjustBar}
          onBarInput={handleBarInput}
        />

        <BarbellSleeveSvg
          platesPerSide={load?.platesPerSide ?? EMPTY_PLATES}
          unit={unit}
          barWeight={bar}
          reduced={reduced}
        />

        <PlateBreakdownSummary
          unit={unit}
          unitLabel={unitLabel}
          target={target}
          bar={bar}
          perSideLoaded={perSideLoaded}
          loadedWeight={loadedWeight}
          rows={rows}
          isExact={load ? load.isExact : true}
          residualPerSide={residualPerSide}
          showApply={Boolean(onApplyWeight)}
          canApply={canApply}
          onApply={handleApply}
        />
      </div>
    </ModalOverlay>
  );
});
PlateCalculatorContent.displayName = 'PlateCalculatorContent';

const PlateCalculatorOverlay = memo<PlateCalculatorOverlayProps>(
  ({ isOpen, onClose, initialTarget = 60, initialBar, initialUnit = 'kg', onApplyWeight }) => {
    if (!isOpen) return null;

    return (
      <PlateCalculatorContent
        key={`${initialTarget}-${initialBar ?? 'default'}-${initialUnit}`}
        onClose={onClose}
        initialTarget={initialTarget}
        initialBar={initialBar}
        initialUnit={initialUnit}
        onApplyWeight={onApplyWeight}
      />
    );
  }
);

PlateCalculatorOverlay.displayName = 'PlateCalculatorOverlay';

export default PlateCalculatorOverlay;
