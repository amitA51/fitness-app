// useWorkoutTimer - Isolated timer hook that updates locally without parent re-renders
// This is CRITICAL for fixing the button responsiveness issue

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { webPlatform } from '../../../platform/web';
import { HAPTIC_PATTERNS } from '../../../utils/haptics';
import { useWorkoutDispatch, useWorkoutSettingsRaw, useWorkoutState } from '../core/WorkoutContext';

/**
 * Format seconds to time string (MM:SS or H:MM:SS)
 */
export const formatTime = (totalSeconds: number): string => {
  const h = Math.floor(totalSeconds / 3600);
  const m = Math.floor((totalSeconds % 3600) / 60);
  const s = Math.floor(totalSeconds % 60);
  if (h > 0) {
    return `${h}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  }
  return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
};

interface UseWorkoutTimerOptions {
  startTimestamp: number;
  totalPausedTime: number;
  isPaused: boolean;
}

/**
 * Isolated timer hook - updates locally every second WITHOUT triggering parent re-renders
 *
 * PERFORMANCE FIX: This replaces the previous SYNC_TIMER action that caused full-tree re-renders.
 * Now only the timer display component re-renders every second.
 */
export function useWorkoutTimer({
  startTimestamp,
  totalPausedTime,
  isPaused,
}: UseWorkoutTimerOptions): {
  seconds: number;
  formatted: string;
} {
  const [seconds, setSeconds] = useState(() => {
    return Math.max(0, Math.floor((Date.now() - startTimestamp - totalPausedTime) / 1000));
  });

  useEffect(() => {
    if (isPaused) return;

    // Calculate elapsed using only the reducer's totalPausedTime (no local tracking)
    const calculateElapsed = () => {
      const now = Date.now();
      const elapsed = now - startTimestamp - totalPausedTime;
      return Math.max(0, Math.floor(elapsed / 1000));
    };

    // Initial set
    setSeconds(calculateElapsed());

    // Update every second
    const intervalId = setInterval(() => {
      setSeconds(calculateElapsed());
    }, 1000);

    // Resync immediately on wake / bfcache restore (iOS Safari) / focus
    const resyncElapsed = () => {
      setSeconds(calculateElapsed());
    };
    const removeVisibility = webPlatform.onVisibilityChange((hidden) => {
      if (!hidden) resyncElapsed();
    });
    if (typeof window !== 'undefined') {
      window.addEventListener('pageshow', resyncElapsed);
      window.addEventListener('focus', resyncElapsed);
    }

    return () => {
      clearInterval(intervalId);
      removeVisibility();
      if (typeof window !== 'undefined') {
        window.removeEventListener('pageshow', resyncElapsed);
        window.removeEventListener('focus', resyncElapsed);
      }
    };
  }, [startTimestamp, totalPausedTime, isPaused]);

  return {
    seconds,
    formatted: formatTime(seconds),
  };
}

/**
 * Hook for rest timer countdown.
 *
 * `timeLeft` is WHOLE SECONDS remaining (already ceil'd) and changes at most
 * once per second — see the countdown effect below for why that matters.
 */
export function useRestTimer(
  endTime: number | null,
  active: boolean,
  // When true the countdown is frozen: the last computed timeLeft is held and
  // no SYNC_REST_TIMER fires. Pause is also encoded upstream as a negative
  // endTime; this param lets callers freeze without re-encoding.
  isPaused = false,
  // Body text for the screen-off rest-end notification (next-set hint + target).
  // Undefined falls back to a generic body.
  nextSetBody?: string,
  // Optional authoritative total rest duration (seconds) from reducer state.
  // Prevents +/-15s adjustments from resetting the progress ring to 0%.
  totalTimeOverride?: number
): {
  /** Whole seconds remaining. Updates at 1Hz, on the second boundary. */
  timeLeft: number;
  formatted: string;
  progress: number;
  totalTime: number;
} {
  const [timeLeft, setTimeLeft] = useState(0);
  const totalTimeRef = useRef<number>(0);
  const endDispatchedRef = useRef<boolean>(false);
  const speakTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dispatch = useWorkoutDispatch();
  const workoutState = useWorkoutState();
  const workoutSettings = useWorkoutSettingsRaw();
  const stateTotalTime = workoutState.restTimer?.totalTime ?? 0;
  // Rest-end notification honors the rest-timer sound & vibrate opt-outs,
  // matching the REST_END gate owned by WorkoutProvider.
  const restTimerSoundEnabled = workoutSettings.restTimerSound !== false;
  const restTimerVibrateEnabled = workoutSettings.restTimerVibrate !== false;
  // Latest next-set body kept in a ref so the screen-off scheduler reads it
  // without re-subscribing the visibility effect every time the hint changes.
  const nextSetBodyRef = useRef<string | undefined>(nextSetBody);
  useLayoutEffect(() => {
    nextSetBodyRef.current = nextSetBody;
  }, [nextSetBody]);

  // ── SCREEN-OFF REST-END NOTIFICATION ──────────────────────────────────────
  // When rest is running and the document goes hidden (screen off / app
  // backgrounded), schedule a one-shot OS notification at endTime so the user
  // is cued to start the next set even with the screen off. The foreground
  // ding/haptic above never fires while hidden, so this is the only screen-off
  // cue. Permission is prompted contextually on the FIRST background during an
  // active rest (never on load), and only when the rest-timer sound or vibrate
  // setting is on. Cleared on visibility return and whenever the timer is
  // skipped/extended (endTime changes) or cleared (active=false).
  const offTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const promptedRef = useRef(false);
  useEffect(() => {
    // Only arm for a live, unpaused countdown with a real future endTime.
    if (!active || isPaused || !endTime || endTime <= 0) return;
    // Respect the same opt-outs as the foreground cue: if the user silenced
    // both the rest sound AND vibration, don't nag with a notification either.
    if (!restTimerSoundEnabled && !restTimerVibrateEnabled) return;

    const clearScheduled = () => {
      if (offTimerRef.current) {
        clearTimeout(offTimerRef.current);
        offTimerRef.current = null;
      }
    };

    const onHidden = (hidden: boolean) => {
      if (hidden) {
        // Contextual permission prompt: first time we background during rest.
        if (!webPlatform.hasNotificationPermission()) {
          if (!promptedRef.current) {
            promptedRef.current = true;
            void webPlatform.requestNotificationPermission();
          }
          return; // Can't schedule until/unless granted; next rest will retry.
        }
        const remaining = endTime - Date.now();
        if (remaining <= 0) return;
        clearScheduled();
        offTimerRef.current = setTimeout(() => {
          webPlatform.showRestEndNotification(
            nextSetBodyRef.current || 'הגיע הזמן לסט הבא',
            restTimerVibrateEnabled ? [...HAPTIC_PATTERNS.REST_END] : undefined
          );
          offTimerRef.current = null;
        }, remaining);
      } else {
        // Returned to the app — cancel the pending fire and dismiss any shown one.
        clearScheduled();
        webPlatform.clearRestEndNotification();
      }
    };

    const removeVisibility = webPlatform.onVisibilityChange(onHidden);
    // Already backgrounded when this effect (re)arms — e.g. endTime changed via
    // +15/-15 or a sync/realtime merge while the document is hidden. onHidden
    // only fires on the NEXT visibility transition, so without this the cue is
    // silently lost. Schedule immediately. Idempotent: onHidden clears any prior
    // pending fire first, and the notification shares the 'rest-end' tag, so a
    // real hide transition that follows replaces rather than duplicates.
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
      onHidden(true);
    }
    return () => {
      removeVisibility();
      clearScheduled();
      // Skip / +15 / -15 changes endTime → this cleanup runs → drop any stale
      // shown/pending notification so it can't fire for the previous duration.
      webPlatform.clearRestEndNotification();
    };
  }, [active, isPaused, endTime, restTimerSoundEnabled, restTimerVibrateEnabled]);

  // ── COUNTDOWN (1 Hz, boundary-aligned) ────────────────────────────────────
  // The display is whole seconds (`formatTime(timeLeft)`), so this only needs to
  // commit once per second. It previously polled every 100ms and stored a float,
  // which re-rendered the 500-line `InlineRestTimer` ~10x/second for a number
  // that changed once — measured at 54 React commits across 5 idle seconds of
  // rest on a throttled device.
  //
  // Ticks are scheduled ON the next second boundary, recomputed from `Date.now()`
  // each time, so the countdown self-corrects instead of drifting the way a fixed
  // `setInterval` does, and the rest-end cue lands within a frame of the true end
  // rather than up to 100ms late.
  useEffect(() => {
    if (!active || !endTime) {
      totalTimeRef.current = 0;
      setTimeLeft(0);
      return;
    }

    // Explicitly paused: hold whatever is currently displayed and schedule
    // nothing, so the countdown neither advances nor fires SYNC_REST_TIMER.
    if (isPaused) {
      return;
    }

    // Frozen (paused) timer: TOGGLE_PAUSE encodes the remaining time as a
    // NEGATIVE endTime (-remainingMs). Hold the displayed time at the frozen
    // remaining instead of running the countdown — otherwise `(endTime - now)`
    // is always negative, snapping the display to 00:00 and firing a spurious
    // rest-end dispatch the moment the timer is paused.
    if (endTime <= 0) {
      const frozenLeft = Math.ceil(-endTime / 1000);
      totalTimeRef.current = Math.max(totalTimeRef.current, frozenLeft);
      setTimeLeft(frozenLeft);
      return;
    }

    // Reset end-dispatch guard on new / extended timer
    endDispatchedRef.current = false;

    const secondsRemaining = () => Math.max(0, Math.ceil((endTime - Date.now()) / 1000));

    let timeoutId: ReturnType<typeof setTimeout> | null = null;

    const fireEnd = () => {
      // Single owner of rest-end audio+haptics is WorkoutProvider (via
      // SYNC_REST_TIMER -> pendingHaptic='REST_END'). Dispatching here clears
      // restTimer.active and triggers the single sound + haptic cue cleanly.
      if (endDispatchedRef.current) return;
      endDispatchedRef.current = true;
      dispatch({ type: 'SYNC_REST_TIMER' });
    };

    // Wait exactly until the ceil'd second changes, not a flat 1000ms, so the
    // first tick lands on the boundary even when rest starts mid-second.
    const scheduleNextTick = () => {
      const remainingMs = endTime - Date.now();
      const msUntilSecondChanges = remainingMs - (Math.ceil(remainingMs / 1000) - 1) * 1000;
      timeoutId = setTimeout(tick, Math.max(16, msUntilSecondChanges));
    };

    function tick() {
      const secs = secondsRemaining();
      setTimeLeft(secs);
      if (secs <= 0) {
        fireEnd();
        return;
      }
      scheduleNextTick();
    }

    // Preserve totalTime across +/-15s adjustments instead of resetting to
    // initialLeft (which jumped the SVG progress ring back to 0%).
    const initialLeft = secondsRemaining();
    totalTimeRef.current =
      totalTimeRef.current > 0 ? Math.max(totalTimeRef.current, initialLeft) : initialLeft;
    setTimeLeft(initialLeft);

    if (initialLeft <= 0) {
      fireEnd();
    } else {
      scheduleNextTick();
    }

    // Background tabs / iOS Safari bfcache throttle timers, so resync
    // immediately on visibilitychange, pageshow, and focus.
    const resync = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      if (timeoutId) clearTimeout(timeoutId);
      tick();
    };

    const removeVisibility = webPlatform.onVisibilityChange((hidden) => {
      if (hidden) return;
      resync();
    });

    if (typeof window !== 'undefined') {
      window.addEventListener('pageshow', resync);
      window.addEventListener('focus', resync);
    }

    return () => {
      if (timeoutId) clearTimeout(timeoutId);
      removeVisibility();
      if (typeof window !== 'undefined') {
        window.removeEventListener('pageshow', resync);
        window.removeEventListener('focus', resync);
      }
      if (speakTimeoutRef.current) {
        clearTimeout(speakTimeoutRef.current);
        speakTimeoutRef.current = null;
      }
    };
  }, [endTime, active, isPaused, dispatch]);

  const explicitTotal = !active
    ? 0
    : typeof totalTimeOverride === 'number' && totalTimeOverride > 0
      ? totalTimeOverride
      : stateTotalTime > 0
        ? stateTotalTime
        : totalTimeRef.current;
  const effectiveTotal = Math.max(explicitTotal, timeLeft);

  const progress =
    effectiveTotal > 0
      ? Math.min(100, Math.max(0, ((effectiveTotal - timeLeft) / effectiveTotal) * 100))
      : 0;

  return {
    timeLeft,
    formatted: formatTime(timeLeft),
    progress,
    totalTime: effectiveTotal,
  };
}

export default { useWorkoutTimer, useRestTimer, formatTime };
