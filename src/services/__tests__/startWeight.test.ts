import { describe, expect, it } from 'vitest';
import { getBUILT_IN_EXERCISES } from '../../data/builtInExercises';
import type { AthleteProfile } from '../intelligence/profile';
import {
  START_WEIGHT_EXERCISES,
  floorToImplement,
  oneRepStandard,
  suggestStartWeight,
} from '../startWeight';

const profile = (p: Partial<AthleteProfile>): AthleteProfile => ({
  age: 30,
  weightKg: 75,
  heightCm: 178,
  gender: 'male',
  experienceLevel: 'beginner',
  primaryGoal: null,
  weightDirection: null,
  equipment: null,
  completeness: 1,
  ...p,
});

describe('starting weight for a never-logged exercise (IronM table)', () => {
  it('interpolates the standards by bodyweight and clamps the ends', () => {
    expect(oneRepStandard('squat', 'male', 75, 1)).toBe(50);
    expect(oneRepStandard('squat', 'male', 78.5, 1)).toBeCloseTo(52.5);
    expect(oneRepStandard('squat', 'male', 40, 1)).toBe(35);
    expect(oneRepStandard('squat', 'male', 200, 1)).toBe(67.5);
  });

  it('rounds down to what the implement can load', () => {
    expect(floorToImplement(13.2, 'dumbbell')).toBe(12.5);
    expect(floorToImplement(7.9, 'dumbbell')).toBe(6);
    expect(floorToImplement(11.9, 'kettlebell')).toBe(10);
    expect(floorToImplement(18, 'barbell')).toBeNull();
    expect(floorToImplement(33, 'barbell')).toBe(32.5);
  });

  it('suggests 12.5 kg per hand on dumbbell press for a 75 kg novice man (IronM worked example)', () => {
    const s = suggestStartWeight('לחיצת חזה עם משקולות יד | Dumbbell Press', profile({}));
    expect(s?.kg).toBe(12.5);
    expect(s?.label).toBe('12.5 ק״ג לכל יד');
  });

  it('starts with the empty bar when the estimate is under 20 kg', () => {
    const s = suggestStartWeight('Overhead Press', profile({ gender: 'female', weightKg: 50 }));
    expect(s?.kg).toBe(20);
    expect(s?.hint).toContain('מוט ריק');
  });

  it('lowers the estimate with age', () => {
    const young = suggestStartWeight('Back Squat', profile({ age: 30 }));
    const older = suggestStartWeight('Back Squat', profile({ age: 62 }));
    expect((older?.kg ?? 0) < (young?.kg ?? 0)).toBe(true);
  });

  it('says nothing without sex or bodyweight, for minors, or for machines', () => {
    expect(suggestStartWeight('Back Squat', profile({ gender: null }))).toBeNull();
    expect(suggestStartWeight('Back Squat', profile({ weightKg: null }))).toBeNull();
    expect(suggestStartWeight('Back Squat', profile({ age: 16 }))).toBeNull();
    expect(suggestStartWeight('Leg Press', profile({}))).toBeNull();
  });

  it('only lists exercises from our catalog', () => {
    const catalog = new Set(
      getBUILT_IN_EXERCISES('2026-01-01T00:00:00Z').map((e) => {
        const n = e.name ?? '';
        return n.slice(n.lastIndexOf('|') + 1).trim();
      })
    );
    for (const name of START_WEIGHT_EXERCISES) expect(catalog.has(name), name).toBe(true);
  });
});
