import { afterEach, describe, expect, it, vi } from 'vitest';
import { AIError, type AIProvider, resetAIProvider, setAIProvider } from '../core';
import {
  groundFoodItemWithLibrary,
  isAiMealParserAvailable,
  parseAiMealJson,
  parseGramsFromServing,
  parseMealDescription,
} from '../mealParser';

describe('mealParser — parseAiMealJson', () => {
  it('parses a clean JSON items object into validated FoodItems and grounds gram-matched library foods', () => {
    const raw = JSON.stringify({
      items: [
        {
          name: 'חזה עוף צלוי',
          servingSize: '200 גרם',
          calories: 330,
          protein: 62,
          carbs: 0,
          fat: 7.2,
          fiber: 0,
        },
        {
          name: 'אורז לבן מבושל',
          servingSize: 'כוס אחת',
          calories: 205,
          protein: 4.3,
          carbs: 44.5,
          fat: 0.4,
          fiber: 0.6,
        },
      ],
    });

    const items = parseAiMealJson(raw, 1700000000000);
    expect(items).toHaveLength(2);
    expect(items[0]).toEqual({
      id: 'ai-meal-1700000000000-0',
      name: 'חזה עוף צלוי',
      servingSize: '200 גרם',
      calories: 330,
      protein: 62,
      carbs: 0,
      fat: 7.2,
      fiber: 0,
      servings: 1,
      verified: true,
    });
    expect(items[1]?.id).toBe('ai-meal-1700000000000-1');
    expect(items[1]?.verified).toBeUndefined();
  });

  it('strips markdown code fences and surrounding prose safely', () => {
    const raw =
      'הנה הניתוח:\n```json\n{"items":[{"name":"בננה","servingSize":"יחידה","calories":105,"protein":1.3,"carbs":27,"fat":0.3,"fiber":3.1}]}\n```';
    const items = parseAiMealJson(raw, 42);
    expect(items).toHaveLength(1);
    expect(items[0]?.name).toBe('בננה');
    expect(items[0]?.calories).toBe(105);
  });

  it('accepts a bare JSON array as well as an { items } wrapper', () => {
    const raw = JSON.stringify([
      {
        name: 'תפוח ירוק',
        servingSize: 'יחידה',
        calories: 95,
        protein: 0.5,
        carbs: 25,
        fat: 0.3,
        fiber: 4.4,
      },
    ]);
    const items = parseAiMealJson(raw, 7);
    expect(items).toHaveLength(1);
    expect(items[0]?.name).toBe('תפוח ירוק');
    expect(items[0]?.calories).toBe(95);
  });

  it('clamps absurd values, rounds macros to 1 decimal, rejects negative numbers, and derives calories if omitted', () => {
    const raw = JSON.stringify({
      items: [
        {
          name: 'שייק חלבון',
          servingSize: '',
          calories: 0,
          protein: 30.16,
          carbs: 5.04,
          fat: -4,
          fiber: 9999,
        },
        {
          name: '  ',
          calories: 500,
        },
      ],
    });

    const items = parseAiMealJson(raw, 1);
    expect(items).toHaveLength(1);
    expect(items[0]?.servingSize).toBe('מנה אחת');
    expect(items[0]?.protein).toBe(30.2);
    expect(items[0]?.carbs).toBe(5);
    expect(items[0]?.fat).toBe(0);
    expect(items[0]?.fiber).toBe(200);
    // 30.2*4 + 5*4 + 0*9 = 140.8 -> 141 kcal
    expect(items[0]?.calories).toBe(141);
  });

  it('reconciles calories with Atwater formula when raw calories diverge by >25%', () => {
    const raw = JSON.stringify({
      items: [
        {
          // Atwater = 20*4 + 30*4 + 10*9 = 290; raw 650 diverges by >124%
          name: 'מאפה מיוחד',
          servingSize: 'יחידה',
          calories: 650,
          protein: 20,
          carbs: 30,
          fat: 10,
          fiber: 2,
        },
        {
          // Atwater = 25*4 + 10*4 + 5*9 = 185; raw 80 diverges by >56%
          name: 'חטיף חלבון',
          servingSize: 'יחידה',
          calories: 80,
          protein: 25,
          carbs: 10,
          fat: 5,
          fiber: 3,
        },
        {
          // Atwater = 10*4 + 20*4 + 5*9 = 165; raw 185 diverges by ~12% (<=25%) -> keep 185
          name: 'גרנולה ביתית',
          servingSize: 'כף גדולה',
          calories: 185.4,
          protein: 10,
          carbs: 20,
          fat: 5,
          fiber: 3,
        },
      ],
    });

    const items = parseAiMealJson(raw, 100);
    expect(items[0]?.calories).toBe(290);
    expect(items[1]?.calories).toBe(185);
    expect(items[2]?.calories).toBe(185);
  });

  it('throws bad_response on non-JSON content and JSON primitives', () => {
    expect(() => parseAiMealJson('לא הבנתי את הבקשה')).toThrow(AIError);
    for (const primitive of ['null', '42', 'true', '"just a string"']) {
      expect(() => parseAiMealJson(primitive)).toThrow(AIError);
    }
    try {
      parseAiMealJson('לא הבנתי');
    } catch (e) {
      expect(e).toBeInstanceOf(AIError);
      expect((e as AIError).code).toBe('bad_response');
    }
  });

  it('rejects boolean/array noise in numeric macro fields and extracts fenced JSON surrounded by prose', () => {
    const raw =
      'הנה הפירוק:\n```json\n{"items":[["bad"],{"name":"יוגורט","servingSize":"גביע","calories":120,"protein":true,"carbs":false,"fat":"NaN","fiber":null}]}\n```\nבתיאבון!';
    const items = parseAiMealJson(raw, 99);
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      name: 'יוגורט',
      protein: 0,
      carbs: 0,
      fat: 0,
      fiber: 0,
      calories: 120,
    });
  });
});

describe('mealParser — hybrid FOOD_LIBRARY grounding', () => {
  it('parses gram weights from Hebrew and English serving strings', () => {
    expect(parseGramsFromServing('200 גרם')).toBe(200);
    expect(parseGramsFromServing('100ג')).toBe(100);
    expect(parseGramsFromServing('150g')).toBe(150);
    expect(parseGramsFromServing('כוס (180 גר׳)')).toBe(180);
    expect(parseGramsFromServing('כוס אחת')).toBeNull();
    expect(parseGramsFromServing('2 פרוסות')).toBeNull();
  });

  it('snaps LLM macro drift to verified FOOD_LIBRARY per-100g values when matched with grams', () => {
    const raw = JSON.stringify({
      items: [
        {
          // Deliberately drifted LLM estimates — should snap to FOOD_LIBRARY "חזה עוף" (100g -> 150g)
          name: 'חזה עוף בגריל',
          servingSize: '150 גרם',
          calories: 400,
          protein: 40,
          carbs: 5,
          fat: 15,
          fiber: 0,
        },
      ],
    });

    const items = parseAiMealJson(raw, 500);
    expect(items[0]).toMatchObject({
      name: 'חזה עוף בגריל',
      servingSize: '150 גרם',
      calories: 248, // 165 * 1.5 = 247.5 -> 248
      protein: 46.5, // 31 * 1.5
      carbs: 0,
      fat: 5.4, // 3.6 * 1.5
      fiber: 0,
      verified: true,
    });
  });

  it('scales non-100g FOOD_LIBRARY entries accurately (e.g. שיבולת שועל 40g -> 80g)', () => {
    const raw = JSON.stringify({
      items: [
        {
          name: 'שיבולת שועל',
          servingSize: '80g',
          calories: 250,
          protein: 8,
          carbs: 40,
          fat: 4,
          fiber: 5,
        },
      ],
    });

    const items = parseAiMealJson(raw, 501);
    expect(items[0]).toMatchObject({
      calories: 300, // 150 * (80 / 40)
      protein: 10,
      carbs: 54,
      fat: 6,
      fiber: 8,
      verified: true,
    });
  });

  it('handles minor Hebrew spelling variations while blocking false matches (fat % / prep type)', () => {
    const typoMatch = groundFoodItemWithLibrary({
      id: 'x-1',
      name: 'פילה סלומון אפוי',
      servingSize: '100 גרם',
      calories: 250,
      protein: 22,
      carbs: 0,
      fat: 16,
      fiber: 0,
      servings: 1,
    });
    expect(typoMatch.verified).toBe(true);
    expect(typoMatch.calories).toBe(208);
    expect(typoMatch.protein).toBe(20);

    // 5% cottage must NOT snap to FOOD_LIBRARY "קוטג' 9%"
    const cottage5 = groundFoodItemWithLibrary({
      id: 'x-2',
      name: 'קוטג׳ 5%',
      servingSize: '100 גרם',
      calories: 95,
      protein: 11,
      carbs: 3,
      fat: 5,
      fiber: 0,
      servings: 1,
    });
    expect(cottage5.verified).toBeUndefined();
    expect(cottage5.calories).toBe(95);

    // Tuna in water must NOT snap to "טונה בשמן"
    const tunaWater = groundFoodItemWithLibrary({
      id: 'x-3',
      name: 'טונה במים',
      servingSize: '100 גרם',
      calories: 116,
      protein: 26,
      carbs: 0,
      fat: 1,
      fiber: 0,
      servings: 1,
    });
    expect(tunaWater.verified).toBeUndefined();
    expect(tunaWater.fat).toBe(1);

    // Chicken thigh must NOT snap to "חזה עוף"
    const thigh = groundFoodItemWithLibrary({
      id: 'x-4',
      name: 'שוק עוף',
      servingSize: '150 גרם',
      calories: 280,
      protein: 36,
      carbs: 0,
      fat: 14,
      fiber: 0,
      servings: 1,
    });
    expect(thigh.verified).toBeUndefined();
  });
});

describe('mealParser — parseMealDescription', () => {
  afterEach(() => {
    resetAIProvider();
  });

  it('rejects with config_error when only LocalFallbackProvider is active', async () => {
    resetAIProvider();
    expect(isAiMealParserAvailable()).toBe(false);
    await expect(parseMealDescription('חזה עוף ואורז')).rejects.toMatchObject({
      code: 'config_error',
    });
  });

  it('calls the configured remote AI provider with meal_parser mode, temperature 0.1, and signal', async () => {
    const raw = JSON.stringify({
      items: [
        {
          name: 'ביצה קשה',
          servingSize: '2 יחידות',
          calories: 155,
          protein: 13,
          carbs: 1.1,
          fat: 10.6,
          fiber: 0,
        },
      ],
    });
    const chatMock = vi.fn().mockResolvedValue(raw);
    const mockProvider: AIProvider = {
      isAvailable: () => true,
      chat: chatMock,
    };
    setAIProvider(mockProvider);
    expect(isAiMealParserAvailable()).toBe(true);

    const controller = new AbortController();
    const result = await parseMealDescription('שתי ביצים קשות', { signal: controller.signal });
    expect(result.items).toHaveLength(1);
    expect(result.items[0]?.name).toBe('ביצה קשה');
    expect(result.rawAnswer).toBe(raw);
    expect(chatMock).toHaveBeenCalledTimes(1);
    expect(chatMock.mock.calls[0]?.[1]).toEqual({
      mode: 'meal_parser',
      temperature: 0.1,
      signal: controller.signal,
    });
  });

  it('aborts immediately when signal is already aborted', async () => {
    const chatMock = vi.fn().mockResolvedValue('{"items":[]}');
    setAIProvider({ isAvailable: () => true, chat: chatMock });
    const controller = new AbortController();
    controller.abort();

    await expect(
      parseMealDescription('חזה עוף', { signal: controller.signal })
    ).rejects.toMatchObject({ code: 'cancelled' });
    expect(chatMock).not.toHaveBeenCalled();
  });

  it('throws bad_response when AI returns an empty items array', async () => {
    const mockProvider: AIProvider = {
      isAvailable: () => true,
      chat: vi.fn().mockResolvedValue('{"items":[]}'),
    };
    setAIProvider(mockProvider);
    await expect(parseMealDescription('שלום מה נשמע')).rejects.toMatchObject({
      code: 'bad_response',
    });
  });
});
