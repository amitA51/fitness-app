// PWAUpdatePromptBanner — Fresh Steel "new version available" toast.
//
// vite-plugin-pwa runs in `prompt` mode: a freshly deployed service worker
// installs and then *waits*. Instead of silently sitting there or auto-
// reloading mid-workout, we surface a small, dismissible toast — and defer it
// completely while a strength workout or live cardio session is in progress.
// Tapping "רענון" first dispatches `sparkos:flush-workout-draft` so any
// debounced localStorage draft flushes synchronously, then calls
// `updateServiceWorker(true)` to skip-wait the new SW and reload cleanly.

import { useRegisterSW } from 'virtual:pwa-register/react';
import { X } from 'lucide-react';
import { useEffect, useRef, useSyncExternalStore } from 'react';
import { Z_INDEX } from '../../constants/zIndex';
import './pwa.css';
import {
  flushWorkoutDraft,
  isActiveSessionInProgress,
  notifySessionRecheck,
  subscribeActiveSession,
} from './pwaSessionGuard';

// Re-check for a new deployment during long-lived sessions so a user who keeps
// the app open all day still gets prompted without a manual refresh.
const UPDATE_CHECK_INTERVAL_MS = 60 * 60 * 1000; // 1 hour

// Lightweight poll ONLY while an update is actively waiting and deferred behind
// a live session, so SPA pushState navigations away from /cardio/log or
// /cardio/live (which do not emit popstate) still surface the prompt promptly.
const DEFERRED_RECHECK_INTERVAL_MS = 1000;

export function PWAUpdatePrompt() {
  const swPollRef = useRef<{ timer: ReturnType<typeof setInterval> | null }>({ timer: null });
  const isSessionActive = useSyncExternalStore(
    subscribeActiveSession,
    isActiveSessionInProgress,
    () => false
  );

  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW(_swUrl, swRegistration) {
      if (!swRegistration) return;
      const holder = swPollRef.current;
      if (holder.timer !== null) {
        clearInterval(holder.timer);
      }
      holder.timer = setInterval(() => {
        // Guard: only poll when online and the SW isn't already installing.
        if (swRegistration.installing || !navigator.onLine) return;
        swRegistration.update().catch(() => {
          // Network hiccup — the next interval (or reload) retries.
        });
      }, UPDATE_CHECK_INTERVAL_MS);
    },
  });

  useEffect(() => {
    const holder = swPollRef.current;
    return () => {
      if (holder.timer !== null) {
        clearInterval(holder.timer);
        holder.timer = null;
      }
    };
  }, []);

  useEffect(() => {
    if (!needRefresh || !isSessionActive) return;

    const pollId = setInterval(() => {
      if (!isActiveSessionInProgress()) {
        notifySessionRecheck();
      }
    }, DEFERRED_RECHECK_INTERVAL_MS);

    return () => clearInterval(pollId);
  }, [needRefresh, isSessionActive]);

  const handleRefresh = () => {
    flushWorkoutDraft();
    void updateServiceWorker(true);
  };

  // Kept out of the layout/a11y tree entirely until an update is actually
  // waiting and no live workout/cardio session is active; <output> + aria-live
  // announces it for screen readers on mount.
  if (!needRefresh || isSessionActive) return null;

  return (
    <output
      aria-live="polite"
      dir="rtl"
      lang="he"
      className="pwa-update-toast"
      style={{ zIndex: Z_INDEX.toast }}
    >
      <span className="pwa-update-label">גרסה חדשה זמינה</span>
      <button type="button" onClick={handleRefresh} className="pwa-update-refresh-btn focus-ring">
        רענון
      </button>
      <button
        type="button"
        onClick={() => setNeedRefresh(false)}
        aria-label="התעלם מעדכון"
        className="pwa-update-dismiss-btn focus-ring"
      >
        <X size={18} aria-hidden="true" />
      </button>
    </output>
  );
}
