import { ChevronRight, Star } from 'lucide-react';
import { formatHebrewDate } from '../../utils/dateUtils';
import './workoutDetail.css';

interface WorkoutDetailHeaderProps {
  workoutTitle: string;
  hasExercises: boolean;
  dateSource: string;
  rating: number | null | undefined;
  onBack: () => void;
}

export function WorkoutDetailHeader({
  workoutTitle,
  hasExercises,
  dateSource,
  rating,
  onBack,
}: WorkoutDetailHeaderProps) {
  return (
    <header className="glass-surface wd-header sticky top-0 z-10">
      <div className="page-header-inner wd-header__inner py-3.5">
        <button
          type="button"
          onClick={onBack}
          aria-label="חזרה"
          className="wd-back-btn focus-ring shrink-0"
        >
          <ChevronRight size={20} aria-hidden="true" className="ltr:rotate-180" />
        </button>

        <div className="flex-1 min-w-0">
          <h1 className="wd-header__title truncate">פרטי אימון</h1>
          <p className="wd-header__subtitle truncate">
            {hasExercises ? `${workoutTitle} · ` : ''}
            {formatHebrewDate(dateSource)}
          </p>
        </div>

        {rating ? (
          <div className="wd-rating-pill" aria-label={`דירוג אימון: ${rating} מתוך 5`}>
            <Star size={14} fill="currentColor" aria-hidden="true" />
            <span dir="ltr" className="kinetic-number wd-rating-pill__num">
              {rating}
            </span>
          </div>
        ) : null}
      </div>
    </header>
  );
}
