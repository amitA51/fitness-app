// ============================================================================
// recentFoods — localStorage memory of the last logged food ids.
// ============================================================================
// Feeds the "אחרונים" shelf at the top of AddMealModal so repeat meals don't
// cost a full search every time. Most-recent-first, deduped, capped at 10.

import { getFoodLibrary } from '../../services/nutritionService';
import type { FoodItem } from '../../types';
import { readJsonStorage, writeJsonStorage } from '../../utils/safeJson';

const STORAGE_KEY = 'sparkos_recent_food_ids';
const MAX_RECENT = 10;

// ── Scanned-product cache ───────────────────────────────────────────────────
// Resolved barcode lookups (Open Food Facts) keyed by barcode. Lets re-scanned
// products short-circuit a full OFF round-trip when offline/slow, and lets the
// "אחרונים" shelf resolve `off-<barcode>` ids that aren't in the static library.
// localStorage only — no DB, no new deps.

const SCAN_CACHE_KEY = 'sparkos_scanned_food_cache';
const MAX_SCAN_CACHE = 50;

// ── AI / custom food cache ──────────────────────────────────────────────────
// AI-parsed items (`ai-meal-*`) and any non-library foods are cached by id so
// recording them in "אחרונים" resolves them back into tappable FoodItems instead
// of silently dropping them and evicting real recents.
const AI_CACHE_KEY = 'sparkos_ai_food_cache';
const MAX_AI_CACHE = 50;

/** Read a FoodItem cache map; tolerant of corrupt/missing JSON. */
function readFoodCache(storageKey: string): Record<string, FoodItem> {
  const raw = readJsonStorage<unknown>(storageKey, {});
  return raw && typeof raw === 'object' && !Array.isArray(raw)
    ? (raw as Record<string, FoodItem>)
    : {};
}

function writeFoodCacheEntry(
  storageKey: string,
  maxEntries: number,
  key: string,
  food: FoodItem
): void {
  const cache = readFoodCache(storageKey);
  // Re-insert at the end without mutating via `delete` so newest survives cap.
  const entries = Object.entries(cache).filter(([k]) => k !== key);
  entries.push([key, food]);
  const capped = entries.slice(Math.max(0, entries.length - maxEntries));
  writeJsonStorage(storageKey, Object.fromEntries(capped));
}

/** Persist a resolved scanned product, capped to the most-recent MAX_SCAN_CACHE. */
export function cacheScannedFood(barcode: string, food: FoodItem): void {
  if (!barcode) return;
  writeFoodCacheEntry(SCAN_CACHE_KEY, MAX_SCAN_CACHE, barcode, food);
}

/** Look up a previously scanned product by barcode (null when uncached). */
export function getCachedScannedFood(barcode: string): FoodItem | null {
  return readFoodCache(SCAN_CACHE_KEY)[barcode] ?? null;
}

/** Persist an AI-parsed or custom FoodItem so it stays resolvable in "אחרונים". */
export function cacheAiFood(food: FoodItem): void {
  if (!food?.id) return;
  writeFoodCacheEntry(AI_CACHE_KEY, MAX_AI_CACHE, food.id, { ...food, servings: 1 });
}

/** Cache any AI/custom foods not already in the static food library or scan cache. */
export function cacheCustomFoods(foods: readonly FoodItem[]): void {
  if (foods.length === 0) return;
  const libraryIds = new Set(getFoodLibrary().map((f) => f.id));
  const scanCache = readFoodCache(SCAN_CACHE_KEY);
  const scannedIds = new Set(Object.values(scanCache).map((f) => f.id));
  for (const food of foods) {
    if (!food?.id || libraryIds.has(food.id) || scannedIds.has(food.id)) continue;
    cacheAiFood(food);
  }
}

export function getRecentFoodIds(): string[] {
  const stored = readJsonStorage<unknown>(STORAGE_KEY, []);
  if (!Array.isArray(stored)) return [];
  return stored.filter((id): id is string => typeof id === 'string');
}

/** Prepend the just-logged food ids (most-recent-first, deduped, capped). */
export function recordRecentFoods(foodIds: string[]): void {
  if (foodIds.length === 0) return;
  const deduped = [...new Set([...foodIds, ...getRecentFoodIds()])].slice(0, MAX_RECENT);
  writeJsonStorage(STORAGE_KEY, deduped);
}

/**
 * Resolve stored ids against the live library, scanned-product cache, AND the
 * AI/custom food cache so re-scanned barcode products (`off-<barcode>`) and
 * AI-parsed meals (`ai-meal-*`) appear in "אחרונים". Stale ids that match none
 * of the sources drop out silently.
 */
export function getRecentFoods(): FoodItem[] {
  const library = getFoodLibrary();
  const scanCache = readFoodCache(SCAN_CACHE_KEY);
  const aiCache = readFoodCache(AI_CACHE_KEY);
  const byId = new Map<string, FoodItem>();
  for (const food of library) byId.set(food.id, food);
  // Scanned products are keyed by barcode in the cache but carry id `off-<code>`.
  for (const food of Object.values(scanCache)) byId.set(food.id, food);
  for (const food of Object.values(aiCache)) byId.set(food.id, food);
  const result: FoodItem[] = [];
  for (const id of getRecentFoodIds()) {
    const found = byId.get(id);
    if (found !== undefined) result.push(found);
  }
  return result;
}
