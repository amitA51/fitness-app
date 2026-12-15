import { m } from 'framer-motion';
import { Clock, Copy, Dumbbell, Pencil, Play, Plus, Star, Trash2 } from 'lucide-react';
import { memo, useEffect, useState } from 'react';
import { useHighContrast } from '../../../components/charts/useHighContrast';
import { resolveMuscleKey, translateMuscle } from '../../../constants/muscleNames';
import { useReducedMotion } from '../../../hooks/useReducedMotion';
import type { WorkoutTemplate } from '../../../types';
import { formatLastUsed, springTransition } from '../constants';

function formatExercisePreview(name: string | undefined): string {
  const raw = (name ?? '').trim();
  if (!raw) return 'תרגיל';
  const pipe = raw.indexOf('|');
  if (pipe === -1) return raw;
  const he = raw.slice(0, pipe).trim();
  return he || raw;
}

interface TemplateCardProps {
  template: WorkoutTemplate;
  index: number;
  onStart: (templateId: string) => void;
  onEdit: (template: WorkoutTemplate) => void;
  onToggleFavorite: (template: WorkoutTemplate) => void;
  onDuplicate: (template: WorkoutTemplate) => void;
  onDelete: (id: string) => void;
  isDeleting?: boolean;
  isFavoriting?: boolean;
}

export const TemplateCard = memo(function TemplateCard({
  template,
  index,
  onStart,
  onEdit,
  onToggleFavorite,
  onDuplicate,
  onDelete,
  isDeleting,
  isFavoriting,
}: TemplateCardProps) {
  const reduced = useReducedMotion();
  const highContrast = useHighContrast();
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

  // Unique muscle groups in template order, Hebrew labels, max two shown —
  // "חזה · גב" tells the lifter what this session is at a glance without
  // reading every chip.
  const muscleSummary = (() => {
    const seen: string[] = [];
    for (const ex of template.exercises) {
      // SSOT translation — same labels every other surface shows, so a muscle
      // can never read differently between cards and insights again.
      const he = translateMuscle(resolveMuscleKey(ex));
      if (he && !seen.includes(he)) seen.push(he);
      if (seen.length >= 2) break;
    }
    return seen.join(' · ');
  })();

  return (
    <m.div
      initial={reduced ? false : { opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={
        reduced ? { duration: 0 } : { ...springTransition, delay: Math.min(index, 6) * 0.04 }
      }
      className="template-card flex flex-col justify-between h-full transition-transform duration-150 [@media(hover:hover)]:hover:-translate-y-0.5 motion-reduce:hover:translate-y-0"
      style={{
        border: highContrast ? '2px solid var(--color-border)' : '1px solid var(--color-border)',
        boxShadow: highContrast ? 'none' : undefined,
      }}
    >
      <div>
        {/* Eyebrow row */}
        <div className="flex items-center justify-between gap-2 mb-1.5">
          <span
            style={{
              fontFamily: 'var(--font-body)',
              fontSize: 12,
              fontWeight: 600,
              color: template.isFavorite ? 'var(--fs-accent-text)' : 'var(--fs-muted)',
            }}
          >
            {formatLastUsed(template.lastUsed)}
          </span>
          {template.isFavorite && (
            <Star
              size={14}
              fill="var(--fs-accent)"
              aria-hidden="true"
              style={{ color: 'var(--fs-accent)', flexShrink: 0 }}
            />
          )}
        </div>

        {/* Title */}
        <h3
          className="line-clamp-2"
          style={{
            fontFamily: 'var(--font-display)',
            fontWeight: 700,
            fontSize: 20,
            lineHeight: 1.2,
            color: 'var(--fs-heading)',
            letterSpacing: '-0.02em',
            margin: '0 0 6px',
          }}
        >
          {template.name}
        </h3>

        {/* Stats line */}
        <div
          className="flex items-center flex-wrap gap-x-2.5 gap-y-1 mb-3.5"
          style={{
            fontFamily: 'var(--font-body)',
            fontSize: 13,
            color: 'var(--fs-muted)',
            fontVariantNumeric: 'tabular-nums',
          }}
        >
          <span className="inline-flex items-center gap-1.5">
            <Dumbbell size={12} aria-hidden="true" />
            <span dir="ltr" className="kinetic-number">
              {template.exercises.length}
            </span>{' '}
            תרגילים
          </span>
          {muscleSummary && (
            <>
              <span aria-hidden="true">·</span>
              <span>{muscleSummary}</span>
            </>
          )}
          <span aria-hidden="true">·</span>
          <span className="inline-flex items-center gap-1.5">
            <Clock size={12} aria-hidden="true" />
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
              <span
                key={ex.id}
                className="chip max-w-full truncate"
                style={{
                  fontSize: 12,
                  border: '1px solid var(--color-border)',
                }}
              >
                {formatExercisePreview(ex.exerciseName)}
              </span>
            ))}
            {template.exercises.length > 3 && (
              <span
                dir="ltr"
                className="chip kinetic-number"
                style={{
                  fontSize: 12,
                  background: 'var(--fs-surface-2)',
                  border: '1px solid var(--color-border)',
                  color: 'var(--fs-muted)',
                  fontWeight: 700,
                }}
              >
                +{template.exercises.length - 3}
              </span>
            )}
          </div>
        )}
      </div>

      {/* Action row — one full-width primary action (>= 48px), secondary tools beneath. */}
      <div
        className="pt-3 mt-auto"
        style={{ borderTop: '1px solid var(--color-border)', display: 'grid', gap: 10 }}
      >
        <m.button
          type="button"
          whileTap={reduced ? undefined : { scale: 0.98 }}
          onClick={() => (isEmpty ? onEdit(template) : onStart(template.id))}
          className="start-workout-btn focus-ring whitespace-nowrap"
          style={{
            minHeight: 48,
            fontSize: 15,
            boxShadow: highContrast
              ? 'none'
              : '0 6px 18px color-mix(in srgb, var(--fs-accent) 22%, transparent)',
          }}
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
                className="chip focus-ring"
                style={{
                  background: 'var(--fs-surface-2)',
                  border: '1px solid var(--color-border)',
                  color: 'var(--fs-ink)',
                  minWidth: 44,
                  minHeight: 44,
                  padding: '0 14px',
                  justifyContent: 'center',
                }}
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
              className="chip focus-ring"
              style={{
                background: template.isFavorite ? 'var(--fs-accent)' : 'var(--fs-surface-2)',
                border: template.isFavorite
                  ? '1px solid transparent'
                  : '1px solid var(--color-border)',
                color: template.isFavorite ? 'var(--color-ink-on-accent)' : 'var(--fs-ink)',
                minWidth: 44,
                minHeight: 44,
                padding: '0 14px',
                justifyContent: 'center',
                opacity: isFavoriting ? 0.6 : 1,
              }}
              aria-label={template.isFavorite ? 'הסרה ממועדפים' : 'הוספה למועדפים'}
              aria-busy={isFavoriting}
            >
              {isFavoriting ? (
                <div
                  className="w-4 h-4 rounded-full border-2 border-current border-t-transparent animate-spin"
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
              className="chip focus-ring"
              style={{
                background: 'var(--fs-surface-2)',
                border: '1px solid var(--color-border)',
                color: 'var(--fs-ink)',
                minWidth: 44,
                minHeight: 44,
                padding: '0 14px',
                justifyContent: 'center',
              }}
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
            className="chip focus-ring"
            style={{
              background: confirmDelete ? 'var(--color-error)' : 'var(--fs-surface-2)',
              border: confirmDelete ? '1px solid transparent' : '1px solid var(--color-border)',
              color: confirmDelete ? 'var(--color-ink-on-error)' : 'var(--color-error-fg)',
              minWidth: 44,
              minHeight: 44,
              padding: '0 14px',
              justifyContent: 'center',
              opacity: isDeleting ? 0.6 : 1,
            }}
            aria-label={
              confirmDelete ? `אישור מחיקת ${template.name}` : `מחיקת תבנית: ${template.name}`
            }
            aria-busy={isDeleting}
          >
            {isDeleting ? (
              <div
                className="w-4 h-4 rounded-full border-2 border-current border-t-transparent animate-spin"
                aria-hidden="true"
              />
            ) : (
              <>
                <Trash2 size={15} aria-hidden="true" />
                {confirmDelete && <span className="me-1 font-bold">?</span>}
              </>
            )}
          </m.button>
        </div>
      </div>
    </m.div>
  );
});
