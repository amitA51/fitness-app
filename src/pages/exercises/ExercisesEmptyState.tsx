import { RotateCcw, SearchX } from 'lucide-react';
import { memo } from 'react';
import './exercisesPage.css';

interface ExercisesEmptyStateProps {
  onResetFilters: () => void;
}

export const ExercisesEmptyState = memo(function ExercisesEmptyState({
  onResetFilters,
}: ExercisesEmptyStateProps) {
  return (
    <section
      aria-label="אין תוצאות"
      className="fs-surface-card flex flex-col items-center text-center py-10 px-5 gap-4"
    >
      <span
        aria-hidden="true"
        className="ex-empty-icon size-14 inline-flex items-center justify-center rounded-full"
      >
        <SearchX size={26} strokeWidth={1.9} />
      </span>

      <div className="flex flex-col gap-1.5 max-w-[34ch]">
        <h2 className="ex-empty-title m-0 text-lg font-semibold">לא נמצאו תרגילים מתאימים</h2>
        <p className="ex-empty-desc m-0 text-sm leading-relaxed">
          נסו לשנות את מילת החיפוש או לאפס את הסינון כדי לראות את כל התרגילים בספרייה.
        </p>
      </div>

      <button
        type="button"
        onClick={onResetFilters}
        className="start-workout-btn ex-empty-reset-btn sm:!w-auto whitespace-nowrap focus-ring"
      >
        <RotateCcw size={16} strokeWidth={2.2} aria-hidden="true" />
        <span>איפוס סינון</span>
      </button>
    </section>
  );
});
