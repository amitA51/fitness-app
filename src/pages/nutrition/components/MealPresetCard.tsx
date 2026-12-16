import { Bookmark, Check, Sparkles, Trash2 } from 'lucide-react';
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Card } from '../../../components/ui/Card';
import {
  MEAL_TYPE_LABELS,
  type MealPreset,
  type SavedMealTemplate,
  calcMacroTotals,
  getFoodLibrary,
} from '../../../services/nutritionService';
import type { FoodItem, MacroNutrients, MealType } from '../../../types';
import '../nutrition.css';
import { MealTypeSelector } from './shared/MealTypeSelector';

interface MealPresetCardProps {
  preset: MealPreset;
  onSelect: (m: MealType) => void;
}

const fmt1 = (value: number): string => String(Math.round((value || 0) * 10) / 10);

function suggestDefaultMealType(): MealType {
  const hour = new Date().getHours();
  if (hour < 11) return 'breakfast';
  if (hour < 16) return 'lunch';
  if (hour < 21) return 'dinner';
  return 'snack';
}

function quickAddMealLabel(mealType: MealType): string {
  if (mealType === 'pre-workout' || mealType === 'post-workout') {
    return `הוספה · ${MEAL_TYPE_LABELS[mealType]}`;
  }
  if (mealType === 'snack') return 'הוספה כחטיף';
  return `הוספה ל${MEAL_TYPE_LABELS[mealType]}`;
}

function useQuickAddedFlash() {
  const [justAdded, setJustAdded] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    },
    []
  );

  const flashAdded = useCallback(() => {
    setJustAdded(true);
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => setJustAdded(false), 1400);
  }, []);

  return { justAdded, flashAdded };
}

function MacroChipsRow({ macros }: { macros: MacroNutrients }) {
  return (
    <div className="flex flex-wrap gap-1.5 mb-3">
      <span className="nut-macro-chip nut-macro-chip--protein">
        חלבון{' '}
        <span dir="ltr" className="kinetic-number">
          {fmt1(macros.protein)}
        </span>{' '}
        ג׳
      </span>
      <span className="nut-macro-chip nut-macro-chip--carbs">
        פחמימות{' '}
        <span dir="ltr" className="kinetic-number">
          {fmt1(macros.carbs)}
        </span>{' '}
        ג׳
      </span>
      <span className="nut-macro-chip nut-macro-chip--fat">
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
  const { justAdded, flashAdded } = useQuickAddedFlash();
  const defaultMealType = useMemo(() => suggestDefaultMealType(), []);

  const handleQuickAdd = useCallback(
    (mealType: MealType) => {
      onSelect(mealType);
      setShowMealSelect(false);
      flashAdded();
    },
    [onSelect, flashAdded]
  );

  const resolvedFoods = useMemo<FoodItem[]>(() => {
    const byId = new Map<string, FoodItem>();
    for (const fd of getFoodLibrary()) byId.set(fd.id, fd);
    const items: FoodItem[] = [];
    for (const m of preset.meals) {
      const f = byId.get(m.foodId);
      if (f) items.push({ ...f, servings: m.servings });
    }
    return items;
  }, [preset.meals]);

  const macros = useMemo(() => calcMacroTotals(resolvedFoods), [resolvedFoods]);

  return (
    <Card variant="elevated" asymmetric className="magnetic-card" style={{ padding: 20 }}>
      <div className="flex items-start justify-between gap-3 mb-2.5">
        <div className="min-w-0">
          <h4
            style={{
              fontFamily: 'var(--font-display)',
              fontWeight: 600,
              fontSize: 15,
              color: 'var(--fs-ink)',
              margin: 0,
            }}
          >
            {preset.name}
          </h4>
          <p
            style={{
              fontFamily: 'var(--font-body)',
              fontSize: 12,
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
            fontSize: 15,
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
          <span key={f.id} className="nut-food-pill">
            {f.name}{' '}
            <span dir="ltr" className="kinetic-number">
              ×{f.servings}
            </span>
          </span>
        ))}
      </div>

      {showMealSelect ? (
        <MealTypeSelector selected={defaultMealType} layout="wrap" onSelect={handleQuickAdd} />
      ) : (
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => handleQuickAdd(defaultMealType)}
            className={`nut-preset-cta focus-ring flex-1${justAdded ? ' nut-preset-cta--added' : ''}`}
          >
            {justAdded ? (
              <>
                <Check size={14} strokeWidth={2.5} aria-hidden="true" />
                נוסף ליומן
              </>
            ) : (
              <>
                <Sparkles size={13} aria-hidden="true" />
                {quickAddMealLabel(defaultMealType)}
              </>
            )}
          </button>
          <button
            type="button"
            onClick={() => setShowMealSelect(true)}
            className="nut-preset-secondary-btn focus-ring"
          >
            שינוי סוג
          </button>
        </div>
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
  const { justAdded, flashAdded } = useQuickAddedFlash();
  const macros = useMemo(() => calcMacroTotals(template.foods), [template.foods]);

  const handleQuickAdd = useCallback(
    (mealType: MealType) => {
      onSelect(mealType);
      setShowMealSelect(false);
      flashAdded();
    },
    [onSelect, flashAdded]
  );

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
                fontSize: 15,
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
              fontSize: 12,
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
              fontSize: 15,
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
            className="size-11 flex items-center justify-center focus-ring active:scale-[0.92] motion-reduce:active:scale-100"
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
          <span key={f.id} className="nut-food-pill">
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
          onSelect={handleQuickAdd}
        />
      ) : (
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => handleQuickAdd(template.defaultMealType)}
            className={`nut-preset-cta focus-ring flex-1${justAdded ? ' nut-preset-cta--added' : ''}`}
          >
            {justAdded ? (
              <>
                <Check size={14} strokeWidth={2.5} aria-hidden="true" />
                נוסף ליומן
              </>
            ) : (
              <>
                <Sparkles size={13} aria-hidden="true" />
                {quickAddMealLabel(template.defaultMealType)}
              </>
            )}
          </button>
          <button
            type="button"
            onClick={() => setShowMealSelect(true)}
            className="nut-preset-secondary-btn focus-ring"
          >
            שינוי סוג
          </button>
        </div>
      )}
    </Card>
  );
});
