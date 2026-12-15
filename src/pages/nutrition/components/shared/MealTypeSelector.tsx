import { memo } from 'react';
import { MEAL_TYPE_ICONS, MEAL_TYPE_LABELS } from '../../../../services/nutritionService';
import type { MealType } from '../../../../types';
import '../../nutrition.css';

interface MealTypeSelectorProps {
  /** Currently selected type; when set the matching chip is highlighted. */
  selected?: MealType;
  onSelect: (m: MealType) => void;
  /** 'scroll' = single horizontal scrolling row (Add sheet); 'wrap' = flow-wrap
   *  (preset card quick-pick). */
  layout?: 'scroll' | 'wrap';
}

const MEAL_TYPE_ENTRIES = Object.entries(MEAL_TYPE_LABELS) as [MealType, string][];

/**
 * Meal-type chip selector shared by AddMealModal and MealPresetCard.
 * Chips are 44px tall for touch; the selected chip uses the accent fill.
 */
export const MealTypeSelector = memo(function MealTypeSelector({
  selected,
  onSelect,
  layout = 'scroll',
}: MealTypeSelectorProps) {
  const isScroll = layout === 'scroll';
  return (
    <fieldset className="nut-fieldset">
      <legend className="sr-only">סוג ארוחה</legend>
      <div
        className={
          isScroll ? 'flex gap-2 overflow-x-auto pb-0.5 no-scrollbar' : 'flex gap-2 flex-wrap'
        }
      >
        {MEAL_TYPE_ENTRIES.map(([key, label]) => {
          const Icon = MEAL_TYPE_ICONS[key];
          const isActive = selected === key;
          return (
            <button
              type="button"
              key={key}
              onClick={() => onSelect(key)}
              aria-pressed={selected !== undefined ? isActive : undefined}
              className={`nut-meal-chip focus-ring active:scale-[0.98] motion-reduce:active:scale-100${
                isActive ? ' nut-meal-chip--active' : ''
              }`}
            >
              <Icon size={13} aria-hidden="true" />
              {label}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
});
