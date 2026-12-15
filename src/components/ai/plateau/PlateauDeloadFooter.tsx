// ============================================================================
// PlateauDeloadFooter — Sticky deload prescription save & start CTA footer
// ============================================================================

import { BookmarkPlus, Check, Loader2, Play } from 'lucide-react';
import { memo } from 'react';
import type { WorkoutTemplate } from '../../../types';

interface PlateauDeloadFooterProps {
  deloadExerciseCount: number | null;
  savingDeload: boolean;
  savedTemplate: WorkoutTemplate | null;
  deloadError: string | null;
  onSaveDeload: () => void;
  onStartTemplate: (templateId: string) => void;
}

export const PlateauDeloadFooter = memo(function PlateauDeloadFooter({
  deloadExerciseCount,
  savingDeload,
  savedTemplate,
  deloadError,
  onSaveDeload,
  onStartTemplate,
}: PlateauDeloadFooterProps) {
  return (
    <div dir="rtl" className="space-y-2">
      {deloadExerciseCount !== null && !savedTemplate && (
        <p className="ai-caption m-0 text-center">
          מהאימון האחרון: <span dir="ltr">-30%</span> סטים · <span dir="ltr">-15%</span> משקל (
          <span className="kinetic-number" dir="ltr">
            {deloadExerciseCount}
          </span>{' '}
          תרגילים)
        </p>
      )}

      {deloadError && (
        <p role="alert" className="ai-error-text text-center">
          {deloadError}
        </p>
      )}

      {savedTemplate ? (
        <div className="flex items-center gap-2">
          <output className="ai-saved-pill">
            <Check size={16} aria-hidden="true" />
            תבנית הדלואד נשמרה
          </output>
          <button
            type="button"
            onClick={() => onStartTemplate(savedTemplate.id)}
            className="ai-btn-primary ai-btn-primary--lg shrink-0 focus-ring"
          >
            <Play size={15} aria-hidden="true" />
            התחלה
          </button>
        </div>
      ) : (
        <button
          type="button"
          disabled={savingDeload || deloadExerciseCount === null}
          onClick={onSaveDeload}
          className="ai-btn-primary ai-btn-primary--lg w-full focus-ring"
        >
          {savingDeload ? (
            <Loader2
              size={16}
              className="animate-spin motion-reduce:animate-none"
              aria-hidden="true"
            />
          ) : (
            <BookmarkPlus size={16} aria-hidden="true" />
          )}
          שמירת תבנית דלואד
        </button>
      )}
    </div>
  );
});
