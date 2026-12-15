import { Camera, ChevronLeft, Trophy } from 'lucide-react';
import { memo } from 'react';
import { type CatalogItem, type ExerciseHistorySummary, formatWeight } from './catalogIndex';
import './exercisesPage.css';

interface ExerciseLibraryCardProps {
  item: CatalogItem;
  history?: ExerciseHistorySummary | undefined;
  onSelect: (item: CatalogItem) => void;
}

export const ExerciseLibraryCard = memo<ExerciseLibraryCardProps>(({ item, history, onSelect }) => {
  const hasCamera = item.formCheckKind !== null;

  return (
    <button
      type="button"
      onClick={() => onSelect(item)}
      className="ex-card group flex flex-col justify-between gap-3 p-4 h-full text-start w-full active:scale-[0.98] motion-reduce:active:scale-100 focus-ring"
    >
      <div className="flex flex-col gap-2.5 w-full min-w-0">
        {/* Title row */}
        <div className="flex items-start justify-between gap-2 min-w-0">
          <div className="min-w-0 flex-1">
            <h2 className="ex-card-title m-0 leading-snug">{item.hebrewName}</h2>
            {item.englishName && (
              <p className="ex-card-en m-0 mt-0.5 truncate">
                <bdi dir="ltr" lang="en">
                  {item.englishName}
                </bdi>
              </p>
            )}
          </div>
          <ChevronLeft
            size={18}
            aria-hidden="true"
            className="ex-card-chevron shrink-0 mt-0.5 ltr:rotate-180"
          />
        </div>

        {/* Metadata chips */}
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="ex-chip-primary inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold">
            {item.primaryMuscleLabel}
          </span>

          {item.equipmentLabel && (
            <span className="ex-chip-outline inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium">
              {item.equipmentLabel}
            </span>
          )}

          {hasCamera && (
            <span className="ex-chip-camera inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold">
              <Camera size={12} strokeWidth={2.25} aria-hidden="true" />
              <span>בדיקת מצלמה</span>
            </span>
          )}
        </div>
      </div>

      {/* Personal best strip (shown only when user has logged this exercise) */}
      {history && (history.bestWeighted || history.bestReps || history.bestDuration) && (
        <div className="ex-card-pr-strip flex items-center justify-between gap-2 pt-2.5 w-full">
          <span className="ex-card-pr-label inline-flex items-center gap-1.5 text-xs font-semibold">
            <Trophy size={13} strokeWidth={2.2} aria-hidden="true" className="ex-card-pr-icon" />
            <span>שיא אישי</span>
          </span>

          <span className="ex-card-pr-value inline-flex items-center gap-1.5 text-xs font-bold">
            {history.bestWeighted ? (
              <>
                <span dir="ltr" className="kinetic-number">
                  {formatWeight(history.bestWeighted.weight)}×{history.bestWeighted.reps}
                </span>
                <span className="ex-muted-unit">ק״ג</span>
                {Math.round(history.bestWeighted.e1RM) > history.bestWeighted.weight && (
                  <>
                    <span aria-hidden="true" className="ex-muted-unit">
                      ·
                    </span>
                    <span dir="ltr" className="kinetic-number ex-accent-text">
                      1RM {Math.round(history.bestWeighted.e1RM)}
                    </span>
                  </>
                )}
              </>
            ) : history.bestReps ? (
              <>
                <span dir="ltr" className="kinetic-number">
                  {history.bestReps.reps}
                </span>
                <span className="ex-muted-unit">חזרות</span>
              </>
            ) : history.bestDuration ? (
              <>
                <span dir="ltr" className="kinetic-number">
                  {history.bestDuration.duration}
                </span>
                <span className="ex-muted-unit">שנ׳</span>
              </>
            ) : null}
          </span>
        </div>
      )}
    </button>
  );
});

ExerciseLibraryCard.displayName = 'ExerciseLibraryCard';
