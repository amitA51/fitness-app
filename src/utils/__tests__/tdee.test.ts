import { describe, expect, it } from 'vitest';
import { calculateBMR, calculateTDEE, safeCalorieFloor } from '../tdee';

describe('calculateBMR', () => {
  it('computes Mifflin-St Jeor for valid input', () => {
    // 10*70 + 6.25*175 - 5*30 + 5 = 1648.75 -> 1649
    expect(calculateBMR(70, 175, 30, 'male')).toBe(1649);
  });

  it('returns 0 for non-positive or non-finite input', () => {
    expect(calculateBMR(0, 175, 30, 'male')).toBe(0);
    expect(calculateBMR(-70, 175, 30, 'male')).toBe(0);
    expect(calculateBMR(Number.NaN, 175, 30, 'male')).toBe(0);
  });
});

describe('calculateTDEE', () => {
  it('returns an all-zero result for invalid input', () => {
    expect(calculateTDEE(0, 0, 0, 'male', 'פעיל מתון')).toEqual({
      bmr: 0,
      tdee: 0,
      cut: 0,
      maintain: 0,
      bulk: 0,
      protein: 0,
      carbs: 0,
      fat: 0,
    });
  });

  it('produces macros whose calories sum back to the TDEE target', () => {
    const r = calculateTDEE(70, 175, 30, 'male', 'פעיל מתון');
    const macroCalories = r.protein * 4 + r.carbs * 4 + r.fat * 9;
    expect(Math.abs(macroCalories - r.tdee)).toBeLessThanOrEqual(5);
  });
});

describe('calorie safety floor', () => {
  it('never puts a cut below resting burn or 1,200/1,500 kcal', () => {
    expect(safeCalorieFloor(1100, 'female')).toBe(1200);
    expect(safeCalorieFloor(1350, 'female')).toBe(1350);
    expect(safeCalorieFloor(1400, 'male')).toBe(1500);
    expect(safeCalorieFloor(0, 'male')).toBe(0);
  });

  it('clamps the cut for a small, sedentary body', () => {
    // 50 kg, 155 cm, 40 y, female → BMR 1108; sedentary TDEE 1330.
    const r = calculateTDEE(50, 155, 40, 'female', 'לא פעיל');
    expect(r.floor).toBe(1200);
    expect(r.cut).toBe(1200); // not 830
    expect(r.cut).toBeLessThanOrEqual(r.maintain);
  });

  it('leaves a normal 500 kcal deficit alone', () => {
    const r = calculateTDEE(85, 180, 30, 'male', 'פעיל מתון');
    expect(r.cut).toBe(r.tdee - 500);
  });
});
