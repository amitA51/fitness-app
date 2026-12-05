import { afterEach, describe, expect, it, vi } from 'vitest';
import { AIError, type AIProvider, resetAIProvider, setAIProvider } from '../core';
import { isAiMealParserAvailable, parseAiMealJson, parseMealDescription } from '../mealParser';

describe('mealParser — parseAiMealJson', () => {
  it('parses a clean JSON items object into validated FoodItems', () => {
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
    });
    expect(items[1]?.id).toBe('ai-meal-1700000000000-1');
  });

  it('strips markdown code fences and surrounding prose safely', () => {
    const raw =
      'הנה הניתוח:\n```json\n{"items":[{"name":"בננה","servingSize":"יחידה","calories":105,"protein":1.3,"carbs":27,"fat":0.3,"fiber":3.1}]}\n```';
    const items = parseAiMealJson(raw, 42);
    expect(items).toHaveLength(1);
    expect(items[0]?.name).toBe('בננה');
    expect(items[0]?.calories).toBe(105);
  });

  it('clamps absurd values, rejects negative numbers, and derives calories if omitted', () => {
    const raw = JSON.stringify({
      items: [
        {
          name: 'שייק חלבון',
          servingSize: '',
          calories: 0,
          protein: 30,
          carbs: 5,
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
    expect(items[0]?.fat).toBe(0);
    expect(items[0]?.fiber).toBe(200);
    // 30*4 + 5*4 + 0*9 = 140 kcal
    expect(items[0]?.calories).toBe(140);
  });

  it('throws bad_response on non-JSON content', () => {
    expect(() => parseAiMealJson('לא הבנתי את הבקשה')).toThrow(AIError);
    try {
      parseAiMealJson('לא הבנתי');
    } catch (e) {
      expect(e).toBeInstanceOf(AIError);
      expect((e as AIError).code).toBe('bad_response');
    }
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

  it('calls the configured remote AI provider and returns parsed items + rawAnswer', async () => {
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
    const mockProvider: AIProvider = {
      isAvailable: () => true,
      chat: vi.fn().mockResolvedValue(raw),
    };
    setAIProvider(mockProvider);
    expect(isAiMealParserAvailable()).toBe(true);

    const result = await parseMealDescription('שתי ביצים קשות');
    expect(result.items).toHaveLength(1);
    expect(result.items[0]?.name).toBe('ביצה קשה');
    expect(result.rawAnswer).toBe(raw);
    expect(mockProvider.chat).toHaveBeenCalledTimes(1);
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
