import { useEffect, useEffectEvent, useRef } from 'react';

export interface RestCountdownCuesOptions {
  active: boolean;
  isPaused: boolean;
  timeLeft: number;
  effectiveTotalTime: number;
  isVoiceCountdownEnabled: () => boolean;
  onWarningHaptic: () => void;
  onHeavyImpactHaptic: () => void;
  onAnnounceCountdown: (seconds: number, totalSeconds: number) => void;
  onAnnounceReady: () => void;
}

/**
 * Fires haptic and voice threshold cues whenever the rest countdown ticks down
 * to a lower whole second. Resets tracking while paused or inactive.
 */
export function useRestCountdownCues({
  active,
  isPaused,
  timeLeft,
  effectiveTotalTime,
  isVoiceCountdownEnabled,
  onWarningHaptic,
  onHeavyImpactHaptic,
  onAnnounceCountdown,
  onAnnounceReady,
}: RestCountdownCuesOptions): void {
  const lastSecondRef = useRef<number | null>(null);

  const handleCountdownCue = useEffectEvent((sec: number) => {
    if (sec === 5) onWarningHaptic();
    else if (sec === 3 || sec === 2 || sec === 1) onHeavyImpactHaptic();

    if (sec > 0 && sec <= 10) onAnnounceCountdown(sec, effectiveTotalTime || sec);
    else if (sec === 0 && isVoiceCountdownEnabled()) onAnnounceReady();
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
}
