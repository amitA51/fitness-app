import { Check, NotebookPen } from 'lucide-react';
import { memo, useEffect, useState } from 'react';

interface InlineExerciseNoteProps {
  note?: string;
  onSaveNote: (note: string) => void;
}

/**
 * Compact 1-line inline note bar for the active set/exercise so setup cues
 * (e.g. "ספסל חור 4", "אחיזה צרה") stay visible and editable right in the
 * workout flow without opening the AI Coach overlay.
 */
export const InlineExerciseNote = memo(function InlineExerciseNote({
  note = '',
  onSaveNote,
}: InlineExerciseNoteProps) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(note);

  useEffect(() => {
    if (!editing) {
      setDraft(note);
    }
  }, [note, editing]);

  const openEditor = () => {
    setDraft(note);
    setEditing(true);
  };

  const commit = () => {
    const trimmed = draft.trim();
    if (trimmed !== note.trim()) {
      onSaveNote(trimmed);
    }
    setEditing(false);
  };

  if (editing) {
    return (
      <div
        className="flex items-center gap-2 ps-3 pe-1.5 py-1 rounded-xl"
        style={{
          minHeight: 48,
          background: 'var(--fs-surface)',
          border: '1.5px solid var(--fs-accent)',
          boxShadow: '0 0 0 3px var(--fs-focus-ring)',
        }}
      >
        <NotebookPen
          size={15}
          aria-hidden="true"
          style={{ color: 'var(--fs-accent-text)', flexShrink: 0 }}
        />
        <input
          type="text"
          dir="auto"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              commit();
            } else if (e.key === 'Escape') {
              setDraft(note);
              setEditing(false);
            }
          }}
          placeholder="הוסיפו הערה לסט (לדוגמה: ספסל חור 4, אחיזה רחבה)..."
          aria-label="הערה לסט הנוכחי"
          className="flex-1 min-w-0 bg-transparent border-0 text-[13px] focus:outline-none"
          style={{
            color: 'var(--fs-ink)',
            fontFamily: 'var(--font-body)',
            minHeight: 40,
          }}
        />
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={commit}
          aria-label="שמירת הערה"
          className="rounded-lg flex items-center justify-center shrink-0 focus-ring transition-transform active:scale-95 motion-reduce:active:scale-100"
          style={{
            minWidth: 44,
            minHeight: 44,
            background: 'var(--fs-accent)',
            color: 'var(--color-ink-on-accent)',
            border: 'none',
            cursor: 'pointer',
          }}
        >
          <Check size={16} strokeWidth={3} aria-hidden="true" />
        </button>
      </div>
    );
  }

  return (
    <button
      type="button"
      onClick={openEditor}
      className="w-full flex items-center gap-2.5 px-3.5 py-2 rounded-xl text-start transition-[background-color,border-color,transform] duration-150 hover:bg-[var(--fs-surface-2)] active:scale-[0.99] motion-reduce:active:scale-100 focus-ring"
      style={{
        minHeight: 44,
        background: note.trim()
          ? 'color-mix(in srgb, var(--fs-accent) 8%, var(--fs-surface))'
          : 'transparent',
        border: note.trim()
          ? '1px solid color-mix(in srgb, var(--fs-accent) 26%, var(--color-border))'
          : '1px dashed var(--color-border)',
        color: note.trim() ? 'var(--fs-ink)' : 'var(--fs-muted)',
        fontFamily: 'var(--font-body)',
        fontSize: 12.5,
        cursor: 'pointer',
      }}
    >
      <NotebookPen
        size={14}
        aria-hidden="true"
        style={{
          color: note.trim() ? 'var(--fs-accent-text)' : 'var(--fs-muted)',
          flexShrink: 0,
        }}
      />
      <span className="truncate flex-1">
        {note.trim() || 'הוסיפו הערת סט מהירה (ספסל, אחיזה, טמפו)...'}
      </span>
    </button>
  );
});
