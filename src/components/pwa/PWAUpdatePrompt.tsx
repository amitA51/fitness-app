// PWAUpdatePrompt — Fresh Steel "new version available" toast.
//
// vite-plugin-pwa runs in `prompt` mode: a freshly deployed service worker
// installs and then *waits*. Instead of silently sitting there (the old bug:
// users saw a stale build until they manually cleared the cache) or auto-
// reloading mid-workout, we surface a small, dismissible toast — and defer it
// completely while a strength workout or live cardio session is in progress.
// Tapping "רענון" first dispatches `sparkos:flush-workout-draft` so any
// debounced localStorage draft flushes synchronously, then calls
// `updateServiceWorker(true)` to skip-wait the new SW and reload cleanly.
//
// The hook also self-registers the SW (no manual registerSW needed) and is a
// no-op in dev unless devOptions.enabled, so it never fights Vite's HMR socket.

import { useRegisterSW } from 'virtual:pwa-register/react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Z_INDEX } from '../../constants/zIndex';

// Re-check for a new deployment during long-lived sessions so a user who keeps
// the app open all day still gets prompted without a manual refresh.
const UPDATE_CHECK_INTERVAL_MS = 60 * 60 * 1000; // 1 hour

// Lightweight poll ONLY while an update is actively waiting and deferred behind
// a live session, so SPA pushState navigations away from /cardio/log or
// /cardio/live (which do not emit popstate) still surface the prompt promptly.
const DEFERRED_RECHECK_INTERVAL_MS = 1000;

const ACTIVE_WORKOUT_STORAGE_KEY = 'active_workout_v3_state';
const CARDIO_LIVE_STORAGE_KEY = 'cardio_live_v1';

export const WORKOUT_LIFECYCLE_EVENT = 'sparkos:workout-lifecycle';
export const FLUSH_WORKOUT_DRAFT_EVENT = 'sparkos:flush-workout-draft';

const ACTIVE_SESSION_PATH_PREFIXES = ['/workout', '/cardio/live', '/cardio/log'] as const;

interface StoredWorkoutDraft {
  finalized?: boolean;
  exercises?: unknown[];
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

export function PWAUpdatePrompt() {
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const [isSessionActive, setIsSessionActive] = useState<boolean>(isActiveSessionInProgress);

  const syncSessionActive = useCallback(() => {
    setIsSessionActive(isActiveSessionInProgress());
  }, []);

  useEffect(() => {
    return () => {
      if (intervalRef.current !== null) {
        clearInterval(intervalRef.current);
        intervalRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const onStorage = (event: Event) => {
      const storageKey = (event as StorageEvent).key;
      if (
        storageKey === null ||
        storageKey === undefined ||
        storageKey === ACTIVE_WORKOUT_STORAGE_KEY ||
        storageKey === CARDIO_LIVE_STORAGE_KEY
      ) {
        syncSessionActive();
      }
    };

    window.addEventListener('popstate', syncSessionActive);
    window.addEventListener(WORKOUT_LIFECYCLE_EVENT, syncSessionActive);
    window.addEventListener('storage', onStorage);

    return () => {
      window.removeEventListener('popstate', syncSessionActive);
      window.removeEventListener(WORKOUT_LIFECYCLE_EVENT, syncSessionActive);
      window.removeEventListener('storage', onStorage);
    };
  }, [syncSessionActive]);

  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW(_swUrl, registration) {
      if (!registration) return;
      if (intervalRef.current !== null) {
        clearInterval(intervalRef.current);
      }
      intervalRef.current = setInterval(() => {
        // Guard: only poll when online and the SW isn't already installing.
        if (registration.installing || !navigator.onLine) return;
        registration.update().catch(() => {
          // Network hiccup — the next interval (or reload) retries.
        });
      }, UPDATE_CHECK_INTERVAL_MS);
    },
  });

  // Evaluate synchronously on render as well so a pushState navigation into
  // /workout or /cardio/* right before needRefresh flips never flashes the toast.
  const sessionActiveNow = needRefresh ? isActiveSessionInProgress() : isSessionActive;

  useEffect(() => {
    if (!needRefresh) return;
    const active = isActiveSessionInProgress();
    if (active !== isSessionActive) {
      setIsSessionActive(active);
    }
    if (!active) return;

    const pollId = setInterval(() => {
      if (!isActiveSessionInProgress()) {
        setIsSessionActive(false);
      }
    }, DEFERRED_RECHECK_INTERVAL_MS);

    return () => clearInterval(pollId);
  }, [needRefresh, isSessionActive]);

  const handleRefresh = () => {
    flushWorkoutDraft();
    void updateServiceWorker(true);
  };

  // Kept out of the layout/a11y tree entirely until an update is actually
  // waiting and no live workout/cardio session is active; role="status" +
  // aria-live announces it for screen readers on mount.
  if (!needRefresh || sessionActiveNow) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      dir="rtl"
      style={{
        position: 'fixed',
        left: '50%',
        transform: 'translateX(-50%)',
        bottom: 'calc(env(safe-area-inset-bottom, 0px) + 84px)',
        zIndex: Z_INDEX.toast,
        display: 'flex',
        alignItems: 'center',
        gap: 12,
        maxWidth: 'min(92vw, 420px)',
        padding: '10px 12px 10px 16px',
        background: 'var(--color-surface-elevated)',
        color: 'var(--fs-ink)',
        border: '1px solid var(--color-separator)',
        borderRadius: 'var(--radius-asymmetric, 14px)',
        boxShadow: 'var(--shadow-glow-accent, 0 8px 28px rgba(0,0,0,0.18))',
      }}
    >
      <span
        style={{
          fontFamily: 'var(--font-mono, monospace)',
          fontSize: 13,
          fontWeight: 600,
        }}
      >
        גרסה חדשה זמינה
      </span>
      <button
        type="button"
        onClick={handleRefresh}
        style={{
          flexShrink: 0,
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          minHeight: 44,
          padding: '6px 16px',
          background: 'var(--fs-accent)',
          color: 'var(--color-ink-on-accent)',
          border: 'none',
          borderRadius: 999,
          fontFamily: 'var(--font-mono, monospace)',
          fontSize: 13,
          fontWeight: 700,
          cursor: 'pointer',
        }}
      >
        רענון
      </button>
      <button
        type="button"
        onClick={() => setNeedRefresh(false)}
        aria-label="התעלם מעדכון"
        style={{
          flexShrink: 0,
          width: 44,
          height: 44,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          background: 'transparent',
          color: 'var(--fs-ink)',
          border: 'none',
          borderRadius: 999,
          fontSize: 18,
          lineHeight: 1,
          cursor: 'pointer',
          opacity: 0.6,
        }}
      >
        ×
      </button>
    </div>
  );
}
