import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  EXERCISE_NOTES_STORAGE_KEY,
  MAX_EXERCISE_NOTE_LENGTH,
  deleteExerciseNote,
  getExerciseNote,
  normalizeExerciseNoteKey,
  readAllExerciseNotes,
  saveExerciseNote,
} from './exerciseNotesStore';

describe('exerciseNotesStore', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it('normalizes exercise keys across whitespace and letter casing', () => {
    expect(normalizeExerciseNoteKey('  לחיצת חזה |  Bench Press ')).toBe('לחיצת חזה | bench press');
  });

  it('saves, reads, updates, and isolates notes per exercise', () => {
    const saved = saveExerciseNote('לחיצת חזה | Bench Press', '  מושב בגובה 4 · אחיזה צרה  ');
    expect(saved?.text).toBe('מושב בגובה 4 · אחיזה צרה');
    expect(saved?.updatedAt).toBeTruthy();

    expect(getExerciseNote('לחיצת חזה | bench press')?.text).toBe('מושב בגובה 4 · אחיזה צרה');
    expect(getExerciseNote('סקוואט | Back Squat')).toBeNull();

    saveExerciseNote('סקוואט | Back Squat', 'נעלי הרמה · עמידה בינונית');
    expect(Object.keys(readAllExerciseNotes())).toHaveLength(2);
  });

  it('clamps notes to MAX_EXERCISE_NOTE_LENGTH and removes empty saves', () => {
    const oversized = 'א'.repeat(MAX_EXERCISE_NOTE_LENGTH + 45);
    const saved = saveExerciseNote('Bench Press', oversized);
    expect(saved?.text).toHaveLength(MAX_EXERCISE_NOTE_LENGTH);

    const cleared = saveExerciseNote('Bench Press', '    ');
    expect(cleared).toBeNull();
    expect(getExerciseNote('Bench Press')).toBeNull();
    expect(localStorage.getItem(EXERCISE_NOTES_STORAGE_KEY)).toBeNull();
  });

  it('deletes a single note without disturbing other stored notes', () => {
    saveExerciseNote('Bench Press', 'אחיזה רחבה');
    saveExerciseNote('Lat Pulldown', 'ברך על חור 3');

    deleteExerciseNote('Bench Press');
    expect(getExerciseNote('Bench Press')).toBeNull();
    expect(getExerciseNote('Lat Pulldown')?.text).toBe('ברך על חור 3');
  });

  it('recovers gracefully from corrupt JSON and localStorage exceptions', () => {
    localStorage.setItem(EXERCISE_NOTES_STORAGE_KEY, '{broken-json');
    expect(readAllExerciseNotes()).toEqual({});
    expect(getExerciseNote('Bench Press')).toBeNull();

    localStorage.setItem(EXERCISE_NOTES_STORAGE_KEY, JSON.stringify(['not-an-object']));
    expect(readAllExerciseNotes()).toEqual({});

    const setSpy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError');
    });
    expect(() => saveExerciseNote('Bench Press', 'פינים על 5')).not.toThrow();
    setSpy.mockRestore();
  });
});
