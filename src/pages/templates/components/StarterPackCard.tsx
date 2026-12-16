import { CalendarDays, Check, ChevronDown, Clock, Dumbbell, Plus } from 'lucide-react';
import { memo, useId, useMemo } from 'react';
import { splitExerciseName } from '../../../components/workout/core/exerciseDisplayName';
import { cn } from '../../../utils/styles';
import { type StarterTemplatePack, computePackMuscleCoverage } from '../starterTemplatePacks';
import { MuscleCoverageStrip } from './MuscleCoverageStrip';
import '../templates.css';

export type PackAddStatus = 'idle' | 'adding' | 'added';

interface StarterPackCardProps {
  pack: StarterTemplatePack;
  existingCount: number;
  addStatus: PackAddStatus;
  expanded: boolean;
  onToggleExpand: (packId: string) => void;
  onAddPack: (pack: StarterTemplatePack) => void;
}

export const StarterPackCard = memo(function StarterPackCard({
  pack,
  existingCount,
  addStatus,
  expanded,
  onToggleExpand,
  onAddPack,
}: StarterPackCardProps) {
  const previewId = useId();
  const coverage = useMemo(() => computePackMuscleCoverage(pack), [pack]);
  const totalWorkouts = pack.workouts.length;
  const remainingCount = Math.max(0, totalWorkouts - existingCount);
  const allAdded = remainingCount === 0 || addStatus === 'added';
  const isAdding = addStatus === 'adding';

  return (
    <article className="tpl-pack-card flex flex-col gap-3.5 p-4" aria-label={pack.title}>
      {/* Header: title + difficulty badge */}
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <h3 className="tpl-pack-title m-0">
            <bdi>{pack.title}</bdi>
          </h3>
          <p className="tpl-pack-tagline m-0 mt-1 text-sm leading-relaxed">{pack.tagline}</p>
        </div>

        <span
          className={cn(
            'tpl-pack-diff shrink-0 inline-flex items-center rounded-full px-2.5 py-1 text-xs font-bold',
            `tpl-pack-diff--${pack.difficulty}`
          )}
        >
          {pack.difficultyLabel}
        </span>
      </div>

      {/* Key split metrics */}
      <div className="tpl-pack-meta flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-medium">
        <span className="inline-flex items-center gap-1.5">
          <CalendarDays size={13} aria-hidden="true" />
          <span>
            <span dir="ltr" className="kinetic-number font-bold">
              {pack.daysPerWeek}
            </span>{' '}
            ימים בשבוע
          </span>
        </span>
        <span aria-hidden="true">·</span>
        <span className="inline-flex items-center gap-1.5">
          <Clock size={13} aria-hidden="true" />
          <span>
            <span dir="ltr" className="kinetic-number font-bold">
              ~{pack.estimatedMinutesPerSession}
            </span>{' '}
            דק׳
          </span>
        </span>
        <span aria-hidden="true">·</span>
        <span className="inline-flex items-center gap-1.5">
          <Dumbbell size={13} aria-hidden="true" />
          <span>{pack.equipmentNote}</span>
        </span>
      </div>

      {/* Muscle Coverage Strip */}
      <MuscleCoverageStrip
        coverage={coverage}
        variant="card"
        ariaLabel={`כיסוי שרירים של ${pack.title}`}
      />

      {/* Expandable workout preview */}
      <div className="flex flex-col gap-2.5">
        <button
          type="button"
          onClick={() => onToggleExpand(pack.id)}
          aria-expanded={expanded}
          aria-controls={previewId}
          className="tpl-pack-preview-toggle focus-ring inline-flex items-center justify-between gap-2 w-full px-3.5 rounded-xl text-xs font-semibold transition-colors"
        >
          <span>
            תצוגה מקדימה של האימונים (
            <span dir="ltr" className="kinetic-number">
              {totalWorkouts}
            </span>
            )
          </span>
          <ChevronDown
            size={16}
            aria-hidden="true"
            className={cn(
              'tpl-pack-preview-chevron shrink-0 transition-transform duration-200',
              expanded && 'rotate-180'
            )}
          />
        </button>

        {expanded && (
          <div id={previewId} className="tpl-pack-preview-list flex flex-col gap-2.5">
            {pack.workouts.map((workout) => (
              <div key={workout.id} className="tpl-pack-workout rounded-xl p-3 flex flex-col gap-2">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="tpl-pack-workout-name text-sm font-bold">
                    <bdi>{workout.name}</bdi>
                  </span>
                  <span className="tpl-pack-workout-meta text-xs shrink-0">
                    <span dir="ltr" className="kinetic-number">
                      {workout.exercises.length}
                    </span>{' '}
                    תרגילים ·{' '}
                    <span dir="ltr" className="kinetic-number">
                      ~{workout.estimatedMinutes}
                    </span>{' '}
                    דק׳
                  </span>
                </div>

                <ul className="m-0 p-0 list-none flex flex-col gap-1">
                  {workout.exercises.map((item) => {
                    const { primary } = splitExerciseName(item.exerciseName);
                    return (
                      <li
                        key={`${workout.id}-${item.exerciseName}`}
                        className="tpl-pack-exercise-row flex items-center justify-between gap-2 text-xs py-0.5"
                      >
                        <span className="tpl-pack-exercise-name truncate">
                          <bdi>{primary}</bdi>
                        </span>
                        <span
                          dir="ltr"
                          className="tpl-pack-exercise-rx kinetic-number shrink-0 font-semibold"
                        >
                          {item.targetSets}×{item.targetReps}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 1-tap Add CTA */}
      <div className="tpl-pack-footer pt-2.5 flex items-center justify-between gap-2">
        {allAdded ? (
          <button
            type="button"
            disabled
            className="tpl-pack-added-btn w-full inline-flex items-center justify-center gap-2 rounded-full text-sm font-semibold"
          >
            <Check size={16} strokeWidth={2.5} aria-hidden="true" />
            <span>כבר בספריית התבניות</span>
          </button>
        ) : (
          <button
            type="button"
            disabled={isAdding}
            onClick={() => onAddPack(pack)}
            aria-busy={isAdding}
            className={cn(
              'start-workout-btn tpl-pack-add-btn focus-ring w-full inline-flex items-center justify-center gap-2 whitespace-nowrap',
              isAdding && 'tpl-submit-btn--busy'
            )}
          >
            {isAdding ? (
              <>
                <span className="tpl-submit-spinner" aria-hidden="true" />
                <span>מוסיף תבניות...</span>
              </>
            ) : (
              <>
                <Plus size={16} strokeWidth={2.5} aria-hidden="true" />
                <span>
                  הוסיפו לתבניות שלי
                  {existingCount > 0 && (
                    <>
                      {' '}
                      (
                      <span dir="ltr" className="kinetic-number">
                        {remainingCount}
                      </span>{' '}
                      {remainingCount === 1 ? 'חדשה' : 'חדשות'})
                    </>
                  )}
                </span>
              </>
            )}
          </button>
        )}
      </div>
    </article>
  );
});
