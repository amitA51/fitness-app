import { m } from 'framer-motion';
import { Check, Plus } from 'lucide-react';
import { memo } from 'react';
import { splitExerciseName } from '../../../components/workout/core/exerciseDisplayName';
import type { PersonalExercise } from '../../../types';
import { cn } from '../../../utils/styles';
import { MUSCLE_FILTERS } from './createTemplateState';
import '../templates.css';

interface TemplateExercisePickerPanelProps {
  search: string;
  muscleFilter: string;
  keepPickerOpen: boolean;
  filteredExercises: readonly PersonalExercise[];
  addedCounts: ReadonlyMap<string, number>;
  reduceMotion: boolean;
  onSearchChange: (search: string) => void;
  onMuscleFilterChange: (muscle: string) => void;
  onToggleKeepOpen: () => void;
  onAddExercise: (exercise: PersonalExercise) => void;
  onClose: () => void;
}

export const TemplateExercisePickerPanel = memo(function TemplateExercisePickerPanel({
  search,
  muscleFilter,
  keepPickerOpen,
  filteredExercises,
  addedCounts,
  reduceMotion,
  onSearchChange,
  onMuscleFilterChange,
  onToggleKeepOpen,
  onAddExercise,
  onClose,
}: TemplateExercisePickerPanelProps) {
  const pickerTransition = reduceMotion
    ? { duration: 0 }
    : { duration: 0.2, ease: [0.16, 1, 0.3, 1] as const };

  return (
    <m.div
      initial={{ gridTemplateRows: '0fr', opacity: 0 }}
      animate={{ gridTemplateRows: '1fr', opacity: 1 }}
      exit={{ gridTemplateRows: '0fr', opacity: 0 }}
      transition={pickerTransition}
      className="tpl-picker-panel grid overflow-hidden rounded-xl"
    >
      <div className="tpl-picker-inner">
        <div className="p-3 space-y-2.5">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <span className="tpl-picker-title">בחרו תרגיל</span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                aria-pressed={keepPickerOpen}
                onClick={onToggleKeepOpen}
                className={cn(
                  'tpl-picker-toggle-btn px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors focus-ring',
                  keepPickerOpen && 'tpl-picker-toggle-btn--active'
                )}
              >
                הוספה רציפה
              </button>
              <button
                type="button"
                onClick={onClose}
                className="tpl-picker-close-btn px-3.5 py-1.5 rounded-lg text-xs font-semibold focus-ring"
              >
                סגירה
              </button>
            </div>
          </div>

          <input
            type="text"
            dir="auto"
            value={search}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="חפשו תרגיל..."
            aria-label="חיפוש תרגיל"
            className="tpl-picker-search focus-ring"
          />

          {/* Muscle-group quick filter pills */}
          <fieldset className="tpl-chip-fieldset">
            <legend className="sr-only">סינון תרגילים לפי קבוצת שריר</legend>
            <div className="tpl-chip-strip no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-0.5">
              {MUSCLE_FILTERS.map((mFilter) => {
                const active = muscleFilter === mFilter.key;
                return (
                  <button
                    key={mFilter.key}
                    type="button"
                    aria-pressed={active}
                    onClick={() => onMuscleFilterChange(mFilter.key)}
                    className={cn(
                      'tpl-picker-muscle-btn px-3 py-1.5 rounded-lg text-xs font-semibold shrink-0 transition-colors focus-ring',
                      active && 'tpl-picker-muscle-btn--active'
                    )}
                  >
                    {mFilter.label}
                  </button>
                );
              })}
            </div>
          </fieldset>

          <div className="tpl-picker-results flex flex-col gap-1 max-h-[220px] overflow-y-auto">
            {filteredExercises.length === 0 && (
              <p className="tpl-picker-empty">אין תרגיל בשם הזה. נסו שם אחר או שנו סינון.</p>
            )}
            {filteredExercises.map((ex) => {
              const count = addedCounts.get(ex.id) ?? addedCounts.get(ex.name || '') ?? 0;
              const { primary, secondary } = splitExerciseName(ex.name || 'תרגיל');
              return (
                <m.button
                  key={ex.id}
                  type="button"
                  whileTap={reduceMotion ? undefined : { scale: 0.98 }}
                  onClick={() => onAddExercise(ex)}
                  className={cn(
                    'tpl-picker-row w-full text-start px-3 py-2 flex items-center justify-between gap-2 hover:bg-[var(--fs-surface-2)] focus-ring transition-colors',
                    count > 0 && 'tpl-picker-row--added'
                  )}
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate">
                      <bdi>{primary}</bdi>
                    </span>
                    {secondary && (
                      <span className="tpl-draft-subname block truncate">
                        <bdi dir="ltr" lang="en">
                          {secondary}
                        </bdi>
                      </span>
                    )}
                  </span>
                  {count > 0 ? (
                    <span className="tpl-picker-row-added-badge inline-flex items-center gap-1 text-xs font-bold shrink-0">
                      <Check size={14} strokeWidth={3} aria-hidden="true" />
                      {count > 1 ? (
                        <span dir="ltr" className="kinetic-number">
                          ×{count}
                        </span>
                      ) : (
                        'נוסף'
                      )}
                    </span>
                  ) : (
                    <Plus size={14} className="tpl-picker-row-plus" aria-hidden="true" />
                  )}
                </m.button>
              );
            })}
          </div>
        </div>
      </div>
    </m.div>
  );
});
