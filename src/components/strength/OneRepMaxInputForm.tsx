// ============================================================================
// OneRepMaxInputForm — interactive weight & reps steppers for 1RM calculation.
// ============================================================================

import { Minus, Plus } from 'lucide-react';
import { memo, useId } from 'react';
import { MAX_ESTIMATE_REPS } from '../../utils/strengthStandards';
import './one-rep-max.css';
import { MAX_WEIGHT_KG, WEIGHT_STEP_KG } from './oneRepMaxHelpers';

interface OneRepMaxInputFormProps {
  weightInput: string;
  repsInput: string;
  parsedWeight: number;
  wholeReps: number;
  weightInvalid: boolean;
  repsInvalid: boolean;
  isRepsCapped: boolean;
  onWeightChange: (value: string) => void;
  onRepsChange: (value: string) => void;
  onAdjustWeight: (delta: number) => void;
  onAdjustReps: (delta: number) => void;
}

export const OneRepMaxInputForm = memo(function OneRepMaxInputForm({
  weightInput,
  repsInput,
  parsedWeight,
  wholeReps,
  weightInvalid,
  repsInvalid,
  isRepsCapped,
  onWeightChange,
  onRepsChange,
  onAdjustWeight,
  onAdjustReps,
}: OneRepMaxInputFormProps) {
  const idPrefix = useId();
  const weightInputId = `${idPrefix}-weight`;
  const repsInputId = `${idPrefix}-reps`;

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
      {/* Weight Stepper */}
      <div>
        <label htmlFor={weightInputId} className="orm-label">
          משקל עבודה (ק״ג)
        </label>
        <div className="orm-stepper-grid">
          <button
            type="button"
            onClick={() => onAdjustWeight(-WEIGHT_STEP_KG)}
            disabled={parsedWeight <= 0}
            aria-label="הפחתת משקל ב־2.5 ק״ג"
            className="focus-ring active:scale-[0.96] motion-reduce:active:scale-100 disabled:opacity-40 disabled:cursor-not-allowed orm-step-btn"
          >
            <Minus size={18} aria-hidden="true" />
          </button>
          <div className="focus-within:ring-2 focus-within:ring-[var(--fs-accent)] orm-input-shell">
            <input
              id={weightInputId}
              type="number"
              inputMode="decimal"
              dir="ltr"
              min={0}
              max={MAX_WEIGHT_KG}
              step={0.5}
              value={weightInput}
              onChange={(e) => onWeightChange(e.target.value)}
              className="kinetic-number orm-input"
            />
            <span className="orm-input-unit">ק״ג</span>
          </div>
          <button
            type="button"
            onClick={() => onAdjustWeight(WEIGHT_STEP_KG)}
            disabled={parsedWeight >= MAX_WEIGHT_KG}
            aria-label="הגדלת משקל ב־2.5 ק״ג"
            className="focus-ring active:scale-[0.96] motion-reduce:active:scale-100 disabled:opacity-40 disabled:cursor-not-allowed orm-step-btn orm-step-btn--primary"
          >
            <Plus size={18} aria-hidden="true" />
          </button>
        </div>
        {weightInvalid && (
          <p role="alert" className="orm-error">
            יש להזין משקל גדול מ־0
          </p>
        )}
      </div>

      {/* Reps Stepper */}
      <div>
        <label htmlFor={repsInputId} className="orm-label">
          חזרות בסט
        </label>
        <div className="orm-stepper-grid">
          <button
            type="button"
            onClick={() => onAdjustReps(-1)}
            disabled={wholeReps <= 1}
            aria-label="הפחתת חזרה אחת"
            className="focus-ring active:scale-[0.96] motion-reduce:active:scale-100 disabled:opacity-40 disabled:cursor-not-allowed orm-step-btn"
          >
            <Minus size={18} aria-hidden="true" />
          </button>
          <div className="focus-within:ring-2 focus-within:ring-[var(--fs-accent)] orm-input-shell">
            <input
              id={repsInputId}
              type="number"
              inputMode="numeric"
              dir="ltr"
              min={1}
              max={MAX_ESTIMATE_REPS}
              step={1}
              value={repsInput}
              onChange={(e) => onRepsChange(e.target.value)}
              className="kinetic-number orm-input"
            />
            <span className="orm-input-unit">חז׳</span>
          </div>
          <button
            type="button"
            onClick={() => onAdjustReps(1)}
            disabled={wholeReps >= MAX_ESTIMATE_REPS}
            aria-label="הוספת חזרה אחת"
            className="focus-ring active:scale-[0.96] motion-reduce:active:scale-100 disabled:opacity-40 disabled:cursor-not-allowed orm-step-btn orm-step-btn--primary"
          >
            <Plus size={18} aria-hidden="true" />
          </button>
        </div>
        {repsInvalid ? (
          <p role="alert" className="orm-error">
            יש להזין לפחות חזרה אחת
          </p>
        ) : isRepsCapped ? (
          <p className="orm-note">החישוב מדויק עד 15 חזרות, מחושב לפי 15.</p>
        ) : null}
      </div>
    </div>
  );
});
