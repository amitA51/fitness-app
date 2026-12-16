import { useEffect, useReducer, useRef } from 'react';
import type { WorkoutSet } from '../../../../types';

const EMPTY_KEY_SET: ReadonlySet<string> = new Set();

interface JustCompletedState {
  exerciseId: string | undefined;
  keys: ReadonlySet<string>;
}

type JustCompletedAction =
  | { type: 'mark'; exerciseId: string | undefined; keys: string[] }
  | { type: 'clear' };

function justCompletedReducer(
  state: JustCompletedState,
  action: JustCompletedAction
): JustCompletedState {
  if (action.type === 'mark') {
    return { exerciseId: action.exerciseId, keys: new Set(action.keys) };
  }
  return state.keys.size === 0 ? state : { exerciseId: state.exerciseId, keys: EMPTY_KEY_SET };
}

/**
 * Tracks set keys that just transitioned to completed so their check circle
 * can animate a 210ms stroke draw and mint pulse ring without re-animating
 * already completed sets when switching exercises.
 */
export function useJustCompletedSets(
  exerciseId: string | undefined,
  sets: readonly WorkoutSet[],
  ignoreSkipped = true
): ReadonlySet<string> {
  const prevCompletedKeysRef = useRef<Set<string> | null>(null);
  const prevExerciseIdRef = useRef<string | undefined>(exerciseId);
  const [justCompleted, dispatchJustCompleted] = useReducer(justCompletedReducer, {
    exerciseId,
    keys: EMPTY_KEY_SET,
  });

  useEffect(() => {
    const currentCompleted = new Set<string>();
    for (let i = 0; i < sets.length; i++) {
      const s = sets[i];
      if (!s) continue;
      const done = ignoreSkipped ? Boolean(s.completedAt) && !s.skipped : Boolean(s.completedAt);
      if (done) {
        currentCompleted.add(s.id || String(i));
      }
    }

    if (prevExerciseIdRef.current !== exerciseId || prevCompletedKeysRef.current === null) {
      prevExerciseIdRef.current = exerciseId;
      prevCompletedKeysRef.current = currentCompleted;
      return undefined;
    }

    const newlyDone: string[] = [];
    for (const key of currentCompleted) {
      if (!prevCompletedKeysRef.current.has(key)) {
        newlyDone.push(key);
      }
    }
    prevCompletedKeysRef.current = currentCompleted;

    if (newlyDone.length === 0) return undefined;

    dispatchJustCompleted({ type: 'mark', exerciseId, keys: newlyDone });
    const timer = window.setTimeout(() => {
      dispatchJustCompleted({ type: 'clear' });
    }, 320);
    return () => window.clearTimeout(timer);
  }, [exerciseId, sets, ignoreSkipped]);

  return justCompleted.exerciseId === exerciseId ? justCompleted.keys : EMPTY_KEY_SET;
}
