// ============================================================================
// AddMeasurementModal — body-measurement entry sheet.
// ============================================================================
// Refactored onto the foundation <Sheet> (drag handle, header + 44px close,
// scroll, sticky footer, focus trap, scroll lock, Esc/backdrop dismiss). Only
// the 6-field measurement grid and the save action remain. The sheet stays
// mounted and is driven by `isOpen`; form state seeds from `latest` each open.

import { memo, useEffect, useId, useMemo, useState } from 'react';
import { Sheet } from '../../../components/ui/Sheet';
import type { BodyMeasurement } from '../../../services/bodyStatsService';
import { todayStr } from '../../../utils/dateUtils';
import { SaveButton } from './AddWeightModal';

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
  const [chest, setChest] = useState('');
  const [waist, setWaist] = useState('');
  const [hips, setHips] = useState('');
  const [arms, setArms] = useState('');
  const [thighs, setThighs] = useState('');
  const [neck, setNeck] = useState('');
  const [bodyFat, setBodyFat] = useState('');
  const [saving, setSaving] = useState(false);
  const baseId = useId();

  // Seed from the latest measurement each time the sheet opens.
  useEffect(() => {
    if (!isOpen) return;
    setChest(latest?.chest?.toString() || '');
    setWaist(latest?.waist?.toString() || '');
    setHips(latest?.hips?.toString() || '');
    setArms(latest?.arms?.toString() || '');
    setThighs(latest?.thighs?.toString() || '');
    setNeck(latest?.neck?.toString() || '');
    setBodyFat(latest?.bodyFat?.toString() || '');
    setSaving(false);
  }, [isOpen, latest]);

  const fields = useMemo(
    () => [
      { key: 'chest', label: 'חזה', unit: 'ס״מ', max: 400, value: chest, setter: setChest },
      { key: 'waist', label: 'מותניים', unit: 'ס״מ', max: 400, value: waist, setter: setWaist },
      { key: 'hips', label: 'אגן', unit: 'ס״מ', max: 400, value: hips, setter: setHips },
      { key: 'arms', label: 'זרועות', unit: 'ס״מ', max: 400, value: arms, setter: setArms },
      { key: 'thighs', label: 'ירכיים', unit: 'ס״מ', max: 400, value: thighs, setter: setThighs },
      { key: 'neck', label: 'צוואר', unit: 'ס״מ', max: 400, value: neck, setter: setNeck },
      {
        key: 'bodyFat',
        label: 'אחוז שומן',
        unit: '%',
        max: 75,
        value: bodyFat,
        setter: setBodyFat,
      },
    ],
    [chest, waist, hips, arms, thighs, neck, bodyFat]
  );

  const parsed = useMemo(() => {
    const chestP = parsePositiveMeasurement(chest, 400);
    const waistP = parsePositiveMeasurement(waist, 400);
    const hipsP = parsePositiveMeasurement(hips, 400);
    const armsP = parsePositiveMeasurement(arms, 400);
    const thighsP = parsePositiveMeasurement(thighs, 400);
    const neckP = parsePositiveMeasurement(neck, 400);
    const bodyFatP = parsePositiveMeasurement(bodyFat, 75);
    const all = [chestP, waistP, hipsP, armsP, thighsP, neckP, bodyFatP];
    const hasInvalid = all.some((p) => p.invalid);
    const hasAtLeastOne = all.some((p) => p.value !== undefined);
    return {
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
  }, [chest, waist, hips, arms, thighs, neck, bodyFat]);

  const canSave = parsed.hasAtLeastOne && !parsed.hasInvalid && !saving;

  const handleSave = async () => {
    if (!canSave) return;
    setSaving(true);
    try {
      await onSave({
        date: todayStr(),
        chest: parsed.chest,
        waist: parsed.waist,
        hips: parsed.hips,
        arms: parsed.arms,
        thighs: parsed.thighs,
        neck: parsed.neck,
        bodyFat: parsed.bodyFat,
        notes: '',
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Sheet
      isOpen={isOpen}
      onClose={onClose}
      title="עדכון מידות"
      footer={
        <SaveButton onClick={handleSave} disabled={!canSave} saving={saving} label="שמירת מידות" />
      }
    >
      <div className="space-y-3">
        <div className="grid grid-cols-2 gap-3">
          {fields.map((f) => (
            <div key={f.key}>
              <label
                htmlFor={`${baseId}-${f.key}`}
                style={{
                  fontFamily: 'var(--font-body)',
                  fontSize: 11,
                  color: 'var(--fs-muted)',
                  marginBottom: 6,
                  display: 'block',
                  fontWeight: 500,
                }}
              >
                {f.label} ({f.unit})
              </label>
              <input
                id={`${baseId}-${f.key}`}
                type="number"
                min="0.1"
                max={f.max}
                value={f.value}
                onChange={(e) => f.setter(e.target.value)}
                placeholder="—"
                style={{
                  width: '100%',
                  background: 'var(--fs-surface-2)',
                  border: '1px solid var(--color-border)',
                  borderRadius: 12,
                  padding: '12px 16px',
                  color: 'var(--fs-ink)',
                  fontFamily: 'var(--font-body)',
                  fontSize: 14,
                  outline: 'none',
                  textAlign: 'center',
                  direction: 'ltr',
                }}
                step="0.1"
                inputMode="decimal"
                enterKeyHint="next"
              />
            </div>
          ))}
        </div>
        {parsed.hasInvalid && (
          <p
            role="alert"
            style={{
              margin: 0,
              fontFamily: 'var(--font-body)',
              fontSize: 12.5,
              color: 'var(--color-error-fg)',
            }}
          >
            יש להזין ערכים חיוביים תקינים (אחוז שומן עד 75%).
          </p>
        )}
        {!parsed.hasAtLeastOne && !parsed.hasInvalid && (
          <p
            style={{
              margin: 0,
              fontFamily: 'var(--font-body)',
              fontSize: 12,
              color: 'var(--fs-muted)',
            }}
          >
            הזינו לפחות מידה אחת כדי לשמור.
          </p>
        )}
      </div>
    </Sheet>
  );
});

export default AddMeasurementModal;
