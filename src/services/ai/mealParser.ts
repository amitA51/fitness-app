// ============================================================================
// AI Meal Parser — turns a free-text Hebrew/English meal description into
// structured FoodItem estimates via the existing ai-chat Edge Function.
// ============================================================================
// Never runs silently: callers MUST gate on hasAiShareConsent('nutrition')
// (App Store 5.1.2(i)) and render AiAnswerFooter (Play generative-AI policy).
// Output is strictly validated and clamped so malformed model replies never
// inject NaN, negative numbers, or absurd macros into nutrition logs.

import type { FoodItem } from '../../types';
import { AIError, type ChatMessage, LocalFallbackProvider, getAIProvider } from './core';

export const MEAL_DESCRIPTION_MAX_CHARS = 500;
const MAX_PARSED_ITEMS = 12;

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

export interface ParsedMealResult {
  items: FoodItem[];
  /** Raw model text passed to AiAnswerFooter for user reporting. */
  rawAnswer: string;
}

const clamp = (value: unknown, max: number): number => {
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.min(n, max);
};

const round1 = (n: number): number => Math.round(n * 10) / 10;

/**
 * Extract and validate FoodItem[] from a raw LLM string.
 * Pure and deterministic so it can be thoroughly unit-tested without network.
 */
export function parseAiMealJson(raw: string, timestamp: number = Date.now()): FoodItem[] {
  const cleaned = raw
    .trim()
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

  const rawList: unknown[] = Array.isArray(parsed)
    ? parsed
    : parsed && typeof parsed === 'object' && Array.isArray((parsed as { items?: unknown }).items)
      ? ((parsed as { items: unknown[] }).items ?? [])
      : [];

  const items: FoodItem[] = [];
  for (const entry of rawList) {
    if (items.length >= MAX_PARSED_ITEMS) break;
    if (!entry || typeof entry !== 'object') continue;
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
    // If calories came back 0 despite non-zero macros, derive via Atwater factors.
    const calories =
      rawCalories > 0 ? Math.round(rawCalories) : Math.round(protein * 4 + carbs * 4 + fat * 9);

    items.push({
      id: `ai-meal-${timestamp}-${items.length}`,
      name,
      servingSize,
      calories,
      protein,
      carbs,
      fat,
      fiber,
      servings: 1,
    });
  }

  return items;
}

/** True when a real remote AI provider (not the local rule-based fallback) is active. */
export function isAiMealParserAvailable(): boolean {
  const provider = getAIProvider();
  return !(provider instanceof LocalFallbackProvider) && provider.isAvailable();
}

/**
 * Send a free-text meal description to the remote AI provider and parse the
 * returned nutrition breakdown into FoodItem objects ready for AddMealModal.
 */
export async function parseMealDescription(description: string): Promise<ParsedMealResult> {
  const trimmed = description.trim().slice(0, MEAL_DESCRIPTION_MAX_CHARS);
  if (!trimmed) {
    throw new AIError('bad_response', 'Empty meal description');
  }

  const provider = getAIProvider();
  if (provider instanceof LocalFallbackProvider || !provider.isAvailable()) {
    throw new AIError('config_error', 'Remote AI provider is not configured');
  }

  const messages: ChatMessage[] = [
    { role: 'system', content: SYSTEM_PROMPT },
    { role: 'user', content: `פרק לארוחה: ${trimmed}` },
  ];

  const rawAnswer = await provider.chat(messages);
  const items = parseAiMealJson(rawAnswer);
  if (items.length === 0) {
    throw new AIError('bad_response', 'No food items detected in description');
  }

  return { items, rawAnswer };
}
