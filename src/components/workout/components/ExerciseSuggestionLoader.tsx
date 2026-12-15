// Extracted from ActiveWorkoutNew.tsx
// Contains exercise suggestions and personal exercise library loading logic

import { useEffect, useState } from 'react';
import { getPersonalExercises } from '../../../services/dataService';
import type { PersonalExercise } from '../../../types';

export interface ExerciseSuggestionData {
  nameSuggestions: string[];
  personalExerciseLibrary: PersonalExercise[];
}

export interface UseExerciseSuggestionsReturn {
  nameSuggestions: string[];
  personalExerciseLibrary: PersonalExercise[];
}

const EMPTY_SUGGESTIONS: UseExerciseSuggestionsReturn = {
  nameSuggestions: [],
  personalExerciseLibrary: [],
};

export const useExerciseSuggestions = (): UseExerciseSuggestionsReturn => {
  const [data, setData] = useState<UseExerciseSuggestionsReturn | undefined>(undefined);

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
        setData({
          personalExerciseLibrary: personalExercises,
          nameSuggestions: Array.from(nameSet).sort(),
        });
      } catch {
        // Silently handle name suggestion loading errors
      }
    };
    void loadNames();
    return () => {
      cancelled = true;
    };
  }, []);

  return data ?? EMPTY_SUGGESTIONS;
};

export default useExerciseSuggestions;
