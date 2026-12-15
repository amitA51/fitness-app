import { AIError } from '../../../../services/ai/core';
import type { ParsedFoodItem } from '../../../../services/ai/mealParser';
import type { FoodItem } from '../../../../types';

export interface EditableMealItem {
  id: string;
  name: string;
  servingSize: string;
  baseCalories: number;
  baseProtein: number;
  baseCarbs: number;
  baseFat: number;
  baseFiber: number;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber: number;
  multiplier: number;
  verified?: boolean | undefined;
}

export interface MealTotalsSummary {
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
}

export type NumericMacroField = 'calories' | 'protein' | 'carbs' | 'fat';

export const EXAMPLE_MEALS: readonly string[] = [
  '200 גרם חזה עוף, כוס אורז וסלט',
  'שייק חלבון עם בננה ושיבולת שועל',
  '3 ביצים, 2 פרוסות לחם מלא וקוטג׳',
];

export const PORTION_MULTIPLIERS: readonly number[] = [0.5, 1, 1.5, 2];

export const round1 = (value: number): number => Math.round(value * 10) / 10;

export function toEditableItem(item: ParsedFoodItem): EditableMealItem {
  return {
    id: item.id,
    name: item.name,
    servingSize: item.servingSize,
    baseCalories: item.calories,
    baseProtein: item.protein,
    baseCarbs: item.carbs,
    baseFat: item.fat,
    baseFiber: item.fiber,
    calories: item.calories,
    protein: item.protein,
    carbs: item.carbs,
    fat: item.fat,
    fiber: item.fiber,
    multiplier: 1,
    verified: item.verified,
  };
}

export function toFoodItem(item: EditableMealItem): FoodItem {
  return {
    id: item.id,
    name: item.name,
    servingSize: item.servingSize.trim() || 'מנה אחת',
    calories: Math.max(0, Math.round(item.calories)),
    protein: Math.max(0, round1(item.protein)),
    carbs: Math.max(0, round1(item.carbs)),
    fat: Math.max(0, round1(item.fat)),
    fiber: Math.max(0, round1(item.fiber)),
    servings: 1,
  };
}

export function isAbortLike(err: unknown, signal: AbortSignal): boolean {
  if (signal.aborted) return true;
  if (err instanceof AIError && err.code === 'cancelled') return true;
  if (err instanceof Error && err.name === 'AbortError') return true;
  return false;
}

export function applyPortionMultiplier(item: EditableMealItem, mult: number): EditableMealItem {
  return {
    ...item,
    multiplier: mult,
    calories: Math.round(item.baseCalories * mult),
    protein: round1(item.baseProtein * mult),
    carbs: round1(item.baseCarbs * mult),
    fat: round1(item.baseFat * mult),
    fiber: round1(item.baseFiber * mult),
  };
}

export function applyNumericFieldEdit(
  item: EditableMealItem,
  field: NumericMacroField,
  rawValue: string
): EditableMealItem {
  const parsed = rawValue.trim() === '' ? 0 : Number(rawValue);
  if (!Number.isFinite(parsed) || parsed < 0) return item;

  const max = field === 'calories' ? 5000 : 500;
  const clamped =
    field === 'calories' ? Math.round(Math.min(parsed, max)) : round1(Math.min(parsed, max));
  const baseValue = item.multiplier > 0 ? clamped / item.multiplier : clamped;

  if (field === 'calories') return { ...item, calories: clamped, baseCalories: baseValue };
  if (field === 'protein') return { ...item, protein: clamped, baseProtein: baseValue };
  if (field === 'carbs') return { ...item, carbs: clamped, baseCarbs: baseValue };
  return { ...item, fat: clamped, baseFat: baseValue };
}

export function computeMealTotals(items: readonly EditableMealItem[]): MealTotalsSummary {
  return items.reduce<MealTotalsSummary>(
    (acc, item) => ({
      calories: acc.calories + Math.round(item.calories),
      protein: round1(acc.protein + item.protein),
      carbs: round1(acc.carbs + item.carbs),
      fat: round1(acc.fat + item.fat),
    }),
    { calories: 0, protein: 0, carbs: 0, fat: 0 }
  );
}
