import { m } from 'framer-motion';
import { Clock, Copy, Dumbbell, Pencil, Play, Plus, Star, Trash2 } from 'lucide-react';
import { memo, useCallback, useEffect, useState } from 'react';
import { splitExerciseName } from '../../../components/workout/core/exerciseDisplayName';
import { estimateTemplateMinutes } from '../../../components/workout/states/preWorkoutHelpers';
import { useReducedMotion } from '../../../hooks/useReducedMotion';
import type { WorkoutTemplate } from '../../../types';
import { prefetchRoute } from '../../../utils/routePrefetch';
import { cn } from '../../../utils/styles';
import { formatLastUsed, springTransition, summarizeTemplateMuscles } from '../constants';
import '../templates.css';

interface TemplateCardProps {
  template: WorkoutTemplate;
  index: number;
  onStart: (templateId: string) => void;
  onEdit: (template: WorkoutTemplate) => void;
  onToggleFavorite: (template: WorkoutTemplate) => void;
  onDuplicate: (template: WorkoutTemplate) => void;
  onDelete: (id: string) => void;
  isRecommended?: boolean | undefined;
  isDeleting?: boolean | undefined;
  isFavoriting?: boolean | undefined;
}

export const TemplateCard = memo(function TemplateCard({
  template,
  index,
  onStart,
  onEdit,
  onToggleFavorite,
  onDuplicate,
  onDelete,
  isRecommended = false,
  isDeleting,
  isFavoriting,
}: TemplateCardProps) {
  const reduced = useReducedMotion();
  const [confirmDelete, setConfirmDelete] = useState(false);
  // An empty template can't run a workout. Its primary action is filling it,
  // not starting it — otherwise the tap lands the user in a blank session.
  const isEmpty = template.exercises.length === 0;

  useEffect(() => {
    if (!confirmDelete) return;
    const timer = setTimeout(() => setConfirmDelete(false), 3000);
    return () => clearTimeout(timer);
  }, [confirmDelete]);

  const handleDeleteClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (isDeleting) return;
    if (confirmDelete) {
      onDelete(template.id);
    } else {
      setConfirmDelete(true);
    }
  };

  const muscleSummary = summarizeTemplateMuscles(template);
  const estimatedMinutes = isEmpty ? null : estimateTemplateMinutes(template, 90);

  const handlePrefetchWorkout = useCallback(() => {
    if (!isEmpty) prefetchRoute('/workout');
  }, [isEmpty]);

  return (
    <m.article
      initial={reduced ? false : { opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={
        reduced ? { duration: 0 } : { ...springTransition, delay: Math.min(index, 6) * 0.04 }
      }
      className={cn(
        'template-card tpl-card flex flex-col justify-between h-full',
        isRecommended && 'tpl-card--recommended'
      )}
    >
      <div>
        {/* Eyebrow row */}
        <div className="flex items-center justify-between gap-2 mb-1.5">
          <span className={cn('tpl-card-eyebrow', template.isFavorite && 'tpl-card-eyebrow--fav')}>
            {formatLastUsed(template.lastUsed)}
          </span>
          {isRecommended && <span className="tpl-card-next-badge">מומלץ הבא</span>}
        </div>

        {/* Title */}
        <h3 className="tpl-card-title line-clamp-2">
          <bdi>{template.name}</bdi>
        </h3>

        {/* Stats line */}
        <div className="tpl-card-stats flex items-center flex-wrap gap-x-2.5 gap-y-1 mb-3.5">
          <span className="inline-flex items-center gap-1.5">
            <Dumbbell size={12} aria-hidden="true" />
            <span dir="ltr" className="kinetic-number">
              {template.exercises.length}
            </span>{' '}
            תרגילים
          </span>
          {estimatedMinutes !== null && (
            <>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1.5">
                <Clock size={12} aria-hidden="true" />
                <span dir="ltr" className="kinetic-number">
                  ~{estimatedMinutes}
                </span>{' '}
                דק׳
              </span>
            </>
          )}
          {muscleSummary && (
            <>
              <span aria-hidden="true">·</span>
              <span>{muscleSummary}</span>
            </>
          )}
          <span aria-hidden="true">·</span>
          <span>
            {template.timesUsed > 0 ? (
              <>
                <span dir="ltr" className="kinetic-number">
                  {template.timesUsed}
                </span>{' '}
                אימונים
              </>
            ) : (
              'חדש'
            )}
          </span>
        </div>

        {/* Exercise preview pills */}
        {template.exercises.length > 0 && (
          <div className="flex gap-1.5 flex-wrap mb-4">
            {template.exercises.slice(0, 3).map((ex) => (
              <span key={ex.id} className="chip tpl-card-chip max-w-full truncate">
                {splitExerciseName(ex.exerciseName).primary}
              </span>
            ))}
            {template.exercises.length > 3 && (
              <span dir="ltr" className="chip tpl-card-chip-more kinetic-number">
                +{template.exercises.length - 3}
              </span>
            )}
          </div>
        )}
      </div>

      {/* Action row — one full-width primary action (>= 48px), secondary tools beneath. */}
      <div className="tpl-card-footer pt-3 mt-auto">
        <m.button
          type="button"
          whileTap={reduced ? undefined : { scale: 0.98 }}
          onClick={() => (isEmpty ? onEdit(template) : onStart(template.id))}
          onMouseEnter={handlePrefetchWorkout}
          onTouchStart={handlePrefetchWorkout}
          onFocus={handlePrefetchWorkout}
          className="start-workout-btn tpl-card-start-btn focus-ring whitespace-nowrap"
          aria-label={
            isEmpty ? `הוספת תרגילים לתבנית: ${template.name}` : `התחלת אימון: ${template.name}`
          }
        >
          {isEmpty ? (
            <>
              <Plus size={15} strokeWidth={2.5} aria-hidden="true" />
              הוספת תרגילים
            </>
          ) : (
            <>
              <Play size={15} strokeWidth={2.5} aria-hidden="true" />
              התחלת אימון
            </>
          )}
        </m.button>

        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            {!isEmpty && (
              <m.button
                type="button"
                whileTap={reduced ? undefined : { scale: 0.96 }}
                onClick={() => onEdit(template)}
                className="chip tpl-tool-btn focus-ring"
                aria-label={`עריכת תבנית: ${template.name}`}
              >
                <Pencil size={15} aria-hidden="true" />
              </m.button>
            )}
            <m.button
              type="button"
              whileTap={reduced || isFavoriting ? undefined : { scale: 0.96 }}
              onClick={() => onToggleFavorite(template)}
              disabled={isFavoriting}
              className={cn(
                'chip tpl-tool-btn focus-ring',
                template.isFavorite && 'tpl-tool-btn--fav',
                isFavoriting && 'tpl-tool-btn--busy'
              )}
              aria-label={template.isFavorite ? 'הסרה ממועדפים' : 'הוספה למועדפים'}
              aria-busy={isFavoriting}
            >
              {isFavoriting ? (
                <div
                  className="size-4 rounded-full border-2 border-current border-t-transparent animate-spin"
                  aria-hidden="true"
                />
              ) : (
                <Star
                  size={15}
                  fill={template.isFavorite ? 'currentColor' : 'none'}
                  aria-hidden="true"
                />
              )}
            </m.button>
            <m.button
              type="button"
              whileTap={reduced ? undefined : { scale: 0.96 }}
              onClick={() => onDuplicate(template)}
              className="chip tpl-tool-btn focus-ring"
              aria-label={`שכפול תבנית: ${template.name}`}
            >
              <Copy size={15} aria-hidden="true" />
            </m.button>
          </div>
          <m.button
            type="button"
            whileTap={reduced || isDeleting ? undefined : { scale: 0.96 }}
            onClick={handleDeleteClick}
            onBlur={() => setConfirmDelete(false)}
            disabled={isDeleting}
            className={cn(
              'chip tpl-tool-btn focus-ring',
              confirmDelete ? 'tpl-tool-btn--confirm' : 'tpl-tool-btn--danger',
              isDeleting && 'tpl-tool-btn--busy'
            )}
            aria-label={
              confirmDelete ? `אישור מחיקת ${template.name}` : `מחיקת תבנית: ${template.name}`
            }
            aria-busy={isDeleting}
          >
            {isDeleting ? (
              <div
                className="size-4 rounded-full border-2 border-current border-t-transparent animate-spin"
                aria-hidden="true"
              />
            ) : (
              <>
                <Trash2 size={15} aria-hidden="true" />
                {confirmDelete && <span className="ms-1 font-bold">?</span>}
              </>
            )}
          </m.button>
        </div>
      </div>
    </m.article>
  );
});
