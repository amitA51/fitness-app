// Shared constants & haptics for WorkoutSettingsOverlay and SettingsPrimitives.
// Extracted so SettingsPrimitives.tsx exports React components only
// (react-doctor/only-export-components + clean Vite Fast Refresh).

export const triggerSettingsHaptic = (): void => {
  if (typeof navigator !== 'undefined' && navigator.vibrate) {
    navigator.vibrate(8);
  }
};

export const SETTINGS_TABS = [
  { id: 'general' as const, label: 'כללי' },
  { id: 'rest' as const, label: 'מנוחה' },
  { id: 'audio' as const, label: 'שמע' },
  { id: 'flow' as const, label: 'אימון' },
  { id: 'advanced' as const, label: 'מתקדם' },
] as const;

export type SettingsTab = (typeof SETTINGS_TABS)[number]['id'];

export const GOALS = [
  { id: 'strength', label: 'כוח' },
  { id: 'hypertrophy', label: 'נפח' },
  { id: 'endurance', label: 'סיבולת' },
  { id: 'flexibility', label: 'גמישות' },
  { id: 'general', label: 'כללי' },
] as const;

export const REST_TIME_OPTIONS = [30, 60, 90, 120, 180, 240] as const;

export const GUIDED_PREF_OPTIONS = [
  { value: 'always', label: 'תמיד' },
  { value: 'ask', label: 'לשאול' },
  { value: 'never', label: 'אף פעם' },
];
