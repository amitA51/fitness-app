import { Bookmark, Sparkles, Trash2 } from 'lucide-react';
import { memo, useMemo, useState } from 'react';
import { Card } from '../../../components/ui/Card';
import {
  MEAL_TYPE_LABELS,
  type MealPreset,
  type SavedMealTemplate,
  calcMacroTotals,
  getFoodLibrary,
} from '../../../services/nutritionService';
import type { FoodItem, MacroNutrients, MealType } from '../../../types';
import { MealTypeSelector } from './shared/MealTypeSelector';

interface MealPresetCardProps {
  preset: MealPreset;
  onSelect: (m: MealType) => void;
}

const fmt1 = (value: number): string => String(Math.round((value || 0) * 10) / 10);

function MacroChipsRow({ macros }: { macros: MacroNutrients }) {
  return (
    <div className="flex flex-wrap gap-1.5 mb-3">
      <span
        style={{
          padding: '3px 8px',
          borderRadius: 'var(--radius-sm)',
          fontFamily: 'var(--font-body)',
          fontSize: '11px',
          fontWeight: 600,
          color: 'var(--fs-accent-text)',
          backgroundColor: 'color-mix(in srgb, var(--fs-accent) 12%, var(--fs-surface-2))',
        }}
      >
        חלבון{' '}
        <span dir="ltr" className="kinetic-number">
          {fmt1(macros.protein)}
        </span>{' '}
        ג׳
      </span>
      <span
        style={{
          padding: '3px 8px',
          borderRadius: 'var(--radius-sm)',
          fontFamily: 'var(--font-body)',
          fontSize: '11px',
          fontWeight: 600,
          color: 'var(--fs-link)',
          backgroundColor: 'var(--fs-surface-2)',
        }}
      >
        פחמימות{' '}
        <span dir="ltr" className="kinetic-number">
          {fmt1(macros.carbs)}
        </span>{' '}
        ג׳
      </span>
      <span
        style={{
          padding: '3px 8px',
          borderRadius: 'var(--radius-sm)',
          fontFamily: 'var(--font-body)',
          fontSize: '11px',
          fontWeight: 600,
          color: 'var(--fs-muted)',
          backgroundColor: 'var(--fs-surface-2)',
        }}
      >
        שומן{' '}
        <span dir="ltr" className="kinetic-number">
          {fmt1(macros.fat)}
        </span>{' '}
        ג׳
      </span>
    </div>
  );
}

export const MealPresetCard = memo(function MealPresetCard({
  preset,
  onSelect,
}: MealPresetCardProps) {
  const [showMealSelect, setShowMealSelect] = useState(false);

  const resolvedFoods = useMemo<FoodItem[]>(() => {
    const library = getFoodLibrary();
    return preset.meals
      .map((m) => {
        const f = library.find((fd) => fd.id === m.foodId);
        return f ? { ...f, servings: m.servings } : null;
      })
      .filter((f): f is FoodItem => f !== null);
  }, [preset.meals]);

  // Single source of truth: calcMacroTotals rounds calories to integer and P/C/F to 1 decimal.
  const macros = useMemo(() => calcMacroTotals(resolvedFoods), [resolvedFoods]);

  return (
    <Card variant="elevated" asymmetric className="magnetic-card" style={{ padding: 20 }}>
      <div className="flex items-start justify-between gap-3 mb-2.5">
        <div className="min-w-0">
          <h4
            style={{
              fontFamily: 'var(--font-display)',
              fontWeight: 600,
              fontSize: '15px',
              color: 'var(--fs-ink)',
              margin: 0,
            }}
          >
            {preset.name}
          </h4>
          <p
            style={{
              fontFamily: 'var(--font-body)',
              fontSize: '12px',
              color: 'var(--fs-muted)',
              margin: '2px 0 0',
            }}
          >
            {preset.description}
          </p>
        </div>
        <span
          className="shrink-0"
          style={{
            fontFamily: 'var(--font-display)',
            fontWeight: 700,
            fontSize: '15px',
            color: 'var(--fs-ink)',
          }}
        >
          <span dir="ltr" className="kinetic-number">
            {macros.calories}
          </span>{' '}
          קק״ל
        </span>
      </div>

      <MacroChipsRow macros={macros} />

      <div className="flex flex-wrap gap-1.5 mb-3">
        {resolvedFoods.map((f) => (
          <span
            key={f.id}
            style={{
              padding: '3px 8px',
              borderRadius: 'var(--radius-sm)',
              fontFamily: 'var(--font-body)',
              fontSize: '11px',
              color: 'var(--fs-muted)',
              backgroundColor: 'var(--fs-surface-2)',
            }}
          >
            {f.name}{' '}
            <span dir="ltr" className="kinetic-number">
              ×{f.servings}
            </span>
          </span>
        ))}
      </div>

      {showMealSelect ? (
        <MealTypeSelector
          layout="wrap"
          onSelect={(m) => {
            onSelect(m);
            setShowMealSelect(false);
          }}
        />
      ) : (
        <button
          type="button"
          onClick={() => setShowMealSelect(true)}
          className="focus-ring active:scale-[0.98]"
          style={{
            width: '100%',
            minHeight: 44,
            padding: '10px 14px',
            borderRadius: 'var(--radius-full)',
            backgroundColor: 'var(--btn-primary-bg)',
            color: 'var(--btn-primary-text)',
            fontFamily: 'var(--font-display)',
            fontSize: '13px',
            fontWeight: 600,
            border: 'none',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '6px',
          }}
        >
          <Sparkles size={13} aria-hidden="true" />
          הוספה מהירה
        </button>
      )}
    </Card>
  );
});

interface SavedMealTemplateCardProps {
  template: SavedMealTemplate;
  onSelect: (m: MealType) => void;
  onDelete: (id: string) => void;
}

/** User-saved reusable meal template shown above built-in presets in the "ארוחות" tab. */
export const SavedMealTemplateCard = memo(function SavedMealTemplateCard({
  template,
  onSelect,
  onDelete,
}: SavedMealTemplateCardProps) {
  const [showMealSelect, setShowMealSelect] = useState(false);
  const macros = useMemo(() => calcMacroTotals(template.foods), [template.foods]);

  return (
    <Card variant="elevated" asymmetric className="magnetic-card" style={{ padding: 20 }}>
      <div className="flex items-start justify-between gap-2 mb-2.5">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <Bookmark
              size={14}
              style={{ color: 'var(--fs-accent-text)', flexShrink: 0 }}
              aria-hidden="true"
            />
            <h4
              style={{
                fontFamily: 'var(--font-display)',
                fontWeight: 600,
                fontSize: '15px',
                color: 'var(--fs-ink)',
                margin: 0,
              }}
            >
              {template.name}
            </h4>
          </div>
          <p
            style={{
              fontFamily: 'var(--font-body)',
              fontSize: '12px',
              color: 'var(--fs-muted)',
              margin: '2px 0 0',
            }}
          >
            ברירת מחדל: {MEAL_TYPE_LABELS[template.defaultMealType]}
          </p>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <span
            style={{
              fontFamily: 'var(--font-display)',
              fontWeight: 700,
              fontSize: '15px',
              color: 'var(--fs-ink)',
            }}
          >
            <span dir="ltr" className="kinetic-number">
              {macros.calories}
            </span>{' '}
            קק״ל
          </span>
          <button
            type="button"
            onClick={() => onDelete(template.id)}
            aria-label={`מחיקת תבנית ${template.name}`}
            className="w-11 h-11 flex items-center justify-center focus-ring active:scale-[0.92]"
            style={{
              color: 'var(--fs-muted)',
              background: 'transparent',
              border: 'none',
              cursor: 'pointer',
              marginInlineEnd: -8,
            }}
          >
            <Trash2 size={15} aria-hidden="true" />
          </button>
        </div>
      </div>

      <MacroChipsRow macros={macros} />

      <div className="flex flex-wrap gap-1.5 mb-3">
        {template.foods.map((f) => (
          <span
            key={f.id}
            style={{
              padding: '3px 8px',
              borderRadius: 'var(--radius-sm)',
              fontFamily: 'var(--font-body)',
              fontSize: '11px',
              color: 'var(--fs-muted)',
              backgroundColor: 'var(--fs-surface-2)',
            }}
          >
            {f.name}{' '}
            <span dir="ltr" className="kinetic-number">
              ×{f.servings}
            </span>
          </span>
        ))}
      </div>

      {showMealSelect ? (
        <MealTypeSelector
          selected={template.defaultMealType}
          layout="wrap"
          onSelect={(m) => {
            onSelect(m);
            setShowMealSelect(false);
          }}
        />
      ) : (
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => onSelect(template.defaultMealType)}
            className="focus-ring flex-1 active:scale-[0.98]"
            style={{
              minHeight: 44,
              padding: '10px 14px',
              borderRadius: 'var(--radius-full)',
              backgroundColor: 'var(--btn-primary-bg)',
              color: 'var(--btn-primary-text)',
              fontFamily: 'var(--font-display)',
              fontSize: '13px',
              fontWeight: 600,
              border: 'none',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '6px',
            }}
          >
            <Sparkles size={13} aria-hidden="true" />
            הוספה ל{MEAL_TYPE_LABELS[template.defaultMealType]}
          </button>
          <button
            type="button"
            onClick={() => setShowMealSelect(true)}
            className="focus-ring active:scale-[0.98]"
            style={{
              minHeight: 44,
              paddingInline: 14,
              borderRadius: 'var(--radius-full)',
              backgroundColor: 'var(--fs-surface-2)',
              color: 'var(--fs-ink)',
              fontFamily: 'var(--font-body)',
              fontSize: '12px',
              fontWeight: 600,
              border: '1px solid var(--color-border)',
              cursor: 'pointer',
            }}
          >
            שינוי סוג
          </button>
        </div>
      )}
    </Card>
  );
});
