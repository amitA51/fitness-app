import { m } from 'framer-motion';
import { BookmarkPlus, Minus, Plus } from 'lucide-react';
import { memo } from 'react';
import { MACRO_COLORS } from '../../../../constants/nutrition';
import { useReducedMotion } from '../../../../hooks/useReducedMotion';
import { parseServingSizeGrams } from '../../../../services/barcodeFood';
import { calcFoodMacros } from '../../../../services/nutritionService';
import type { FoodItem, MacroNutrients } from '../../../../types';
import { MacroGrid } from '../shared/MacroGrid';

interface SelectedFoodsSectionProps {
  selectedFoods: (FoodItem & { servings: number })[];
  totalMacros: MacroNutrients;
  showTemplatePrompt: boolean;
  templateName: string;
  onSaveAsTemplate?: ((name: string) => void) | undefined;
  onOpenTemplatePrompt: () => void;
  onTemplateNameChange: (name: string) => void;
  onConfirmSaveTemplate: () => void;
  onCancelTemplatePrompt: () => void;
  onStepDown: (food: FoodItem & { servings: number }) => void;
  onStepUp: (food: FoodItem & { servings: number }) => void;
  onExactServings: (food: FoodItem & { servings: number }, nextServings: number) => void;
  onRemoveFood: (id: string) => void;
}

export const SelectedFoodsSection = memo(function SelectedFoodsSection({
  selectedFoods,
  totalMacros,
  showTemplatePrompt,
  templateName,
  onSaveAsTemplate,
  onOpenTemplatePrompt,
  onTemplateNameChange,
  onConfirmSaveTemplate,
  onCancelTemplatePrompt,
  onStepDown,
  onStepUp,
  onExactServings,
  onRemoveFood,
}: SelectedFoodsSectionProps) {
  const reduced = useReducedMotion();

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <h3
          style={{
            fontFamily: 'var(--font-display)',
            fontSize: 14,
            fontWeight: 600,
            color: 'var(--fs-ink)',
            margin: 0,
          }}
        >
          מזונות שנבחרו
        </h3>
        {onSaveAsTemplate && !showTemplatePrompt ? (
          <button
            type="button"
            onClick={onOpenTemplatePrompt}
            className="nut-template-trigger focus-ring inline-flex items-center gap-1.5"
          >
            <BookmarkPlus size={14} aria-hidden="true" />
            שמירה כתבנית
          </button>
        ) : null}
      </div>

      {showTemplatePrompt && onSaveAsTemplate ? (
        <div
          className="flex items-center gap-2 flex-wrap"
          style={{
            padding: 10,
            borderRadius: 'var(--radius-lg)',
            background: 'var(--fs-surface-2)',
            border: '1px solid var(--color-border)',
          }}
        >
          <label htmlFor="meal-template-name-input" className="sr-only">
            שם התבנית
          </label>
          <input
            id="meal-template-name-input"
            type="text"
            aria-label="שם התבנית"
            value={templateName}
            onChange={(e) => onTemplateNameChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') onConfirmSaveTemplate();
            }}
            placeholder="שם לתבנית הארוחה"
            className="nut-template-input focus-ring"
          />
          <button
            type="button"
            onClick={onConfirmSaveTemplate}
            className="nut-template-save-btn focus-ring"
          >
            שמירה
          </button>
          <button
            type="button"
            onClick={onCancelTemplatePrompt}
            className="nut-template-cancel-btn focus-ring"
          >
            ביטול
          </button>
        </div>
      ) : null}

      {selectedFoods.map((food) => {
        const parsedServing = parseServingSizeGrams(food.servingSize);
        const currentAmount = parsedServing
          ? Math.round(food.servings * parsedServing.amount)
          : null;
        return (
          <div
            key={food.id}
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 10,
              backgroundColor: 'var(--fs-surface-2)',
              borderRadius: 'var(--radius-lg)',
              padding: '12px 14px',
            }}
          >
            <div style={{ minWidth: 0, flex: 1 }}>
              <div className="flex items-baseline gap-1.5 flex-wrap">
                <span
                  style={{
                    fontFamily: 'var(--font-body)',
                    fontSize: 14,
                    fontWeight: 600,
                    color: 'var(--fs-ink)',
                  }}
                >
                  {food.name}
                </span>
                <span
                  style={{
                    fontFamily: 'var(--font-body)',
                    fontSize: 12,
                    color: 'var(--fs-muted)',
                  }}
                >
                  ({food.servingSize})
                </span>
              </div>

              <div className="flex items-center gap-1.5 flex-wrap mt-2">
                <m.button
                  type="button"
                  onClick={() => onStepDown(food)}
                  whileTap={reduced ? undefined : { scale: 0.94 }}
                  className="nut-stepper-btn focus-ring"
                  aria-label={`הפחתת כמות עבור ${food.name}`}
                >
                  <Minus size={15} aria-hidden="true" />
                </m.button>

                <input
                  type="number"
                  inputMode="decimal"
                  dir="ltr"
                  min={0.1}
                  max={99}
                  step={0.1}
                  value={food.servings}
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    if (Number.isFinite(val) && val > 0) onExactServings(food, val);
                  }}
                  aria-label={`מספר מנות עבור ${food.name}`}
                  className="nut-stepper-input kinetic-number focus-ring"
                />

                <m.button
                  type="button"
                  onClick={() => onStepUp(food)}
                  whileTap={reduced ? undefined : { scale: 0.94 }}
                  className="nut-stepper-btn focus-ring"
                  aria-label={`הוספת כמות עבור ${food.name}`}
                >
                  <Plus size={15} aria-hidden="true" />
                </m.button>

                {parsedServing && currentAmount !== null ? (
                  <label
                    className="inline-flex items-center gap-1"
                    style={{ marginInlineStart: 4 }}
                  >
                    <input
                      type="number"
                      inputMode="numeric"
                      dir="ltr"
                      min={1}
                      max={5000}
                      step={5}
                      value={currentAmount}
                      onChange={(e) => {
                        const grams = Number(e.target.value);
                        if (Number.isFinite(grams) && grams > 0) {
                          onExactServings(food, grams / parsedServing.amount);
                        }
                      }}
                      aria-label={`כמות ב${parsedServing.unit === 'מ״ל' ? 'מיליליטר' : 'גרם'} עבור ${food.name}`}
                      className="nut-stepper-input nut-stepper-input--grams kinetic-number focus-ring"
                    />
                    <span
                      style={{
                        fontFamily: 'var(--font-body)',
                        fontSize: 12,
                        color: 'var(--fs-muted)',
                      }}
                    >
                      {parsedServing.unit === 'מ״ל' ? 'מ״ל' : 'ג׳'}
                    </span>
                  </label>
                ) : null}
              </div>
            </div>

            <div className="text-end shrink-0 flex flex-col items-end">
              <span
                style={{
                  fontFamily: 'var(--font-display)',
                  fontWeight: 700,
                  fontSize: 14,
                  color: MACRO_COLORS.calories,
                }}
              >
                <span dir="ltr" className="kinetic-number">
                  {calcFoodMacros(food).calories}
                </span>{' '}
                קק״ל
              </span>
              <button
                type="button"
                onClick={() => onRemoveFood(food.id)}
                className="nut-remove-text-btn focus-ring"
              >
                הסרה
              </button>
            </div>
          </div>
        );
      })}

      <div
        style={{
          backgroundColor: 'var(--fs-surface-2)',
          borderRadius: 'var(--radius-lg)',
          padding: 14,
          border: '1px solid var(--color-border)',
        }}
      >
        <MacroGrid macros={totalMacros} variant="inline" />
      </div>
    </div>
  );
});
