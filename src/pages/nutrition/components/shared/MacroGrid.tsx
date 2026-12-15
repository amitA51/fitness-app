import { memo } from 'react';
import { MACRO_COLORS } from '../../../../constants/nutrition';
import type { MacroNutrients } from '../../../../types';
import '../../nutrition.css';

interface MacroGridProps {
  macros: Pick<MacroNutrients, 'calories' | 'protein' | 'carbs' | 'fat'>;
  /** 'inline' = flat justify-around row used for the selected-foods total in
   *  the Add sheet; 'boxed' = 4-up grid of surface tiles used in the library
   *  expand panel. */
  variant?: 'inline' | 'boxed';
}

/**
 * Four-up macro readout (calories/protein/carbs/fat) shared by AddMealModal and
 * FoodLibrary. Colors come from the shared MACRO_COLORS token map; numbers stay
 * isolated LTR with Hebrew units rendered cleanly outside.
 */
export const MacroGrid = memo(function MacroGrid({ macros, variant = 'inline' }: MacroGridProps) {
  const isBoxed = variant === 'boxed';
  const items = [
    {
      key: 'calories',
      num: macros.calories,
      unit: '',
      label: isBoxed ? 'קק״ל' : 'קלוריות',
      color: MACRO_COLORS.calories,
    },
    {
      key: 'protein',
      num: macros.protein,
      unit: 'ג׳',
      label: 'חלבון',
      color: MACRO_COLORS.protein,
    },
    { key: 'carbs', num: macros.carbs, unit: 'ג׳', label: 'פחמימות', color: MACRO_COLORS.carbs },
    { key: 'fat', num: macros.fat, unit: 'ג׳', label: 'שומן', color: MACRO_COLORS.fat },
  ];

  return (
    <div
      className={isBoxed ? 'grid grid-cols-4 gap-2 text-center' : 'flex justify-around text-center'}
    >
      {items.map((m) => (
        <div key={m.key} className={isBoxed ? 'nut-macro-tile' : undefined}>
          <div
            className={`nut-macro-val ${isBoxed ? 'nut-macro-val--boxed' : 'nut-macro-val--inline'}`}
            style={{ color: m.color }}
          >
            <span dir="ltr" className="kinetic-number">
              {m.num}
            </span>
            {m.unit ? <span className="nut-macro-unit"> {m.unit}</span> : null}
          </div>
          <div className="nut-macro-label">{m.label}</div>
        </div>
      ))}
    </div>
  );
});
