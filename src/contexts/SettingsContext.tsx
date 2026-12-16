// Settings Context - Provides app-wide settings access
import type React from 'react';
import { createContext, use, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  type A11yPrefs,
  applyA11yPrefsToDocument,
  getA11yPrefs,
  setA11yPrefs,
  subscribeA11yPrefs,
} from '../services/a11yPrefs';
import { mirrorLocalKey } from '../services/localStateMirror';
import type { AppSettings, WorkoutSettings } from '../types';
import { setSoundEnabled } from '../utils/audio';
import { setHapticsEnabled } from '../utils/haptics';
import { safeJsonParse } from '../utils/safeJson';

const A11Y_PREFS_STORAGE_KEY = 'sparkos_a11y_prefs_v1';
const MIRROR_DEBOUNCE_MS = 350;

/**
 * The ONLY definition of the workout-settings defaults.
 *
 * `components/workout/hooks/useWorkoutSettings` used to declare a second object
 * under the same name. The two disagreed on seven values (voiceVolume,
 * longRestTime, extendRestAfterFailure, autoAdvanceExercise,
 * confirmExerciseComplete, timerDisplayMode, showMuscleGroupBalance) and the
 * workout copy carried seven keys this one lacked.
 *
 * Every disagreement resolved in favour of the values below, because those are
 * the ones that actually reach the user: SettingsProvider is mounted above the
 * whole tree (App.tsx), it seeds a COMPLETE settings object from these defaults,
 * and WorkoutProvider seeds `state.appSettings` from that context object
 * (core/WorkoutProvider.tsx). Every workout-side read — `get()`,
 * `useWorkoutSettingValue`, the `??` fallbacks in core/workoutReducerHelpers,
 * the spread base in core/workoutReducerUiHandlers, the overlay's own `get()` —
 * consults its defaults only when a key is `undefined`, which for a shared key
 * it never was. The workout copy's seven differing values were unreachable.
 *
 * The seven keys only that copy had are kept (marked below); they are the values
 * that shipped for those keys, since this object left them `undefined` and the
 * workout-side fallback supplied them.
 */
export const DEFAULT_WORKOUT_SETTINGS: WorkoutSettings = {
  oledMode: false,
  selectedTheme: 'deepCosmos',
  defaultWorkoutGoal: 'general',
  defaultRestTime: 90,
  defaultSets: 3,
  autoStartRest: true,
  warmupPreference: 'ask',
  cooldownPreference: 'ask',
  enableWarmup: true,
  enableCooldown: true,
  keepAwake: true,
  hapticsEnabled: true,
  autoIncrementWeight: false,
  weightIncrementAmount: 2.5,
  showGhostValues: true,
  showVolumePreview: true,
  showIntensityMeter: false,
  showPerformanceStats: false,
  showSetHistory: true,
  compactMode: false,
  soundEnabled: true,
  voiceCountdownEnabled: false,
  voiceLanguage: 'he-IL',
  voiceVolume: 0.7,
  countdownBeepEnabled: true,
  restTimerVibrate: true,
  restTimerSound: true,
  waterReminderEnabled: false,
  waterReminderInterval: 15,
  trackBodyWeight: false,
  reducedAnimations: false,
  largeText: false,
  highContrast: false,
  enableProgressiveOverload: true,
  progressiveOverloadPercent: 2.5,
  enableOneRepMaxTracking: true,
  showExerciseNotes: true,
  smartRestEnabled: false,
  shortRestTime: 60,
  mediumRestTime: 90,
  longRestTime: 120,
  extendRestAfterFailure: false,
  autoAdvanceExercise: true,
  confirmExerciseComplete: false,
  enableSupersets: false,
  showRestBetweenExercises: true,
  // Sets are fixed to the user/template-defined count by default; extra sets are
  // added manually. Set true to restore the legacy auto-append-on-last-set flow.
  autoAddSets: false,
  prCelebrationIntensity: 'full',
  trackVolumeRecords: true,
  timerDisplayMode: 'countup',
  showTimerInHeader: true,
  enableQuickWeightButtons: true,
  quickWeightIncrement: 2.5,
  enableQuickRepsButtons: true,
  gymModeEnabled: false,
  gymModeAutoLock: false,
  promptWeightBeforeWorkout: false,
  promptWeightAfterWorkout: false,
  enableWorkoutAnalytics: true,
  showMuscleGroupBalance: true,
  enableExportToCSV: true,
};

export const DEFAULT_SETTINGS: AppSettings = {
  workoutSettings: DEFAULT_WORKOUT_SETTINGS,
  theme: 'deepCosmos',
  soundEnabled: true,
  keepAwake: true,
  darkMode: false,
  unitSystem: 'metric',
};

interface SettingsContextValue {
  settings: AppSettings;
  updateSettings: (updates: Partial<AppSettings>) => void;
  updateWorkoutSettings: (updates: Partial<WorkoutSettings>) => void;
}

const SettingsContext = createContext<SettingsContextValue | null>(null);

const mergeSettings = (stored?: Partial<AppSettings>): AppSettings => ({
  ...DEFAULT_SETTINGS,
  ...stored,
  workoutSettings: {
    ...DEFAULT_WORKOUT_SETTINGS,
    ...stored?.workoutSettings,
  },
});

/**
 * Detect the OS-level color scheme preference. Used as a default when the
 * user has not explicitly toggled darkMode yet.
 */
const systemPrefersDark = (): boolean => {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  try {
    return window.matchMedia('(prefers-color-scheme: dark)').matches;
  } catch {
    return false;
  }
};

const APP_SETTINGS_STORAGE_KEY = 'appSettings';

const readStorageItem = (key: string): string | null => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};

export const loadStoredSettings = (): AppSettings => {
  const stored = readStorageItem(APP_SETTINGS_STORAGE_KEY);
  if (!stored) {
    return { ...DEFAULT_SETTINGS, darkMode: systemPrefersDark() };
  }

  const parsed = safeJsonParse<Partial<AppSettings>>(stored);
  if (parsed && typeof parsed === 'object') {
    return mergeSettings(parsed);
  }

  return { ...DEFAULT_SETTINGS, darkMode: systemPrefersDark() };
};

/**
 * Write the canonical `appSettings` value. Returns the exact string written so
 * the provider can recognise its own value when it re-reads the key, and `null`
 * when the write failed.
 *
 * This provider is the ONLY writer of `appSettings`. A second store that also
 * wrote the key destroyed settings: each read it once at mount and then wrote a
 * whole stale snapshot over the other's, and services/localStateMirror synced
 * the loss to every device.
 */
const persistSettings = (settings: AppSettings): string | null => {
  try {
    const raw = JSON.stringify(settings);
    localStorage.setItem('appSettings', raw);
    return raw;
  } catch {
    // Ignore storage errors
    return null;
  }
};

interface A11yMirroredFlags {
  highContrast: boolean;
  largeText: boolean;
  reducedAnimations: boolean;
}

const loadInitialSettings = (): AppSettings => {
  const base = loadStoredSettings();
  if (readStorageItem(A11Y_PREFS_STORAGE_KEY) !== null) {
    const prefs = getA11yPrefs();
    return {
      ...base,
      workoutSettings: {
        ...base.workoutSettings,
        highContrast: prefs.contrast === 'high',
        largeText: prefs.textSize > 100,
        reducedAnimations: prefs.reduceMotion,
      },
    };
  }
  return base;
};

const readA11yFlagsFromSettings = (appSettings: AppSettings): A11yMirroredFlags => ({
  highContrast: appSettings.workoutSettings.highContrast,
  largeText: appSettings.workoutSettings.largeText,
  reducedAnimations: appSettings.workoutSettings.reducedAnimations,
});

const mirrorWorkoutA11yChanges = (
  mirroredRef: React.MutableRefObject<A11yMirroredFlags | null>,
  updates: Partial<WorkoutSettings>
): void => {
  const prev = mirroredRef.current ?? readA11yFlagsFromSettings(loadInitialSettings());
  const nextHighContrast = updates.highContrast ?? prev.highContrast;
  const nextLargeText = updates.largeText ?? prev.largeText;
  const nextReducedAnimations = updates.reducedAnimations ?? prev.reducedAnimations;

  const currentPrefs = getA11yPrefs();
  const patch: Partial<Omit<A11yPrefs, 'version'>> = {};

  if (nextHighContrast !== prev.highContrast) {
    if (nextHighContrast && currentPrefs.contrast !== 'high') {
      patch.contrast = 'high';
    } else if (!nextHighContrast && currentPrefs.contrast === 'high') {
      patch.contrast = 'off';
    }
  }
  if (nextLargeText !== prev.largeText) {
    if (nextLargeText && currentPrefs.textSize === 100) {
      patch.textSize = 115;
    } else if (!nextLargeText && currentPrefs.textSize !== 100) {
      patch.textSize = 100;
    }
  }
  if (
    nextReducedAnimations !== prev.reducedAnimations &&
    currentPrefs.reduceMotion !== nextReducedAnimations
  ) {
    patch.reduceMotion = nextReducedAnimations;
  }

  mirroredRef.current = {
    highContrast: nextHighContrast,
    largeText: nextLargeText,
    reducedAnimations: nextReducedAnimations,
  };

  if (Object.keys(patch).length > 0) {
    setA11yPrefs(patch);
  }
};

const applyDocumentAppearance = (
  highContrast: boolean,
  largeText: boolean,
  reducedAnimations: boolean,
  darkMode: boolean
): void => {
  const latestPrefs = getA11yPrefs();
  applyA11yPrefsToDocument(latestPrefs);
  document.documentElement.classList.toggle(
    'reduce-motion',
    reducedAnimations || latestPrefs.reduceMotion
  );
  document.documentElement.classList.toggle(
    'high-contrast',
    highContrast || latestPrefs.contrast === 'high'
  );
  document.documentElement.classList.toggle('large-text', largeText || latestPrefs.textSize > 100);
  document.documentElement.classList.toggle('dark', darkMode);
};

export const SettingsProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [settings, setSettings] = useState<AppSettings>(loadInitialSettings);

  // Browser storage is cleared before a different auth identity is exposed.
  // Reset this provider's in-memory copy at the same point so stale settings
  // cannot remain visible until the next full reload.
  const mirrorTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const skipNextMirrorRef = useRef(false);
  const lastAdoptedRef = useRef<string | null>(null);
  // Track the last accessibility booleans mirrored between Settings and the
  // Regulation 35 `a11yPrefs` store so bi-directional syncing never loops.
  const prevA11yMirroredRef = useRef<A11yMirroredFlags | null>(null);

  useEffect(() => {
    const resetForUserChange = () => {
      if (mirrorTimerRef.current !== null) {
        clearTimeout(mirrorTimerRef.current);
        mirrorTimerRef.current = null;
      }
      skipNextMirrorRef.current = true;
      prevA11yMirroredRef.current = {
        highContrast: DEFAULT_WORKOUT_SETTINGS.highContrast,
        largeText: DEFAULT_WORKOUT_SETTINGS.largeText,
        reducedAnimations: DEFAULT_WORKOUT_SETTINGS.reducedAnimations,
      };
      setSettings({ ...DEFAULT_SETTINGS, darkMode: systemPrefersDark() });
    };
    window.addEventListener('auth:local-data-cleared', resetForUserChange);
    return () => window.removeEventListener('auth:local-data-cleared', resetForUserChange);
  }, []);

  // Keep state updaters pure (no side effects): React Strict Mode runs updaters
  // twice, which would double-write to localStorage. Persistence is handled by
  // the effect below instead, while `a11yPrefs` mirroring runs directly here.
  const updateSettings = useCallback((updates: Partial<AppSettings>) => {
    setSettings((prev) => ({
      ...prev,
      ...updates,
      workoutSettings: {
        ...prev.workoutSettings,
        ...(updates.workoutSettings ?? {}),
      },
    }));
    if (updates.workoutSettings) {
      mirrorWorkoutA11yChanges(prevA11yMirroredRef, updates.workoutSettings);
    }
  }, []);

  const updateWorkoutSettings = useCallback((updates: Partial<WorkoutSettings>) => {
    setSettings((prev) =>
      mergeSettings({
        ...prev,
        workoutSettings: {
          ...prev.workoutSettings,
          ...updates,
        },
      })
    );
    mirrorWorkoutA11yChanges(prevA11yMirroredRef, updates);
  }, []);

  // Persist whenever settings change, but skip the initial render so we don't
  // immediately rewrite the values we just loaded from storage. Debounce-mirror
  // local edits to cloud so `localStateMirror` records fresh local timestamps
  // and stale cloud pulls never clobber newer local settings.
  const hydratedRef = useRef(false);
  // The exact string last written by this provider. Used to tell our own value
  // apart from one written outside React (see the adopt effect below).
  const lastWrittenRef = useRef<string | null>(null);
  useEffect(() => {
    if (!hydratedRef.current) {
      hydratedRef.current = true;
      return;
    }
    const written = persistSettings(settings);
    if (written === null) return;
    lastWrittenRef.current = written;

    if (skipNextMirrorRef.current || written === lastAdoptedRef.current) {
      skipNextMirrorRef.current = false;
      lastAdoptedRef.current = null;
      return;
    }

    if (mirrorTimerRef.current !== null) {
      clearTimeout(mirrorTimerRef.current);
    }
    mirrorTimerRef.current = setTimeout(() => {
      mirrorTimerRef.current = null;
      mirrorLocalKey('appSettings');
    }, MIRROR_DEBOUNCE_MS);

    return () => {
      if (mirrorTimerRef.current !== null) {
        clearTimeout(mirrorTimerRef.current);
        mirrorTimerRef.current = null;
      }
    };
  }, [settings]);

  // Adopt a value written to `appSettings` from outside React instead of
  // overwriting it on the next toggle.
  //
  // This provider owns the key, but it is not the only thing that can change it:
  // services/localStateMirror rehydrates the raw string after a cloud pull on
  // sign-in, and another tab can write it too. Holding the pre-pull snapshot and
  // then persisting it is the same destroy-then-sync defect with the mirror as
  // the other writer, so re-read on the signals the app already emits
  // (`settings-updated` after a cloud reflection, `storage` from another tab).
  useEffect(() => {
    const adoptExternalWrite = () => {
      const raw = readStorageItem(APP_SETTINGS_STORAGE_KEY);
      // Nothing there, or it is the value we just wrote: nothing to adopt.
      if (raw === null || raw === lastWrittenRef.current) return;

      const parsed = safeJsonParse<Partial<AppSettings>>(raw);
      if (!parsed || typeof parsed !== 'object') return;

      const merged = mergeSettings(parsed);
      lastWrittenRef.current = raw;
      lastAdoptedRef.current = JSON.stringify(merged);
      setSettings(merged);
      mirrorWorkoutA11yChanges(prevA11yMirroredRef, merged.workoutSettings);
    };

    window.addEventListener('storage', adoptExternalWrite);
    window.addEventListener('settings-updated', adoptExternalWrite);
    return () => {
      window.removeEventListener('storage', adoptExternalWrite);
      window.removeEventListener('settings-updated', adoptExternalWrite);
    };
  }, []);

  // Initial reconciliation + live subscription from `a11yPrefs` -> Settings.
  useEffect(() => {
    const syncFromA11y = () => {
      const prefs = getA11yPrefs();
      const nextHighContrast = prefs.contrast === 'high';
      const nextLargeText = prefs.textSize > 100;
      const nextReducedAnimations = prefs.reduceMotion;

      prevA11yMirroredRef.current = {
        highContrast: nextHighContrast,
        largeText: nextLargeText,
        reducedAnimations: nextReducedAnimations,
      };

      setSettings((prev) => {
        const ws = prev.workoutSettings;
        if (
          ws.highContrast === nextHighContrast &&
          ws.largeText === nextLargeText &&
          ws.reducedAnimations === nextReducedAnimations
        ) {
          return prev;
        }
        return {
          ...prev,
          workoutSettings: {
            ...ws,
            highContrast: nextHighContrast,
            largeText: nextLargeText,
            reducedAnimations: nextReducedAnimations,
          },
        };
      });
    };

    const initialFlags = readA11yFlagsFromSettings(loadInitialSettings());
    prevA11yMirroredRef.current = initialFlags;
    const hasStoredA11y = readStorageItem(A11Y_PREFS_STORAGE_KEY) !== null;

    if (hasStoredA11y) {
      applyA11yPrefsToDocument();
    } else {
      const seedPatch: Partial<Omit<A11yPrefs, 'version'>> = {};
      if (initialFlags.highContrast) seedPatch.contrast = 'high';
      if (initialFlags.largeText) seedPatch.textSize = 115;
      if (initialFlags.reducedAnimations) seedPatch.reduceMotion = true;
      if (Object.keys(seedPatch).length > 0) {
        setA11yPrefs(seedPatch);
      } else {
        applyA11yPrefsToDocument();
      }
    }

    return subscribeA11yPrefs(syncFromA11y);
  }, []);

  const { highContrast, largeText, reducedAnimations } = settings.workoutSettings;
  const { darkMode } = settings;

  // Reflect Settings -> `<html>` classes.
  useEffect(() => {
    applyDocumentAppearance(highContrast, largeText, reducedAnimations, darkMode);
  }, [highContrast, largeText, reducedAnimations, darkMode]);

  // Sync haptics toggle to the shared utils/haptics module so legacy callers respect it.
  useEffect(() => {
    setHapticsEnabled(settings.workoutSettings.hapticsEnabled);
  }, [settings.workoutSettings.hapticsEnabled]);

  // Sync sound toggle to the shared utils/audio module so all beeps/dings respect it.
  useEffect(() => {
    setSoundEnabled(settings.workoutSettings.soundEnabled);
  }, [settings.workoutSettings.soundEnabled]);

  const value = useMemo(
    () => ({
      settings,
      updateSettings,
      updateWorkoutSettings,
    }),
    [settings, updateSettings, updateWorkoutSettings]
  );

  return <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>;
};

export const useSettings = (): SettingsContextValue => {
  const context = use(SettingsContext);
  if (!context) {
    throw new Error('useSettings must be used within a SettingsProvider');
  }
  return context;
};

/**
 * Same context, but `null` instead of a throw when no `SettingsProvider` is
 * above the caller.
 *
 * For stores that must defer to this provider as the single writer of
 * `appSettings` yet can legitimately mount without it — error-boundary
 * fallbacks render outside the provider (see hooks/useReducedMotion), as do
 * unit tests that mount a subtree on its own.
 */
export const useOptionalSettings = (): SettingsContextValue | null => use(SettingsContext);

export default SettingsContext;
