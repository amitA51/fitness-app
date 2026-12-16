import { m } from 'framer-motion';
import { Dumbbell, Plus } from 'lucide-react';
import { useReducedMotion } from '../../../hooks/useReducedMotion';
import type { WorkoutTemplate } from '../../../types';
import { itemVariants, springTransition } from '../constants';
import { TemplateCard } from './TemplateCard';
import '../templates.css';

interface TemplateListProps {
  favorites: WorkoutTemplate[];
  regular: WorkoutTemplate[];
  recommendedTemplateId?: string | null | undefined;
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
  recommendedTemplateId = null,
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
            className="tpl-list-empty-icon size-16 mb-6 flex items-center justify-center"
          >
            <Dumbbell size={28} strokeWidth={1.75} aria-hidden="true" />
          </m.div>
          <p className="tpl-list-empty-title">אין תבניות עדיין</p>
          <p className="tpl-list-empty-desc">
            תבנית היא רשימת התרגילים של אימון קבוע. לחצו על הכפתור, תנו לה שם והוסיפו תרגילים.
          </p>
          <m.button
            type="button"
            whileTap={reduced ? undefined : { scale: 0.98 }}
            onClick={onCreateClick}
            className="tpl-list-empty-btn start-workout-btn focus-ring whitespace-nowrap"
          >
            <Plus size={18} strokeWidth={2.25} aria-hidden="true" />
            יצירת תבנית ראשונה
          </m.button>
        </m.div>
      )}

      {/* Favorites Section */}
      {favorites.length > 0 && (
        <m.section
          variants={reduced ? undefined : itemVariants}
          aria-labelledby="templates-favorites-heading"
          className="section-block mb-2"
        >
          <div className="section-heading">
            <h2 id="templates-favorites-heading" className="section-heading-title">
              מועדפים
            </h2>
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
                isRecommended={template.id === recommendedTemplateId}
                isDeleting={deletingIds.has(template.id)}
                isFavoriting={favoritingIds.has(template.id)}
              />
            ))}
          </div>
        </m.section>
      )}

      {/* All Templates Section */}
      {regular.length > 0 && (
        <m.section
          variants={reduced ? undefined : itemVariants}
          aria-label={favorites.length > 0 ? undefined : 'כל התבניות'}
          aria-labelledby={favorites.length > 0 ? 'templates-all-heading' : undefined}
          className="section-block mb-2"
        >
          {favorites.length > 0 && (
            <div className="section-heading">
              <h2 id="templates-all-heading" className="section-heading-title">
                כל התבניות
              </h2>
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
                isRecommended={template.id === recommendedTemplateId}
                isDeleting={deletingIds.has(template.id)}
                isFavoriting={favoritingIds.has(template.id)}
              />
            ))}
          </div>
        </m.section>
      )}
    </>
  );
}
