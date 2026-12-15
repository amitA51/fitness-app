// ============================================================================
// OneRepMaxCalculatorSheet — interactive 1RM estimator + training zones sheet.
// ============================================================================
// Built on the canonical <Sheet> primitive (Hebrew RTL, Fresh Steel / Obsidian
// tokenized surfaces) and wired directly into <PlateCalculatorOverlay> so any
// estimated max or %1RM target opens a 1-tap barbell plate breakdown.

import { Disc3, Minus, Plus } from 'lucide-react';
import type React from 'react';
import { memo, useCallback, useEffect, useId, useMemo, useState } from 'react';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import {
  MAX_ESTIMATE_REPS,
  type RepMaxRow,
  TRAINING_ZONES,
  type TrainingZoneId,
  buildRepMaxTable,
  estimateOneRepMax,
} from '../../utils/strengthStandards';
import { useHighContrast } from '../charts/useHighContrast';
import { Sheet } from '../ui/Sheet';
import PlateCalculatorOverlay from '../workout/overlays/PlateCalculatorOverlay';

export interface OneRepMaxCalculatorSheetProps {
  isOpen: boolean;
  onClose: () => void;
  /** Optional initial working weight in kg (defaults to 80). */
  initialWeight?: number;
  /** Optional initial reps performed (defaults to 5). */
  initialReps?: number;
  /** Optional exercise display name shown as context in the hero header. */
  exerciseName?: string;
}

const DEFAULT_WEIGHT_KG = 80;
const DEFAULT_REPS = 5;
const WEIGHT_STEP_KG = 2.5;
const MAX_WEIGHT_KG = 600;
const ZONE_ORDER: readonly TrainingZoneId[] = [
  'max_strength',
  'strength_hypertrophy',
  'hypertrophy',
  'endurance',
] as const;

const ZONE_INDICATOR_COLOR: Record<TrainingZoneId, string> = {
  max_strength: 'var(--fs-accent)',
  strength_hypertrophy: 'var(--fs-accent)',
  hypertrophy: 'var(--fs-accent-2)',
  endurance: 'var(--fs-muted)',
};

function sanitizeInitialWeight(value?: number): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0
    ? Math.min(MAX_WEIGHT_KG, Math.round(value * 10) / 10)
    : DEFAULT_WEIGHT_KG;
}

function sanitizeInitialReps(value?: number): number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 1
    ? Math.min(MAX_ESTIMATE_REPS, Math.floor(value))
    : DEFAULT_REPS;
}

function formatKg(value: number): string {
  const rounded = Math.round(value * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
}

function parsePositiveInput(raw: string): number {
  if (raw.trim() === '') return 0;
  const parsed = Number.parseFloat(raw);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

export const OneRepMaxCalculatorSheet = memo(function OneRepMaxCalculatorSheet({
  isOpen,
  onClose,
  initialWeight,
  initialReps,
  exerciseName,
}: OneRepMaxCalculatorSheetProps) {
  const idPrefix = useId();
  const weightInputId = `${idPrefix}-weight`;
  const repsInputId = `${idPrefix}-reps`;
  const reduced = useReducedMotion();
  const highContrast = useHighContrast();

  const [weightInput, setWeightInput] = useState<string>(() =>
    formatKg(sanitizeInitialWeight(initialWeight))
  );
  const [repsInput, setRepsInput] = useState<string>(() =>
    String(sanitizeInitialReps(initialReps))
  );
  const [stepKg, setStepKg] = useState<0.5 | 2.5>(0.5);
  const [plateTargetKg, setPlateTargetKg] = useState<number | null>(null);

  // Sync inputs whenever the sheet opens (or prefill changes while opening).
  useEffect(() => {
    if (!isOpen) {
      setPlateTargetKg(null);
      return;
    }
    setWeightInput(formatKg(sanitizeInitialWeight(initialWeight)));
    setRepsInput(String(sanitizeInitialReps(initialReps)));
  }, [isOpen, initialWeight, initialReps]);

  const parsedWeight = parsePositiveInput(weightInput);
  const parsedReps = parsePositiveInput(repsInput);
  const wholeReps = Math.floor(parsedReps);
  const isRepsCapped = wholeReps > MAX_ESTIMATE_REPS;
  const weightInvalid = weightInput.trim() !== '' && parsedWeight <= 0;
  const repsInvalid = repsInput.trim() !== '' && wholeReps < 1;

  const estimatedOneRm = useMemo(
    () => estimateOneRepMax(parsedWeight, wholeReps),
    [parsedWeight, wholeReps]
  );

  const repMaxRows = useMemo(
    () => buildRepMaxTable(estimatedOneRm, { stepKg }),
    [estimatedOneRm, stepKg]
  );

  const rowsByZone = useMemo(() => {
    const grouped = new Map<TrainingZoneId, RepMaxRow[]>();
    for (const zone of ZONE_ORDER) {
      grouped.set(zone, []);
    }
    for (const row of repMaxRows) {
      grouped.get(row.zone)?.push(row);
    }
    return grouped;
  }, [repMaxRows]);

  const adjustWeight = useCallback((delta: number) => {
    setWeightInput((prev) => {
      const current = parsePositiveInput(prev);
      const next = Math.min(MAX_WEIGHT_KG, Math.max(0, Math.round((current + delta) * 10) / 10));
      return formatKg(next);
    });
  }, []);

  const adjustReps = useCallback((delta: number) => {
    setRepsInput((prev) => {
      const current = Math.floor(parsePositiveInput(prev));
      const base = current < 1 ? 1 : current;
      const next = Math.min(MAX_ESTIMATE_REPS, Math.max(1, base + delta));
      return String(next);
    });
  }, []);

  const openPlatesFor = useCallback((targetWeightKg: number) => {
    if (targetWeightKg > 0) {
      setPlateTargetKg(targetWeightKg);
    }
  }, []);

  const heroTitle = exerciseName ? `1RM משוער · ${exerciseName}` : '1RM משוער';

  return (
    <>
      <Sheet
        isOpen={isOpen}
        onClose={onClose}
        title="מחשבון 1RM"
        ariaLabel="מחשבון 1RM וטבלת אחוזי עבודה"
        desktopSize="md"
      >
        <div dir="rtl" className="space-y-4">
          {/* Hero Estimated 1RM Display */}
          <div
            aria-live="polite"
            aria-atomic="true"
            style={{
              backgroundColor: 'var(--fs-panel)',
              backgroundImage: highContrast
                ? 'none'
                : 'radial-gradient(ellipse 90% 80% at 85% 15%, rgba(var(--fs-accent-rgb), 0.16) 0%, transparent 72%)',
              color: 'var(--color-ink-on-dark)',
              border: highContrast
                ? '2px solid var(--color-border)'
                : '1px solid var(--fs-border-on-dark)',
              borderRadius: 'var(--radius-xl)',
              padding: '20px',
            }}
          >
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span
                style={{
                  fontFamily: 'var(--font-hebrew)',
                  fontSize: 12,
                  fontWeight: 600,
                  color: 'var(--fs-text-on-dark)',
                }}
              >
                {heroTitle}
              </span>
              {estimatedOneRm > 0 && (
                <span
                  className="kinetic-number"
                  dir="ltr"
                  style={{
                    fontFamily: 'var(--font-mono)',
                    fontSize: 11,
                    fontWeight: 700,
                    color: 'var(--fs-accent)',
                    background: 'color-mix(in srgb, var(--fs-accent) 16%, transparent)',
                    padding: '2px 8px',
                    borderRadius: 'var(--radius-full)',
                  }}
                >
                  {formatKg(parsedWeight)} × {Math.min(wholeReps, MAX_ESTIMATE_REPS)}
                </span>
              )}
            </div>

            <div className="flex items-end justify-between gap-3 flex-wrap mt-3">
              <div className="inline-flex items-baseline gap-2">
                <span
                  data-testid="estimated-1rm-value"
                  className="kinetic-number"
                  dir="ltr"
                  style={{
                    fontFamily: 'var(--font-display)',
                    fontWeight: 700,
                    fontSize: 52,
                    lineHeight: 0.92,
                    letterSpacing: '-0.03em',
                    color: 'var(--color-ink-on-dark)',
                  }}
                >
                  {estimatedOneRm > 0 ? formatKg(estimatedOneRm) : '—'}
                </span>
                <span
                  style={{
                    fontFamily: 'var(--font-hebrew)',
                    fontSize: 14,
                    fontWeight: 600,
                    color: 'var(--fs-text-on-dark)',
                  }}
                >
                  ק״ג
                </span>
              </div>

              <button
                type="button"
                onClick={() => openPlatesFor(estimatedOneRm)}
                disabled={estimatedOneRm <= 0}
                className="focus-ring inline-flex items-center justify-center gap-2 whitespace-nowrap active:scale-[0.98] motion-reduce:active:scale-100"
                style={{
                  minHeight: 48,
                  paddingInline: 18,
                  borderRadius: 'var(--radius-full)',
                  border: highContrast ? '2px solid var(--color-border)' : 'none',
                  background: 'var(--fs-accent)',
                  color: 'var(--color-ink-on-accent)',
                  fontFamily: 'var(--font-hebrew)',
                  fontSize: 14,
                  fontWeight: 700,
                  cursor: estimatedOneRm > 0 ? 'pointer' : 'not-allowed',
                  opacity: estimatedOneRm > 0 ? 1 : 0.45,
                  transition: reduced ? 'none' : 'transform 120ms var(--ease-out)',
                }}
              >
                <Disc3 size={16} aria-hidden="true" />
                פירוק פלטות
              </button>
            </div>
          </div>

          {/* Interactive Weight & Reps Steppers */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {/* Weight Stepper */}
            <div>
              <label
                htmlFor={weightInputId}
                style={{
                  display: 'block',
                  fontFamily: 'var(--font-hebrew)',
                  fontSize: 12,
                  fontWeight: 600,
                  color: 'var(--fs-muted)',
                  marginBottom: 6,
                  textAlign: 'start',
                }}
              >
                משקל עבודה (ק״ג)
              </label>
              <div style={{ display: 'grid', gridTemplateColumns: '44px 1fr 44px', gap: 6 }}>
                <button
                  type="button"
                  onClick={() => adjustWeight(-WEIGHT_STEP_KG)}
                  disabled={parsedWeight <= 0}
                  aria-label="הפחתת משקל ב־2.5 ק״ג"
                  className="focus-ring active:scale-[0.96] motion-reduce:active:scale-100 disabled:opacity-40 disabled:cursor-not-allowed"
                  style={stepperSecondaryBtn}
                >
                  <Minus size={18} aria-hidden="true" />
                </button>
                <div
                  className="focus-within:ring-2 focus-within:ring-[var(--fs-accent)]"
                  style={stepperInputShell}
                >
                  <input
                    id={weightInputId}
                    type="number"
                    inputMode="decimal"
                    dir="ltr"
                    min={0}
                    max={MAX_WEIGHT_KG}
                    step={0.5}
                    value={weightInput}
                    onChange={(e) => setWeightInput(e.target.value)}
                    className="kinetic-number"
                    style={stepperInputStyle}
                  />
                  <span style={stepperUnitStyle}>ק״ג</span>
                </div>
                <button
                  type="button"
                  onClick={() => adjustWeight(WEIGHT_STEP_KG)}
                  disabled={parsedWeight >= MAX_WEIGHT_KG}
                  aria-label="הגדלת משקל ב־2.5 ק״ג"
                  className="focus-ring active:scale-[0.96] motion-reduce:active:scale-100 disabled:opacity-40 disabled:cursor-not-allowed"
                  style={stepperPrimaryBtn}
                >
                  <Plus size={18} aria-hidden="true" />
                </button>
              </div>
              {weightInvalid && (
                <p
                  role="alert"
                  style={{
                    fontFamily: 'var(--font-hebrew)',
                    fontSize: 12,
                    color: 'var(--color-error-fg)',
                    marginTop: 4,
                    marginBottom: 0,
                  }}
                >
                  יש להזין משקל גדול מ־0
                </p>
              )}
            </div>

            {/* Reps Stepper */}
            <div>
              <label
                htmlFor={repsInputId}
                style={{
                  display: 'block',
                  fontFamily: 'var(--font-hebrew)',
                  fontSize: 12,
                  fontWeight: 600,
                  color: 'var(--fs-muted)',
                  marginBottom: 6,
                  textAlign: 'start',
                }}
              >
                חזרות בסט
              </label>
              <div style={{ display: 'grid', gridTemplateColumns: '44px 1fr 44px', gap: 6 }}>
                <button
                  type="button"
                  onClick={() => adjustReps(-1)}
                  disabled={wholeReps <= 1}
                  aria-label="הפחתת חזרה אחת"
                  className="focus-ring active:scale-[0.96] motion-reduce:active:scale-100 disabled:opacity-40 disabled:cursor-not-allowed"
                  style={stepperSecondaryBtn}
                >
                  <Minus size={18} aria-hidden="true" />
                </button>
                <div
                  className="focus-within:ring-2 focus-within:ring-[var(--fs-accent)]"
                  style={stepperInputShell}
                >
                  <input
                    id={repsInputId}
                    type="number"
                    inputMode="numeric"
                    dir="ltr"
                    min={1}
                    max={MAX_ESTIMATE_REPS}
                    step={1}
                    value={repsInput}
                    onChange={(e) => setRepsInput(e.target.value)}
                    className="kinetic-number"
                    style={stepperInputStyle}
                  />
                  <span style={stepperUnitStyle}>חז׳</span>
                </div>
                <button
                  type="button"
                  onClick={() => adjustReps(1)}
                  disabled={wholeReps >= MAX_ESTIMATE_REPS}
                  aria-label="הוספת חזרה אחת"
                  className="focus-ring active:scale-[0.96] motion-reduce:active:scale-100 disabled:opacity-40 disabled:cursor-not-allowed"
                  style={stepperPrimaryBtn}
                >
                  <Plus size={18} aria-hidden="true" />
                </button>
              </div>
              {repsInvalid ? (
                <p
                  role="alert"
                  style={{
                    fontFamily: 'var(--font-hebrew)',
                    fontSize: 12,
                    color: 'var(--color-error-fg)',
                    marginTop: 4,
                    marginBottom: 0,
                  }}
                >
                  יש להזין לפחות חזרה אחת
                </p>
              ) : isRepsCapped ? (
                <p
                  style={{
                    fontFamily: 'var(--font-hebrew)',
                    fontSize: 12,
                    color: 'var(--fs-muted)',
                    marginTop: 4,
                    marginBottom: 0,
                  }}
                >
                  החישוב מדויק עד 15 חזרות — מחושב לפי 15.
                </p>
              ) : null}
            </div>
          </div>

          {/* Training Zones & %1RM Grid */}
          <div className="space-y-3 pt-1">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div>
                <h3
                  style={{
                    fontFamily: 'var(--font-display)',
                    fontSize: 15,
                    fontWeight: 700,
                    color: 'var(--fs-heading)',
                    margin: 0,
                  }}
                >
                  אזורי אימון וטבלת אחוזים
                </h3>
                <p
                  style={{
                    fontFamily: 'var(--font-hebrew)',
                    fontSize: 12,
                    color: 'var(--fs-muted)',
                    margin: '2px 0 0',
                  }}
                >
                  לחיצה על כל משקל פותחת פירוק פלטות למוט
                </p>
              </div>

              {/* Rounding Increment Toggle */}
              <div
                role="group"
                aria-label="עיגול משקלים"
                className="inline-flex items-center gap-1"
                style={{
                  background: 'var(--fs-surface-2)',
                  borderRadius: 'var(--radius-full)',
                  padding: 3,
                }}
              >
                {([0.5, 2.5] as const).map((step) => {
                  const active = stepKg === step;
                  return (
                    <button
                      key={step}
                      type="button"
                      onClick={() => setStepKg(step)}
                      aria-pressed={active}
                      className="focus-ring whitespace-nowrap active:scale-[0.97] motion-reduce:active:scale-100"
                      style={{
                        minHeight: 44,
                        paddingInline: 14,
                        border: active && highContrast ? '1.5px solid var(--color-border)' : 'none',
                        borderRadius: 'var(--radius-full)',
                        cursor: 'pointer',
                        background: active ? 'var(--nav-pill-bg)' : 'transparent',
                        color: active ? 'var(--nav-pill-text)' : 'var(--fs-ink)',
                        fontFamily: 'var(--font-hebrew)',
                        fontSize: 12.5,
                        fontWeight: 700,
                        transition: reduced
                          ? 'none'
                          : 'background-color 150ms var(--ease-out), color 150ms var(--ease-out), transform 100ms ease',
                      }}
                    >
                      <span dir="ltr" className="kinetic-number">
                        {step}
                      </span>{' '}
                      ק״ג
                    </button>
                  );
                })}
              </div>
            </div>

            {repMaxRows.length === 0 ? (
              <div
                style={{
                  background: 'var(--fs-surface-2)',
                  borderRadius: 'var(--radius-lg)',
                  padding: '20px 16px',
                  textAlign: 'center',
                }}
              >
                <p
                  style={{
                    fontFamily: 'var(--font-hebrew)',
                    fontSize: 13,
                    color: 'var(--fs-muted)',
                    margin: 0,
                  }}
                >
                  הזינו משקל עבודה ומספר חזרות כדי לחשב את ה־1RM וטבלת האחוזים.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {ZONE_ORDER.map((zoneId) => {
                  const rows = rowsByZone.get(zoneId) ?? [];
                  if (rows.length === 0) return null;
                  const meta = TRAINING_ZONES[zoneId];
                  const gridColsClass = rows.length === 3 ? 'grid-cols-3' : 'grid-cols-2';

                  return (
                    <section key={zoneId} aria-label={meta.label} className="space-y-2">
                      <div className="flex items-baseline justify-between gap-2 flex-wrap">
                        <div className="inline-flex items-center gap-2">
                          <span
                            aria-hidden="true"
                            style={{
                              width: 8,
                              height: 8,
                              borderRadius: 'var(--radius-full)',
                              background: ZONE_INDICATOR_COLOR[zoneId],
                              flexShrink: 0,
                            }}
                          />
                          <span
                            style={{
                              fontFamily: 'var(--font-hebrew)',
                              fontSize: 13,
                              fontWeight: 700,
                              color: 'var(--fs-ink)',
                            }}
                          >
                            {meta.label}
                          </span>
                        </div>
                        <span
                          style={{
                            fontFamily: 'var(--font-hebrew)',
                            fontSize: 11,
                            color: 'var(--fs-muted)',
                          }}
                        >
                          {meta.repRangeLabel} · {meta.goalLabel}
                        </span>
                      </div>

                      <div className={`grid ${gridColsClass} gap-2`}>
                        {rows.map((row) => {
                          const isPeak = row.percentage === 100;
                          return (
                            <button
                              key={row.reps}
                              type="button"
                              onClick={() => openPlatesFor(row.weightKg)}
                              aria-label={`פירוק פלטות עבור ${row.percentage} אחוז, ${row.label} — ${formatKg(row.weightKg)} קילוגרם`}
                              className="focus-ring active:scale-[0.97] motion-reduce:active:scale-100"
                              style={{
                                display: 'flex',
                                flexDirection: 'column',
                                alignItems: 'stretch',
                                justifyContent: 'space-between',
                                gap: 6,
                                minHeight: 74,
                                padding: '10px 12px',
                                background: isPeak
                                  ? highContrast
                                    ? 'var(--fs-surface-2)'
                                    : 'color-mix(in srgb, var(--fs-accent) 12%, var(--fs-surface-2))'
                                  : 'var(--fs-surface-2)',
                                border: highContrast
                                  ? '2px solid var(--color-border)'
                                  : isPeak
                                    ? '1px solid color-mix(in srgb, var(--fs-accent) 45%, var(--color-border))'
                                    : '1px solid var(--color-border)',
                                borderRadius: 'var(--radius-lg)',
                                cursor: 'pointer',
                                textAlign: 'start',
                                transition: reduced
                                  ? 'none'
                                  : 'transform 120ms var(--ease-out), border-color 150ms var(--ease-out)',
                              }}
                            >
                              <div className="flex items-center justify-between gap-1">
                                <span
                                  className="kinetic-number"
                                  dir="ltr"
                                  style={{
                                    fontFamily: 'var(--font-mono)',
                                    fontSize: 11,
                                    fontWeight: 700,
                                    color:
                                      zoneId === 'endurance'
                                        ? 'var(--fs-muted)'
                                        : 'var(--fs-accent-text)',
                                  }}
                                >
                                  {row.percentage}%
                                </span>
                                <span
                                  className="kinetic-number"
                                  dir="ltr"
                                  style={{
                                    fontFamily: 'var(--font-mono)',
                                    fontSize: 10,
                                    fontWeight: 600,
                                    color: 'var(--fs-muted)',
                                  }}
                                >
                                  {row.label}
                                </span>
                              </div>

                              <div className="flex items-baseline justify-between gap-1">
                                <span className="inline-flex items-baseline gap-1">
                                  <span
                                    className="kinetic-number"
                                    dir="ltr"
                                    style={{
                                      fontFamily: 'var(--font-display)',
                                      fontSize: 21,
                                      fontWeight: 700,
                                      lineHeight: 1.05,
                                      color: 'var(--fs-ink)',
                                    }}
                                  >
                                    {formatKg(row.weightKg)}
                                  </span>
                                  <span
                                    style={{
                                      fontFamily: 'var(--font-hebrew)',
                                      fontSize: 11,
                                      fontWeight: 600,
                                      color: 'var(--fs-muted)',
                                    }}
                                  >
                                    ק״ג
                                  </span>
                                </span>
                                <Disc3
                                  size={13}
                                  aria-hidden="true"
                                  style={{ color: 'var(--fs-muted)', flexShrink: 0 }}
                                />
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </section>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </Sheet>

      <PlateCalculatorOverlay
        isOpen={plateTargetKg !== null}
        onClose={() => setPlateTargetKg(null)}
        initialTarget={plateTargetKg ?? DEFAULT_WEIGHT_KG}
      />
    </>
  );
});

const stepperSecondaryBtn: React.CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  minWidth: 44,
  minHeight: 44,
  background: 'var(--fs-surface-2)',
  border: '1px solid var(--color-border)',
  borderRadius: 'var(--radius-control)',
  color: 'var(--fs-ink)',
  cursor: 'pointer',
  transition: 'transform 0.1s var(--ease-out, ease-out)',
};

const stepperPrimaryBtn: React.CSSProperties = {
  ...stepperSecondaryBtn,
  background: 'var(--fs-accent)',
  color: 'var(--color-ink-on-accent)',
  border: '1px solid transparent',
};

const stepperInputShell: React.CSSProperties = {
  display: 'flex',
  alignItems: 'baseline',
  justifyContent: 'center',
  gap: 4,
  minHeight: 44,
  background: 'var(--color-surface-input)',
  border: '1px solid var(--color-border)',
  borderRadius: 'var(--radius-control)',
  paddingInline: 8,
};

const stepperInputStyle: React.CSSProperties = {
  width: '68%',
  textAlign: 'center',
  background: 'transparent',
  border: 'none',
  outline: 'none',
  fontFamily: 'var(--font-display)',
  fontWeight: 700,
  fontSize: 22,
  color: 'var(--fs-ink)',
  direction: 'ltr',
};

const stepperUnitStyle: React.CSSProperties = {
  fontFamily: 'var(--font-hebrew)',
  fontSize: 12,
  fontWeight: 600,
  color: 'var(--fs-muted)',
};

export default OneRepMaxCalculatorSheet;
