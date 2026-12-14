// The set line under the exercise name on the camera screen: with the phone on
// the floor, this is how the lifter sees which set is up without walking back
// to the workout screen. (The weight sits next to it, in its own stepper.)

export interface CameraSetInput {
  isComplete: boolean;
  isWarmup: boolean;
  warmupDone: number;
  warmupTotal: number;
  workingDone: number;
  workingTotal: number;
}

export function cameraSetLabel(input: CameraSetInput): string {
  if (input.isComplete) return 'כל הסטים הושלמו';
  const [noun, done, total] = input.isWarmup
    ? ['חימום', input.warmupDone, input.warmupTotal]
    : ['סט', input.workingDone, input.workingTotal];
  return `${noun} ${Math.min(done + 1, total)} מתוך ${total}`;
}
