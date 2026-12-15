// ============================================================================
// AddMeasurementModal — body-measurement entry sheet.
// ============================================================================
// Built on the foundation <Sheet> (drag handle, header + 44px close, scroll,
// sticky footer, focus trap, scroll lock, Esc/backdrop dismiss). Form state is
// managed by a single reducer and seeded from `latest` on open.

import { memo, useEffect, useId, useMemo, useReducer } from 'react';
import { Sheet } from '../../../components/ui/Sheet';
import type { BodyMeasurement } from '../../../services/bodyStatsService';
import { todayStr } from '../../../utils/dateUtils';
import { SaveButton } from './AddWeightModal';
import './progress-modals.css';

type MeasurementFieldKey = 'chest' | 'waist' | 'hips' | 'arms' | 'thighs' | 'neck' | 'bodyFat';

interface MeasurementFieldDef {
  key: MeasurementFieldKey;
  label: string;
  unit: string;
  max: number;
}

const MEASUREMENT_FIELDS: readonly MeasurementFieldDef[] = [
  { key: 'chest', label: 'חזה', unit: 'ס״מ', max: 400 },
  { key: 'waist', label: 'מותניים', unit: 'ס״מ', max: 400 },
  { key: 'hips', label: 'אגן', unit: 'ס״מ', max: 400 },
  { key: 'arms', label: 'זרועות', unit: 'ס״מ', max: 400 },
  { key: 'thighs', label: 'ירכיים', unit: 'ס״מ', max: 400 },
  { key: 'neck', label: 'צוואר', unit: 'ס״מ', max: 400 },
  { key: 'bodyFat', label: 'אחוז שומן', unit: '%', max: 75 },
];

interface MeasurementFormState {
  values: Record<MeasurementFieldKey, string>;
  saving: boolean;
  error: string | null;
}

type MeasurementAction =
  | { type: 'reset'; latest: BodyMeasurement | null }
  | { type: 'setField'; key: MeasurementFieldKey; value: string }
  | { type: 'setSaving'; saving: boolean }
  | { type: 'setError'; error: string | null };

function createInitialState(latest: BodyMeasurement | null): MeasurementFormState {
  return {
    values: {
      chest: latest?.chest?.toString() ?? '',
      waist: latest?.waist?.toString() ?? '',
      hips: latest?.hips?.toString() ?? '',
      arms: latest?.arms?.toString() ?? '',
      thighs: latest?.thighs?.toString() ?? '',
      neck: latest?.neck?.toString() ?? '',
      bodyFat: latest?.bodyFat?.toString() ?? '',
    },
    saving: false,
    error: null,
  };
}

function measurementReducer(
  state: MeasurementFormState,
  action: MeasurementAction
): MeasurementFormState {
  switch (action.type) {
    case 'reset':
      return createInitialState(action.latest);
    case 'setField':
      return {
        ...state,
        error: null,
        values: { ...state.values, [action.key]: action.value },
      };
    case 'setSaving':
      return { ...state, saving: action.saving };
    case 'setError':
      return { ...state, error: action.error };
  }
}

function parsePositiveMeasurement(
  raw: string,
  maxVal: number
): {
  value: number | undefined;
  invalid: boolean;
} {
  const trimmed = raw.trim();
  if (!trimmed) return { value: undefined, invalid: false };
  const n = Number.parseFloat(trimmed);
  if (!Number.isFinite(n) || n <= 0 || n > maxVal) {
    return { value: undefined, invalid: true };
  }
  return { value: Math.round(n * 10) / 10, invalid: false };
}

export const AddMeasurementModal = memo(function AddMeasurementModal({
  isOpen,
  onSave,
  onClose,
  latest,
}: {
  isOpen: boolean;
  onSave: (m: Omit<BodyMeasurement, 'id' | 'createdAt'>) => Promise<void>;
  onClose: () => void;
  latest: BodyMeasurement | null;
}) {
  const [state, dispatch] = useReducer(measurementReducer, latest, createInitialState);
  const baseId = useId();
  const errorId = `${baseId}-error`;

  // Seed from the latest measurement each time the sheet opens.
  useEffect(() => {
    if (!isOpen) return;
    dispatch({ type: 'reset', latest });
  }, [isOpen, latest]);

  const parsed = useMemo(() => {
    const chestP = parsePositiveMeasurement(state.values.chest, 400);
    const waistP = parsePositiveMeasurement(state.values.waist, 400);
    const hipsP = parsePositiveMeasurement(state.values.hips, 400);
    const armsP = parsePositiveMeasurement(state.values.arms, 400);
    const thighsP = parsePositiveMeasurement(state.values.thighs, 400);
    const neckP = parsePositiveMeasurement(state.values.neck, 400);
    const bodyFatP = parsePositiveMeasurement(state.values.bodyFat, 75);
    const byKey: Record<MeasurementFieldKey, { value: number | undefined; invalid: boolean }> = {
      chest: chestP,
      waist: waistP,
      hips: hipsP,
      arms: armsP,
      thighs: thighsP,
      neck: neckP,
      bodyFat: bodyFatP,
    };
    const all = [chestP, waistP, hipsP, armsP, thighsP, neckP, bodyFatP];
    const hasInvalid = all.some((p) => p.invalid);
    const hasAtLeastOne = all.some((p) => p.value !== undefined);
    return {
      byKey,
      chest: chestP.value,
      waist: waistP.value,
      hips: hipsP.value,
      arms: armsP.value,
      thighs: thighsP.value,
      neck: neckP.value,
      bodyFat: bodyFatP.value,
      hasInvalid,
      hasAtLeastOne,
    };
  }, [state.values]);

  const canSave = parsed.hasAtLeastOne && !parsed.hasInvalid && !state.saving;

  const handleSave = async () => {
    if (!canSave) return;
    dispatch({ type: 'setSaving', saving: true });
    dispatch({ type: 'setError', error: null });
    try {
      const payload: Omit<BodyMeasurement, 'id' | 'createdAt'> = {
        date: todayStr(),
        notes: '',
        ...(parsed.chest !== undefined ? { chest: parsed.chest } : {}),
        ...(parsed.waist !== undefined ? { waist: parsed.waist } : {}),
        ...(parsed.hips !== undefined ? { hips: parsed.hips } : {}),
        ...(parsed.arms !== undefined ? { arms: parsed.arms } : {}),
        ...(parsed.thighs !== undefined ? { thighs: parsed.thighs } : {}),
        ...(parsed.neck !== undefined ? { neck: parsed.neck } : {}),
        ...(parsed.bodyFat !== undefined ? { bodyFat: parsed.bodyFat } : {}),
      };
      await onSave(payload);
    } catch {
      dispatch({ type: 'setError', error: 'שמירת המידות נכשלה. נסו שוב.' });
    } finally {
      dispatch({ type: 'setSaving', saving: false });
    }
  };

  return (
    <Sheet
      isOpen={isOpen}
      onClose={onClose}
      title="עדכון מידות"
      footer={
        <SaveButton
          onClick={handleSave}
          disabled={!canSave}
          saving={state.saving}
          label="שמירת מידות"
        />
      }
    >
      <div className="space-y-3">
        <div className="grid grid-cols-2 gap-3">
          {MEASUREMENT_FIELDS.map((f) => {
            const fieldId = `${baseId}-${f.key}`;
            const isInvalid = parsed.byKey[f.key].invalid;
            return (
              <div key={f.key}>
                <label htmlFor={fieldId} className="pm-field-label">
                  {f.label} ({f.unit})
                </label>
                <input
                  id={fieldId}
                  type="number"
                  min="0.1"
                  max={f.max}
                  value={state.values[f.key]}
                  onChange={(e) =>
                    dispatch({ type: 'setField', key: f.key, value: e.target.value })
                  }
                  placeholder="0.0"
                  aria-label={`${f.label} (${f.unit})`}
                  aria-invalid={isInvalid || undefined}
                  aria-describedby={isInvalid ? errorId : undefined}
                  className={`pm-input pm-input--numeric focus-ring${isInvalid ? ' pm-input--error' : ''}`}
                  step="0.1"
                  inputMode="decimal"
                  enterKeyHint="next"
                />
              </div>
            );
          })}
        </div>
        {parsed.hasInvalid && (
          <p id={errorId} role="alert" className="pm-error pm-error--flush">
            יש להזין ערכים חיוביים תקינים (אחוז שומן עד 75%).
          </p>
        )}
        {state.error && (
          <p role="alert" className="pm-error pm-error--flush">
            {state.error}
          </p>
        )}
        {!parsed.hasAtLeastOne && !parsed.hasInvalid && (
          <p className="pm-hint">הזינו לפחות מידה אחת כדי לשמור.</p>
        )}
      </div>
    </Sheet>
  );
});

export default AddMeasurementModal;
