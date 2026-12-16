// ============================================================================
// Personal Exercise Cue & Equipment Notes Store (localStorage-backed)
// ============================================================================
// Lightweight persistent per-exercise notes (e.g. "מושב בגובה 4 · אחיזה צרה")
// with zero network dependency and defensive try/catch guards against private
// browsing, quota exhaustion, or malformed JSON.

export const EXERCISE_NOTES_STORAGE_KEY = 'sparkos_exercise_notes_v1';
export const MAX_EXERCISE_NOTE_LENGTH = 280;

export interface ExerciseCueNote {
  readonly text: string;
  readonly updatedAt: string;
}

/** Normalizes an exercise name/identifier into a stable, collision-safe key. */
export function normalizeExerciseNoteKey(exerciseKey: string): string {
  return exerciseKey.trim().replace(/\s+/g, ' ').toLocaleLowerCase('he');
}

function isValidNoteEntry(value: unknown): value is ExerciseCueNote {
  if (typeof value !== 'object' || value === null) return false;
  const candidate = value as Record<string, unknown>;
  return typeof candidate.text === 'string' && typeof candidate.updatedAt === 'string';
}

/** Reads all persisted exercise cue notes safely from localStorage. */
export function readAllExerciseNotes(): Record<string, ExerciseCueNote> {
  try {
    const raw = localStorage.getItem(EXERCISE_NOTES_STORAGE_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
      return {};
    }
    const clean: Record<string, ExerciseCueNote> = {};
    for (const [key, entry] of Object.entries(parsed as Record<string, unknown>)) {
      if (isValidNoteEntry(entry) && entry.text.trim().length > 0) {
        clean[key] = {
          text: entry.text.slice(0, MAX_EXERCISE_NOTE_LENGTH),
          updatedAt: entry.updatedAt,
        };
      }
    }
    return clean;
  } catch {
    return {};
  }
}

function writeAllExerciseNotes(notes: Record<string, ExerciseCueNote>): boolean {
  try {
    if (Object.keys(notes).length === 0) {
      localStorage.removeItem(EXERCISE_NOTES_STORAGE_KEY);
    } else {
      localStorage.setItem(EXERCISE_NOTES_STORAGE_KEY, JSON.stringify(notes));
    }
    return true;
  } catch {
    return false;
  }
}

/** Returns the personal cue note for a given exercise, or null if none is saved. */
export function getExerciseNote(exerciseKey: string): ExerciseCueNote | null {
  const normalized = normalizeExerciseNoteKey(exerciseKey);
  if (!normalized) return null;
  const all = readAllExerciseNotes();
  return all[normalized] ?? null;
}

/**
 * Saves a personal equipment/form cue note for an exercise.
 * Empty/whitespace-only input deletes any existing note and returns null.
 */
export function saveExerciseNote(exerciseKey: string, rawText: string): ExerciseCueNote | null {
  const normalized = normalizeExerciseNoteKey(exerciseKey);
  if (!normalized) return null;

  const trimmed = rawText.trim().slice(0, MAX_EXERCISE_NOTE_LENGTH);
  const all = readAllExerciseNotes();

  if (!trimmed) {
    if (normalized in all) {
      delete all[normalized];
      writeAllExerciseNotes(all);
    }
    return null;
  }

  const nextEntry: ExerciseCueNote = {
    text: trimmed,
    updatedAt: new Date().toISOString(),
  };
  all[normalized] = nextEntry;
  writeAllExerciseNotes(all);
  return nextEntry;
}

/** Deletes any persisted note for the given exercise. */
export function deleteExerciseNote(exerciseKey: string): void {
  const normalized = normalizeExerciseNoteKey(exerciseKey);
  if (!normalized) return;
  const all = readAllExerciseNotes();
  if (!(normalized in all)) return;
  delete all[normalized];
  writeAllExerciseNotes(all);
}
