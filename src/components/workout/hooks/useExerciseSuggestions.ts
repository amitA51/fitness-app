// useExerciseSuggestions - Loads the personal exercise library + name suggestions
// once on mount. Extracted from ActiveWorkoutNew. Returns the loaded library
// (used to apply metadata on rename) and the sorted unique name list (used for
// the exercise-name autocomplete). Loading errors are swallowed exactly as before
// so the workout UI is never blocked by suggestion loading.
import { useEffect, useState } from 'react';

import { getPersonalExercises } from '../../../services/dataService';
import type { PersonalExercise } from '../../../types';

interface UseExerciseSuggestionsReturn {
  nameSuggestions: string[];
  personalExerciseLibrary: PersonalExercise[];
}

// Stable empty array to avoid re-creating [] for the initial suggestions value.
const emptyStringArray: string[] = [];

/**
 * Loads exercise name suggestions and the personal exercise library on mount.
 *
 * Runs exactly once (empty dependency array) — mirrors the original effect in
 * ActiveWorkoutNew. The historical sessions read is preserved (its result is
 * intentionally unused) to keep the data-layer access pattern identical.
 */
export function useExerciseSuggestions(): UseExerciseSuggestionsReturn {
  const [nameSuggestions, setNameSuggestions] = useState<string[]>(emptyStringArray);
  const [personalExerciseLibrary, setPersonalExerciseLibrary] = useState<PersonalExercise[]>([]);

  useEffect(() => {
    let cancelled = false;
    const loadNames = async () => {
      try {
        const personalExercises = (await getPersonalExercises().catch(
          () => []
        )) as PersonalExercise[];
        if (cancelled) return;
        const nameSet = new Set<string>();
        for (const ex of personalExercises) {
          if (ex.name) nameSet.add(ex.name);
        }
        setPersonalExerciseLibrary(personalExercises);
        setNameSuggestions(Array.from(nameSet).sort());
      } catch {
        // Silently handle name suggestion loading errors
      }
    };
    void loadNames();
    return () => {
      cancelled = true;
    };
  }, []);

  return { nameSuggestions, personalExerciseLibrary };
}
