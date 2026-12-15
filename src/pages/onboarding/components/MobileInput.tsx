import { memo, useState } from 'react';
import { Input } from '../../../components/ui/Input';

export interface MobileInputProps {
  type: 'text' | 'number';
  value: string | number;
  onChange: (value: string | number) => void;
  placeholder?: string;
  label?: string;
  unit?: string;
  min?: number;
  max?: number;
  inputMode?: 'numeric' | 'decimal' | 'text';
  step?: number | string;
  /** Optional inline validation error (Hebrew), rendered by the foundation Input. */
  error?: string;
  onBlur?: () => void;
  dir?: 'rtl' | 'ltr' | 'auto';
  required?: boolean;
  autoComplete?: string;
}

/**
 * Thin onboarding wrapper around the foundation {@link Input}. It exists only to
 * preserve the number-field UX (type freely as a raw string, commit a parsed
 * number on blur) that the onboarding steps rely on. All rendering — label,
 * RTL-correct `unit` suffix, error state, 48px min height — is delegated to
 * `Input`, so there is no bespoke markup to drift out of sync with the design
 * system. The previous LTR-biased `left: '1rem'` unit positioning is gone.
 */
export const MobileInput = memo(function MobileInput({
  type,
  value,
  onChange,
  placeholder,
  label,
  unit,
  min,
  max,
  inputMode,
  step,
  error,
  onBlur,
  dir,
  required,
  autoComplete,
}: MobileInputProps) {
  // Raw draft while editing a number field so partial input (empty, "1.",
  // trailing dot) is never clobbered mid-typing. Paired with the prop value at
  // edit start so an external reset immediately overrides without a sync effect.
  const [editing, setEditing] = useState<{
    baseValue: string | number;
    draft: string;
  } | null>(null);

  if (type === 'number') {
    const externalText = value === '' ? '' : String(value);
    const displayedValue =
      editing !== null && editing.baseValue === value ? editing.draft : externalText;
    const resolvedMode = inputMode ?? 'numeric';
    const normalizedValue = displayedValue.trim().replace(',', '.');
    return (
      <Input
        type="text"
        dir={dir}
        inputMode={resolvedMode}
        pattern={resolvedMode === 'numeric' ? '[0-9]*' : '[0-9]*[.,]?[0-9]*'}
        step={step}
        value={displayedValue}
        onChange={(e) => setEditing({ baseValue: value, draft: e.target.value })}
        onBlur={() => {
          const parsed = normalizedValue === '' ? '' : Number(normalizedValue);
          setEditing(null);
          onChange(parsed === '' || Number.isNaN(parsed) ? '' : parsed);
          onBlur?.();
        }}
        placeholder={placeholder}
        min={min}
        max={max}
        label={label}
        unit={unit}
        error={error}
      />
    );
  }

  return (
    <Input
      type="text"
      dir={dir}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      onBlur={onBlur}
      placeholder={placeholder}
      label={label}
      unit={unit}
      error={error}
      required={required}
      aria-required={required || undefined}
      autoComplete={autoComplete}
    />
  );
});
