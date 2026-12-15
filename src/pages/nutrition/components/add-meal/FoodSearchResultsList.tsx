import { m } from 'framer-motion';
import { Check } from 'lucide-react';
import { memo, useMemo } from 'react';
import { MACRO_COLORS } from '../../../../constants/nutrition';
import { useReducedMotion } from '../../../../hooks/useReducedMotion';
import type { FoodItem } from '../../../../types';

interface FoodSearchResultsListProps {
  foods: FoodItem[];
  recentFoods: FoodItem[];
  selectedFoods: (FoodItem & { servings: number })[];
  searchQuery: string;
  onAddFood: (food: FoodItem) => void;
}

const FoodRow = memo(function FoodRow({
  food,
  selected,
  reduced,
  onAddFood,
}: {
  food: FoodItem;
  selected: (FoodItem & { servings: number }) | undefined;
  reduced: boolean;
  onAddFood: (f: FoodItem) => void;
}) {
  return (
    <m.button
      type="button"
      onClick={() => onAddFood(food)}
      whileTap={reduced ? undefined : { scale: 0.98 }}
      className={`nut-food-row focus-ring${selected ? ' nut-food-row--selected' : ''}`}
      aria-label={
        selected
          ? `${food.name}, נבחר, ${selected.servings} מנות. הקישו להוספת מנה`
          : `הוספת ${food.name}`
      }
    >
      <div className="flex items-center gap-2 min-w-0">
        {selected ? (
          <span aria-hidden="true" className="nut-food-row-check">
            <Check size={13} strokeWidth={3} />
          </span>
        ) : null}
        <span
          style={{
            fontFamily: 'var(--font-body)',
            fontSize: 14,
            fontWeight: 500,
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
            marginInlineStart: 6,
          }}
        >
          · {food.servingSize}
        </span>
      </div>
      <div className="flex items-center gap-2 shrink-0">
        {selected ? (
          <span
            dir="ltr"
            className="kinetic-number"
            style={{
              fontFamily: 'var(--font-mono)',
              fontSize: 12,
              fontWeight: 700,
              color: 'var(--fs-accent-text)',
            }}
          >
            ×{selected.servings}
          </span>
        ) : null}
        <span
          style={{
            fontFamily: 'var(--font-display)',
            fontWeight: 700,
            fontSize: 14,
            color: MACRO_COLORS.calories,
          }}
        >
          <span dir="ltr" className="kinetic-number">
            {food.calories}
          </span>{' '}
          קק״ל
        </span>
      </div>
    </m.button>
  );
});

export const FoodSearchResultsList = memo(function FoodSearchResultsList({
  foods,
  recentFoods,
  selectedFoods,
  searchQuery,
  onAddFood,
}: FoodSearchResultsListProps) {
  const reduced = useReducedMotion();
  const trimmed = searchQuery.trim();

  const selectedById = useMemo(() => {
    const map = new Map<string, FoodItem & { servings: number }>();
    for (const f of selectedFoods) map.set(f.id, f);
    return map;
  }, [selectedFoods]);

  if (trimmed && foods.length === 0) {
    return (
      <div
        className="flex flex-col items-center justify-center py-10 text-center"
        style={{ fontFamily: 'var(--font-body)' }}
      >
        <span style={{ fontSize: 14, fontWeight: 600, color: 'var(--fs-muted)' }}>
          לא נמצא מזון מתאים
        </span>
        <span style={{ fontSize: 12, color: 'var(--fs-muted)', marginTop: 4 }}>
          נסו שם אחר או קיצור
        </span>
      </div>
    );
  }

  return (
    <div className="space-y-1.5 max-h-56 overflow-y-auto">
      {!trimmed && recentFoods.length > 0 ? (
        <>
          <h4 className="nut-section-kicker" style={{ margin: '6px 2px 2px' }}>
            אחרונים
          </h4>
          {recentFoods.map((food) => (
            <FoodRow
              key={`recent-${food.id}`}
              food={food}
              selected={selectedById.get(food.id)}
              reduced={reduced}
              onAddFood={onAddFood}
            />
          ))}
          <h4 className="nut-section-kicker" style={{ margin: '6px 2px 2px' }}>
            כל המזונות
          </h4>
        </>
      ) : null}

      {foods.slice(0, 20).map((food) => (
        <FoodRow
          key={food.id}
          food={food}
          selected={selectedById.get(food.id)}
          reduced={reduced}
          onAddFood={onAddFood}
        />
      ))}

      {foods.length > 20 ? (
        <p className="nut-section-kicker text-center" style={{ margin: '8px 2px 2px' }}>
          מציג{' '}
          <span dir="ltr" className="kinetic-number">
            20
          </span>{' '}
          מתוך{' '}
          <span dir="ltr" className="kinetic-number">
            {foods.length}
          </span>
          . חדדו את החיפוש
        </p>
      ) : null}
    </div>
  );
});
