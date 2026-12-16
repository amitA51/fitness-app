// RpeInputSection — e1RM direct stepper / reference-set input panel for RpeLoadSheet.

import { memo, useId } from 'react';
import { formatWeightNumber } from './plateCalculatorLogic';

export type RpeInputMode = 'e1rm' | 'reference';

export interface RpeInputSectionProps {
  mode: RpeInputMode;
  e1rmInput: string;
  refWeightInput: string;
  refReps: number;
  refRir: number;
  activeE1rm: number;
  sourceHint: string;
  onModeChange: (mode: RpeInputMode) => void;
  onE1rmInputChange: (value: string) => void;
  onAdjustE1rm: (delta: number) => void;
  onRefWeightChange: (value: string) => void;
  onRefRepsChange: (reps: number) => void;
  onRefRirChange: (rir: number) => void;
}

export const RpeInputSection = memo<RpeInputSectionProps>(
  ({
    mode,
    e1rmInput,
    refWeightInput,
    refReps,
    refRir,
    activeE1rm,
    sourceHint,
    onModeChange,
    onE1rmInputChange,
    onAdjustE1rm,
    onRefWeightChange,
    onRefRepsChange,
    onRefRirChange,
  }) => {
    const idPrefix = useId();
    const e1rmInputId = `${idPrefix}-e1rm`;
    const refWeightId = `${idPrefix}-ref-weight`;
    const refRepsId = `${idPrefix}-ref-reps`;
    const refRirId = `${idPrefix}-ref-rir`;

    return (
      <div>
        <fieldset aria-label="מקור חישוב 1RM" className="wpt-seg-group wpt-seg-group--2 mb-2.5">
          <button
            type="button"
            aria-pressed={mode === 'e1rm'}
            onClick={() => onModeChange('e1rm')}
            className={`wpt-seg-btn focus-ring${mode === 'e1rm' ? ' wpt-seg-btn--active' : ''}`}
          >
            1RM משוער
          </button>
          <button
            type="button"
            aria-pressed={mode === 'reference'}
            onClick={() => onModeChange('reference')}
            className={`wpt-seg-btn focus-ring${mode === 'reference' ? ' wpt-seg-btn--active' : ''}`}
          >
            סט ייחוס
          </button>
        </fieldset>

        {mode === 'e1rm' ? (
          <div>
            <label htmlFor={e1rmInputId} className="wpt-section-label">
              1RM משוער (ק״ג)
            </label>
            <div className="wpt-stepper-row">
              <button
                type="button"
                onClick={() => onAdjustE1rm(-5)}
                aria-label="הפחתת 1RM ב-5 ק״ג"
                className="wpt-step-btn focus-ring"
              >
                <span dir="ltr">-5</span>
              </button>
              <button
                type="button"
                onClick={() => onAdjustE1rm(-2.5)}
                aria-label="הפחתת 1RM ב-2.5 ק״ג"
                className="wpt-step-btn focus-ring"
              >
                <span dir="ltr">-2.5</span>
              </button>
              <div className="wpt-input-box">
                <input
                  id={e1rmInputId}
                  type="number"
                  inputMode="decimal"
                  min={0}
                  step={2.5}
                  value={e1rmInput}
                  onChange={(e) => onE1rmInputChange(e.target.value)}
                  className="wpt-input kinetic-number"
                />
                <span className="wpt-input-unit">ק״ג</span>
              </div>
              <button
                type="button"
                onClick={() => onAdjustE1rm(2.5)}
                aria-label="הגדלת 1RM ב-2.5 ק״ג"
                className="wpt-step-btn wpt-step-btn--accent focus-ring"
              >
                <span dir="ltr">+2.5</span>
              </button>
              <button
                type="button"
                onClick={() => onAdjustE1rm(5)}
                aria-label="הגדלת 1RM ב-5 ק״ג"
                className="wpt-step-btn wpt-step-btn--accent focus-ring"
              >
                <span dir="ltr">+5</span>
              </button>
            </div>
            <p className="wpt-caption mt-1.5 mb-0">{sourceHint}</p>
          </div>
        ) : (
          <div className="grid grid-cols-3 gap-2">
            <div>
              <label htmlFor={refWeightId} className="wpt-section-label">
                משקל (ק״ג)
              </label>
              <div className="wpt-input-box">
                <input
                  id={refWeightId}
                  type="number"
                  inputMode="decimal"
                  min={0}
                  step={2.5}
                  value={refWeightInput}
                  onChange={(e) => onRefWeightChange(e.target.value)}
                  className="wpt-input kinetic-number"
                />
              </div>
            </div>
            <div>
              <label htmlFor={refRepsId} className="wpt-section-label">
                חזרות
              </label>
              <div className="wpt-input-box">
                <input
                  id={refRepsId}
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={12}
                  value={refReps}
                  onChange={(e) => onRefRepsChange(Number.parseInt(e.target.value, 10) || 1)}
                  className="wpt-input kinetic-number"
                />
              </div>
            </div>
            <div>
              <label htmlFor={refRirId} className="wpt-section-label">
                RIR
              </label>
              <div className="wpt-input-box">
                <input
                  id={refRirId}
                  type="number"
                  inputMode="numeric"
                  min={0}
                  max={4}
                  value={refRir}
                  onChange={(e) => onRefRirChange(Number.parseInt(e.target.value, 10) || 0)}
                  className="wpt-input kinetic-number"
                />
              </div>
            </div>
            <p className="col-span-3 wpt-caption m-0">
              1RM מחושב:{' '}
              <span
                dir="ltr"
                className="kinetic-number font-bold"
                style={{ color: 'var(--fs-heading)' }}
              >
                {activeE1rm > 0 ? formatWeightNumber(activeE1rm) : '—'}
              </span>{' '}
              ק״ג
            </p>
          </div>
        )}
      </div>
    );
  }
);

RpeInputSection.displayName = 'RpeInputSection';
