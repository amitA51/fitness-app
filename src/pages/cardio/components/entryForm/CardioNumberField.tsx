import { memo } from 'react';

export interface CardioNumberFieldProps {
  id: string;
  label: string;
  unit: string;
  value: string;
  onChange: (v: string) => void;
  error?: string | undefined;
  decimal?: boolean | undefined;
  placeholder?: string | undefined;
  /** Muted line under the field (not shown while an error is). */
  hint?: string | undefined;
}

export const CardioNumberField = memo(function CardioNumberField({
  id,
  label,
  unit,
  value,
  onChange,
  error,
  decimal = false,
  placeholder,
  hint,
}: CardioNumberFieldProps) {
  const described = error ? `${id}-err` : hint ? `${id}-hint` : undefined;

  return (
    <div className="cardio-field">
      <label className="cardio-label" htmlFor={id}>
        {label}
      </label>
      <div className="cardio-unit-input" dir="ltr">
        <input
          id={id}
          className={`input kinetic-number focus-ring${error ? ' input-error' : ''}`}
          inputMode={decimal ? 'decimal' : 'numeric'}
          autoComplete="off"
          value={value}
          placeholder={placeholder}
          aria-label={label}
          aria-invalid={error ? true : undefined}
          aria-describedby={described}
          onChange={(e) => onChange(e.target.value.replace(decimal ? /[^\d.,]/g : /\D/g, ''))}
        />
        <span className="cardio-unit">{unit}</span>
      </div>
      {error ? (
        <p id={`${id}-err`} className="cardio-error" role="alert">
          {error}
        </p>
      ) : (
        hint && (
          <span id={`${id}-hint`} className="cardio-hint">
            {hint}
          </span>
        )
      )}
    </div>
  );
});
