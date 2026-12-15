// Pure timing & formatting helpers for CameraRest.
import type { RestControls } from '../workout/core/WorkoutContext';

/** Seconds left; a paused workout freezes the timer as a negative endTime. */
export function restSecondsLeft(rest: RestControls['rest'], now: number): number {
  if (!rest.active || rest.endTime == null) return 0;
  if (rest.endTime <= 0) return -rest.endTime / 1000;
  return Math.max(0, (rest.endTime - now) / 1000);
}

export function formatRest(seconds: number): string {
  const s = Math.ceil(seconds);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
