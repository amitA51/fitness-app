// Pure session-guard utilities for PWA updates and chunk-reload deferral.
// Kept separate from the React component so Fast Refresh (`only-export-components`)
// stays clean while main.tsx and tests share the same contract.

export const ACTIVE_WORKOUT_STORAGE_KEY = 'active_workout_v3_state';
export const CARDIO_LIVE_STORAGE_KEY = 'cardio_live_v1';

export const WORKOUT_LIFECYCLE_EVENT = 'sparkos:workout-lifecycle';
export const FLUSH_WORKOUT_DRAFT_EVENT = 'sparkos:flush-workout-draft';

const ACTIVE_SESSION_PATH_PREFIXES = ['/workout', '/cardio/live', '/cardio/log'] as const;

interface StoredWorkoutDraft {
  finalized?: boolean;
  exercises?: unknown[];
}

const sessionListeners = new Set<() => void>();

/** Wake subscribers (e.g. deferred polling) to re-read `isActiveSessionInProgress()`. */
export function notifySessionRecheck(): void {
  for (const listener of sessionListeners) {
    listener();
  }
}

/**
 * Subscribe to browser events that can transition an active workout / live
 * cardio session on or off, for use with React's `useSyncExternalStore`.
 */
export function subscribeActiveSession(onStoreChange: () => void): () => void {
  sessionListeners.add(onStoreChange);
  if (typeof window === 'undefined') {
    return () => {
      sessionListeners.delete(onStoreChange);
    };
  }

  const onStorage = (event: Event) => {
    const storageKey = (event as StorageEvent).key;
    if (
      storageKey === null ||
      storageKey === undefined ||
      storageKey === ACTIVE_WORKOUT_STORAGE_KEY ||
      storageKey === CARDIO_LIVE_STORAGE_KEY
    ) {
      onStoreChange();
    }
  };

  window.addEventListener('popstate', onStoreChange);
  window.addEventListener(WORKOUT_LIFECYCLE_EVENT, onStoreChange);
  window.addEventListener('storage', onStorage);

  return () => {
    sessionListeners.delete(onStoreChange);
    window.removeEventListener('popstate', onStoreChange);
    window.removeEventListener(WORKOUT_LIFECYCLE_EVENT, onStoreChange);
    window.removeEventListener('storage', onStorage);
  };
}

/**
 * True while a strength workout or live cardio session is in progress and an
 * abrupt reload would destroy rest timers, WakeLock, GPS tracking, or unsaved
 * sets. Checks both the active route pathname and persisted in-progress drafts.
 */
export function isActiveSessionInProgress(): boolean {
  if (typeof window === 'undefined') return false;

  const pathname = window.location?.pathname ?? '';
  if (ACTIVE_SESSION_PATH_PREFIXES.some((prefix) => pathname.startsWith(prefix))) {
    return true;
  }

  try {
    const workoutRaw = window.localStorage.getItem(ACTIVE_WORKOUT_STORAGE_KEY);
    if (workoutRaw) {
      try {
        const parsed = JSON.parse(workoutRaw) as StoredWorkoutDraft | null;
        if (
          parsed !== null &&
          parsed.finalized !== true &&
          Array.isArray(parsed.exercises) &&
          parsed.exercises.length > 0
        ) {
          return true;
        }
      } catch {
        // Corrupt draft JSON — do not block updates indefinitely.
      }
    }

    const cardioRaw = window.localStorage.getItem(CARDIO_LIVE_STORAGE_KEY);
    if (cardioRaw !== null && cardioRaw.trim().length > 0) {
      return true;
    }
  } catch {
    // Storage unavailable (private mode / restricted context) — rely on pathname.
  }

  return false;
}

/**
 * Notify active workout state providers to flush any debounced localStorage
 * draft synchronously before an impending page reload.
 */
export function flushWorkoutDraft(): void {
  if (typeof window === 'undefined') return;
  try {
    window.dispatchEvent(new CustomEvent(FLUSH_WORKOUT_DRAFT_EVENT));
  } catch {
    // Best-effort flush in non-standard environments.
  }
}
