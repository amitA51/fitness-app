import {
  calorieFloorFromProfile,
  computeMacrosFromProfile,
} from '../../../../services/settingsService';
import type { MacroNutrients } from '../../../../types';
import { safeJsonParse } from '../../../../utils/safeJson';

export interface StoredProfile {
  weight?: number;
  height?: number | '';
  age?: number | '';
  gender?: 'male' | 'female' | 'other' | '';
  activityLevel?: string;
  weightGoal?: string;
}

export type MacroFieldKey = keyof Pick<MacroNutrients, 'calories' | 'protein' | 'carbs' | 'fat'>;

export const MACRO_FIELDS: readonly {
  key: MacroFieldKey;
  label: string;
  restLabel: string;
  unit: string;
}[] = [
  { key: 'calories', label: 'קלוריות יומיות', restLabel: 'קלוריות ביום מנוחה', unit: 'קק״ל' },
  { key: 'protein', label: 'חלבון', restLabel: 'חלבון ביום מנוחה', unit: 'ג׳' },
  { key: 'carbs', label: 'פחמימות', restLabel: 'פחמימות ביום מנוחה', unit: 'ג׳' },
  { key: 'fat', label: 'שומן', restLabel: 'שומן ביום מנוחה', unit: 'ג׳' },
];

const isMeasured = (value: number | '' | undefined): boolean =>
  typeof value === 'number' && Number.isFinite(value) && value > 0;

export function readStoredProfile(): StoredProfile {
  if (typeof window === 'undefined') return {};
  return safeJsonParse<StoredProfile>(localStorage.getItem('user_profile')) ?? {};
}

export function missingProfileFields(stored: StoredProfile): string[] {
  const missing: string[] = [];
  if (!isMeasured(stored.weight)) missing.push('משקל');
  if (!isMeasured(stored.height)) missing.push('גובה');
  if (!isMeasured(stored.age)) missing.push('גיל');
  if (stored.gender !== 'male' && stored.gender !== 'female' && stored.gender !== 'other') {
    missing.push('מין');
  }
  if (!stored.activityLevel) missing.push('רמת פעילות');
  return missing;
}

export function computeCalorieFloorFromStored(): number {
  const stored = readStoredProfile();
  return calorieFloorFromProfile({
    weightKg: typeof stored.weight === 'number' ? stored.weight : null,
    heightCm: typeof stored.height === 'number' ? stored.height : null,
    age: typeof stored.age === 'number' ? stored.age : null,
    gender: stored.gender ?? '',
    activityLevel: stored.activityLevel ?? '',
  });
}

export function computeProfileMacrosFromStored(): {
  stored: StoredProfile;
  macros: MacroNutrients;
} {
  const stored = readStoredProfile();
  const macros = computeMacrosFromProfile({
    weightKg: typeof stored.weight === 'number' ? stored.weight : null,
    heightCm: typeof stored.height === 'number' ? stored.height : null,
    age: typeof stored.age === 'number' ? stored.age : null,
    gender: stored.gender ?? '',
    activityLevel: stored.activityLevel ?? '',
    weightGoal: stored.weightGoal ?? 'שמירה על משקל',
  });
  return { stored, macros };
}
