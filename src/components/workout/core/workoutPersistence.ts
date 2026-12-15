// Workout draft persistence & lifecycle helpers — extracted from WorkoutProvider
import { webPlatform } from '../../../platform/web';
import type { PlatformAdapter } from '../../../platform/web';
import type { AppSettings } from '../../../types';
import { logger } from '../../../utils/logger';
import { safeJsonParse } from '../../../utils/safeJson';
import { showToast } from '../../ui/GlobalToast';
import type { WorkoutState } from './workoutTypes';

export const STORAGE_KEY = 'active_workout_v3_state';

// A persisted draft whose clock is older than this is treated as having a STALE
// CLOCK — not as garbage. Resuming its ancient startTimestamp would open the
// live timer at hours-elapsed and save a nonsensical duration, so the clock is
// reset on restore while every logged set is kept.
export const MAX_DRAFT_AGE_MS = 24 * 60 * 60 * 1000;

export const workoutPlatform: PlatformAdapter = webPlatform;

// O(1) Immer reference snapshot of persistence-worthy durable slices.
// Replaces JSON.stringify over the entire workout state on every dispatch
// (including numpad keypresses and overlay toggles).
export interface DurableSnapshot {
  exercises: WorkoutState['exercises'];
  currentExerciseIndex: number;
  supersetGroups: WorkoutState['supersetGroups'];
  startTimestamp: number;
  totalPausedTime: number;
  lastPauseTimestamp: number | null;
  isPaused: boolean;
  restTimerActive: boolean;
  restTimerEndTime: number | null;
  restTimerTotalTime: number;
  finalized: boolean;
}

export const captureDurableSnapshot = (s: WorkoutState): DurableSnapshot => ({
  exercises: s.exercises,
  currentExerciseIndex: s.currentExerciseIndex,
  supersetGroups: s.supersetGroups,
  startTimestamp: s.startTimestamp,
  totalPausedTime: s.totalPausedTime,
  lastPauseTimestamp: s.lastPauseTimestamp,
  isPaused: s.isPaused,
  restTimerActive: s.restTimer.active,
  restTimerEndTime: s.restTimer.endTime,
  restTimerTotalTime: s.restTimer.totalTime,
  finalized: s.finalized,
});

export const isSameDurableSnapshot = (a: DurableSnapshot | null, b: DurableSnapshot): boolean =>
  a !== null &&
  a.exercises === b.exercises &&
  a.currentExerciseIndex === b.currentExerciseIndex &&
  a.supersetGroups === b.supersetGroups &&
  a.startTimestamp === b.startTimestamp &&
  a.totalPausedTime === b.totalPausedTime &&
  a.lastPauseTimestamp === b.lastPauseTimestamp &&
  a.isPaused === b.isPaused &&
  a.restTimerActive === b.restTimerActive &&
  a.restTimerEndTime === b.restTimerEndTime &&
  a.restTimerTotalTime === b.restTimerTotalTime &&
  a.finalized === b.finalized;

export const emitWorkoutLifecycle = (detail: {
  phase: 'start' | 'reset' | 'finish' | 'unmount';
  active: boolean;
}): void => {
  if (typeof window === 'undefined') return;
  try {
    window.dispatchEvent(new CustomEvent('sparkos:workout-lifecycle', { detail }));
  } catch {
    // Ignore in non-DOM environments
  }
};

/**
 * Write one value and PROVE it landed (distinguishes silent no-ops in Safari
 * private mode or quota-exceeded storage via read-back).
 */
const writeVerified = (value: string): boolean => {
  try {
    workoutPlatform.setItem(STORAGE_KEY, value);
  } catch {
    return false;
  }
  try {
    return workoutPlatform.getItem(STORAGE_KEY) === value;
  } catch {
    return false;
  }
};

/**
 * Stringify-then-store with a single retry that drops transient/UI-only
 * fields (overlays, celebrations, ghost data) if the first attempt fails.
 */
const persistState = (state: WorkoutState): boolean => {
  if (state.finalized) {
    try {
      workoutPlatform.removeItem(STORAGE_KEY);
    } catch {
      // ignore
    }
    return true;
  }
  const payload = { ...state, lastPersistedAt: Date.now() };
  try {
    if (writeVerified(JSON.stringify(payload))) return true;
  } catch (err) {
    logger.workout?.warn?.('Workout state serialize failed, trying slim payload', err);
  }
  try {
    const slim = {
      exercises: state.exercises,
      currentExerciseIndex: state.currentExerciseIndex,
      supersetGroups: state.supersetGroups,
      startTimestamp: state.startTimestamp,
      totalPausedTime: state.totalPausedTime,
      lastPauseTimestamp: state.lastPauseTimestamp,
      isPaused: state.isPaused,
      restTimer: state.restTimer,
      appSettings: state.appSettings,
      lastPersistedAt: payload.lastPersistedAt,
    };
    if (writeVerified(JSON.stringify(slim))) {
      logger.workout?.warn?.('Workout state slim-persist succeeded after full failure');
      return true;
    }
  } catch (err2) {
    logger.workout?.error?.('Workout state slim serialize failed', err2);
  }
  logger.workout?.error?.('Workout state persist failed (full + slim) — store is unwritable');
  return false;
};

let persistFailureNotified = false;

/**
 * Persist workout state and surface an unwritable-store toast once per session.
 */
export const persistWorkoutState = (state: WorkoutState): boolean => {
  const ok = persistState(state);
  if (ok || persistFailureNotified) return ok;
  persistFailureNotified = true;
  showToast('האימון לא נשמר במכשיר', {
    variant: 'error',
    description:
      'הסטים קיימים רק בזיכרון הדפדפן. סיימו את האימון עכשיו כדי לשמור אותו — סגירת הכרטיסייה תמחק אותם.',
    duration: 8000,
  });
  return ok;
};

/** Re-arm the unwritable-store notice on a new provider mount. */
export const resetPersistFailureNotice = (): void => {
  persistFailureNotified = false;
};

/**
 * Fallback seed for `appSettings`, used ONLY when no `SettingsProvider` is
 * mounted above WorkoutProvider.
 */
export const loadFallbackAppSettings = (): AppSettings => {
  try {
    const stored = workoutPlatform.getItem('appSettings');
    if (!stored) return {} as AppSettings;
    const parsed = safeJsonParse<AppSettings>(stored);
    return parsed && typeof parsed === 'object' ? parsed : ({} as AppSettings);
  } catch {
    return {} as AppSettings;
  }
};

/**
 * Load a persisted workout draft (if present and uncompleted) plus whether
 * its clock is stale (> 24h old).
 */
export const loadSavedWorkoutDraft = (): { draft: WorkoutState; clockStale: boolean } | null => {
  try {
    const saved = workoutPlatform.getItem(STORAGE_KEY);
    if (!saved) return null;
    const parsed = safeJsonParse<WorkoutState & { _completed?: boolean }>(saved);
    if (!parsed) return null;
    if (parsed._completed) {
      workoutPlatform.removeItem(STORAGE_KEY);
      return null;
    }
    const lastWrite = parsed.lastPersistedAt ?? parsed.lastPauseTimestamp ?? null;
    const clockStale = !!lastWrite && Date.now() - lastWrite > MAX_DRAFT_AGE_MS;
    if (clockStale) {
      logger.workout?.warn?.('Restored draft has a stale clock — resetting timers, keeping sets', {
        ageMs: Date.now() - (lastWrite as number),
        exercises: parsed.exercises?.length ?? 0,
      });
    }
    return { draft: parsed, clockStale };
  } catch {
    return null;
  }
};
