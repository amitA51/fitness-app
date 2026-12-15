import { m } from 'framer-motion';
import { Minus, Plus } from 'lucide-react';
import { memo, useMemo } from 'react';
import { useReducedMotion } from '../../../../hooks/useReducedMotion';
import { parseServingSizeGrams } from '../../../../services/barcodeFood';
import { calcFoodMacros } from '../../../../services/nutritionService';
import type { FoodItem } from '../../../../types';
import { MacroGrid } from '../shared/MacroGrid';

const MIN_SERVINGS = 0.1;
const SERVINGS_STEP = 0.1;
const QUICK_MULTIPLIERS = [0.5, 1, 1.5, 2] as const;

const round1 = (n: number): number => Math.round(n * 10) / 10;

interface BarcodeFoundViewProps {
  food: FoodItem;
  servings: number;
  onServingsChange: (nextServings: number) => void;
  onAdd: () => void;
}

export const BarcodeFoundView = memo(function BarcodeFoundView({
  food,
  servings,
  onServingsChange,
  onAdd,
}: BarcodeFoundViewProps) {
  const reduced = useReducedMotion();
  const parsedServing = useMemo(() => parseServingSizeGrams(food.servingSize), [food.servingSize]);
  const scaledMacros = useMemo(() => calcFoodMacros({ ...food, servings }), [food, servings]);

  return (
    <div className="space-y-4">
      <div
        style={{
          backgroundColor: 'var(--fs-surface-2)',
          borderRadius: 'var(--radius-lg)',
          padding: 14,
        }}
      >
        <p
          style={{
            fontFamily: 'var(--font-body)',
            fontSize: 15,
            fontWeight: 600,
            color: 'var(--fs-ink)',
            margin: 0,
          }}
        >
          {food.name}
        </p>
        {food.brand ? (
          <p
            style={{
              fontFamily: 'var(--font-body)',
              fontSize: 12,
              color: 'var(--fs-muted)',
              margin: '2px 0 0',
            }}
          >
            {food.brand}
          </p>
        ) : null}
        <p
          style={{
            fontFamily: 'var(--font-body)',
            fontSize: 12,
            fontWeight: 600,
            color: 'var(--fs-muted)',
            margin: '10px 0 6px',
          }}
        >
          {parsedServing ? (
            <>
              <span dir="ltr" className="kinetic-number">
                {Math.round(servings * parsedServing.amount)}
              </span>{' '}
              {parsedServing.unit === 'מ״ל' ? 'מ״ל' : 'גרם'}
            </>
          ) : (
            <>
              <span dir="ltr" className="kinetic-number">
                {servings}
              </span>{' '}
              × {food.servingSize}
            </>
          )}
        </p>
        <MacroGrid macros={scaledMacros} variant="inline" />
      </div>

      <div className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <span
            id="barcode-servings-label"
            style={{
              fontFamily: 'var(--font-body)',
              fontSize: 13,
              fontWeight: 600,
              color: 'var(--fs-ink)',
            }}
          >
            כמות מנות (מנה = {food.servingSize})
          </span>
          <fieldset className="nut-fieldset" aria-labelledby="barcode-servings-label">
            <legend className="sr-only">כמות מנות</legend>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() =>
                  onServingsChange(Math.max(MIN_SERVINGS, round1(servings - SERVINGS_STEP)))
                }
                className="nut-stepper-btn focus-ring"
                aria-label="הפחתת עשירית מנה"
              >
                <Minus size={15} aria-hidden="true" />
              </button>
              <input
                type="number"
                inputMode="decimal"
                dir="ltr"
                min={MIN_SERVINGS}
                max={99}
                step={SERVINGS_STEP}
                value={servings}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  if (Number.isFinite(val) && val > 0) {
                    onServingsChange(Math.min(99, Math.max(MIN_SERVINGS, round1(val))));
                  }
                }}
                aria-label="כמות מנות"
                className="nut-stepper-input nut-stepper-input--surface2 kinetic-number focus-ring"
              />
              <button
                type="button"
                onClick={() => onServingsChange(Math.min(99, round1(servings + SERVINGS_STEP)))}
                className="nut-stepper-btn focus-ring"
                aria-label="הוספת עשירית מנה"
              >
                <Plus size={15} aria-hidden="true" />
              </button>
            </div>
          </fieldset>
        </div>

        <div className="flex items-center gap-2">
          {QUICK_MULTIPLIERS.map((mult) => {
            const active = Math.abs(servings - mult) < 0.01;
            return (
              <button
                key={mult}
                type="button"
                onClick={() => onServingsChange(mult)}
                aria-pressed={active}
                dir="ltr"
                className={`nut-mult-chip focus-ring flex-1 kinetic-number${
                  active ? ' nut-mult-chip--active' : ''
                }`}
              >
                ×{mult}
              </button>
            );
          })}
        </div>
      </div>

      <m.button
        type="button"
        onClick={onAdd}
        whileTap={reduced ? undefined : { scale: 0.98 }}
        className="nut-sheet-cta nut-sheet-cta--accent focus-ring"
      >
        הוספה
      </m.button>
    </div>
  );
});
