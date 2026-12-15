/**
 * DetailSkeleton — loading placeholder matching the WorkoutDetail layout shape.
 */

import './workoutDetail.css';

const STAT_SKELETON_KEYS = ['duration', 'volume', 'sets'] as const;
const CARD_SKELETON_KEYS = ['exercise-1', 'exercise-2', 'exercise-3'] as const;

export function DetailSkeleton() {
  return (
    <output
      aria-live="polite"
      aria-busy="true"
      aria-label="טוען פרטי אימון"
      className="wd-skeleton-page animate-pulse motion-reduce:animate-none"
      dir="rtl"
    >
      <div className="page-shell page-shell--wide pt-6">
        {/* Header skeleton */}
        <div className="flex items-center gap-4 mb-8">
          <div className="size-10 rounded-full wd-skeleton-block" />
          <div className="flex-1">
            <div className="h-6 w-40 rounded-lg mb-2 wd-skeleton-block" />
            <div className="h-4 w-24 rounded wd-skeleton-block" />
          </div>
        </div>

        {/* Stats skeleton */}
        <div className="grid grid-cols-3 gap-3 mb-6">
          {STAT_SKELETON_KEYS.map((key) => (
            <div key={key} className="wd-skeleton-card wd-skeleton-card--stat" />
          ))}
        </div>

        {/* Exercise cards skeleton */}
        <div className="space-y-3">
          {CARD_SKELETON_KEYS.map((key) => (
            <div key={key} className="wd-skeleton-card wd-skeleton-card--exercise" />
          ))}
        </div>
      </div>
    </output>
  );
}
