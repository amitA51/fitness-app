// ============================================================================
// TunerRulerPicker — tactile FM-dial horizontal ruler picker inspired by
// Scrolltide's Tuner. Drag or flick the tick tape with coasting inertia,
// snap cleanly to increments with Capacitor haptics on every tick cross,
// and fine-tune with 1-tap micro nudges.
// ============================================================================

import type React from 'react';
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { triggerHaptic } from '../../utils/haptics';

export interface TunerRulerPickerProps {
  /** Current numeric value (clamped inside [min, max]). */
  value: number;
  /** Called live as the needle crosses each step. */
  onChange: (next: number) => void;
  min?: number;
  max?: number;
  /** Increment per minor tick (default 0.1). */
  step?: number;
  /** Major tick interval in value units (default 1). */
  majorStep?: number;
  /** Unit suffix shown in screen-reader announcement (e.g. "ק״ג"). */
  unit?: string;
  /** Accessible label for the slider. */
  ariaLabel?: string;
  /** Quick delta nudge pills (default [-0.5, -0.1, +0.1, +0.5]). */
  nudges?: readonly number[];
}

const PX_PER_STEP = 11;
const HALF_VISIBLE_STEPS = 24;
const FRICTION = 0.92;
const STOP_VELOCITY = 0.15;

function roundToStep(val: number, step: number): number {
  const decimals = Math.max(0, (step.toString().split('.')[1] ?? '').length);
  const rounded = Math.round(val / step) * step;
  return Number(rounded.toFixed(decimals));
}

function clamp(val: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, val));
}

export const TunerRulerPicker = memo(function TunerRulerPicker({
  value,
  onChange,
  min = 30,
  max = 220,
  step = 0.1,
  majorStep = 1,
  unit = 'ק״ג',
  ariaLabel = 'בורר סקאלת משקל',
  nudges = [-0.5, -0.1, 0.1, 0.5],
}: TunerRulerPickerProps) {
  const reduced = useReducedMotion();
  const safeValue = useMemo(
    () => clamp(roundToStep(Number.isFinite(value) ? value : min, step), min, max),
    [value, min, max, step]
  );

  // Continuous position in "step units" (e.g., 75.0 with step 0.1 → 750)
  const [floatSteps, setFloatSteps] = useState<number>(() => safeValue / step);
  const [prevSafeValue, setPrevSafeValue] = useState<number>(safeValue);
  const [dragging, setDragging] = useState(false);

  const floatRef = useRef(floatSteps);
  const rangeRef = useRef<HTMLInputElement>(null);
  const lastEmittedRef = useRef(safeValue);
  const velocityRef = useRef(0); // steps per frame
  const rafRef = useRef<number | null>(null);
  const dragStartRef = useRef<{ x: number; startSteps: number; lastX: number; lastT: number }>({
    x: 0,
    startSteps: 0,
    lastX: 0,
    lastT: 0,
  });

  const minSteps = Math.round(min / step);
  const maxSteps = Math.round(max / step);

  // Sync external edits during render (e.g., typing directly into the number input)
  if (!dragging && prevSafeValue !== safeValue) {
    setPrevSafeValue(safeValue);
    if (Math.abs(safeValue - lastEmittedRef.current) > step * 0.25) {
      const targetSteps = safeValue / step;
      floatRef.current = targetSteps;
      lastEmittedRef.current = safeValue;
      setFloatSteps(targetSteps);
    }
  }

  const stopInertia = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  }, []);

  useEffect(() => stopInertia, [stopInertia]);

  const commitSteps = useCallback(
    (rawSteps: number) => {
      const clampedSteps = clamp(rawSteps, minSteps, maxSteps);
      floatRef.current = clampedSteps;
      setFloatSteps(clampedSteps);

      const snapped = clamp(roundToStep(clampedSteps * step, step), min, max);
      if (snapped !== lastEmittedRef.current) {
        lastEmittedRef.current = snapped;
        triggerHaptic('light');
        onChange(snapped);
      }
    },
    [minSteps, maxSteps, step, min, max, onChange]
  );

  const startCoast = useCallback(
    (initialVelStepsPerMs: number) => {
      stopInertia();
      if (reduced || Math.abs(initialVelStepsPerMs) < 0.015) {
        commitSteps(Math.round(floatRef.current));
        return;
      }

      velocityRef.current = initialVelStepsPerMs * 16; // ~60fps frame delta
      const tick = () => {
        velocityRef.current *= FRICTION;
        const next = floatRef.current + velocityRef.current;

        if (next <= minSteps || next >= maxSteps) {
          commitSteps(clamp(Math.round(next), minSteps, maxSteps));
          rafRef.current = null;
          return;
        }

        if (Math.abs(velocityRef.current) < STOP_VELOCITY) {
          commitSteps(Math.round(next));
          rafRef.current = null;
          return;
        }

        commitSteps(next);
        rafRef.current = requestAnimationFrame(tick);
      };
      rafRef.current = requestAnimationFrame(tick);
    },
    [stopInertia, reduced, commitSteps, minSteps, maxSteps]
  );

  const handlePointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      stopInertia();
      rangeRef.current?.focus({ preventScroll: true });
      e.currentTarget.setPointerCapture(e.pointerId);
      setDragging(true);
      const now = performance.now();
      dragStartRef.current = {
        x: e.clientX,
        startSteps: floatRef.current,
        lastX: e.clientX,
        lastT: now,
      };
      velocityRef.current = 0;
    },
    [stopInertia]
  );

  const handlePointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (!dragging) return;
      const now = performance.now();
      const dt = Math.max(1, now - dragStartRef.current.lastT);
      // Dragging left increases the value (tape moves left under fixed needle)
      const dxTotal = dragStartRef.current.x - e.clientX;
      const dxFrame = dragStartRef.current.lastX - e.clientX;
      const stepDelta = dxTotal / PX_PER_STEP;
      velocityRef.current = dxFrame / PX_PER_STEP / dt;
      dragStartRef.current.lastX = e.clientX;
      dragStartRef.current.lastT = now;

      commitSteps(dragStartRef.current.startSteps + stepDelta);
    },
    [dragging, commitSteps]
  );

  const handlePointerUp = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (!dragging) return;
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
      setDragging(false);
      startCoast(velocityRef.current);
    },
    [dragging, startCoast]
  );

  const handleWheel = useCallback(
    (e: React.WheelEvent<HTMLDivElement>) => {
      const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
      if (delta === 0) return;
      e.preventDefault();
      stopInertia();
      const stepShift = delta > 0 ? 1 : -1;
      commitSteps(Math.round(floatRef.current) + stepShift);
    },
    [stopInertia, commitSteps]
  );

  const handleRangeChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const nextVal = Number.parseFloat(e.target.value);
      if (!Number.isFinite(nextVal)) return;
      stopInertia();
      commitSteps(nextVal / step);
    },
    [stopInertia, commitSteps, step]
  );

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLInputElement>) => {
      const majorSteps = Math.max(1, Math.round(majorStep / step));
      if (e.key === 'Home') {
        e.preventDefault();
        stopInertia();
        commitSteps(minSteps);
        return;
      }
      if (e.key === 'End') {
        e.preventDefault();
        stopInertia();
        commitSteps(maxSteps);
        return;
      }
      let delta = 0;
      if (e.key === 'ArrowRight' || e.key === 'ArrowUp') delta = 1;
      else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') delta = -1;
      else if (e.key === 'PageUp') delta = majorSteps;
      else if (e.key === 'PageDown') delta = -majorSteps;
      else return;

      e.preventDefault();
      stopInertia();
      commitSteps(Math.round(floatRef.current) + delta);
    },
    [majorStep, step, minSteps, maxSteps, stopInertia, commitSteps]
  );

  const applyNudge = useCallback(
    (delta: number) => {
      stopInertia();
      const nextVal = clamp(roundToStep(safeValue + delta, step), min, max);
      const nextSteps = nextVal / step;
      floatRef.current = nextSteps;
      lastEmittedRef.current = nextVal;
      setFloatSteps(nextSteps);
      triggerHaptic('light');
      onChange(nextVal);
    },
    [stopInertia, safeValue, step, min, max, onChange]
  );

  const centerStepIndex = Math.round(floatSteps);
  const subPixelShift = (floatSteps - centerStepIndex) * PX_PER_STEP;
  const stepsPerMajor = Math.max(1, Math.round(majorStep / step));
  const stepsPerHalf = Math.max(1, Math.round(stepsPerMajor / 2));

  const visibleTicks = useMemo(() => {
    const start = Math.max(minSteps, centerStepIndex - HALF_VISIBLE_STEPS);
    const end = Math.min(maxSteps, centerStepIndex + HALF_VISIBLE_STEPS);
    const ticks: {
      index: number;
      rel: number;
      isMajor: boolean;
      isHalf: boolean;
      label?: number;
    }[] = [];
    for (let idx = start; idx <= end; idx++) {
      const isMajor = idx % stepsPerMajor === 0;
      const isHalf = !isMajor && stepsPerMajor >= 4 && idx % stepsPerHalf === 0;
      ticks.push({
        index: idx,
        rel: idx - centerStepIndex,
        isMajor,
        isHalf,
        label: isMajor ? roundToStep(idx * step, majorStep) : undefined,
      });
    }
    return ticks;
  }, [centerStepIndex, minSteps, maxSteps, stepsPerMajor, stepsPerHalf, step, majorStep]);

  return (
    <div style={{ display: 'grid', gap: 10 }}>
      {/* Tactile FM-dial ruler trough backed by a native range input for a11y */}
      <div
        dir="ltr"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onWheel={handleWheel}
        className="liquid-glass-rail focus-within:outline-2 focus-within:outline-transparent focus-within:ring-2 focus-within:ring-[var(--fs-accent)] focus-within:ring-offset-2"
        style={{
          position: 'relative',
          height: 68,
          borderRadius: 16,
          overflow: 'hidden',
          touchAction: 'none',
          userSelect: 'none',
          cursor: dragging ? 'grabbing' : 'grab',
        }}
      >
        <input
          ref={rangeRef}
          type="range"
          min={min}
          max={max}
          step={step}
          value={safeValue}
          aria-label={ariaLabel}
          aria-valuenow={safeValue}
          aria-valuetext={`${safeValue} ${unit}`}
          onChange={handleRangeChange}
          onKeyDown={handleKeyDown}
          className="sr-only"
        />
        {/* Edge-faded tick tape */}
        <div
          aria-hidden="true"
          style={{
            position: 'absolute',
            inset: 0,
            WebkitMaskImage:
              'linear-gradient(90deg, transparent 0%, #000 18%, #000 82%, transparent 100%)',
            maskImage:
              'linear-gradient(90deg, transparent 0%, #000 18%, #000 82%, transparent 100%)',
          }}
        >
          {visibleTicks.map((t) => {
            const xOffset = t.rel * PX_PER_STEP - subPixelShift;
            const distFade = Math.max(0.25, 1 - Math.abs(t.rel) / HALF_VISIBLE_STEPS);
            return (
              <div
                key={t.index}
                className="absolute left-1/2 inset-y-0 flex flex-col items-center justify-start pt-2.5 pointer-events-none"
                style={{
                  transform: `translate3d(calc(-50% + ${xOffset}px), 0, 0)`,
                }}
              >
                <span
                  className="rounded-full"
                  style={{
                    width: t.isMajor ? 2 : 1.25,
                    height: t.isMajor ? 24 : t.isHalf ? 16 : 10,
                    background: t.isMajor ? 'var(--fs-ink)' : 'var(--fs-muted)',
                    opacity: t.isMajor ? 0.72 * distFade : 0.4 * distFade,
                  }}
                />
                {t.label !== undefined && (
                  <span
                    className="kinetic-number mt-1.5 text-xs font-semibold tabular-nums"
                    style={{
                      fontFamily: 'var(--font-mono)',
                      color: 'var(--fs-muted)',
                      opacity: 0.85 * distFade,
                    }}
                  >
                    {t.label}
                  </span>
                )}
              </div>
            );
          })}
        </div>

        {/* Fixed mint center needle */}
        <div
          aria-hidden="true"
          className="absolute left-1/2 inset-y-1 w-[3px] -translate-x-1/2 rounded-full pointer-events-none"
          style={{
            background: 'var(--fs-accent)',
            boxShadow: '0 0 12px color-mix(in srgb, var(--fs-accent) 65%, transparent)',
          }}
        />
      </div>

      {/* Quick 1-tap delta nudges for sweaty fingers */}
      {nudges.length > 0 && (
        <div dir="ltr" className="flex justify-center gap-2 flex-wrap">
          {nudges.map((delta) => {
            const sign = delta > 0 ? '+' : '';
            return (
              <button
                key={delta}
                type="button"
                onClick={() => applyNudge(delta)}
                aria-label={`${delta > 0 ? 'הוספת' : 'הפחתת'} ${Math.abs(delta)} ${unit}`}
                className="liquid-glass-pill focus-ring min-w-[58px] min-h-[44px] px-3 rounded-full text-[12.5px] font-bold cursor-pointer tabular-nums"
                style={{
                  fontFamily: 'var(--font-mono)',
                  color: delta > 0 ? 'var(--fs-accent-text)' : 'var(--fs-ink)',
                }}
              >
                {sign}
                {delta}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
});

export default TunerRulerPicker;
