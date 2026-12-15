import { memo, useId } from 'react';
import type { DurationParts } from './durationParts';

interface DurationFieldProps {
  label: string;
  value: DurationParts;
  onChange: (next: DurationParts) => void;
  error?: string | null;
}

const DURATION_PART_SPECS: readonly { key: keyof DurationParts; name: string; max: number }[] = [
  { key: 'h', name: 'שעות', max: 2 },
  { key: 'm', name: 'דקות', max: 3 },
  { key: 's', name: 'שניות', max: 2 },
];

const digitsOnly = (raw: string, max: number) => raw.replace(/\D/g, '').slice(0, max);

/**
 * Hours : minutes : seconds as three numeric boxes. A clock always reads
 * left-to-right, so the row is LTR even inside the RTL form.
 */
export const DurationField = memo(function DurationField({
  label,
  value,
  onChange,
  error,
}: DurationFieldProps) {
  const id = useId();
  const errorId = `${id}-error`;

  return (
    <fieldset className="cardio-field cardio-fieldset">
      <legend className="cardio-label p-0 mb-1.5">{label}</legend>
      <div className="cardio-duration">
        {DURATION_PART_SPECS.map((p, i) => (
          <div key={p.key} className="contents">
            {i > 0 && (
              <span className="cardio-duration-sep" aria-hidden="true">
                :
              </span>
            )}
            <label className="cardio-duration-part">
              <input
                className={`input${error ? ' input-error' : ''}`}
                inputMode="numeric"
                pattern="[0-9]*"
                autoComplete="off"
                placeholder={p.key === 'h' ? '0' : '00'}
                value={value[p.key]}
                aria-invalid={error ? true : undefined}
                aria-describedby={error ? errorId : undefined}
                onChange={(e) => onChange({ ...value, [p.key]: digitsOnly(e.target.value, p.max) })}
              />
              <span>{p.name}</span>
            </label>
          </div>
        ))}
      </div>
      {error && (
        <p id={errorId} className="cardio-error" role="alert">
          {error}
        </p>
      )}
    </fieldset>
  );
});
