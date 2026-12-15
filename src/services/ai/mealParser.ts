// ============================================================================
// AI Meal Parser — turns a free-text Hebrew/English meal description into
// structured FoodItem estimates via the existing ai-chat Edge Function.
// ============================================================================
// Never runs silently: callers MUST gate on hasAiShareConsent('nutrition')
// (App Store 5.1.2(i)) and render AiAnswerFooter (Play generative-AI policy).
// Output is strictly validated, reconciled against Atwater energy math, and
// hybrid-grounded against FOOD_LIBRARY (+ recent scanned foods) so common
// Israeli staples snap to verified macros instead of LLM variance.

import { getRecentFoods } from '../../pages/nutrition/recentFoods';
import type { FoodItem } from '../../types';
import { kcalFromMacros } from '../../utils/nutritionMath';
import { FOOD_LIBRARY } from '../nutritionData';
import { AIError, type ChatMessage, LocalFallbackProvider, getAIProvider } from './core';

export const MEAL_DESCRIPTION_MAX_CHARS = 500;
const MAX_PARSED_ITEMS = 12;
const ATWATER_DIVERGENCE_THRESHOLD = 0.25;

const SYSTEM_PROMPT = [
  'אתה תזונאי ספורט שממיר תיאור ארוחה בעברית או באנגלית לרשימת רכיבים עם הערכת ערכים תזונתיים.',
  'החזר JSON תקני בלבד — בלי הקדמות, בלי הסברים ובלי markdown.',
  'המבנה המדויק:',
  '{"items":[{"name":"שם המזון בעברית","servingSize":"כמות משוערת (למשל 200 גרם / כוס / כף)","calories":330,"protein":62,"carbs":0,"fat":7,"fiber":0}]}',
  'כללים:',
  '- פרק כל רכיב בארוחה לפריט נפרד.',
  '- השתמש בערכים תזונתיים ריאליים למוצרים נפוצים בישראל.',
  '- כל הערכים המספריים הם למנה שצוינה בתיאור (לא ל-100 גרם, אלא אם המשתמש ציין 100 גרם).',
  '- אם הכמות לא צוינה, הנח מנה סטנדרטית וציין אותה ב-servingSize.',
  '- אם הקלט לא מתאר אוכל או שתייה, החזר {"items":[]}.',
].join('\n');

export interface ParsedFoodItem extends FoodItem {
  /** True when macros were snapped to a verified food library / recent entry. */
  verified?: boolean;
}

export interface ParsedMealResult {
  items: ParsedFoodItem[];
  /** Raw model text passed to AiAnswerFooter for user reporting. */
  rawAnswer: string;
}

export interface ParseMealOptions {
  signal?: AbortSignal;
}

const clamp = (value: unknown, max: number): number => {
  if (typeof value === 'boolean' || value === null || value === undefined) return 0;
  const n =
    typeof value === 'number'
      ? value
      : typeof value === 'string' && value.trim() !== ''
        ? Number(value.trim())
        : Number.NaN;
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.min(n, max);
};

const round1 = (n: number): number => Math.round(n * 10) / 10;

// Preparation/cooking adjectives that do not change the base food's verified
// macro table (e.g. "חזה עוף צלוי" → "חזה עוף", "סלמון אפוי" → "סלמון").
const PREP_STOPWORDS = new Set([
  'מבושל',
  'מבושלת',
  'מבושלים',
  'צלוי',
  'צלויה',
  'צלויים',
  'אפוי',
  'אפויה',
  'אפויים',
  'בגריל',
  'מאודה',
  'מאודים',
  'טרי',
  'טרייה',
  'טריה',
  'טריים',
  'פילה',
  'חתוך',
  'חתוכה',
  'פרוס',
  'פרוסה',
  'קלוי',
  'קלויים',
  'טבעי',
  'טבעיים',
  'נקי',
  'רזה',
]);

const PERCENT_RE = /\d+(?:\.\d+)?%/g;
const GRAMS_RE =
  /(?:^|[^\d.])(\d+(?:\.\d+)?)\s*(?:גרם|גר['׳״"]?|ג['׳״"]?(?=$|[\s,.)/-])|grams?|gr\.?|g(?=$|[\s,.)/-]))/i;

function normalizeFoodText(value: string): string {
  return value
    .toLowerCase()
    .replace(/[׳’‘`]/g, "'")
    .replace(/[״“”]/g, '"')
    .replace(/[-–—_,./()]/g, ' ')
    .replace(/['"]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractPercentTokens(value: string): string[] {
  return (value.match(PERCENT_RE) ?? []).sort();
}

function extractCoreTokens(normalized: string): string[] {
  return normalized.split(' ').filter((token) => token.length > 0 && !PREP_STOPWORDS.has(token));
}

function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (a.length === 0) return b.length;
  if (b.length === 0) return a.length;

  const prev = new Array<number>(b.length + 1);
  const curr = new Array<number>(b.length + 1);
  for (let j = 0; j <= b.length; j++) prev[j] = j;

  for (let i = 1; i <= a.length; i++) {
    curr[0] = i;
    const ca = a.charCodeAt(i - 1);
    for (let j = 1; j <= b.length; j++) {
      const cost = ca === b.charCodeAt(j - 1) ? 0 : 1;
      curr[j] = Math.min((prev[j] ?? 0) + 1, (curr[j - 1] ?? 0) + 1, (prev[j - 1] ?? 0) + cost);
    }
    for (let j = 0; j <= b.length; j++) prev[j] = curr[j] ?? 0;
  }
  return prev[b.length] ?? 0;
}

/**
 * Parse a gram weight out of a Hebrew/English serving description
 * (e.g. "200 גרם", "100ג", "150g", "כוס (180 גרם)"). Returns null if no gram
 * quantity is present or the value is out of realistic bounds.
 */
export function parseGramsFromServing(servingSize: string): number | null {
  const match = servingSize.match(GRAMS_RE);
  if (!match?.[1]) return null;
  const grams = Number(match[1]);
  if (!Number.isFinite(grams) || grams <= 0 || grams > 5000) return null;
  return grams;
}

/**
 * Score how closely a parsed food name matches a verified library candidate.
 * Returns a confidence in [0, 1]; anything >= 0.82 is considered a strong match.
 */
function scoreFoodMatch(parsedName: string, candidateName: string): number {
  const normParsed = normalizeFoodText(parsedName);
  const normCand = normalizeFoodText(candidateName);
  if (!normParsed || !normCand) return 0;

  // Fat-percentage guard: "קוטג׳ 5%" must never snap to "קוטג׳ 9%", and a bare
  // "קוטג׳" must not silently snap to 9% fat cottage either.
  const parsedPcts = extractPercentTokens(normParsed);
  const candPcts = extractPercentTokens(normCand);
  if (candPcts.length > 0 && parsedPcts.join(',') !== candPcts.join(',')) {
    return 0;
  }

  if (normParsed === normCand) return 1;

  const pCore = extractCoreTokens(normParsed);
  const cCore = extractCoreTokens(normCand);
  if (pCore.length === 0 || cCore.length === 0) return 0;

  const pCoreStr = pCore.join(' ');
  const cCoreStr = cCore.join(' ');
  if (pCoreStr === cCoreStr) return 0.96;

  // Minor Hebrew spelling / typo tolerance (e.g. "עגבנייה" vs "עגבניה", "סלומון" vs "סלמון").
  if (pCore.length === cCore.length && pCoreStr.length >= 4 && cCoreStr.length >= 4) {
    const dist = levenshtein(pCoreStr, cCoreStr);
    const maxLen = Math.max(pCoreStr.length, cCoreStr.length);
    const sim = 1 - dist / maxLen;
    if (sim >= 0.82) return sim;
  }

  return 0;
}

/**
 * Match a parsed FoodItem against a verified library (defaulting to FOOD_LIBRARY).
 * When a strong match is found AND both the parsed serving and the library entry
 * express gram weights, snap macros to the verified per-gram values scaled by
 * parsed grams and tag `verified: true`.
 */
export function groundFoodItemWithLibrary(
  item: FoodItem,
  library: readonly FoodItem[] = FOOD_LIBRARY
): ParsedFoodItem {
  const parsedGrams = parseGramsFromServing(item.servingSize);
  if (parsedGrams === null) return item;

  let bestCandidate: FoodItem | null = null;
  let bestBaseGrams = 0;
  let bestScore = 0;

  for (const candidate of library) {
    const baseGrams = parseGramsFromServing(candidate.servingSize);
    if (baseGrams === null) continue;
    const score = scoreFoodMatch(item.name, candidate.name);
    if (score > bestScore) {
      bestScore = score;
      bestCandidate = candidate;
      bestBaseGrams = baseGrams;
    }
  }

  if (!bestCandidate || bestScore < 0.82 || bestBaseGrams <= 0) {
    return item;
  }

  const scale = parsedGrams / bestBaseGrams;
  return {
    ...item,
    calories: Math.round(clamp(bestCandidate.calories * scale, 5000)),
    protein: round1(clamp(bestCandidate.protein * scale, 500)),
    carbs: round1(clamp(bestCandidate.carbs * scale, 500)),
    fat: round1(clamp(bestCandidate.fat * scale, 500)),
    fiber: round1(clamp((bestCandidate.fiber ?? 0) * scale, 200)),
    verified: true,
  };
}

function buildGroundingLibrary(): FoodItem[] {
  const seen = new Set<string>();
  const combined: FoodItem[] = [];
  try {
    for (const food of getRecentFoods()) {
      if (!seen.has(food.id)) {
        seen.add(food.id);
        combined.push(food);
      }
    }
  } catch {
    // Non-browser / restricted storage: fall back to static FOOD_LIBRARY only.
  }
  for (const food of FOOD_LIBRARY) {
    if (!seen.has(food.id)) {
      seen.add(food.id);
      combined.push(food);
    }
  }
  return combined;
}

/**
 * Reconcile raw LLM calories against Atwater macro math (4P + 4C + 9F).
 * Whenever calories are 0 despite non-zero macros OR diverge by >25% from
 * Atwater energy, replace with the rounded Atwater total.
 */
function reconcileCalories(
  rawCalories: number,
  protein: number,
  carbs: number,
  fat: number
): number {
  const atwater = kcalFromMacros(protein, carbs, fat);
  if (atwater <= 0) {
    return Math.round(rawCalories);
  }
  const divergence = Math.abs(rawCalories - atwater) / Math.max(1, atwater);
  if (rawCalories === 0 || divergence > ATWATER_DIVERGENCE_THRESHOLD) {
    return Math.round(atwater);
  }
  return Math.round(rawCalories);
}

/**
 * Extract, validate, reconcile (Atwater), and hybrid-ground FoodItem[] from a
 * raw LLM string. Pure and deterministic so it can be unit-tested without network.
 */
export function parseAiMealJson(
  raw: string,
  timestamp: number = Date.now(),
  library: readonly FoodItem[] = FOOD_LIBRARY
): ParsedFoodItem[] {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const cleaned = fenced?.[1]
    ? fenced[1].trim()
    : trimmed
        .replace(/^```(?:json)?\s*/i, '')
        .replace(/\s*```$/i, '')
        .trim();

  // Locate the outermost JSON object or array in case the model added brief prose.
  const objStart = cleaned.indexOf('{');
  const arrStart = cleaned.indexOf('[');
  let slice = cleaned;
  if (objStart >= 0 && (arrStart < 0 || objStart < arrStart)) {
    const objEnd = cleaned.lastIndexOf('}');
    if (objEnd > objStart) slice = cleaned.slice(objStart, objEnd + 1);
  } else if (arrStart >= 0) {
    const arrEnd = cleaned.lastIndexOf(']');
    if (arrEnd > arrStart) slice = cleaned.slice(arrStart, arrEnd + 1);
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(slice);
  } catch {
    throw new AIError('bad_response', 'AI meal response was not valid JSON');
  }

  if (!parsed || typeof parsed !== 'object') {
    throw new AIError('bad_response', 'AI meal response must be a JSON object or array');
  }

  const rawList: unknown[] = Array.isArray(parsed)
    ? parsed
    : Array.isArray((parsed as { items?: unknown }).items)
      ? ((parsed as { items: unknown[] }).items ?? [])
      : [];

  const items: ParsedFoodItem[] = [];
  for (const entry of rawList) {
    if (items.length >= MAX_PARSED_ITEMS) break;
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
    const rec = entry as Record<string, unknown>;
    const name = typeof rec.name === 'string' ? rec.name.trim().slice(0, 80) : '';
    if (!name) continue;

    const servingRaw =
      typeof rec.servingSize === 'string'
        ? rec.servingSize.trim()
        : typeof rec.serving_size === 'string'
          ? rec.serving_size.trim()
          : '';
    const servingSize = servingRaw.slice(0, 40) || 'מנה אחת';

    const protein = round1(clamp(rec.protein, 500));
    const carbs = round1(clamp(rec.carbs, 500));
    const fat = round1(clamp(rec.fat, 500));
    const fiber = round1(clamp(rec.fiber, 200));
    const rawCalories = clamp(rec.calories, 5000);
    const calories = reconcileCalories(rawCalories, protein, carbs, fat);

    const baseItem: FoodItem = {
      id: `ai-meal-${timestamp}-${items.length}`,
      name,
      servingSize,
      calories,
      protein,
      carbs,
      fat,
      fiber,
      servings: 1,
    };

    items.push(groundFoodItemWithLibrary(baseItem, library));
  }

  return items;
}

/** True when a real remote AI provider (not the local rule-based fallback) is active. */
export function isAiMealParserAvailable(): boolean {
  const provider = getAIProvider();
  return !(provider instanceof LocalFallbackProvider) && provider.isAvailable();
}

/**
 * Send a free-text meal description to the remote AI provider using the
 * dedicated `meal_parser` mode (temperature 0.1) and parse + ground the
 * returned nutrition breakdown into FoodItem objects ready for AddMealModal.
 */
export async function parseMealDescription(
  description: string,
  options?: ParseMealOptions
): Promise<ParsedMealResult> {
  const trimmed = description.trim().slice(0, MEAL_DESCRIPTION_MAX_CHARS);
  if (!trimmed) {
    throw new AIError('bad_response', 'Empty meal description');
  }

  const provider = getAIProvider();
  if (provider instanceof LocalFallbackProvider || !provider.isAvailable()) {
    throw new AIError('config_error', 'Remote AI provider is not configured');
  }

  if (options?.signal?.aborted) {
    throw new AIError('cancelled', 'Request cancelled');
  }

  const messages: ChatMessage[] = [
    { role: 'system', content: SYSTEM_PROMPT },
    { role: 'user', content: `פרק לארוחה: ${trimmed}` },
  ];

  const rawAnswer = await provider.chat(messages, {
    mode: 'meal_parser',
    temperature: 0.1,
    ...(options?.signal ? { signal: options.signal } : {}),
  });
  if (options?.signal?.aborted) {
    throw new AIError('cancelled', 'Request cancelled');
  }
  const items = parseAiMealJson(rawAnswer, Date.now(), buildGroundingLibrary());
  if (items.length === 0) {
    throw new AIError('bad_response', 'No food items detected in description');
  }

  return { items, rawAnswer };
}
