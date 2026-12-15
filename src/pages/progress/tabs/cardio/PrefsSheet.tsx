// The sheet that edits the weekly running goal, or the max / resting heart rate.

import { useId, useState } from 'react';
import { Sheet } from '../../../../components/ui/Sheet';
import { type CardioPrefs, writeCardioPrefs } from '../../../../services/running/cardioPrefs';
import { UNIT_KM, parseDecimal } from '../../../../utils/cardio/format';
import './progress-cardio.css';

export type PrefsEditing = 'goal' | 'hr' | null;

function PrefsNumberField({
  id,
  label,
  value,
  unit,
  hasError,
  errorId,
  onChange,
}: {
  id: string;
  label: string;
  value: string;
  unit: string;
  hasError: boolean;
  errorId: string;
  onChange: (value: string) => void;
}) {
  return (
    <div className="pc-prefs-field">
      <label htmlFor={id} className="pc-prefs-label">
        {label}
      </label>
      <div className="pc-prefs-input-wrap">
        <input
          id={id}
          className={`input focus-ring${hasError ? ' input-error' : ''}`}
          inputMode="decimal"
          autoComplete="off"
          value={value}
          aria-invalid={hasError ? true : undefined}
          aria-describedby={hasError ? errorId : undefined}
          onChange={(e) => onChange(e.target.value.replace(/[^\d.,]/g, ''))}
        />
        <span className="pc-prefs-unit" aria-hidden="true">
          {unit}
        </span>
      </div>
    </div>
  );
}

export function PrefsSheet({
  editing,
  prefs,
  onClose,
}: {
  editing: PrefsEditing;
  prefs: CardioPrefs;
  onClose: () => void;
}) {
  const uid = useId();
  const errorId = `${uid}-error`;
  const [goal, setGoal] = useState(prefs.weeklyGoalKm ? String(prefs.weeklyGoalKm) : '');
  const [maxHr, setMaxHr] = useState(prefs.maxHr ? String(prefs.maxHr) : '');
  const [restHr, setRestHr] = useState(prefs.restingHr ? String(prefs.restingHr) : '');
  const [error, setError] = useState<string | null>(null);

  const save = () => {
    if (editing === 'goal') {
      const g = parseDecimal(goal);
      if (goal.trim() !== '' && (g === null || g > 500)) {
        setError('יעד בין 1 ל־500 ק״מ');
        return;
      }
      writeCardioPrefs({ ...prefs, weeklyGoalKm: g });
    } else {
      const m = parseDecimal(maxHr);
      const r = parseDecimal(restHr);
      if (maxHr.trim() !== '' && (m === null || m < 100 || m > 230)) {
        setError('דופק מרבי בין 100 ל־230');
        return;
      }
      if (restHr.trim() !== '' && (r === null || r < 30 || r > 120)) {
        setError('דופק מנוחה בין 30 ל־120');
        return;
      }
      writeCardioPrefs({
        ...prefs,
        maxHr: m ? Math.round(m) : null,
        restingHr: r ? Math.round(r) : null,
      });
    }
    setError(null);
    onClose();
  };

  const hasError = Boolean(error);

  return (
    <Sheet
      isOpen={editing !== null}
      onClose={onClose}
      title={editing === 'goal' ? 'יעד ריצה שבועי' : 'אזורי דופק'}
      footer={
        <button type="button" className="start-workout-btn focus-ring" onClick={save}>
          שמירה
        </button>
      }
    >
      <div className="pc-prefs-stack">
        {editing === 'goal' ? (
          <>
            <PrefsNumberField
              id={`${uid}-goal`}
              label="כמה קילומטרים בשבוע?"
              value={goal}
              unit={UNIT_KM}
              hasError={hasError}
              errorId={errorId}
              onChange={(v) => {
                setGoal(v);
                if (error) setError(null);
              }}
            />
            <p className="pc-muted">השאירו ריק כדי לבטל את היעד.</p>
          </>
        ) : (
          <>
            <PrefsNumberField
              id={`${uid}-max`}
              label="דופק מרבי (לא חובה)"
              value={maxHr}
              unit="bpm"
              hasError={hasError}
              errorId={errorId}
              onChange={(v) => {
                setMaxHr(v);
                if (error) setError(null);
              }}
            />
            <PrefsNumberField
              id={`${uid}-rest`}
              label="דופק מנוחה (לא חובה)"
              value={restHr}
              unit="bpm"
              hasError={hasError}
              errorId={errorId}
              onChange={(v) => {
                setRestHr(v);
                if (error) setError(null);
              }}
            />
            <p className="pc-muted">
              בלי דופק מרבי נחשב אותו לפי הגיל. עם דופק מנוחה האזורים מחושבים לפי עתודת הדופק
              (Karvonen), שמתאימה יותר למתאמנים.
            </p>
          </>
        )}
        {error && (
          <p id={errorId} role="alert" className="pc-error">
            {error}
          </p>
        )}
      </div>
    </Sheet>
  );
}
