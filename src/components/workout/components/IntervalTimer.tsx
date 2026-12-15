// IntervalTimer — Tabata, EMOM, AMRAP, for time and custom work/rest.
// Orchestrates timestamp-driven clock state, wake lock, audio/haptic cues, and
// setup / running / result sub-views.

import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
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

export default function IntervalTimer({ onSave, onClose, now = Date.now }: IntervalTimerProps) {
  const reduced = useReducedMotion() ?? false;
  const [config, setConfig] = useState<IntervalConfig>(INTERVAL_PRESETS.tabata);
  const [clock, setClock] = useState<IntervalClock | null>(null);
  const [tick, setTick] = useState(() => now());
  const [athleteRounds, setAthleteRounds] = useState(0);
  const [manualResult, setManualResult] = useState<IntervalResult | null>(null);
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
    setTick(now());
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
    const s = intervalSnapshot(config, clockElapsedMs(clock, now()));
    setManualResult({
      config,
      durationSec: s.workoutElapsed,
      rounds: completedRounds(s, athleteRounds),
    });
  }, [clock, config, athleteRounds, now]);

  const handleStart = useCallback(() => {
    unlockAudio();
    triggerHaptic('medium');
    const t = now();
    lastCue.current = null;
    setAthleteRounds(0);
    setManualResult(null);
    setTick(t);
    setClock({ startedAt: t, pausedMs: 0, pausedAt: null });
  }, [now]);

  const handleTogglePause = useCallback(() => {
    if (!clock) return;
    const t = now();
    triggerHaptic('light');
    setTick(t);
    setClock(clock.pausedAt === null ? pauseClock(clock, t) : resumeClock(clock, t));
  }, [clock, now]);

  const handleReset = useCallback(() => {
    setClock(null);
    setManualResult(null);
    setAthleteRounds(0);
  }, []);

  const handlePickMode = useCallback((mode: IntervalMode) => {
    triggerHaptic('light');
    setConfig(INTERVAL_PRESETS[mode]);
  }, []);

  const handlePatchConfig = useCallback((patch: Partial<IntervalConfig>) => {
    setConfig((prev) => {
      const next = { ...prev, ...patch };
      if ('repsTarget' in patch && (!patch.repsTarget || patch.repsTarget <= 0)) {
        const { repsTarget: _cleared, ...rest } = next;
        return rest;
      }
      return next;
    });
  }, []);

  const handleDecrementRound = useCallback(() => {
    triggerHaptic('light');
    setAthleteRounds((r) => Math.max(0, r - 1));
  }, []);

  const handleIncrementRound = useCallback(() => {
    triggerHaptic('medium');
    setAthleteRounds((r) => r + 1);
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
