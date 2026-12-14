// The set line under the exercise name on the camera screen: with the phone on
// the floor, this is how the lifter sees which set is up (and at what weight)
// without walking back to the workout screen.

export interface CameraSetInput {
  isComplete: boolean;
  isWarmup: boolean;
  warmupDone: number;
  warmupTotal: number;
  workingDone: number;
  workingTotal: number;
  /** Weight of the set being done, in kg (0 / missing for bodyweight). */
  weight?: number | null;
}

export function cameraSetLabel(input: CameraSetInput): string {
  if (input.isComplete) return 'כל הסטים הושלמו';
  const [noun, done, total] = input.isWarmup
    ? ['חימום', input.warmupDone, input.warmupTotal]
    : ['סט', input.workingDone, input.workingTotal];
  const line = `${noun} ${Math.min(done + 1, total)} מתוך ${total}`;
  return input.weight && input.weight > 0 ? `${line} · ${input.weight} ק״ג` : line;
}
