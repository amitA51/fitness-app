// InlineRestTimer - Warm Copper Atmospheric Segmented-Arc Rest Card
// Orchestrates timer hooks, downward-tick haptics/audio cues, keyboard shortcuts,
// RestTimerHeader, RestTimerArc, and RestTelemetryTray.

import { memo, useCallback, useEffect, useEffectEvent, useRef, useState } from 'react';
import { useHapticFeedback } from '../../../hooks/useHapticFeedback';
import { useReducedMotion } from '../../../hooks/useReducedMotion';
import { triggerHaptic } from '../../../utils/haptics';
import { splitExerciseName } from '../core/exerciseDisplayName';
import { useWorkoutSettings } from '../hooks/useWorkoutSettings';
import { useRestTimer } from '../hooks/useWorkoutTimer';
import { RestTelemetryTray } from './interval/RestTelemetryTray';
import { RestTimerArc } from './interval/RestTimerArc';
import { RestTimerHeader } from './interval/RestTimerHeader';
import {
  buildRestCardStyle,
  buildRestNotifyBody,
  dispatchRestTimerKeyShortcut,
} from './interval/restTimerArcMath';

export interface InlineRestTimerProps {
  active: boolean;
  endTime: number | null;
  totalTime?: number;
  onSkip: () => void;
  onAddTime: (seconds: number) => void;
  onSetRestTime?: (seconds: number) => void;
  nextSetHint?: string;
  nextSetWeight?: number;
  nextSetReps?: number;
  supersetNextExerciseName?: string;
  lastCompletedSetRpe?: number | null;
  onRateLastSet?: (rpe: number | null) => void;
  isPaused?: boolean;
  onTogglePause?: () => void;
  onStartNextSet?: () => void;
  /** Live workout telemetry rendered inside the recessed 3-col tray. */
  totalVolume?: number;
  completedWorkingSets?: number;
  totalWorkingSets?: number;
}

const InlineRestTimer = memo<InlineRestTimerProps>(
  ({
    active,
    endTime,
    totalTime: configuredTotalTime,
    onSkip,
    onAddTime,
    onSetRestTime,
    nextSetHint,
    nextSetWeight = 0,
    nextSetReps = 0,
    supersetNextExerciseName,
    lastCompletedSetRpe,
    onRateLastSet,
    isPaused = false,
    onTogglePause,
    onStartNextSet,
    totalVolume = 0,
    completedWorkingSets = 0,
    totalWorkingSets = 0,
  }) => {
    const [expanded, setExpanded] = useState(false);

    const displaySupersetNext = supersetNextExerciseName
      ? splitExerciseName(supersetNextExerciseName).primary
      : undefined;

    const notifyBody = buildRestNotifyBody(
      displaySupersetNext,
      nextSetHint,
      nextSetWeight,
      nextSetReps
    );

    const {
      formatted,
      timeLeft,
      totalTime: hookTotalTime,
    } = useRestTimer(endTime, active, isPaused, notifyBody, configuredTotalTime);

    const effectiveTotalTime = Math.max(configuredTotalTime ?? 0, hookTotalTime, timeLeft, 1);
    const remainingPct = Math.min(100, Math.max(0, (timeLeft / effectiveTotalTime) * 100));

    const prefersReduced = useReducedMotion();
    const haptics = useHapticFeedback();
    const { announceCountdown, announceReady, get } = useWorkoutSettings();

    const isFinalCountdown = active && timeLeft <= 5 && timeLeft > 0;
    const isUrgentMotion = isFinalCountdown && !isPaused && !prefersReduced;

    const lastSecondRef = useRef<number | null>(null);

    const handleCountdownCue = useEffectEvent((sec: number) => {
      if (sec === 5) haptics.warning();
      else if (sec === 3 || sec === 2 || sec === 1) haptics.impact('heavy');

      if (sec > 0 && sec <= 10) announceCountdown(sec, effectiveTotalTime || sec);
      else if (sec === 0 && get('voiceCountdownEnabled')) announceReady();
    });

    // biome-ignore lint/correctness/useExhaustiveDependencies: useEffectEvent callback is non-reactive by React 19.2 spec
    useEffect(() => {
      if (!active || isPaused) {
        lastSecondRef.current = null;
        return;
      }
      const prev = lastSecondRef.current;
      if (timeLeft === prev) return;
      lastSecondRef.current = timeLeft;
      if (prev !== null && timeLeft < prev) handleCountdownCue(timeLeft);
    }, [timeLeft, active, isPaused]);

    const handleKeyShortcut = useEffectEvent((e: KeyboardEvent) => {
      dispatchRestTimerKeyShortcut(e, onAddTime, onSkip);
    });

    // biome-ignore lint/correctness/useExhaustiveDependencies: useEffectEvent callback is non-reactive by React 19.2 spec
    useEffect(() => {
      if (!active || isPaused) return;
      window.addEventListener('keydown', handleKeyShortcut);
      return () => window.removeEventListener('keydown', handleKeyShortcut);
    }, [active, isPaused]);

    const handleAddTime = useCallback(
      (seconds: number) => {
        triggerHaptic('light');
        onAddTime(seconds);
      },
      [onAddTime]
    );

    const handleSelectPreset = useCallback(
      (seconds: number) => {
        triggerHaptic('light');
        if (onSetRestTime) onSetRestTime(seconds);
        else onAddTime(seconds - timeLeft);
      },
      [onSetRestTime, onAddTime, timeLeft]
    );

    const handleRateClick = useCallback(
      (rpe: number) => {
        if (!onRateLastSet) return;
        haptics.selection();
        onRateLastSet(lastCompletedSetRpe === rpe ? null : rpe);
      },
      [onRateLastSet, haptics, lastCompletedSetRpe]
    );

    const handleSkip = useCallback(() => {
      triggerHaptic('light');
      onSkip();
    }, [onSkip]);

    const handleToggleExpanded = useCallback(() => {
      triggerHaptic('light');
      setExpanded((prev) => !prev);
    }, []);

    const handleStartNextSet = useCallback(() => {
      triggerHaptic('medium');
      setExpanded(false);
      (onStartNextSet ?? onSkip)();
    }, [onStartNextSet, onSkip]);

    if (!active) return null;

    const milestoneAnnouncement = isPaused
      ? 'טיימר המנוחה מושהה'
      : isFinalCountdown
        ? 'חמש שניות לסיום המנוחה'
        : '';

    return (
      <section aria-label="טיימר מנוחה" className="px-3.5 pt-2.5 pb-1 shrink-0">
        <span className="sr-only" aria-live="polite" aria-atomic="true">
          {milestoneAnnouncement}
        </span>

        <div
          data-atmo="strength"
          data-urgency={isFinalCountdown ? 'final' : undefined}
          className="atmo-hero-card max-w-[1360px] mx-auto w-full"
          style={buildRestCardStyle(isFinalCountdown, isUrgentMotion, prefersReduced)}
        >
          <RestTimerHeader
            {...(displaySupersetNext !== undefined ? { displaySupersetNext } : {})}
            isPaused={isPaused}
            isFinalCountdown={isFinalCountdown}
            expanded={expanded}
            prefersReduced={prefersReduced}
            {...(onTogglePause ? { onTogglePause } : {})}
            onToggleExpanded={handleToggleExpanded}
            onSkip={handleSkip}
          />

          <RestTimerArc
            formatted={formatted}
            remainingPct={remainingPct}
            effectiveTotalTime={effectiveTotalTime}
            isFinalCountdown={isFinalCountdown}
            isUrgentMotion={isUrgentMotion}
            prefersReduced={prefersReduced}
            onAddTime={handleAddTime}
          />

          <RestTelemetryTray
            totalVolume={totalVolume}
            completedWorkingSets={completedWorkingSets}
            totalWorkingSets={totalWorkingSets}
            nextSetWeight={nextSetWeight}
            nextSetReps={nextSetReps}
            {...(nextSetHint !== undefined ? { nextSetHint } : {})}
            {...(lastCompletedSetRpe !== undefined ? { lastCompletedSetRpe } : {})}
            {...(onRateLastSet ? { onRateClick: handleRateClick } : {})}
            expanded={expanded}
            {...(configuredTotalTime !== undefined ? { configuredTotalTime } : {})}
            onSelectPreset={handleSelectPreset}
            onStartNextSet={handleStartNextSet}
          />
        </div>
      </section>
    );
  }
);

InlineRestTimer.displayName = 'InlineRestTimer';

export default InlineRestTimer;
