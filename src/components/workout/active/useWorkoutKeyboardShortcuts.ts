import { useEffect } from 'react';

interface UseWorkoutKeyboardShortcutsParams {
  enabled: boolean;
  currentExerciseIndex: number;
  exercisesLength: number;
  onCompleteSet: () => void;
  onChangeExercise: (index: number) => void;
  onOpenSelector: () => void;
}

/**
 * Desktop keyboard workflow for active workouts:
 *   Ctrl+Enter / Cmd+Enter → complete current set
 *   Alt+ArrowLeft          → next exercise (RTL forward)
 *   Alt+ArrowRight         → previous exercise (RTL back)
 *   Alt+N                  → open exercise selector
 */
export function useWorkoutKeyboardShortcuts({
  enabled,
  currentExerciseIndex,
  exercisesLength,
  onCompleteSet,
  onChangeExercise,
  onOpenSelector,
}: UseWorkoutKeyboardShortcutsParams): void {
  useEffect(() => {
    if (!enabled) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        e.preventDefault();
        onCompleteSet();
      } else if (e.altKey && e.key === 'ArrowLeft') {
        if (currentExerciseIndex < exercisesLength - 1) {
          e.preventDefault();
          onChangeExercise(currentExerciseIndex + 1);
        }
      } else if (e.altKey && e.key === 'ArrowRight') {
        if (currentExerciseIndex > 0) {
          e.preventDefault();
          onChangeExercise(currentExerciseIndex - 1);
        }
      } else if (e.altKey && !e.ctrlKey && !e.metaKey && e.code === 'KeyN') {
        e.preventDefault();
        onOpenSelector();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    enabled,
    currentExerciseIndex,
    exercisesLength,
    onCompleteSet,
    onChangeExercise,
    onOpenSelector,
  ]);
}
