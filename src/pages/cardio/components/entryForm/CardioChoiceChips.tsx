export interface ChoiceChipOption<T extends string | number> {
  value: T;
  label: string;
}

export interface CardioChoiceChipsProps<T extends string | number> {
  legend: string;
  options: readonly ChoiceChipOption<T>[];
  selected: T | null;
  onSelect: (next: T | null) => void;
}

export function CardioChoiceChips<T extends string | number>({
  legend,
  options,
  selected,
  onSelect,
}: CardioChoiceChipsProps<T>) {
  return (
    <fieldset className="cardio-field cardio-fieldset">
      <legend className="cardio-label p-0 mb-1.5">{legend}</legend>
      <div className="cardio-chips">
        {options.map((opt) => (
          <button
            key={String(opt.value)}
            type="button"
            className="cardio-chip focus-ring"
            aria-pressed={selected === opt.value}
            onClick={() => onSelect(selected === opt.value ? null : opt.value)}
          >
            {opt.label}
          </button>
        ))}
      </div>
    </fieldset>
  );
}
