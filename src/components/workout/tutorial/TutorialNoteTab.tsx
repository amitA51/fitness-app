// TutorialNoteTab — per-set personal note editor with quick-add chips.

import { TutorialSectionTitle } from './TutorialSectionTitle';
import { QUICK_NOTES, TUTORIAL_FIELD_STYLE } from './tutorialTypes';

export interface TutorialNoteTabProps {
  noteDraft: string;
  noteSaved: boolean;
  onDraftChange: (value: string) => void;
  onQuickNote: (chip: string) => void;
  onSave: () => void;
}

export function TutorialNoteTab({
  noteDraft,
  noteSaved,
  onDraftChange,
  onQuickNote,
  onSave,
}: TutorialNoteTabProps) {
  return (
    <div role="tabpanel" id="coach-panel-note" aria-labelledby="coach-tab-note">
      <label
        htmlFor="exercise-note"
        className="block font-semibold text-sm mb-2"
        style={{ fontFamily: 'var(--font-display)', color: 'var(--fs-ink)' }}
      >
        פתק לסט הנוכחי
      </label>
      <textarea
        id="exercise-note"
        rows={4}
        value={noteDraft}
        onChange={(e) => onDraftChange(e.target.value)}
        placeholder="מה כדאי לזכור מהסט הזה?"
        className="focus-ring resize-y text-start"
        style={TUTORIAL_FIELD_STYLE}
      />

      <div className="mt-3.5">
        <TutorialSectionTitle>הוספה מהירה</TutorialSectionTitle>
        <fieldset
          aria-label="פתקים מהירים"
          className="flex flex-wrap gap-2 border-0 p-0 m-0 min-w-0"
        >
          {QUICK_NOTES.map((chip) => (
            <button
              key={chip}
              type="button"
              onClick={() => onQuickNote(chip)}
              className="min-h-11 px-3.5 py-2 rounded-full text-[13px] font-semibold cursor-pointer focus-ring active:scale-[0.97] transition-transform"
              style={{
                background: 'var(--fs-surface)',
                border: '1px solid var(--color-border)',
                color: 'var(--fs-ink)',
                fontFamily: 'var(--font-body)',
              }}
            >
              {chip}
            </button>
          ))}
        </fieldset>
      </div>

      <button
        type="button"
        onClick={onSave}
        className="w-full min-h-[46px] mt-[18px] border-0 rounded-xl font-semibold text-[15px] cursor-pointer focus-ring active:scale-[0.98] transition-transform"
        style={{
          background: 'var(--fs-accent)',
          color: 'var(--color-ink-on-accent)',
          fontFamily: 'var(--font-display)',
        }}
      >
        שמירת הפתק
      </button>

      <output
        aria-live="polite"
        className="block text-[13px] text-center min-h-5 mt-2"
        style={{ fontFamily: 'var(--font-body)', color: 'var(--fs-link)' }}
      >
        {noteSaved ? 'הפתק נשמר' : ''}
      </output>
    </div>
  );
}
