import { Plus, ShieldCheck, Trash2 } from 'lucide-react';
import { memo } from 'react';
import {
  type EditableMealItem,
  type NumericMacroField,
  PORTION_MULTIPLIERS,
} from './aiMealParserUtils';

interface AiParsedItemCardProps {
  uid: string;
  item: EditableMealItem;
  onAddSingle: (item: EditableMealItem) => void;
  onRemove: (id: string) => void;
  onMultiplierChange: (id: string, mult: number) => void;
  onServingChange: (id: string, value: string) => void;
  onNumericFieldChange: (id: string, field: NumericMacroField, rawValue: string) => void;
}

const NUMERIC_FIELDS: readonly {
  field: NumericMacroField;
  suffix: string;
  label: string;
  inputMode: 'numeric' | 'decimal';
  max: number;
  step: number;
  labelColor: string;
}[] = [
  {
    field: 'calories',
    suffix: 'kcal',
    label: 'קק״ל',
    inputMode: 'numeric',
    max: 5000,
    step: 1,
    labelColor: 'var(--fs-muted)',
  },
  {
    field: 'protein',
    suffix: 'p',
    label: 'חלבון',
    inputMode: 'decimal',
    max: 500,
    step: 0.5,
    labelColor: 'var(--fs-accent-text)',
  },
  {
    field: 'carbs',
    suffix: 'c',
    label: 'פחמימות',
    inputMode: 'decimal',
    max: 500,
    step: 0.5,
    labelColor: 'var(--fs-link)',
  },
  {
    field: 'fat',
    suffix: 'f',
    label: 'שומן',
    inputMode: 'decimal',
    max: 500,
    step: 0.5,
    labelColor: 'var(--fs-muted)',
  },
];

export const AiParsedItemCard = memo(function AiParsedItemCard({
  uid,
  item,
  onAddSingle,
  onRemove,
  onMultiplierChange,
  onServingChange,
  onNumericFieldChange,
}: AiParsedItemCardProps) {
  const servingId = `${uid}-${item.id}-serving`;

  return (
    <article className="nut-ai-item-card">
      {/* Top row: item name + DB-verified badge + single add & remove buttons */}
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <div className="flex items-center flex-wrap gap-1.5">
            <span
              style={{
                fontFamily: 'var(--font-body)',
                fontSize: 14.5,
                fontWeight: 700,
                color: 'var(--fs-ink)',
              }}
            >
              <bdi>{item.name}</bdi>
            </span>
            {item.verified ? (
              <span className="nut-ai-verified-badge inline-flex items-center gap-1">
                <ShieldCheck size={12} aria-hidden="true" />
                מאומת
              </span>
            ) : null}
          </div>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => onAddSingle(item)}
            aria-label={`הוספת ${item.name} ליומן`}
            className="nut-ai-icon-btn focus-ring"
          >
            <Plus size={16} aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => onRemove(item.id)}
            aria-label={`הסרת ${item.name}`}
            className="nut-ai-icon-btn nut-ai-icon-btn--danger focus-ring"
          >
            <Trash2 size={15} aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Portion multiplier pills */}
      <fieldset className="nut-fieldset">
        <legend className="sr-only">מכפיל מנה עבור {item.name}</legend>
        <div className="grid grid-cols-4 gap-1.5">
          {PORTION_MULTIPLIERS.map((mult) => {
            const active = item.multiplier === mult;
            return (
              <button
                key={mult}
                type="button"
                aria-pressed={active}
                onClick={() => onMultiplierChange(item.id, mult)}
                className={`nut-ai-mult-pill focus-ring active:scale-[0.97] motion-reduce:active:scale-100${
                  active ? ' nut-ai-mult-pill--active' : ''
                }`}
              >
                <span dir="ltr">{mult}×</span>
              </button>
            );
          })}
        </div>
      </fieldset>

      {/* Serving size input */}
      <div>
        <label htmlFor={servingId} className="nut-ai-field-label">
          גודל מנה
        </label>
        <input
          id={servingId}
          type="text"
          dir="auto"
          aria-label={`גודל מנה עבור ${item.name}`}
          value={item.servingSize}
          onChange={(e) => onServingChange(item.id, e.target.value)}
          className="nut-ai-field-input focus-ring"
        />
      </div>

      {/* Inline editable calories / P / C / F */}
      <div className="grid grid-cols-4 gap-1.5">
        {NUMERIC_FIELDS.map((cfg) => {
          const fieldId = `${uid}-${item.id}-${cfg.suffix}`;
          return (
            <div key={cfg.field}>
              <label
                htmlFor={fieldId}
                className="nut-ai-field-label"
                style={{ color: cfg.labelColor }}
              >
                {cfg.label}
              </label>
              <input
                id={fieldId}
                type="number"
                inputMode={cfg.inputMode}
                min={0}
                max={cfg.max}
                step={cfg.step}
                dir="ltr"
                aria-label={`${cfg.label} עבור ${item.name}`}
                className="nut-ai-field-input nut-ai-field-input--num kinetic-number focus-ring"
                value={item[cfg.field]}
                onChange={(e) => onNumericFieldChange(item.id, cfg.field, e.target.value)}
              />
            </div>
          );
        })}
      </div>
    </article>
  );
});
