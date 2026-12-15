// Side-effect hooks for WorkoutProvider — persistence, lifecycle, visibility,
// haptics/sound, settings reconciliation, and wake lock.
import type React from 'react';
import { useEffect, useLayoutEffect, useRef } from 'react';
import type { useOptionalSettings } from '../../../contexts/SettingsContext';
import type { AppSettings } from '../../../types';
import { triggerHapticEffect, vibratePattern } from '../../../utils/haptics';
import { safeJsonParse } from '../../../utils/safeJson';
import {
  type DurableSnapshot,
  captureDurableSnapshot,
  emitWorkoutLifecycle,
  isSameDurableSnapshot,
  persistWorkoutState,
  resetPersistFailureNotice,
  workoutPlatform,
} from './workoutPersistence';
import { HAPTIC_PATTERNS, type WorkoutAction, type WorkoutState } from './workoutTypes';

type OptionalSettingsCtx = ReturnType<typeof useOptionalSettings>;

interface UseWorkoutProviderEffectsParams {
  state: WorkoutState;
  dispatch: React.Dispatch<WorkoutAction>;
  appSettingsContext: OptionalSettingsCtx;
}

export function useWorkoutProviderEffects({
  state,
  dispatch,
  appSettingsContext,
}: UseWorkoutProviderEffectsParams): void {
  const appSettingsContextRef = useRef(appSettingsContext);
  useLayoutEffect(() => {
    appSettingsContextRef.current = appSettingsContext;
  }, [appSettingsContext]);

  const stateRef = useRef(state);
  useLayoutEffect(() => {
    stateRef.current = state;
  }, [state]);

  const persistTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastPersistedRef = useRef<DurableSnapshot | null>(null);
  const wakeLockVisibilityRef = useRef<((hidden: boolean) => void) | null>(null);

  // Re-arm unwritable-store notice on provider mount.
  useEffect(() => {
    resetPersistFailureNotice();
  }, []);

  // Broadcast lifecycle events on mount / unmount.
  useEffect(() => {
    emitWorkoutLifecycle({
      phase: 'start',
      active: !stateRef.current.finalized && stateRef.current.exercises.length > 0,
    });
    return () => {
      emitWorkoutLifecycle({ phase: 'unmount', active: false });
    };
  }, []);

  const prevLifecycleRef = useRef<{
    finalized: boolean;
    exerciseCount: number;
    startTimestamp: number;
  } | null>(null);

  useEffect(() => {
    const prev = prevLifecycleRef.current;
    const next = {
      finalized: state.finalized,
      exerciseCount: state.exercises.length,
      startTimestamp: state.startTimestamp,
    };
    prevLifecycleRef.current = next;
    if (!prev) return;

    if (!prev.finalized && next.finalized) {
      if (persistTimeoutRef.current) {
        clearTimeout(persistTimeoutRef.current);
        persistTimeoutRef.current = null;
      }
      persistWorkoutState(state);
      lastPersistedRef.current = captureDurableSnapshot(state);
      emitWorkoutLifecycle({ phase: 'finish', active: false });
    } else if (
      !next.finalized &&
      ((prev.exerciseCount > 0 && next.exerciseCount === 0) ||
        prev.startTimestamp !== next.startTimestamp)
    ) {
      emitWorkoutLifecycle({ phase: 'reset', active: next.exerciseCount > 0 });
    } else if (!next.finalized && prev.exerciseCount === 0 && next.exerciseCount > 0) {
      emitWorkoutLifecycle({ phase: 'start', active: true });
    }
  }, [state]);

  // Synchronous flush hook for emergency reloads (PWA update, chunk-error recovery).
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleFlushDraft = () => {
      if (persistTimeoutRef.current) {
        clearTimeout(persistTimeoutRef.current);
        persistTimeoutRef.current = null;
      }
      persistWorkoutState(stateRef.current);
      lastPersistedRef.current = captureDurableSnapshot(stateRef.current);
    };
    window.addEventListener('sparkos:flush-workout-draft', handleFlushDraft);
    return () => {
      window.removeEventListener('sparkos:flush-workout-draft', handleFlushDraft);
    };
  }, []);

  // Debounced durable persistence (O(1) Immer ref checks).
  useEffect(() => {
    const snapshot = captureDurableSnapshot(state);
    if (isSameDurableSnapshot(lastPersistedRef.current, snapshot)) return;
    lastPersistedRef.current = snapshot;

    if (persistTimeoutRef.current) {
      clearTimeout(persistTimeoutRef.current);
    }

    persistTimeoutRef.current = setTimeout(() => {
      persistWorkoutState(state);
    }, 500);

    return () => {
      if (persistTimeoutRef.current) {
        clearTimeout(persistTimeoutRef.current);
      }
    };
  }, [state]);

  // Flush latest state on unmount to avoid losing the last debounced write.
  useEffect(
    () => () => {
      persistWorkoutState(stateRef.current);
    },
    []
  );

  // Visibility & beforeunload persistence + rest timer sync on resume.
  useEffect(() => {
    const removeVisibility = workoutPlatform.onVisibilityChange((hidden) => {
      wakeLockVisibilityRef.current?.(hidden);
      if (hidden) {
        persistWorkoutState(stateRef.current);
      } else if (stateRef.current.restTimer.active && stateRef.current.restTimer.endTime) {
        dispatch({ type: 'SYNC_REST_TIMER' });
      }
    });

    const removeUnload = workoutPlatform.onBeforeUnload(() => {
      persistWorkoutState(stateRef.current);
    });

    return () => {
      removeVisibility();
      removeUnload();
    };
  }, [dispatch]);

  // Periodic 30-second auto-save backup (skipped if unchanged).
  useEffect(() => {
    const intervalId = setInterval(() => {
      const snapshot = captureDurableSnapshot(stateRef.current);
      if (isSameDurableSnapshot(lastPersistedRef.current, snapshot)) return;
      lastPersistedRef.current = snapshot;
      persistWorkoutState(stateRef.current);
    }, 30000);

    return () => clearInterval(intervalId);
  }, []);

  // Haptic + sound feedback (rest end / set complete).
  useEffect(() => {
    if (!state.pendingHaptic) return;

    const ws = state.appSettings?.workoutSettings;

    if (state.pendingHaptic === 'SET_COMPLETE') {
      if (ws?.hapticsEnabled !== false) {
        triggerHapticEffect('success');
      }
    } else if (state.pendingHaptic === 'REST_END') {
      if (ws?.hapticsEnabled && ws?.restTimerVibrate !== false) {
        vibratePattern([...HAPTIC_PATTERNS.REST_END]);
      }
      if (ws?.soundEnabled !== false && ws?.restTimerSound !== false) {
        workoutPlatform.playRestEndSound();
      }
    }

    dispatch({ type: 'CLEAR_PENDING_HAPTIC' });
  }, [state.pendingHaptic, state.appSettings?.workoutSettings, dispatch]);

  // Keep utils/audio soundEnabled gate synced with active workout settings.
  useEffect(() => {
    const enabled = state.appSettings?.workoutSettings?.soundEnabled;
    if (typeof enabled === 'boolean') {
      workoutPlatform.setSoundEnabled(enabled);
    }
  }, [state.appSettings?.workoutSettings?.soundEnabled]);

  // Bidirectional settings reconciliation (SettingsProvider is single writer).
  const agreedSettingsRef = useRef<{ workout: string; context: string } | null>(null);
  const lastSettingsRefs = useRef<{ workout: unknown; context: unknown }>({
    workout: undefined,
    context: undefined,
  });

  const contextWorkoutSettings = appSettingsContext?.settings.workoutSettings;

  useEffect(() => {
    const workoutSettings = state.appSettings?.workoutSettings;

    if (agreedSettingsRef.current === null) {
      agreedSettingsRef.current = {
        workout: workoutSettings ? JSON.stringify(workoutSettings) : '',
        context: contextWorkoutSettings ? JSON.stringify(contextWorkoutSettings) : '',
      };
      lastSettingsRefs.current = {
        workout: workoutSettings,
        context: contextWorkoutSettings,
      };
      return;
    }

    if (!workoutSettings) return;

    if (
      workoutSettings === lastSettingsRefs.current.workout &&
      contextWorkoutSettings === lastSettingsRefs.current.context
    ) {
      return;
    }
    lastSettingsRefs.current = {
      workout: workoutSettings,
      context: contextWorkoutSettings,
    };

    const agreed = agreedSettingsRef.current;
    const workoutSignature = JSON.stringify(workoutSettings);
    const contextSignature = contextWorkoutSettings ? JSON.stringify(contextWorkoutSettings) : '';

    const workoutMoved = workoutSignature !== agreed.workout;
    const contextMoved = contextSignature !== agreed.context;
    if (!workoutMoved && !contextMoved) return;

    if (contextMoved && contextWorkoutSettings) {
      agreedSettingsRef.current = { ...agreed, context: contextSignature };
      dispatch({ type: 'UPDATE_SETTINGS', payload: contextWorkoutSettings });
      return;
    }

    agreedSettingsRef.current = { ...agreed, workout: workoutSignature };

    const context = appSettingsContextRef.current;
    if (context) {
      context.updateWorkoutSettings(workoutSettings);
      return;
    }

    try {
      const existingSettings = workoutPlatform.getItem('appSettings');
      const parsed: AppSettings = existingSettings
        ? (safeJsonParse<AppSettings>(existingSettings) ?? ({} as AppSettings))
        : ({} as AppSettings);
      const updated = {
        ...parsed,
        workoutSettings: {
          ...(parsed.workoutSettings || {}),
          ...workoutSettings,
        },
      };
      workoutPlatform.setItem('appSettings', JSON.stringify(updated));
    } catch {
      // Silently handle settings persistence errors
    }
  }, [state.appSettings?.workoutSettings, contextWorkoutSettings, dispatch]);

  // Wake lock (single owner, unmount-safe + visibilitychange re-acquire).
  useEffect(() => {
    if (!state.appSettings?.workoutSettings?.keepAwake) {
      wakeLockVisibilityRef.current = null;
      return;
    }

    let isActive = true;
    let wakeLockHandle: { release: () => void } | null = null;

    const releaseCurrent = () => {
      const handle = wakeLockHandle;
      wakeLockHandle = null;
      if (handle) {
        try {
          handle.release();
        } catch {
          // Sentinel may already have been released by the OS
        }
      }
    };

    const acquire = async () => {
      if (!isActive) return;
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      releaseCurrent();
      const handle = await workoutPlatform.requestWakeLock();
      if (!isActive) {
        try {
          handle?.release();
        } catch {
          // Ignore release errors on stale sentinel
        }
        return;
      }
      wakeLockHandle = handle;
    };

    wakeLockVisibilityRef.current = (hidden) => {
      if (hidden) {
        releaseCurrent();
      } else if (isActive) {
        void acquire();
      }
    };

    void acquire();

    return () => {
      isActive = false;
      wakeLockVisibilityRef.current = null;
      releaseCurrent();
    };
  }, [state.appSettings?.workoutSettings?.keepAwake]);
}
