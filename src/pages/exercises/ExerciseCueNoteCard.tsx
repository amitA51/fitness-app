import { Check, NotebookPen, Pencil, Trash2 } from 'lucide-react';
import { memo, useCallback, useId, useState } from 'react';
import {
  type ExerciseCueNote,
  MAX_EXERCISE_NOTE_LENGTH,
  deleteExerciseNote,
  getExerciseNote,
  saveExerciseNote,
} from './exerciseNotesStore';
import './exercisesPage.css';

interface ExerciseCueNoteCardProps {
  /** Stable catalog key (typically `item.name`). */
  exerciseKey: string;
  /** Hebrew exercise display title for accessible labels. */
  exerciseLabel: string;
}

export const ExerciseCueNoteCard = memo(function ExerciseCueNoteCard({
  exerciseKey,
  exerciseLabel,
}: ExerciseCueNoteCardProps) {
  const inputId = useId();
  const [savedNote, setSavedNote] = useState<ExerciseCueNote | null>(() =>
    getExerciseNote(exerciseKey)
  );
  const [isEditing, setIsEditing] = useState(false);
  const [draft, setDraft] = useState(() => savedNote?.text ?? '');
  const [feedback, setFeedback] = useState<string | null>(null);

  const handleStartEdit = useCallback(() => {
    setDraft(savedNote?.text ?? '');
    setFeedback(null);
    setIsEditing(true);
  }, [savedNote]);

  const handleCancel = useCallback(() => {
    setDraft(savedNote?.text ?? '');
    setIsEditing(false);
  }, [savedNote]);

  const handleSave = useCallback(() => {
    const result = saveExerciseNote(exerciseKey, draft);
    setSavedNote(result);
    setDraft(result?.text ?? '');
    setIsEditing(false);
    setFeedback(result ? 'ההערה נשמרה' : 'ההערה הוסרה');
  }, [exerciseKey, draft]);

  const handleDelete = useCallback(() => {
    deleteExerciseNote(exerciseKey);
    setSavedNote(null);
    setDraft('');
    setIsEditing(false);
    setFeedback('ההערה הוסרה');
  }, [exerciseKey]);

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
        e.preventDefault();
        handleSave();
      } else if (e.key === 'Escape') {
        e.stopPropagation();
        handleCancel();
      }
    },
    [handleSave, handleCancel]
  );

  return (
    <section aria-label="הערה אישית וציוד" className="ex-cue-card flex flex-col gap-2.5 p-4">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <NotebookPen size={15} aria-hidden="true" className="ex-cue-icon shrink-0" />
          <h3 className="ex-detail-section-title m-0 text-sm font-bold">הערה אישית וציוד</h3>
        </div>

        {feedback && !isEditing && (
          <output
            aria-live="polite"
            className="ex-cue-feedback inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold"
          >
            <Check size={12} strokeWidth={2.5} aria-hidden="true" />
            <span>{feedback}</span>
          </output>
        )}
      </div>

      {isEditing ? (
        <div className="flex flex-col gap-2.5">
          <label htmlFor={inputId} className="sr-only">
            הערה אישית עבור {exerciseLabel}
          </label>
          <textarea
            id={inputId}
            dir="auto"
            rows={2}
            maxLength={MAX_EXERCISE_NOTE_LENGTH}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="למשל: מושב בגובה 4 · אחיזה צרה · משענת על 3"
            className="ex-cue-textarea focus-ring w-full text-sm leading-relaxed"
          />

          <div className="flex flex-wrap items-center justify-between gap-2">
            <span dir="ltr" className="ex-cue-counter kinetic-number text-xs">
              {draft.length}/{MAX_EXERCISE_NOTE_LENGTH}
            </span>

            <div className="flex items-center gap-2">
              {savedNote && (
                <button
                  type="button"
                  onClick={handleDelete}
                  aria-label="מחיקת ההערה האישית"
                  className="ex-cue-btn ex-cue-btn--danger focus-ring inline-flex items-center justify-center gap-1.5 px-3 text-xs font-semibold"
                >
                  <Trash2 size={14} aria-hidden="true" />
                  <span>מחיקה</span>
                </button>
              )}
              <button
                type="button"
                onClick={handleCancel}
                className="ex-cue-btn ex-cue-btn--ghost focus-ring inline-flex items-center justify-center px-3.5 text-xs font-semibold"
              >
                ביטול
              </button>
              <button
                type="button"
                onClick={handleSave}
                className="ex-cue-btn ex-cue-btn--primary focus-ring inline-flex items-center justify-center gap-1.5 px-4 text-xs font-bold"
              >
                <Check size={14} strokeWidth={2.5} aria-hidden="true" />
                <span>שמירה</span>
              </button>
            </div>
          </div>
        </div>
      ) : savedNote ? (
        <div className="flex items-start justify-between gap-3">
          <p dir="auto" className="ex-cue-text m-0 text-sm leading-relaxed whitespace-pre-wrap">
            {savedNote.text}
          </p>
          <button
            type="button"
            onClick={handleStartEdit}
            aria-label={`עריכת הערה אישית עבור ${exerciseLabel}`}
            className="ex-cue-edit-btn focus-ring shrink-0 inline-flex items-center justify-center gap-1.5 px-3 text-xs font-semibold"
          >
            <Pencil size={13} aria-hidden="true" />
            <span>עריכה</span>
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={handleStartEdit}
          className="ex-cue-empty-btn focus-ring w-full text-start px-3.5 py-2.5 text-sm transition-colors"
        >
          הוסיפו כיוון מכונה או דגש טכני (למשל: מושב בגובה 4 · אחיזה צרה)
        </button>
      )}
    </section>
  );
});
