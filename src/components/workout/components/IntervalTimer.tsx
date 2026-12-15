// IntervalTimer — Tabata, EMOM, AMRAP, for time and custom work/rest.
// Orchestrates timestamp-driven clock state, wake lock, audio/haptic cues, and
// setup / running / result sub-views.

import { useCallback, useEffect, useEffectEvent, useMemo, useReducer, useRef } from 'react';
import { useReducedMotion } from '../../../hooks/useReducedMotion';
import { webPlatform } from '../../../platform/web';
import { playBeep, unlockAudio } from '../../../utils/audio';
import { triggerHaptic } from '../../../utils/haptics';
import {
  INTERVAL_PRESETS,
  type IntervalClock,
  type IntervalConfig,
  type IntervalMode,
  type IntervalResult,
  clockElapsedMs,
  completedRounds,
  intervalCue,
  intervalSnapshot,
  pauseClock,
  resumeClock,
} from '../core/intervalTimer';
import { IntervalResultView } from './interval/IntervalResultView';
import { IntervalRunningView } from './interval/IntervalRunningView';
import { IntervalSetupView } from './interval/IntervalSetupView';

export interface IntervalTimerProps {
  /** Log the finished block into the current workout. Absent = standalone timer. */
  onSave?: (result: IntervalResult) => void;
  onClose: () => void;
  /** Clock source — injectable for tests. */
  now?: () => number;
}

interface IntervalTimerState {
  config: IntervalConfig;
  clock: IntervalClock | null;
  tick: number;
  athleteRounds: number;
  manualResult: IntervalResult | null;
}

type IntervalTimerAction =
  | { type: 'TICK'; now: number }
  | { type: 'START'; now: number }
  | { type: 'TOGGLE_PAUSE'; now: number }
  | { type: 'FINISH'; now: number }
  | { type: 'RESET' }
  | { type: 'PICK_MODE'; mode: IntervalMode }
  | { type: 'PATCH_CONFIG'; patch: Partial<IntervalConfig> }
  | { type: 'INCREMENT_ROUND' }
  | { type: 'DECREMENT_ROUND' };

function initIntervalTimerState(getNow: () => number): IntervalTimerState {
  return {
    config: INTERVAL_PRESETS.tabata,
    clock: null,
    tick: getNow(),
    athleteRounds: 0,
    manualResult: null,
  };
}

function intervalTimerReducer(
  state: IntervalTimerState,
  action: IntervalTimerAction
): IntervalTimerState {
  switch (action.type) {
    case 'TICK':
      return { ...state, tick: action.now };
    case 'START':
      return {
        ...state,
        athleteRounds: 0,
        manualResult: null,
        tick: action.now,
        clock: { startedAt: action.now, pausedMs: 0, pausedAt: null },
      };
    case 'TOGGLE_PAUSE': {
      if (!state.clock) return state;
      return {
        ...state,
        tick: action.now,
        clock:
          state.clock.pausedAt === null
            ? pauseClock(state.clock, action.now)
            : resumeClock(state.clock, action.now),
      };
    }
    case 'FINISH': {
      if (!state.clock) return state;
      const snap = intervalSnapshot(state.config, clockElapsedMs(state.clock, action.now));
      return {
        ...state,
        manualResult: {
          config: state.config,
          durationSec: snap.workoutElapsed,
          rounds: completedRounds(snap, state.athleteRounds),
        },
      };
    }
    case 'RESET':
      return { ...state, clock: null, manualResult: null, athleteRounds: 0 };
    case 'PICK_MODE':
      return { ...state, config: INTERVAL_PRESETS[action.mode] };
    case 'PATCH_CONFIG': {
      const next = { ...state.config, ...action.patch };
      if (
        'repsTarget' in action.patch &&
        (!action.patch.repsTarget || action.patch.repsTarget <= 0)
      ) {
        const { repsTarget: _cleared, ...rest } = next;
        return { ...state, config: rest };
      }
      return { ...state, config: next };
    }
    case 'DECREMENT_ROUND':
      return { ...state, athleteRounds: Math.max(0, state.athleteRounds - 1) };
    case 'INCREMENT_ROUND':
      return { ...state, athleteRounds: state.athleteRounds + 1 };
  }
}

export default function IntervalTimer({ onSave, onClose, now = Date.now }: IntervalTimerProps) {
  const reduced = useReducedMotion() ?? false;
  const [state, dispatch] = useReducer(intervalTimerReducer, now, initIntervalTimerState);
  const { config, clock, tick, athleteRounds, manualResult } = state;
  const lastCue = useRef<string | null>(null);

  const snap = useMemo(
    () => (clock ? intervalSnapshot(config, clockElapsedMs(clock, tick)) : null),
    [clock, config, tick]
  );

  // Derive natural completion result directly instead of syncing state in an effect.
  const effectiveResult = useMemo<IntervalResult | null>(() => {
    if (manualResult) return manualResult;
    if (clock && snap?.phase === 'done') {
      return {
        config,
        durationSec: snap.workoutElapsed,
        rounds: completedRounds(snap, athleteRounds),
      };
    }
    return null;
  }, [manualResult, clock, snap, config, athleteRounds]);

  const isClockActive = clock !== null && clock.pausedAt === null && manualResult === null;
  const isTicking = isClockActive && snap?.phase !== 'done';

  const sampleClock = useEffectEvent(() => {
    dispatch({ type: 'TICK', now: now() });
  });

  // Re-render while ticking; the position itself always comes from timestamps.
  // biome-ignore lint/correctness/useExhaustiveDependencies: useEffectEvent callback is non-reactive by React 19.2 spec
  useEffect(() => {
    if (!isTicking) return;
    const id = window.setInterval(sampleClock, 250);
    const onVisible = () => {
      if (document.visibilityState === 'visible') sampleClock();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [isTicking]);

  // Keep the screen on while the clock ticks (released on pause / completion / close).
  useEffect(() => {
    if (!isTicking) return;
    let handle: { release: () => void } | null = null;
    let cancelled = false;
    const acquire = async () => {
      const h = await webPlatform.requestWakeLock().catch(() => null);
      if (cancelled) h?.release();
      else handle = h;
    };
    void acquire();
    const onVisible = () => {
      if (document.visibilityState === 'visible') void acquire();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisible);
      handle?.release();
    };
  }, [isTicking]);

  // 3-2-1 ticks, phase transition tone, and finish tone — each fired once.
  useEffect(() => {
    if (!snap || !isClockActive) return;
    const cue = intervalCue(snap);
    if (!cue || cue.key === lastCue.current) return;
    lastCue.current = cue.key;
    if (cue.kind === 'tick') {
      playBeep(880, 120);
      triggerHaptic('light');
    } else if (cue.kind === 'go') {
      playBeep(1320, 350);
      triggerHaptic('heavy');
    } else {
      playBeep(1320, 700);
      triggerHaptic('success');
    }
  }, [snap, isClockActive]);

  const handleFinish = useCallback(() => {
    if (!clock) return;
    dispatch({ type: 'FINISH', now: now() });
  }, [clock, now]);

  const handleStart = useCallback(() => {
    unlockAudio();
    triggerHaptic('medium');
    lastCue.current = null;
    dispatch({ type: 'START', now: now() });
  }, [now]);

  const handleTogglePause = useCallback(() => {
    if (!clock) return;
    triggerHaptic('light');
    dispatch({ type: 'TOGGLE_PAUSE', now: now() });
  }, [clock, now]);

  const handleReset = useCallback(() => {
    dispatch({ type: 'RESET' });
  }, []);

  const handlePickMode = useCallback((mode: IntervalMode) => {
    triggerHaptic('light');
    dispatch({ type: 'PICK_MODE', mode });
  }, []);

  const handlePatchConfig = useCallback((patch: Partial<IntervalConfig>) => {
    dispatch({ type: 'PATCH_CONFIG', patch });
  }, []);

  const handleDecrementRound = useCallback(() => {
    triggerHaptic('light');
    dispatch({ type: 'DECREMENT_ROUND' });
  }, []);

  const handleIncrementRound = useCallback(() => {
    triggerHaptic('medium');
    dispatch({ type: 'INCREMENT_ROUND' });
  }, []);

  if (effectiveResult) {
    return (
      <IntervalResultView
        result={effectiveResult}
        {...(onSave ? { onSave } : {})}
        onReset={handleReset}
        onClose={onClose}
      />
    );
  }

  if (clock && snap) {
    return (
      <IntervalRunningView
        config={config}
        snap={snap}
        paused={clock.pausedAt !== null}
        reduced={reduced}
        athleteRounds={athleteRounds}
        onDecrementRound={handleDecrementRound}
        onIncrementRound={handleIncrementRound}
        onTogglePause={handleTogglePause}
        onFinish={handleFinish}
        onClose={onClose}
      />
    );
  }

  return (
    <IntervalSetupView
      config={config}
      onPickMode={handlePickMode}
      onPatchConfig={handlePatchConfig}
      onStart={handleStart}
      onClose={onClose}
    />
  );
}
