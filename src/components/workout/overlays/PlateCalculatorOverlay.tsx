// PlateCalculatorOverlay - interactive machined athletic SVG barbell plate loader.
// Uses plateCalculator SSOT for exact per-side plate math, renders proportional
// calibrated bumper plates on a machined steel sleeve with spring-in transitions
// (honoring prefers-reduced-motion), 20/15/10 kg bar selector, >=44px +/-2.5kg
// steppers, per-side breakdown pills, and 1-tap Apply-to-Set CTA.

import { AnimatePresence, m } from 'framer-motion';
import { Check, X as CloseIcon, SlidersHorizontal } from 'lucide-react';
import type React from 'react';
import { memo, useCallback, useEffect, useId, useMemo, useState } from 'react';
import { useReducedMotion } from '../../../hooks/useReducedMotion';
import { triggerHaptic } from '../../../utils/haptics';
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
  rx: number;
  fill: string;
  ink: string;
  /** Recessed center badge guarantees AAA numeral contrast over mid-luminance fills across Light/Dark/HC. */
  recessedLabel?: boolean;
  bordered?: boolean;
  verticalLabel?: boolean;
}

const PLATES_KG = [25, 20, 15, 10, 5, 2.5, 1.25] as const;
const PLATES_LB = [45, 35, 25, 10, 5, 2.5] as const;

const BAR_PRESETS_KG = [20, 15, 10] as const;
const BAR_PRESETS_LB = [45, 35, 25] as const;

const QUICK_DELTAS_KG = [-10, -5, 5, 10] as const;
const QUICK_DELTAS_LB = [-20, -10, 10, 20] as const;

const SVG_WIDTH = 360;
const SVG_HEIGHT = 136;
const BAR_CY = 68;
const COLLAR_END_X = 78;
const SLEEVE_END_X = 342;
const LOCK_COLLAR_WIDTH = 10;
const MAX_STACK_SPAN = SLEEVE_END_X - COLLAR_END_X - LOCK_COLLAR_WIDTH - 14;

const formatWeightNumber = (value: number): string => String(Math.round(value * 100) / 100);

/**
 * Proportional plate geometry & tokenized athletic colors (zero hardcoded hex,
 * zero --fs-signal lime which stays strictly reserved for PR celebrations).
 * Every fill + ink pair is verified WCAG AA/AAA across Light, Dark, and HC.
 */
function getPlateVisual(weight: number, unit: 'kg' | 'lb'): PlateVisualSpec {
  const kgEquiv = unit === 'kg' ? weight : weight * 0.453592;
  const labelStr = formatWeightNumber(weight);
  const verticalLabel = labelStr.length >= 3;

  if (kgEquiv >= 22) {
    // 25 kg / 45 lb — competition crimson red
    return {
      height: 102,
      width: 24,
      rx: 5,
      fill: 'var(--color-error)',
      ink: 'var(--color-ink-on-error)',
      verticalLabel,
    };
  }
  if (kgEquiv >= 17) {
    // 20 kg / 35 lb — competition cobalt blue with recessed machined label plate
    return {
      height: 94,
      width: 23,
      rx: 5,
      fill: 'var(--atmo-water-accent)',
      ink: 'var(--color-ink-on-dark)',
      recessedLabel: true,
      verticalLabel,
    };
  }
  if (kgEquiv >= 12) {
    // 15 kg / 25 lb — competition athletic amber/gold (NOT --fs-signal lime)
    return {
      height: 82,
      width: 21,
      rx: 4.5,
      fill: 'var(--atmo-amber-accent)',
      ink: 'var(--color-ink-on-accent)',
      verticalLabel,
    };
  }
  if (kgEquiv >= 7) {
    // 10 kg — Fresh Steel brand mint
    return {
      height: 70,
      width: 20,
      rx: 4,
      fill: 'var(--fs-accent)',
      ink: 'var(--color-ink-on-accent)',
      verticalLabel,
    };
  }
  if (kgEquiv >= 4) {
    // 5 kg / 10 lb — machined obsidian/navy steel
    return {
      height: 56,
      width: 18,
      rx: 3.5,
      fill: 'var(--fs-panel)',
      ink: 'var(--color-ink-on-dark)',
      bordered: true,
      verticalLabel,
    };
  }
  if (kgEquiv >= 2) {
    // 2.5 kg / 5 lb — warm copper
    return {
      height: 46,
      width: 16,
      rx: 3,
      fill: 'var(--fs-warn)',
      ink: 'var(--color-ink-on-accent)',
      verticalLabel: true,
    };
  }
  // 1.25 kg / fractional — brushed machined steel
  return {
    height: 36,
    width: 15,
    rx: 3,
    fill: 'var(--fs-surface-2)',
    ink: 'var(--fs-ink)',
    bordered: true,
    verticalLabel: true,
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

interface PositionedPlate {
  key: string;
  weight: number;
  label: string;
  x: number;
  width: number;
  height: number;
  spec: PlateVisualSpec;
  index: number;
}

/**
 * Machined athletic SVG barbell sleeve visualization.
 * Renders knurled inner shaft, machined collar stop, brushed loading sleeve,
 * proportional beveled plates per side, and a spring-loaded locking clip.
 */
const BarbellSleeveSvg = memo<{
  platesPerSide: readonly number[];
  unit: 'kg' | 'lb';
  barWeight: number;
  reduced: boolean;
}>(({ platesPerSide, unit, barWeight, reduced }) => {
  const gradPrefix = useId();
  const shaftGradId = `${gradPrefix}-shaft`;
  const collarGradId = `${gradPrefix}-collar`;
  const bevelGradId = `${gradPrefix}-bevel`;
  const glowGradId = `${gradPrefix}-glow`;

  const layout = useMemo(() => {
    const gap = 3;
    const rawSpecs = platesPerSide.map((weight) => ({
      weight,
      spec: getPlateVisual(weight, unit),
    }));
    const rawTotal = rawSpecs.reduce(
      (sum, item, idx) => sum + item.spec.width + (idx > 0 ? gap : 0),
      0
    );
    const scaleX = rawTotal > MAX_STACK_SPAN && rawTotal > 0 ? MAX_STACK_SPAN / rawTotal : 1;
    const effectiveGap = gap * scaleX;

    let cursorX = COLLAR_END_X + 3;
    const positioned: PositionedPlate[] = rawSpecs.map((item, idx) => {
      const width = Math.max(12, item.spec.width * scaleX);
      const x = cursorX;
      cursorX += width + effectiveGap;
      return {
        key: `${idx}-${item.weight}`,
        weight: item.weight,
        label: formatWeightNumber(item.weight),
        x,
        width,
        height: item.spec.height,
        spec: item.spec,
        index: idx,
      };
    });

    const lockCollarX = Math.min(SLEEVE_END_X - LOCK_COLLAR_WIDTH - 4, cursorX + 2);
    return { positioned, lockCollarX };
  }, [platesPerSide, unit]);

  const hasPlates = layout.positioned.length > 0;
  const barUnit = unit === 'kg' ? 'ק״ג' : 'ליברות';

  return (
    <div
      aria-hidden="true"
      dir="ltr"
      data-testid="barbell-sleeve-stage"
      style={{
        position: 'relative',
        marginTop: 14,
        padding: '10px 8px 8px',
        background: 'var(--fs-bg)',
        border: '1px solid var(--color-border)',
        borderRadius: 'var(--radius-xl)',
        overflow: 'hidden',
      }}
    >
      <svg
        data-testid="barbell-sleeve-svg"
        aria-hidden="true"
        viewBox={`0 0 ${SVG_WIDTH} ${SVG_HEIGHT}`}
        width="100%"
        height={SVG_HEIGHT}
        style={{ display: 'block', overflow: 'visible' }}
      >
        <defs>
          {/* Brushed steel cylinder shading for shaft & sleeve */}
          <linearGradient id={shaftGradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--fs-steel)" stopOpacity="0.92" />
            <stop offset="32%" stopColor="var(--fs-surface)" stopOpacity="0.95" />
            <stop offset="68%" stopColor="var(--fs-steel)" stopOpacity="0.98" />
            <stop offset="100%" stopColor="var(--fs-ink)" stopOpacity="0.34" />
          </linearGradient>

          {/* Heavier machined collar stop gradient */}
          <linearGradient id={collarGradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--fs-edge)" stopOpacity="0.88" />
            <stop offset="28%" stopColor="var(--fs-steel)" stopOpacity="1" />
            <stop offset="72%" stopColor="var(--fs-panel)" stopOpacity="0.95" />
            <stop offset="100%" stopColor="var(--fs-edge)" stopOpacity="0.92" />
          </linearGradient>

          {/* Subtle metallic/matte vertical bevel overlay applied to every plate */}
          <linearGradient id={bevelGradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#ffffff" stopOpacity="0.28" />
            <stop offset="18%" stopColor="#ffffff" stopOpacity="0.06" />
            <stop offset="76%" stopColor="#000000" stopOpacity="0.06" />
            <stop offset="100%" stopColor="#000000" stopOpacity="0.28" />
          </linearGradient>

          {/* Quiet radial backdrop spotlight behind loaded sleeve */}
          <radialGradient id={glowGradId} cx="46%" cy="50%" r="54%">
            <stop offset="0%" stopColor="var(--fs-accent)" stopOpacity="0.12" />
            <stop offset="100%" stopColor="var(--fs-accent)" stopOpacity="0" />
          </radialGradient>
        </defs>

        {/* Ambient stage spotlight */}
        <rect x="0" y="0" width={SVG_WIDTH} height={SVG_HEIGHT} fill={`url(#${glowGradId})`} />

        {/* Ground contact shadow under sleeve */}
        <ellipse
          cx={hasPlates ? Math.min(200, COLLAR_END_X + layout.positioned.length * 16 + 24) : 184}
          cy={SVG_HEIGHT - 9}
          rx={hasPlates ? Math.min(130, 48 + layout.positioned.length * 14) : 108}
          ry="4.5"
          fill="var(--fs-ink)"
          opacity="0.12"
        />

        {/* Inner barbell shaft (with fine athletic knurling) */}
        <rect
          x="10"
          y={BAR_CY - 6}
          width="54"
          height="12"
          rx="4"
          fill={`url(#${shaftGradId})`}
          stroke="var(--color-border)"
          strokeWidth="0.9"
        />
        {[18, 23, 28, 33, 38, 43, 48].map((kx) => (
          <line
            key={kx}
            x1={kx}
            y1={BAR_CY - 4.5}
            x2={kx - 2}
            y2={BAR_CY + 4.5}
            stroke="var(--fs-ink)"
            strokeOpacity="0.24"
            strokeWidth="1"
            strokeLinecap="round"
          />
        ))}

        {/* Bar weight engraved micro-tag on inner shaft */}
        <text
          x="36"
          y={BAR_CY + 24}
          textAnchor="middle"
          direction="rtl"
          unicodeBidi="isolate"
          fill="var(--fs-muted)"
          style={{
            fontFamily: 'var(--font-body)',
            fontSize: 9.5,
            fontWeight: 700,
            fontVariantNumeric: 'tabular-nums',
          }}
        >
          {formatWeightNumber(barWeight)} {barUnit}
        </text>

        {/* Continuous outer loading sleeve */}
        <rect
          x={COLLAR_END_X - 2}
          y={BAR_CY - 8}
          width={SLEEVE_END_X - COLLAR_END_X + 2}
          height="16"
          rx="4"
          fill={`url(#${shaftGradId})`}
          stroke="var(--color-border)"
          strokeWidth="0.9"
        />
        {/* Sleeve end-cap groove */}
        <line
          x1={SLEEVE_END_X - 7}
          y1={BAR_CY - 7}
          x2={SLEEVE_END_X - 7}
          y2={BAR_CY + 7}
          stroke="var(--fs-ink)"
          strokeOpacity="0.22"
          strokeWidth="1.2"
        />

        {/* Machined inner collar shoulder stop */}
        <rect
          x="62"
          y={BAR_CY - 20}
          width="16"
          height="40"
          rx="3.5"
          fill={`url(#${collarGradId})`}
          stroke="var(--fs-edge)"
          strokeWidth="1.1"
        />
        <line
          x1="70"
          y1={BAR_CY - 17}
          x2="70"
          y2={BAR_CY + 17}
          stroke="var(--color-ink-on-dark)"
          strokeOpacity="0.28"
          strokeWidth="1.2"
        />

        {/* Empty-bar subtle sleeve guide ticks when no plates loaded */}
        {!hasPlates && (
          <g opacity="0.45">
            {[118, 166, 214, 262].map((tx) => (
              <line
                key={tx}
                x1={tx}
                y1={BAR_CY - 5}
                x2={tx}
                y2={BAR_CY + 5}
                stroke="var(--fs-muted)"
                strokeWidth="1"
                strokeDasharray="2 2"
              />
            ))}
          </g>
        )}

        {/* Loaded Plates — spring-in along the sleeve */}
        <AnimatePresence initial={false}>
          {layout.positioned.map((plate) => {
            const topY = BAR_CY - plate.height / 2;
            const centerX = plate.x + plate.width / 2;
            const isNarrow = plate.width < 18 || plate.spec.verticalLabel;
            const labelFontSize = plate.label.length >= 4 ? 8 : isNarrow ? 8.5 : 9.5;

            return (
              <m.g
                key={plate.key}
                data-testid="barbell-plate"
                data-plate-weight={plate.weight}
                data-plate-height={plate.height}
                initial={reduced ? false : { opacity: 0, x: 24 }}
                animate={{ opacity: 1, x: 0 }}
                exit={
                  reduced
                    ? { opacity: 0, transition: { duration: 0 } }
                    : { opacity: 0, x: 18, transition: { duration: 0.14, ease: 'easeOut' } }
                }
                transition={
                  reduced
                    ? { duration: 0 }
                    : {
                        type: 'spring',
                        stiffness: 420,
                        damping: 32,
                        delay: Math.min(plate.index * 0.025, 0.14),
                      }
                }
              >
                {/* Main calibrated plate body */}
                <rect
                  x={plate.x}
                  y={topY}
                  width={plate.width}
                  height={plate.height}
                  rx={plate.spec.rx}
                  fill={plate.spec.fill}
                  stroke={plate.spec.bordered ? 'var(--fs-edge)' : 'rgba(0,0,0,0.2)'}
                  strokeWidth={plate.spec.bordered ? 1.25 : 0.9}
                />

                {/* Metallic/matte bevel sheen */}
                <rect
                  x={plate.x + 0.5}
                  y={topY + 0.5}
                  width={Math.max(1, plate.width - 1)}
                  height={Math.max(1, plate.height - 1)}
                  rx={Math.max(1, plate.spec.rx - 0.5)}
                  fill={`url(#${bevelGradId})`}
                  pointerEvents="none"
                />

                {/* Machined flange rim highlight */}
                <line
                  x1={plate.x + 2.5}
                  y1={topY + 6}
                  x2={plate.x + 2.5}
                  y2={topY + plate.height - 6}
                  stroke="#ffffff"
                  strokeOpacity="0.22"
                  strokeWidth="1"
                  strokeLinecap="round"
                />

                {/* Recessed machined numeral pill when fill is mid-luminance across themes */}
                {plate.spec.recessedLabel && (
                  <rect
                    x={centerX - Math.min(plate.width - 3, 18) / 2}
                    y={BAR_CY - (isNarrow ? 14 : 9)}
                    width={Math.min(plate.width - 3, 18)}
                    height={isNarrow ? 28 : 18}
                    rx="3"
                    fill="var(--fs-panel)"
                    opacity="0.92"
                  />
                )}

                {/* Clear tabular weight numeral */}
                <text
                  x={centerX}
                  y={BAR_CY}
                  textAnchor="middle"
                  dominantBaseline="central"
                  fill={plate.spec.ink}
                  transform={isNarrow ? `rotate(-90 ${centerX} ${BAR_CY})` : undefined}
                  style={{
                    fontFamily: 'var(--font-mono)',
                    fontSize: labelFontSize,
                    fontWeight: 800,
                    fontVariantNumeric: 'tabular-nums',
                    letterSpacing: '-0.02em',
                  }}
                >
                  {plate.label}
                </text>
              </m.g>
            );
          })}
        </AnimatePresence>

        {/* Machined locking jaw collar clamping the outside of the plate stack */}
        {hasPlates && (
          <m.g
            data-testid="barbell-lock-collar"
            initial={reduced ? false : { opacity: 0, x: 16 }}
            animate={{ opacity: 1, x: 0 }}
            transition={
              reduced
                ? { duration: 0 }
                : { type: 'spring', stiffness: 380, damping: 32, delay: 0.06 }
            }
          >
            <rect
              x={layout.lockCollarX}
              y={BAR_CY - 13}
              width={LOCK_COLLAR_WIDTH}
              height="26"
              rx="2.5"
              fill="var(--fs-panel)"
              stroke="var(--fs-edge)"
              strokeWidth="1"
            />
            <rect
              x={layout.lockCollarX + 3}
              y={BAR_CY - 8}
              width="3.5"
              height="16"
              rx="1.5"
              fill="var(--fs-accent)"
            />
          </m.g>
        )}
      </svg>
    </div>
  );
});

BarbellSleeveSvg.displayName = 'BarbellSleeveSvg';

const PlateCalculatorOverlay = memo<PlateCalculatorOverlayProps>(
  ({ isOpen, onClose, initialTarget = 60, initialBar, initialUnit = 'kg', onApplyWeight }) => {
    const idPrefix = useId();
    const targetInputId = `${idPrefix}-target-weight`;
    const barInputId = `${idPrefix}-bar-weight`;
    const reduced = useReducedMotion();

    const [unit, setUnit] = useState<'kg' | 'lb'>(initialUnit);
    const defaultBar = unit === 'kg' ? DEFAULT_BAR_WEIGHT_KG : 45;
    const [target, setTarget] = useState<number>(initialTarget);
    const [bar, setBar] = useState<number>(initialBar ?? defaultBar);
    const [showCustomBar, setShowCustomBar] = useState(false);

    // Sync target & bar whenever the modal opens or initialTarget changes.
    useEffect(() => {
      if (!isOpen) return;
      setTarget(initialTarget);
      if (initialBar !== undefined) {
        setBar(initialBar);
        const presets: readonly number[] = unit === 'kg' ? BAR_PRESETS_KG : BAR_PRESETS_LB;
        setShowCustomBar(!presets.some((p) => Math.abs(p - initialBar) < 0.001));
      } else {
        setShowCustomBar(false);
      }
    }, [isOpen, initialTarget, initialBar, unit]);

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

    const handleUnitChange = useCallback((next: 'kg' | 'lb') => {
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

    if (!isOpen) return null;

    const canApply = Boolean(onApplyWeight) && loadedWeight > 0 && target >= bar;
    const isCustomBarActive =
      showCustomBar || !barPresets.some((preset) => Math.abs(bar - preset) < 0.001);

    return (
      <ModalOverlay isOpen={isOpen} onClose={onClose} ariaLabel="מחשבון פלטות">
        {/* No role="dialog" here: ModalOverlay already renders the dialog
            (role + aria-modal + focus trap). */}
        <div
          dir="rtl"
          style={{
            background: 'var(--fs-surface)',
            border: '1px solid var(--fs-edge)',
            borderRadius: '24px 18px 24px 18px',
            padding: '18px 20px 20px',
            width: 'min(436px, 94vw)',
            maxHeight: '90dvh',
            overflowY: 'auto',
            color: 'var(--fs-ink)',
            boxShadow: 'var(--shadow-deep)',
          }}
        >
          {/* Header: Title + Inline Unit Toggle + Close */}
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: 8,
              marginBottom: 14,
            }}
          >
            <h2
              style={{
                fontFamily: 'var(--font-display)',
                fontWeight: 700,
                fontSize: 20,
                letterSpacing: '-0.02em',
                color: 'var(--fs-heading)',
                margin: 0,
              }}
            >
              מחשבון פלטות
            </h2>

            <div className="flex items-center gap-1.5">
              <div
                role="group"
                aria-label="יחידת משקל"
                style={{
                  display: 'inline-flex',
                  padding: 3,
                  background: 'var(--fs-bg)',
                  border: '1px solid var(--color-border)',
                  borderRadius: 'var(--radius-full)',
                  gap: 2,
                }}
              >
                {(
                  [
                    { key: 'kg', label: 'ק״ג' },
                    { key: 'lb', label: 'ליברות' },
                  ] as const
                ).map(({ key, label }) => {
                  const active = unit === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => handleUnitChange(key)}
                      aria-pressed={active}
                      className="focus-ring transition-[background-color,color,transform] duration-150 active:scale-[0.97] motion-reduce:active:scale-100 whitespace-nowrap"
                      style={{
                        minHeight: 44,
                        minWidth: 48,
                        paddingInline: 11,
                        marginBlock: -3,
                        background: active ? 'var(--fs-accent)' : 'transparent',
                        border: 'none',
                        borderRadius: 'var(--radius-full)',
                        fontFamily: 'var(--font-body)',
                        fontSize: 12,
                        fontWeight: 700,
                        color: active ? 'var(--color-ink-on-accent)' : 'var(--fs-muted)',
                        cursor: 'pointer',
                      }}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={onClose}
                aria-label="סגירת מחשבון פלטות"
                className="focus-ring transition-[background-color,transform] duration-150 hover:bg-[var(--fs-surface-2)] active:scale-95 motion-reduce:active:scale-100"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  minWidth: 44,
                  minHeight: 44,
                  background: 'var(--fs-surface-2)',
                  border: '1px solid var(--color-border)',
                  borderRadius: 'var(--radius-full)',
                  color: 'var(--fs-ink)',
                  cursor: 'pointer',
                }}
              >
                <CloseIcon size={18} strokeWidth={2.4} aria-hidden="true" />
              </button>
            </div>
          </div>

          {/* Target Weight Hero Control (+/- 2.5kg primary flanking steppers + quick jumps) */}
          <div style={{ marginBottom: 12 }}>
            <label
              htmlFor={targetInputId}
              style={{
                display: 'block',
                fontFamily: 'var(--font-body)',
                fontSize: 12,
                fontWeight: 600,
                color: 'var(--fs-muted)',
                marginBottom: 6,
              }}
            >
              משקל יעד
            </label>

            <div
              dir="ltr"
              style={{
                display: 'grid',
                gridTemplateColumns: '64px 1fr 64px',
                gap: 8,
                alignItems: 'stretch',
              }}
            >
              <button
                type="button"
                onClick={() => adjustTarget(-stepSize)}
                disabled={target <= 0}
                aria-label={`הפחתת משקל יעד ב-${stepSize} ${unitLabel}`}
                className="focus-ring transition-[transform,background-color,opacity] duration-150 active:scale-[0.96] motion-reduce:active:scale-100 disabled:opacity-40 disabled:cursor-not-allowed"
                style={{
                  minWidth: 44,
                  minHeight: 50,
                  background: 'var(--fs-surface-2)',
                  border: '1px solid var(--fs-edge)',
                  borderRadius: 'var(--radius-lg)',
                  fontFamily: 'var(--font-mono)',
                  fontWeight: 700,
                  fontSize: 14,
                  color: 'var(--fs-ink)',
                  cursor: target <= 0 ? 'not-allowed' : 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <span dir="ltr" className="kinetic-number">
                  −{stepSize}
                </span>
              </button>

              <div
                className="transition-colors focus-within:border-[var(--fs-accent)]"
                style={{
                  display: 'flex',
                  alignItems: 'baseline',
                  justifyContent: 'center',
                  gap: 6,
                  minHeight: 50,
                  background: 'var(--fs-bg)',
                  border: '1.5px solid var(--fs-edge)',
                  borderRadius: 'var(--radius-lg)',
                  paddingInline: 10,
                }}
              >
                <input
                  id={targetInputId}
                  type="number"
                  value={target}
                  onChange={handleTargetInput}
                  inputMode="decimal"
                  step={0.5}
                  min={0}
                  aria-label={`משקל יעד (${unitLabel})`}
                  className="focus-ring rounded-md kinetic-number [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                  style={{
                    width: `${Math.min(7, Math.max(3, String(target).length + 0.8))}ch`,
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
                  }}
                />
                <span
                  style={{
                    fontFamily: 'var(--font-body)',
                    fontSize: 12.5,
                    fontWeight: 600,
                    color: 'var(--fs-muted)',
                  }}
                >
                  {unitLabel}
                </span>
              </div>

              <button
                type="button"
                onClick={() => adjustTarget(stepSize)}
                aria-label={`הגדלת משקל יעד ב-${stepSize} ${unitLabel}`}
                className="focus-ring transition-[transform,filter] duration-150 hover:brightness-[0.97] active:scale-[0.96] motion-reduce:active:scale-100"
                style={{
                  minWidth: 44,
                  minHeight: 50,
                  background: 'var(--fs-accent)',
                  border: '1px solid var(--fs-edge)',
                  borderRadius: 'var(--radius-lg)',
                  fontFamily: 'var(--font-mono)',
                  fontWeight: 800,
                  fontSize: 14,
                  color: 'var(--color-ink-on-accent)',
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <span dir="ltr" className="kinetic-number">
                  +{stepSize}
                </span>
              </button>
            </div>

            {/* Quick coarse weight jump pills (-10 / -5 / +5 / +10) */}
            <div
              dir="ltr"
              role="group"
              aria-label="קפיצות משקל מהירות"
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
                gap: 6,
                marginTop: 8,
              }}
            >
              {quickDeltas.map((delta) => {
                const isAdd = delta > 0;
                const disabled = !isAdd && target <= 0;
                return (
                  <button
                    key={delta}
                    type="button"
                    disabled={disabled}
                    onClick={() => adjustTarget(delta)}
                    aria-label={
                      isAdd
                        ? `הוספת ${delta} ${unitLabel}`
                        : `הפחתת ${Math.abs(delta)} ${unitLabel}`
                    }
                    className="focus-ring transition-[background-color,transform] duration-150 active:scale-[0.96] motion-reduce:active:scale-100 disabled:opacity-40"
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
                      fontWeight: 700,
                      cursor: disabled ? 'not-allowed' : 'pointer',
                    }}
                  >
                    <span dir="ltr" className="kinetic-number">
                      {isAdd ? `+${delta}` : `−${Math.abs(delta)}`}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Barbell Weight Selector (20 / 15 / 10 kg + optional custom) */}
          <div>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                marginBottom: 6,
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
                משקל מוט
              </span>
              <span
                style={{
                  fontFamily: 'var(--font-body)',
                  fontSize: 11.5,
                  fontWeight: 600,
                  color: 'var(--fs-muted)',
                }}
              >
                נבחר:{' '}
                <span
                  dir="ltr"
                  className="kinetic-number"
                  style={{ color: 'var(--fs-heading)', fontWeight: 700 }}
                >
                  {formatWeightNumber(bar)}
                </span>{' '}
                {unitLabel}
              </span>
            </div>

            <div
              role="group"
              aria-label="בחירה מהירה למשקל מוט"
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(3, minmax(0, 1fr)) 44px',
                gap: 6,
              }}
            >
              {barPresets.map((preset) => {
                const selected = !showCustomBar && Math.abs(bar - preset) < 0.001;
                return (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => handleSelectBarPreset(preset)}
                    aria-pressed={selected}
                    aria-label={`מוט ${preset} ${unitLabel}`}
                    className="focus-ring transition-[background-color,border-color,transform] duration-150 active:scale-[0.97] motion-reduce:active:scale-100 whitespace-nowrap"
                    style={{
                      minHeight: 44,
                      paddingInline: 8,
                      background: selected ? 'var(--fs-accent)' : 'var(--fs-bg)',
                      border: selected ? '1px solid var(--fs-edge)' : '1px solid var(--fs-steel)',
                      borderRadius: 'var(--radius-full)',
                      fontFamily: 'var(--font-body)',
                      fontSize: 13,
                      fontWeight: 700,
                      color: selected ? 'var(--color-ink-on-accent)' : 'var(--fs-ink)',
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 4,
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
                onClick={() => {
                  triggerHaptic('light');
                  setShowCustomBar((prev) => !prev);
                }}
                aria-expanded={isCustomBarActive}
                aria-label="משקל מוט מותאם אישית"
                title="משקל מוט מותאם אישית"
                className="focus-ring transition-[background-color,border-color,transform] duration-150 active:scale-95 motion-reduce:active:scale-100"
                style={{
                  minWidth: 44,
                  minHeight: 44,
                  borderRadius: 'var(--radius-full)',
                  background: isCustomBarActive ? 'var(--fs-surface-2)' : 'var(--fs-bg)',
                  border: isCustomBarActive
                    ? '1px solid var(--fs-accent)'
                    : '1px solid var(--fs-steel)',
                  color: isCustomBarActive ? 'var(--fs-accent-text)' : 'var(--fs-muted)',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                }}
              >
                <SlidersHorizontal size={16} strokeWidth={2.2} aria-hidden="true" />
              </button>
            </div>

            {isCustomBarActive && (
              <div
                dir="ltr"
                style={{
                  display: 'grid',
                  gridTemplateColumns: '44px 1fr 44px',
                  gap: 6,
                  marginTop: 8,
                }}
              >
                <button
                  type="button"
                  onClick={() => adjustBar(-2.5)}
                  disabled={bar <= 0}
                  aria-label="הפחתת משקל מוט"
                  className="focus-ring active:scale-95 motion-reduce:active:scale-100 disabled:opacity-40"
                  style={{
                    minWidth: 44,
                    minHeight: 44,
                    borderRadius: 'var(--radius-control)',
                    background: 'var(--fs-surface-2)',
                    border: '1px solid var(--fs-edge)',
                    color: 'var(--fs-ink)',
                    fontFamily: 'var(--font-display)',
                    fontSize: 20,
                    fontWeight: 700,
                    cursor: bar <= 0 ? 'not-allowed' : 'pointer',
                  }}
                >
                  −
                </button>
                <div
                  className="transition-colors focus-within:border-[var(--fs-accent)]"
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
                    id={barInputId}
                    type="number"
                    value={bar}
                    onChange={handleBarInput}
                    inputMode="decimal"
                    step={0.5}
                    min={0}
                    aria-label={`משקל מוט (${unitLabel})`}
                    className="focus-ring rounded-md kinetic-number [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                    style={{
                      width: `${Math.min(6, Math.max(3, String(bar).length + 0.8))}ch`,
                      maxWidth: '68%',
                      textAlign: 'center',
                      background: 'transparent',
                      border: 'none',
                      fontFamily: 'var(--font-display)',
                      fontWeight: 700,
                      fontSize: 19,
                      color: 'var(--fs-ink)',
                      direction: 'ltr',
                    }}
                  />
                  <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--fs-muted)' }}>
                    {unitLabel}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => adjustBar(2.5)}
                  aria-label="הגדלת משקל מוט"
                  className="focus-ring active:scale-95 motion-reduce:active:scale-100"
                  style={{
                    minWidth: 44,
                    minHeight: 44,
                    borderRadius: 'var(--radius-control)',
                    background: 'var(--fs-accent)',
                    border: '1px solid var(--fs-edge)',
                    color: 'var(--color-ink-on-accent)',
                    fontFamily: 'var(--font-display)',
                    fontSize: 20,
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  +
                </button>
              </div>
            )}
          </div>

          {/* Machined Athletic SVG Barbell Sleeve Visualizer */}
          <BarbellSleeveSvg
            platesPerSide={load?.platesPerSide ?? []}
            unit={unit}
            barWeight={bar}
            reduced={reduced}
          />

          {/* Live Accessible Telemetry & Per-Side Breakdown Pills */}
          <div aria-live="polite" aria-atomic="true">
            <div
              className="atmo-kpi-tray mt-3"
              style={{ gridTemplateColumns: 'repeat(2, minmax(0, 1fr))' }}
            >
              <div className="atmo-kpi-cell" style={{ padding: '10px 14px', alignItems: 'center' }}>
                <span
                  style={{
                    fontFamily: 'var(--font-body)',
                    fontSize: 11.5,
                    fontWeight: 600,
                    color: 'var(--fs-muted)',
                  }}
                >
                  לכל צד
                </span>
                <span className="inline-flex items-baseline gap-1">
                  <span
                    dir="ltr"
                    className="kinetic-number"
                    data-testid="per-side-weight"
                    style={{
                      fontFamily: 'var(--font-display)',
                      fontWeight: 700,
                      fontSize: 24,
                      lineHeight: 1,
                      color: 'var(--fs-heading)',
                    }}
                  >
                    {formatWeightNumber(perSideLoaded)}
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
              </div>

              <div className="atmo-kpi-cell" style={{ padding: '10px 14px', alignItems: 'center' }}>
                <span
                  style={{
                    fontFamily: 'var(--font-body)',
                    fontSize: 11.5,
                    fontWeight: 600,
                    color: 'var(--fs-muted)',
                  }}
                >
                  סה״כ על המוט
                </span>
                <span className="inline-flex items-baseline gap-1">
                  <span
                    dir="ltr"
                    className="kinetic-number"
                    data-testid="total-loaded-weight"
                    style={{
                      fontFamily: 'var(--font-display)',
                      fontWeight: 700,
                      fontSize: 24,
                      lineHeight: 1,
                      color: 'var(--fs-accent-text)',
                    }}
                  >
                    {formatWeightNumber(loadedWeight)}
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
              </div>
            </div>

            {/* Per-side breakdown pills */}
            <div style={{ marginTop: 12 }}>
              {rows.length === 0 ? (
                <p
                  style={{
                    textAlign: 'center',
                    color: 'var(--fs-muted)',
                    fontSize: 13,
                    fontFamily: 'var(--font-body)',
                    fontWeight: 500,
                    padding: '10px 8px',
                    margin: 0,
                    background: 'var(--fs-bg)',
                    borderRadius: 'var(--radius-lg)',
                    border: '1px dashed var(--color-border)',
                  }}
                >
                  {target < bar ? 'משקל היעד קטן ממשקל המוט' : 'מוט ריק — אין צורך בפלטות'}
                </p>
              ) : (
                <ul
                  aria-label="פירוט פלטות לכל צד"
                  data-testid="plate-breakdown-pills"
                  style={{
                    listStyle: 'none',
                    padding: 0,
                    margin: 0,
                    display: 'flex',
                    flexWrap: 'wrap',
                    justifyContent: 'center',
                    gap: 8,
                  }}
                >
                  {rows.map((row) => {
                    const spec = getPlateVisual(row.weight, unit);
                    return (
                      <li
                        key={row.weight}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 7,
                          padding: '7px 12px',
                          background: 'var(--fs-bg)',
                          border: '1px solid var(--color-border)',
                          borderRadius: 'var(--radius-full)',
                        }}
                      >
                        <span
                          aria-hidden="true"
                          style={{
                            width: 11,
                            height: 11,
                            borderRadius: 'var(--radius-full)',
                            background: spec.fill,
                            border: spec.bordered
                              ? '1.5px solid var(--fs-edge)'
                              : '1px solid rgba(0,0,0,0.18)',
                            flexShrink: 0,
                          }}
                        />
                        <span
                          dir="ltr"
                          className="kinetic-number"
                          style={{
                            fontFamily: 'var(--font-mono)',
                            fontWeight: 700,
                            fontSize: 13.5,
                            color: 'var(--fs-heading)',
                          }}
                        >
                          {row.count}× {formatWeightNumber(row.weight)}
                        </span>
                        <span
                          style={{
                            fontFamily: 'var(--font-body)',
                            fontSize: 11.5,
                            fontWeight: 600,
                            color: 'var(--fs-muted)',
                          }}
                        >
                          {unitLabel}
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

          {/* Primary 1-tap Apply-to-Set CTA */}
          {onApplyWeight && (
            <button
              type="button"
              onClick={handleApply}
              disabled={!canApply}
              className="focus-ring transition-[transform,filter,opacity] duration-150 hover:brightness-[0.97] active:scale-[0.98] motion-reduce:active:scale-100 whitespace-nowrap"
              style={{
                marginTop: 16,
                width: '100%',
                minHeight: 52,
                padding: '12px 20px',
                borderRadius: 'var(--radius-full)',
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
                boxShadow: canApply
                  ? '0 6px 20px color-mix(in srgb, var(--fs-accent) 30%, transparent)'
                  : 'none',
              }}
            >
              <Check size={18} strokeWidth={2.8} aria-hidden="true" />
              <span>
                החל משקל לסט ·{' '}
                <span dir="ltr" className="kinetic-number">
                  {formatWeightNumber(loadedWeight)}
                </span>{' '}
                {unitLabel}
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
