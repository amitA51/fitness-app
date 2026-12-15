import {
  Apple,
  Coffee,
  Dumbbell,
  type LucideIcon,
  Salad,
  UtensilsCrossed,
  Zap,
} from 'lucide-react';
import { isSupabaseConfigured } from '../lib/supabase';
import type { FoodItem, MacroNutrients, MealEntry, MealType } from '../types';
import { toLocalDateStr, todayStr } from '../utils/dateUtils';
import { generateId } from '../utils/id';
import { KCAL_PER_GRAM, kcalFromMacros } from '../utils/nutritionMath';
import { readJsonStorage, writeJsonStorage } from '../utils/safeJson';
import { emitNutritionUpdated } from './dataEvents';
import { STORES, dbDelete, dbGetByRange, dbPut } from './indexedDBCore';
import { mirrorLocalKey } from './localStateMirror';
import { FOOD_LIBRARY, MEAL_PRESETS, type MealPreset } from './nutritionData';
import { queueMutation } from './offlineQueue';
import { clearUnsyncedRecordMarker, markRecordUnsynced } from './sessionDb';
import { resolveCurrentUserOrNull } from './supabaseAuth';
import { deleteCloudNutritionLog, syncNutritionLog } from './supabaseSync';
import { syncWithRetry } from './syncEngine';

// Re-exported so existing importers (MealPresetCard, useNutritionData) keep
// importing the MealPreset type from this module unchanged.
export type { MealPreset };

export const DEFAULT_MACRO_GOALS: MacroNutrients = {
  calories: 2500,
  protein: 150,
  carbs: 300,
  fat: 80,
};

/** localStorage key shared with Settings for the user's manual macro goals. */
export const NUTRITION_GOALS_KEY = 'nutrition_goals';

/** localStorage key for user-saved reusable meal templates (cloud-mirrored). */
export const MEAL_TEMPLATES_KEY = 'sparkos_meal_templates';

/** Event broadcast whenever saved meal templates change in this tab. */
export const MEAL_TEMPLATES_UPDATED_EVENT = 'meal-templates-updated';

/** Backwards-compatible stored shape for nutrition_goals, supporting training/rest cycling. */
export interface StoredNutritionGoals extends MacroNutrients {
  cyclingEnabled?: boolean;
  restDay?: MacroNutrients;
}

export interface ParsedNutritionGoalsConfig {
  training: MacroNutrients;
  cyclingEnabled: boolean;
  restDay: MacroNutrients | null;
}

export interface SavedMealTemplate {
  id: string;
  name: string;
  defaultMealType: MealType;
  foods: FoodItem[];
  createdAt: string;
}

const round1 = (value: number): number => Math.round(value * 10) / 10;

const HE_TIME_FORMATTER = new Intl.DateTimeFormat('he-IL', {
  hour: '2-digit',
  minute: '2-digit',
});

const formatNowTimeHe = (): string => HE_TIME_FORMATTER.format(new Date());

const FOOD_BY_ID: ReadonlyMap<string, FoodItem> = new Map(FOOD_LIBRARY.map((f) => [f.id, f]));
const PRESET_BY_ID: ReadonlyMap<string, MealPreset> = new Map(MEAL_PRESETS.map((p) => [p.id, p]));

const normalizeSearchText = (text: string): string =>
  text.toLowerCase().replace(/׳/g, "'").replace(/״/g, '"').trim();

/**
 * Compute suggested rest-day macro targets from training-day goals:
 * keeps protein identical and reduces carbs & calories by 15%.
 */
export function computeSuggestedRestDayMacros(training: MacroNutrients): MacroNutrients {
  return {
    calories: Math.max(0, Math.round(training.calories * 0.85)),
    protein: Math.max(0, Math.round(training.protein)),
    carbs: Math.max(0, Math.round(training.carbs * 0.85)),
    fat: Math.max(0, Math.round(training.fat)),
  };
}

/**
 * Read the user's saved macro goals + optional cycling config from localStorage.
 * Falls back cleanly to DEFAULT_MACRO_GOALS for missing/invalid fields.
 */
export function readStoredNutritionGoals(): ParsedNutritionGoalsConfig {
  const fallback: ParsedNutritionGoalsConfig = {
    training: { ...DEFAULT_MACRO_GOALS },
    cyclingEnabled: false,
    restDay: null,
  };
  if (typeof window === 'undefined') return fallback;
  const parsed = readJsonStorage<Partial<StoredNutritionGoals> | null>(NUTRITION_GOALS_KEY, null);
  if (!parsed || typeof parsed !== 'object') return fallback;

  const pick = (v: unknown, def: number): number =>
    typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : def;

  const training: MacroNutrients = {
    calories: pick(parsed.calories, DEFAULT_MACRO_GOALS.calories),
    protein: pick(parsed.protein, DEFAULT_MACRO_GOALS.protein),
    carbs: pick(parsed.carbs, DEFAULT_MACRO_GOALS.carbs),
    fat: pick(parsed.fat, DEFAULT_MACRO_GOALS.fat),
  };

  const cyclingEnabled = parsed.cyclingEnabled === true;
  const rawRest = parsed.restDay;
  let restDay: MacroNutrients | null = null;
  if (rawRest && typeof rawRest === 'object') {
    const suggested = computeSuggestedRestDayMacros(training);
    restDay = {
      calories: pick(rawRest.calories, suggested.calories),
      protein: pick(rawRest.protein, suggested.protein),
      carbs:
        typeof rawRest.carbs === 'number' && Number.isFinite(rawRest.carbs) && rawRest.carbs >= 0
          ? rawRest.carbs
          : suggested.carbs,
      fat:
        typeof rawRest.fat === 'number' && Number.isFinite(rawRest.fat) && rawRest.fat >= 0
          ? rawRest.fat
          : suggested.fat,
    };
  }

  return { training, cyclingEnabled, restDay };
}

/**
 * Persist the user's macro goals to the SAME localStorage key Settings uses and
 * broadcast the SAME `settings-updated` event, so every existing listener
 * (nutrition hook, settings screen) stays in sync from a single write path.
 * Preserves backwards compatibility: cycling fields are written only when supplied.
 */
export function saveNutritionGoals(goals: StoredNutritionGoals): void {
  const payload: StoredNutritionGoals = {
    calories: goals.calories,
    protein: goals.protein,
    carbs: goals.carbs,
    fat: goals.fat,
  };
  if (typeof goals.cyclingEnabled === 'boolean') {
    payload.cyclingEnabled = goals.cyclingEnabled;
  }
  if (goals.restDay) {
    payload.restDay = {
      calories: goals.restDay.calories,
      protein: goals.restDay.protein,
      carbs: goals.restDay.carbs,
      fat: goals.restDay.fat,
    };
  }
  writeJsonStorage(NUTRITION_GOALS_KEY, payload);
  // Back the goals up to the cloud. They were localStorage-only AND wiped on an
  // account switch, so the targets the whole nutrition screen compares against
  // were unrecoverable. See services/localStateMirror.
  mirrorLocalKey(NUTRITION_GOALS_KEY);
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('settings-updated'));
  }
}

/**
 * Single source of truth for summing a list of foods into macro totals.
 * Rounds each food's contribution AND accumulated sums consistently (calories
 * to integer, macros to one decimal) so float drift never reaches the UI.
 */
export function calcMacroTotals(foods: FoodItem[]): MacroNutrients {
  return foods.reduce<MacroNutrients>(
    (acc, f) => ({
      calories: Math.round(acc.calories + Math.round(f.calories * f.servings)),
      protein: round1(acc.protein + round1(f.protein * f.servings)),
      carbs: round1(acc.carbs + round1(f.carbs * f.servings)),
      fat: round1(acc.fat + round1(f.fat * f.servings)),
      fiber: round1((acc.fiber ?? 0) + round1((f.fiber ?? 0) * f.servings)),
    }),
    { calories: 0, protein: 0, carbs: 0, fat: 0, fiber: 0 }
  );
}

/**
 * Sum macro totals across a list of meal entries. Used for per-meal-type group
 * summaries and daily totals so the math matches calcMacroTotals' rounding.
 */
export function sumEntryMacros(entries: MealEntry[]): MacroNutrients {
  return entries.reduce<MacroNutrients>(
    (acc, e) => ({
      calories: Math.round(acc.calories + (e.totalMacros?.calories ?? 0)),
      protein: round1(acc.protein + (e.totalMacros?.protein ?? 0)),
      carbs: round1(acc.carbs + (e.totalMacros?.carbs ?? 0)),
      fat: round1(acc.fat + (e.totalMacros?.fat ?? 0)),
      fiber: round1((acc.fiber ?? 0) + (e.totalMacros?.fiber ?? 0)),
    }),
    { calories: 0, protein: 0, carbs: 0, fat: 0, fiber: 0 }
  );
}

export function getFoodLibrary(): FoodItem[] {
  return FOOD_LIBRARY;
}

export function getMealPresets(): MealPreset[] {
  return MEAL_PRESETS;
}

export function searchFoods(query: string): FoodItem[] {
  const q = normalizeSearchText(query);
  if (!q) return FOOD_LIBRARY;
  return FOOD_LIBRARY.filter((f) => normalizeSearchText(f.name).includes(q));
}

export async function addFoodFromPreset(
  presetId: string,
  mealType: MealType,
  date: string = todayStr()
): Promise<MealEntry | null> {
  const preset = PRESET_BY_ID.get(presetId);
  if (!preset) return null;

  const foods: FoodItem[] = [];
  for (const m of preset.meals) {
    const food = FOOD_BY_ID.get(m.foodId);
    if (food) foods.push({ ...food, servings: m.servings });
  }

  const totalMacros = calcMacroTotals(foods);
  const mealEntry: MealEntry = {
    // Entry id must be a UUID: cloud nutrition_logs.id is uuid and PostgREST
    // rejects `meal-...` ids with 22P02. Inner meal ids live inside the jsonb
    // `meals` column, so they may keep the prefixed format.
    id: crypto.randomUUID?.() || generateId('meal'),
    date,
    name: preset.name,
    meals: [
      {
        id: generateId('meal'),
        name: mealType,
        foods,
        time: formatNowTimeHe(),
        totalMacros,
      },
    ],
    totalMacros,
    notes: '',
    createdAt: new Date().toISOString(),
  };

  await dbPut(STORES.NUTRITION_LOGS, mealEntry);
  emitNutritionUpdated();

  // Pass the canonical MealEntry directly (preserving name, foods[], and
  // 1-decimal totalMacros including fiber) — toNutritionRow shapes both the
  // flat integer columns and the rich JSONB payload.
  // Deliberately off the caller's critical path — the UI only waits for the
  // local write. Every branch below either confirms the cloud write or hands
  // the payload to the queue.
  void (async () => {
    if (!isSupabaseConfigured()) return;

    // Ledger FIRST (services/sessionDb), so the meal is countable by the
    // sign-out guard and the offline indicator from this instant on.
    await markRecordUnsynced(STORES.NUTRITION_LOGS, mealEntry.id);

    const user = await resolveCurrentUserOrNull();

    if (user) {
      const synced = await syncWithRetry(
        () => syncNutritionLog(user.id, mealEntry),
        `addMealEntryFromPreset:${mealEntry.id}`,
        3,
        { type: 'nutrition:update', payload: mealEntry }
      );
      if (synced) await clearUnsyncedRecordMarker(STORES.NUTRITION_LOGS, mealEntry.id);
    } else {
      await queueMutation('nutrition:update', mealEntry);
    }
  })();

  return mealEntry;
}

export async function addMealEntry(entry: Omit<MealEntry, 'id' | 'createdAt'>): Promise<MealEntry> {
  const newEntry: MealEntry = {
    ...entry,
    // UUID — cloud nutrition_logs.id is uuid (see addFoodFromPreset).
    id: crypto.randomUUID?.() || generateId('meal'),
    createdAt: new Date().toISOString(),
  };
  await dbPut(STORES.NUTRITION_LOGS, newEntry);
  emitNutritionUpdated();

  if (isSupabaseConfigured()) {
    const user = await resolveCurrentUserOrNull();
    await markRecordUnsynced(STORES.NUTRITION_LOGS, newEntry.id);

    if (user) {
      void syncWithRetry(
        () => syncNutritionLog(user.id, newEntry),
        `addMealEntry:${newEntry.id}`,
        3,
        { type: 'nutrition:update', payload: newEntry }
      ).then((synced) => {
        if (synced) void clearUnsyncedRecordMarker(STORES.NUTRITION_LOGS, newEntry.id);
      });
    } else {
      // Same fix as saveWorkoutSession: this enqueue used to be reachable only
      // with a resolved user, so a meal logged during a failed token refresh was
      // written locally and never scheduled to push.
      await queueMutation('nutrition:update', newEntry);
    }
  }

  return newEntry;
}

export async function updateMealEntry(entry: MealEntry): Promise<void> {
  const updatedEntry: MealEntry & { updatedAt: string } = {
    ...entry,
    updatedAt: new Date().toISOString(),
  };
  await dbPut(STORES.NUTRITION_LOGS, updatedEntry);
  emitNutritionUpdated();

  if (isSupabaseConfigured()) {
    const user = await resolveCurrentUserOrNull();
    await markRecordUnsynced(STORES.NUTRITION_LOGS, updatedEntry.id);

    if (user) {
      void syncWithRetry(
        () => syncNutritionLog(user.id, updatedEntry),
        `updateMealEntry:${updatedEntry.id}`,
        3,
        { type: 'nutrition:update', payload: updatedEntry }
      ).then((synced) => {
        if (synced) void clearUnsyncedRecordMarker(STORES.NUTRITION_LOGS, updatedEntry.id);
      });
    } else {
      await queueMutation('nutrition:update', updatedEntry);
    }
  }
}

export async function deleteMealEntry(id: string): Promise<void> {
  await dbDelete(STORES.NUTRITION_LOGS, id);
  emitNutritionUpdated();
  // The local row is gone, so it is no longer a meal that can be lost.
  await clearUnsyncedRecordMarker(STORES.NUTRITION_LOGS, id);

  if (isSupabaseConfigured()) {
    const user = await resolveCurrentUserOrNull();
    if (user) {
      void syncWithRetry(() => deleteCloudNutritionLog(user.id, id), `deleteMealEntry:${id}`, 3, {
        type: 'nutrition:delete',
        payload: id,
      });
    } else {
      // The DELETE half of the same asymmetry: the local row is hard-deleted
      // above regardless of auth, while the cloud tombstone used to be reachable
      // only with a resolved user. With a null user the deletion existed on this
      // device only, and the next pull RESURRECTED the meal the user deleted.
      await queueMutation('nutrition:delete', id);
    }
  }
}

/**
 * Copy a single meal entry onto `toDate` (optionally changing its mealType slot).
 * Mints fresh inner meal ids + entry UUID via `addMealEntry` so cloud sync works cleanly.
 */
export async function copyMealToDate(
  entry: MealEntry,
  toDate: string,
  mealType?: MealType
): Promise<MealEntry> {
  const nowTime = formatNowTimeHe();
  const clonedMeals = entry.meals.map((meal) => {
    const clonedFoods = meal.foods.map((f) => ({ ...f }));
    const mealMacros =
      clonedFoods.length > 0 ? calcMacroTotals(clonedFoods) : { ...meal.totalMacros };
    return {
      id: generateId('meal'),
      name: mealType ?? meal.name,
      foods: clonedFoods,
      time: nowTime,
      totalMacros: mealMacros,
    };
  });
  const totalMacros =
    clonedMeals.length > 0
      ? clonedMeals.reduce<MacroNutrients>(
          (acc, m) => ({
            calories: Math.round(acc.calories + m.totalMacros.calories),
            protein: round1(acc.protein + m.totalMacros.protein),
            carbs: round1(acc.carbs + m.totalMacros.carbs),
            fat: round1(acc.fat + m.totalMacros.fat),
            fiber: round1((acc.fiber ?? 0) + (m.totalMacros.fiber ?? 0)),
          }),
          { calories: 0, protein: 0, carbs: 0, fat: 0, fiber: 0 }
        )
      : { ...entry.totalMacros };

  return addMealEntry({
    date: toDate,
    name: entry.name,
    meals: clonedMeals,
    totalMacros,
    notes: entry.notes,
  });
}

/**
 * Copy every meal logged on `fromDate` onto `toDate` (indexed lookup on `date`).
 */
export async function copyDayMeals(fromDate: string, toDate: string): Promise<MealEntry[]> {
  const source = await getMealEntriesByDate(fromDate);
  if (source.length === 0) return [];
  return Promise.all(source.map((entry) => copyMealToDate(entry, toDate)));
}

// ── User-saved meal templates ───────────────────────────────────────────────

function broadcastMealTemplatesUpdated(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(MEAL_TEMPLATES_UPDATED_EVENT));
  }
}

export function getSavedMealTemplates(): SavedMealTemplate[] {
  if (typeof window === 'undefined') return [];
  const raw = readJsonStorage<unknown>(MEAL_TEMPLATES_KEY, []);
  if (!Array.isArray(raw)) return [];
  return raw.filter(
    (item): item is SavedMealTemplate =>
      Boolean(item) &&
      typeof item === 'object' &&
      typeof (item as SavedMealTemplate).id === 'string' &&
      typeof (item as SavedMealTemplate).name === 'string' &&
      Array.isArray((item as SavedMealTemplate).foods)
  );
}

export function saveMealTemplate(input: {
  name: string;
  defaultMealType: MealType;
  foods: FoodItem[];
}): SavedMealTemplate {
  const trimmedName = input.name.trim() || input.foods[0]?.name || 'ארוחה שמורה';
  const template: SavedMealTemplate = {
    id: crypto.randomUUID?.() || generateId('tpl'),
    name: trimmedName,
    defaultMealType: input.defaultMealType,
    foods: input.foods.map((f) => ({ ...f })),
    createdAt: new Date().toISOString(),
  };
  const next = [template, ...getSavedMealTemplates()];
  writeJsonStorage(MEAL_TEMPLATES_KEY, next);
  mirrorLocalKey(MEAL_TEMPLATES_KEY);
  broadcastMealTemplatesUpdated();
  return template;
}

export function deleteMealTemplate(id: string): void {
  const next = getSavedMealTemplates().filter((t) => t.id !== id);
  writeJsonStorage(MEAL_TEMPLATES_KEY, next);
  mirrorLocalKey(MEAL_TEMPLATES_KEY);
  broadcastMealTemplatesUpdated();
}

export async function addMealFromTemplate(
  template: SavedMealTemplate,
  mealType: MealType = template.defaultMealType,
  date: string = todayStr()
): Promise<MealEntry> {
  const foods = template.foods.map((f) => ({ ...f }));
  const totalMacros = calcMacroTotals(foods);
  return addMealEntry({
    date,
    name: template.name,
    meals: [
      {
        id: generateId('meal'),
        name: mealType,
        foods,
        time: formatNowTimeHe(),
        totalMacros,
      },
    ],
    totalMacros,
    notes: '',
  });
}

export async function getMealEntriesByDate(date: string): Promise<MealEntry[]> {
  return dbGetByRange<MealEntry>(STORES.NUTRITION_LOGS, 'date', date, date);
}

export async function getMealEntriesByDateRange(
  startDate: string,
  endDate: string
): Promise<MealEntry[]> {
  return dbGetByRange<MealEntry>(STORES.NUTRITION_LOGS, 'date', startDate, endDate);
}

export async function getTodayMealEntries(): Promise<MealEntry[]> {
  return getMealEntriesByDate(todayStr());
}

export async function getDailyMacros(date: string): Promise<MacroNutrients> {
  const entries = await getMealEntriesByDate(date);
  return sumEntryMacros(entries);
}

export async function getTodayMacros(): Promise<MacroNutrients> {
  return getDailyMacros(todayStr());
}

export function getMacroPercentages(macros: MacroNutrients): {
  proteinPct: number;
  carbsPct: number;
  fatPct: number;
} {
  const totalCaloriesFromMacros = kcalFromMacros(macros.protein, macros.carbs, macros.fat);
  if (totalCaloriesFromMacros === 0) return { proteinPct: 0, carbsPct: 0, fatPct: 0 };
  return {
    proteinPct: Math.round(
      ((macros.protein * KCAL_PER_GRAM.protein) / totalCaloriesFromMacros) * 100
    ),
    carbsPct: Math.round(((macros.carbs * KCAL_PER_GRAM.carbs) / totalCaloriesFromMacros) * 100),
    fatPct: Math.round(((macros.fat * KCAL_PER_GRAM.fat) / totalCaloriesFromMacros) * 100),
  };
}

export interface DailyNutritionSummary {
  date: string;
  macros: MacroNutrients;
  mealCount: number;
  macroPercentages: { proteinPct: number; carbsPct: number; fatPct: number };
}

export async function getWeeklyNutritionSummary(): Promise<DailyNutritionSummary[]> {
  const today = new Date();
  const dates: string[] = [];
  for (let i = 6; i >= 0; i--) {
    const date = new Date(today);
    date.setDate(date.getDate() - i);
    dates.push(toLocalDateStr(date));
  }

  const allEntries = await dbGetByRange<MealEntry>(
    STORES.NUTRITION_LOGS,
    'date',
    dates[0] ?? '',
    dates[dates.length - 1] ?? ''
  );
  const entriesByDate = new Map<string, MealEntry[]>();
  for (const entry of allEntries) {
    const existing = entriesByDate.get(entry.date) ?? [];
    existing.push(entry);
    entriesByDate.set(entry.date, existing);
  }

  return dates.map((dateStr) => {
    const entries = entriesByDate.get(dateStr) ?? [];
    const macros = sumEntryMacros(entries);
    return {
      date: dateStr,
      macros,
      mealCount: entries.length,
      macroPercentages: getMacroPercentages(macros),
    };
  });
}

export function createQuickMeal(
  mealType: MealType,
  foods: FoodItem[],
  date: string = todayStr()
): MealEntry {
  const totalMacros = calcMacroTotals(foods);
  // Name the entry after its foods (first food + count) rather than the meal
  // type, so the card title doesn't duplicate the meal-type eyebrow/group header.
  const firstFood = foods[0]?.name ?? MEAL_TYPE_LABELS[mealType];
  const name = foods.length > 1 ? `${firstFood} +${foods.length - 1}` : firstFood;
  return {
    // UUID — cloud nutrition_logs.id is uuid (see addFoodFromPreset).
    id: crypto.randomUUID?.() || generateId('meal'),
    date,
    name,
    meals: [
      {
        id: generateId('meal'),
        name: mealType,
        foods,
        time: formatNowTimeHe(),
        totalMacros,
      },
    ],
    totalMacros,
    notes: '',
    createdAt: new Date().toISOString(),
  };
}

export const MEAL_TYPE_LABELS: Record<MealType, string> = {
  breakfast: 'ארוחת בוקר',
  lunch: 'ארוחת צהריים',
  dinner: 'ארוחת ערב',
  snack: 'חטיף',
  'pre-workout': 'לפני אימון',
  'post-workout': 'אחרי אימון',
};

export const MEAL_TYPE_ICONS: Record<MealType, LucideIcon> = {
  breakfast: Coffee,
  lunch: Salad,
  dinner: UtensilsCrossed,
  snack: Apple,
  'pre-workout': Dumbbell,
  'post-workout': Zap,
};

export function calcFoodMacros(food: FoodItem): MacroNutrients {
  return {
    calories: Math.round(food.calories * food.servings),
    protein: Math.round(food.protein * food.servings * 10) / 10,
    carbs: Math.round(food.carbs * food.servings * 10) / 10,
    fat: Math.round(food.fat * food.servings * 10) / 10,
    fiber: Math.round((food.fiber ?? 0) * food.servings * 10) / 10,
  };
}
