import { describe, expect, it } from 'vitest';
import type { BodyMeasurement } from '../../../../services/supabaseSyncMappers';
import type { BodyWeightEntry } from '../../../../types';
import {
  isImprovement,
  measurementDeltas,
  trendRangeLabel,
  volumeTrendPoints,
  weightTrendPoints,
} from '../clientTrends';

// ---- helpers ----------------------------------------------------------------

const weight = (date: string, w: number): BodyWeightEntry => ({
  id: `w-${date}-${w}`,
  date,
  weight: w,
  createdAt: `${date}T00:00:00.000Z`,
});

const measurement = (date: string, fields: Record<string, number>): BodyMeasurement => ({
  id: `m-${date}`,
  date,
  measurements: fields,
});

// ---- weightTrendPoints ------------------------------------------------------

describe('weightTrendPoints', () => {
  it('sorts ascending by date and maps to DD/MM labels', () => {
    const points = weightTrendPoints([
      weight('2026-01-03', 82),
      weight('2026-01-01', 80),
      weight('2026-01-02', 81),
    ]);
    expect(points).toEqual([
      { x: '01/01', y: 80 },
      { x: '02/01', y: 81 },
      { x: '03/01', y: 82 },
    ]);
  });

  it('keeps only the most recent 30 entries', () => {
    const entries = Array.from({ length: 40 }, (_, i) => {
      const dd = String((i % 28) + 1).padStart(2, '0');
      const mm = String(Math.floor(i / 28) + 1).padStart(2, '0');
      return weight(`2026-${mm}-${dd}`, 70 + i);
    });
    const points = weightTrendPoints(entries);
    expect(points).toHaveLength(30);
    // Last point is the newest (largest weight, since dates ascend with index).
    expect(points[points.length - 1]?.y).toBe(70 + 39);
  });

  it('drops non-finite weights and returns empty for no data', () => {
    expect(weightTrendPoints([])).toEqual([]);
    const points = weightTrendPoints([weight('2026-01-01', Number.NaN), weight('2026-01-02', 81)]);
    expect(points).toEqual([{ x: '02/01', y: 81 }]);
  });
});

// ---- measurementDeltas ------------------------------------------------------

describe('measurementDeltas', () => {
  it('compares the latest reading against the previous and builds history', () => {
    const result = measurementDeltas([
      measurement('2026-01-01', { waist: 90, chest: 100 }),
      measurement('2026-01-15', { waist: 88, chest: 102 }),
    ]);
    const waist = result.find((f) => f.key === 'waist');
    const chest = result.find((f) => f.key === 'chest');
    expect(waist).toMatchObject({
      current: 88,
      previous: 90,
      delta: -2,
      history: [90, 88],
    });
    expect(chest).toMatchObject({
      current: 102,
      previous: 100,
      delta: 2,
      history: [100, 102],
    });
  });

  it('orders known fields (chest before waist) and assigns Hebrew labels', () => {
    const result = measurementDeltas([measurement('2026-02-01', { waist: 85, chest: 99 })]);
    expect(result.map((f) => f.key)).toEqual(['chest', 'waist']);
    expect(result[0]?.labelHe).toBe('חזה');
    expect(result.find((f) => f.key === 'waist')?.labelHe).toBe('מותניים');
  });

  it('yields a null delta when a field has only one reading', () => {
    const result = measurementDeltas([measurement('2026-02-01', { chest: 100 })]);
    expect(result[0]).toMatchObject({ current: 100, previous: null, delta: null, history: [100] });
  });

  it('returns empty for no measurements', () => {
    expect(measurementDeltas([])).toEqual([]);
  });

  it('skips fields missing or non-numeric in the latest reading', () => {
    const result = measurementDeltas([
      measurement('2026-01-01', { chest: 100, waist: 90 }),
      // latest reading lacks waist → only chest is reported
      measurement('2026-01-15', { chest: 101 }),
    ]);
    expect(result.map((f) => f.key)).toEqual(['chest']);
  });
});

describe('isImprovement', () => {
  it('treats a drop in waist/hips as an improvement', () => {
    expect(isImprovement('waist', -2)).toBe(true);
    expect(isImprovement('hips', -1)).toBe(true);
    expect(isImprovement('waist', 2)).toBe(false);
  });

  it('treats a rise in other fields as an improvement', () => {
    expect(isImprovement('chest', 2)).toBe(true);
    expect(isImprovement('biceps', -1)).toBe(false);
  });
});

// ---- volumeTrendPoints ------------------------------------------------------

describe('volumeTrendPoints', () => {
  it('labels the canonical 4-week series oldest → newest', () => {
    const points = volumeTrendPoints([1000, 2000, 3000, 4000]);
    expect(points).toEqual([
      { x: 'לפני 3ש׳', y: 1000 },
      { x: 'לפני 2ש׳', y: 2000 },
      { x: 'שבוע שעבר', y: 3000 },
      { x: 'השבוע', y: 4000 },
    ]);
  });

  it('rounds volume values', () => {
    const points = volumeTrendPoints([1000.7, 2000.2, 3000, 4000]);
    expect(points[0]?.y).toBe(1001);
    expect(points[1]?.y).toBe(2000);
  });

  it('falls back to generic ordinal labels for non-4 lengths', () => {
    const points = volumeTrendPoints([10, 20, 30]);
    expect(points.map((p) => p.x)).toEqual(['לפני 2ש׳', 'לפני 1ש׳', 'השבוע']);
  });

  it('returns empty for no data', () => {
    expect(volumeTrendPoints([])).toEqual([]);
  });
});

// ---- trendRangeLabel (T-158) ---------------------------------------------------
// The coach charts had no y scale at all; the header now states the range.

describe('trendRangeLabel', () => {
  it('states low and high with the unit, in Hebrew word order', () => {
    expect(
      trendRangeLabel(
        [
          { x: 'א', y: 1200 },
          { x: 'ב', y: 4800 },
          { x: 'ג', y: 3000 },
        ],
        'ק״ג'
      )
    ).toBe('בין 1,200 ל־4,800 ק״ג');
  });

  it('keeps one decimal for body weight', () => {
    expect(
      trendRangeLabel(
        [
          { x: '01/10', y: 78.4 },
          { x: '08/10', y: 80 },
        ],
        'ק״ג'
      )
    ).toBe('בין 78.4 ל־80 ק״ג');
  });

  it('gives a single value for a flat series and null for none', () => {
    expect(trendRangeLabel([{ x: 'השבוע', y: 0 }], 'ק״ג')).toBe('0 ק״ג');
    expect(trendRangeLabel([], 'ק״ג')).toBeNull();
  });
});
