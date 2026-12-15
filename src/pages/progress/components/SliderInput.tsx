import { memo, useId } from 'react';

export const SliderInput = memo(function SliderInput({
  label,
  value,
  onChange,
  min,
  max,
  step,
  unit,
  color,
  labels,
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
  min: number;
  max: number;
  step: number;
  unit: string;
  color: string;
  labels?: string[];
}) {
  const inputId = useId();
  const valueText = `${value}${unit}`;

  return (
    <div>
      <div className="flex items-center justify-between mb-3">
        <label htmlFor={inputId} className="text-sm font-medium text-[var(--fs-muted)]">
          {label}
        </label>
        <span
          dir="ltr"
          className="text-base font-bold kinetic-number"
          style={{ fontFamily: 'var(--font-display)', color }}
        >
          {valueText}
        </span>
      </div>
      <input
        id={inputId}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number.parseFloat(e.target.value))}
        className="w-full h-2 appearance-none cursor-pointer focus-ring rounded-xl"
        style={{ accentColor: color }}
        aria-valuetext={valueText}
      />
      {labels && (
        <div className="flex justify-between text-xs text-[var(--fs-muted)] mt-1.5">
          {labels.map((l) => (
            <span key={l}>{l}</span>
          ))}
        </div>
      )}
    </div>
  );
});
