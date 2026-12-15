import { Camera, Dumbbell, Play } from 'lucide-react';
import { memo } from 'react';
import type { CatalogItem } from './catalogIndex';
import './exercisesPage.css';

interface ExerciseDetailFooterProps {
  item: CatalogItem;
  onOpenFormLab: (item: CatalogItem) => void;
  onStartWorkout: (item: CatalogItem) => void;
  onBrowseMuscleTemplates: (item: CatalogItem) => void;
}

export const ExerciseDetailFooter = memo(function ExerciseDetailFooter({
  item,
  onOpenFormLab,
  onStartWorkout,
  onBrowseMuscleTemplates,
}: ExerciseDetailFooterProps) {
  return (
    <div className="flex flex-col sm:flex-row items-stretch gap-2.5">
      {item.formCheckKind !== null ? (
        <>
          <button
            type="button"
            onClick={() => onOpenFormLab(item)}
            className="start-workout-btn ex-footer-btn-primary flex-1 whitespace-nowrap focus-ring"
          >
            <Camera size={18} strokeWidth={2.2} aria-hidden="true" />
            <span>בדיקת טכניקה במצלמה</span>
          </button>
          <button
            type="button"
            onClick={() => onStartWorkout(item)}
            className="cta-secondary ex-footer-btn-secondary flex-1 whitespace-nowrap focus-ring"
          >
            <Play size={16} strokeWidth={2.2} aria-hidden="true" />
            <span>התחלת אימון עם התרגיל</span>
          </button>
        </>
      ) : (
        <>
          <button
            type="button"
            onClick={() => onStartWorkout(item)}
            className="start-workout-btn ex-footer-btn-primary flex-1 whitespace-nowrap focus-ring"
          >
            <Play size={17} strokeWidth={2.2} aria-hidden="true" />
            <span>התחלת אימון עם התרגיל</span>
          </button>
          <button
            type="button"
            onClick={() => onBrowseMuscleTemplates(item)}
            className="cta-secondary ex-footer-btn-secondary flex-1 whitespace-nowrap focus-ring"
          >
            <Dumbbell size={16} strokeWidth={2.2} aria-hidden="true" />
            <span>תבניות לשריר הזה</span>
          </button>
        </>
      )}
    </div>
  );
});
