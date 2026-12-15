/** Inline number input — --fs-surface bg, LTR digits hugging the inline-end. */
interface NumberInputProps {
  value: number | '';
  onChange: (val: number | '') => void;
  min?: number;
  max?: number;
  placeholder?: string;
  unit?: string;
}

export function NumberInput({ value, onChange, min, max, placeholder, unit }: NumberInputProps) {
  return (
    <div className="flex items-center gap-1.5">
      <input
        type="number"
        inputMode="numeric"
        pattern="[0-9]*"
        dir="ltr"
        enterKeyHint="done"
        aria-label={placeholder || unit || 'ערך מספרי'}
        min={min}
        max={max}
        value={value}
        onChange={(e) => onChange(e.target.value === '' ? '' : Number(e.target.value))}
        placeholder={placeholder}
        className="w-20 min-h-[44px] py-1.5 px-2.5 text-end text-sm rounded-xl"
        style={{
          fontFamily: 'var(--font-mono)',
          backgroundColor: 'var(--fs-surface)',
          border: '1px solid var(--fs-surface-2)',
          color: 'var(--fs-ink)',
        }}
      />
      {unit && (
        <span
          className="text-xs tracking-[-0.01em]"
          style={{
            fontFamily: 'var(--font-mono)',
            color: 'var(--fs-muted)',
          }}
        >
          {unit}
        </span>
      )}
    </div>
  );
}

export default NumberInput;
