import { Dumbbell, Plus } from 'lucide-react';
import { memo } from 'react';
import '../templates.css';

interface TemplatesEmptyFilterStateProps {
  rawMuscleParam: string;
  activeMuscleLabel: string;
  query: string;
  onClearAllFilters: () => void;
  onCreateTemplate: () => void;
}

export const TemplatesEmptyFilterState = memo(function TemplatesEmptyFilterState({
  rawMuscleParam,
  activeMuscleLabel,
  query,
  onClearAllFilters,
  onCreateTemplate,
}: TemplatesEmptyFilterStateProps) {
  const trimmedQuery = query.trim();
  const titleText =
    rawMuscleParam && trimmedQuery
      ? `לא נמצאו תבניות לשריר ${activeMuscleLabel} התואמות ל־"${trimmedQuery}"`
      : rawMuscleParam
        ? `אין עדיין תבניות לשריר ${activeMuscleLabel}`
        : `לא נמצאו תבניות התואמות ל־"${trimmedQuery}"`;

  return (
    <output className="fs-surface-card tpl-empty-filter-card py-10 px-5 gap-4">
      <div className="tpl-empty-filter-icon size-14 rounded-full flex items-center justify-center">
        <Dumbbell size={24} strokeWidth={1.85} aria-hidden="true" />
      </div>

      <div className="space-y-1.5 max-w-[34ch]">
        <p className="tpl-empty-filter-title">{titleText}</p>
        <p className="tpl-empty-filter-desc">
          אפשר להציג את כל התבניות בספרייה או ליצור תבנית חדשה מותאמת.
        </p>
      </div>

      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-2.5 w-full sm:w-auto pt-1">
        <button
          type="button"
          onClick={onClearAllFilters}
          className="btn-primary tpl-empty-cta focus-ring active:scale-[0.98] motion-reduce:active:scale-100 transition-transform inline-flex items-center justify-center gap-2 px-5 whitespace-nowrap"
        >
          <span>הצגת כל התבניות</span>
        </button>
        <button
          type="button"
          onClick={onCreateTemplate}
          className="cta-secondary tpl-empty-cta focus-ring active:scale-[0.98] motion-reduce:active:scale-100 transition-transform inline-flex items-center justify-center gap-2 px-5 whitespace-nowrap"
        >
          <Plus size={17} strokeWidth={2.25} aria-hidden="true" />
          <span>יצירת תבנית חדשה</span>
        </button>
      </div>
    </output>
  );
});
