import { m } from 'framer-motion';
import { Dumbbell, Plus } from 'lucide-react';
import { useReducedMotion } from '../../../hooks/useReducedMotion';
import type { WorkoutTemplate } from '../../../types';
import { itemVariants, springTransition } from '../constants';
import { TemplateCard } from './TemplateCard';

interface TemplateListProps {
  favorites: WorkoutTemplate[];
  regular: WorkoutTemplate[];
  deletingIds: Set<string>;
  favoritingIds: Set<string>;
  onStart: (templateId: string) => void;
  onEdit: (template: WorkoutTemplate) => void;
  onToggleFavorite: (template: WorkoutTemplate) => void;
  onDuplicate: (template: WorkoutTemplate) => void;
  onDelete: (id: string) => void;
  onCreateClick: () => void;
}

export function TemplateList({
  favorites,
  regular,
  deletingIds,
  favoritingIds,
  onStart,
  onEdit,
  onToggleFavorite,
  onDuplicate,
  onDelete,
  onCreateClick,
}: TemplateListProps) {
  const reduced = useReducedMotion();
  const hasTemplates = favorites.length > 0 || regular.length > 0;

  return (
    <>
      {/* Empty State */}
      {!hasTemplates && (
        <m.div
          variants={reduced ? undefined : itemVariants}
          className="flex flex-col items-center justify-center py-16 text-center px-2"
        >
          <m.div
            initial={reduced ? false : { scale: 0.95, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={reduced ? { duration: 0 } : { ...springTransition, delay: 0.08 }}
            className="w-16 h-16 mb-6 flex items-center justify-center"
            style={{
              background: 'color-mix(in srgb, var(--fs-accent) 16%, transparent)',
              border: '1px solid color-mix(in srgb, var(--fs-accent) 34%, var(--color-border))',
              color: 'var(--fs-accent-text)',
              borderRadius: 9999,
            }}
          >
            <Dumbbell size={28} strokeWidth={1.75} aria-hidden="true" />
          </m.div>
          <p
            style={{
              fontFamily: 'var(--font-display)',
              fontSize: 26,
              fontWeight: 600,
              color: 'var(--fs-heading)',
              letterSpacing: '-0.022em',
              marginBottom: 8,
              lineHeight: 1.15,
            }}
          >
            אין תבניות עדיין
          </p>
          <p
            style={{
              fontFamily: 'var(--font-body)',
              fontSize: 15,
              color: 'var(--fs-muted)',
              maxWidth: '30ch',
              lineHeight: 1.5,
              marginBottom: 20,
            }}
          >
            תבנית = רשימת התרגילים של אימון קבוע. לחצו על הכפתור, תנו לתבנית שם והוסיפו לה תרגילים.
          </p>
          <m.button
            type="button"
            whileTap={reduced ? undefined : { scale: 0.98 }}
            onClick={onCreateClick}
            className="start-workout-btn focus-ring whitespace-nowrap"
            style={{ maxWidth: 320, minHeight: 48 }}
          >
            <Plus size={18} strokeWidth={2.25} aria-hidden="true" />
            יצירת תבנית ראשונה
          </m.button>
        </m.div>
      )}

      {/* Favorites Section */}
      {favorites.length > 0 && (
        <m.div variants={reduced ? undefined : itemVariants} className="section-block mb-2">
          <div className="section-heading">
            <h2 className="section-heading-title">מועדפים</h2>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5 lg:gap-4 items-stretch">
            {favorites.map((template, index) => (
              <TemplateCard
                key={template.id}
                template={template}
                index={index}
                onStart={onStart}
                onEdit={onEdit}
                onToggleFavorite={onToggleFavorite}
                onDuplicate={onDuplicate}
                onDelete={onDelete}
                isDeleting={deletingIds.has(template.id)}
                isFavoriting={favoritingIds.has(template.id)}
              />
            ))}
          </div>
        </m.div>
      )}

      {/* All Templates Section */}
      {regular.length > 0 && (
        <m.div variants={reduced ? undefined : itemVariants} className="section-block mb-2">
          {favorites.length > 0 && (
            <div className="section-heading">
              <h2 className="section-heading-title">כל התבניות</h2>
            </div>
          )}
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5 lg:gap-4 items-stretch">
            {regular.map((template, index) => (
              <TemplateCard
                key={template.id}
                template={template}
                index={favorites.length + index}
                onStart={onStart}
                onEdit={onEdit}
                onToggleFavorite={onToggleFavorite}
                onDuplicate={onDuplicate}
                onDelete={onDelete}
                isDeleting={deletingIds.has(template.id)}
                isFavoriting={favoritingIds.has(template.id)}
              />
            ))}
          </div>
        </m.div>
      )}
    </>
  );
}
