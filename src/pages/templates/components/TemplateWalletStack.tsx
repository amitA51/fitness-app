// ============================================================================
// TemplateWalletStack — Apple Wallet pass stack inspired by Scrolltide's
// Wallet Stack. Shows stacked template headers; tapping any tucked pass rises
// it into an expanded sheet with exercises and Start/Edit/Favorite controls.
// Strictly Fresh Steel / Obsidian tokens, RTL Hebrew, Haptics & reduced motion.
// ============================================================================

import { AnimatePresence, m } from 'framer-motion';
import { Clock, Copy, Dumbbell, Pencil, Play, Plus, Star, Trash2 } from 'lucide-react';
import { memo, useEffect, useState } from 'react';
import { splitExerciseName } from '../../../components/workout/core/exerciseDisplayName';
import { useReducedMotion } from '../../../hooks/useReducedMotion';
import type { WorkoutTemplate } from '../../../types';
import { triggerHapticEffect } from '../../../utils/haptics';
import { cn } from '../../../utils/styles';
import { formatLastUsed, summarizeTemplateMuscles } from '../constants';
import '../templates.css';

interface TemplateWalletStackProps {
  templates: WorkoutTemplate[];
  deletingIds: Set<string>;
  favoritingIds: Set<string>;
  onStart: (templateId: string) => void;
  onEdit: (template: WorkoutTemplate) => void;
  onToggleFavorite: (template: WorkoutTemplate) => void;
  onDuplicate: (template: WorkoutTemplate) => void;
  onDelete: (id: string) => void;
}

const PASS_SPRING = { type: 'spring', stiffness: 360, damping: 30, mass: 0.9 } as const;

export const TemplateWalletStack = memo(function TemplateWalletStack({
  templates,
  deletingIds,
  favoritingIds,
  onStart,
  onEdit,
  onToggleFavorite,
  onDuplicate,
  onDelete,
}: TemplateWalletStackProps) {
  const reduced = useReducedMotion();
  const [selectedId, setSelectedId] = useState<string | null>(() => templates[0]?.id ?? null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Derive active pass inline during render so list changes never trigger an effect-driven state cascade.
  const activeId = templates.some((t) => t.id === selectedId)
    ? selectedId
    : (templates[0]?.id ?? null);

  useEffect(() => {
    if (!confirmDeleteId) return;
    const timer = setTimeout(() => setConfirmDeleteId(null), 3000);
    return () => clearTimeout(timer);
  }, [confirmDeleteId]);

  if (templates.length === 0) return null;

  return (
    <section className="tpl-wallet-stack flex flex-col" aria-label="ארנק תבניות אימון">
      {templates.map((template, idx) => {
        const isOpen = template.id === activeId;
        const isEmpty = template.exercises.length === 0;
        const isDeleting = deletingIds.has(template.id);
        const isFavoriting = favoritingIds.has(template.id);
        const confirmDelete = confirmDeleteId === template.id;
        const muscles = summarizeTemplateMuscles(template);

        return (
          <m.article
            key={template.id}
            layout={!reduced}
            transition={reduced ? { duration: 0 } : PASS_SPRING}
            className={cn(
              'glass-surface tpl-wallet-pass relative overflow-hidden',
              isOpen ? 'tpl-wallet-pass--open' : idx % 2 === 1 && 'tpl-wallet-pass--alt'
            )}
            style={{
              marginTop: idx === 0 ? 0 : isOpen ? 10 : -14,
              zIndex: isOpen ? templates.length + 2 : idx + 1,
            }}
          >
            {/* Top accent strip — differentiates passes in the wallet */}
            <div
              aria-hidden="true"
              className={cn(
                'tpl-wallet-strip',
                isOpen && 'tpl-wallet-strip--open',
                template.isFavorite
                  ? 'tpl-wallet-strip--fav'
                  : idx % 2 === 0
                    ? 'tpl-wallet-strip--even'
                    : 'tpl-wallet-strip--odd'
              )}
            />

            {/* Always-visible Wallet Pass header strip */}
            <button
              type="button"
              onClick={() => {
                triggerHapticEffect('selection', 'light');
                setSelectedId(template.id);
              }}
              aria-expanded={isOpen}
              className={cn(
                'tpl-wallet-header-btn focus-ring w-full text-start flex items-center justify-between gap-3',
                isOpen && 'tpl-wallet-header-btn--open'
              )}
            >
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <h3
                    className={cn('tpl-wallet-title truncate', isOpen && 'tpl-wallet-title--open')}
                  >
                    <bdi>{template.name}</bdi>
                  </h3>
                  {template.isFavorite && !isOpen && (
                    <Star
                      size={14}
                      fill="var(--fs-accent)"
                      aria-hidden="true"
                      className="tpl-card-star"
                    />
                  )}
                </div>
                <div className="tpl-wallet-meta flex items-center gap-2 mt-1">
                  <span className="inline-flex items-center gap-1">
                    <Dumbbell size={12} aria-hidden="true" />
                    <span dir="ltr" className="kinetic-number">
                      {template.exercises.length}
                    </span>{' '}
                    תרגילים
                  </span>
                  {muscles && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="truncate">{muscles}</span>
                    </>
                  )}
                </div>
              </div>

              <span className={cn('tpl-wallet-date shrink-0', isOpen && 'tpl-wallet-date--open')}>
                {formatLastUsed(template.lastUsed)}
              </span>
            </button>

            {/* Expanded pass body */}
            <AnimatePresence initial={false}>
              {isOpen && (
                <m.div
                  key="pass-body"
                  initial={reduced ? { opacity: 1 } : { opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={reduced ? { opacity: 0 } : { opacity: 0, height: 0 }}
                  transition={
                    reduced ? { duration: 0 } : { duration: 0.24, ease: [0.16, 1, 0.3, 1] }
                  }
                  className="tpl-wallet-body-wrap"
                >
                  <div className="tpl-wallet-body">
                    <div className="tpl-wallet-meta flex items-center gap-2">
                      <Clock size={12} aria-hidden="true" />
                      {template.timesUsed > 0 ? (
                        <span>
                          בוצע{' '}
                          <span dir="ltr" className="kinetic-number">
                            {template.timesUsed}
                          </span>{' '}
                          פעמים
                        </span>
                      ) : (
                        <span>תבנית חדשה</span>
                      )}
                    </div>

                    {template.exercises.length > 0 && (
                      <div className="flex gap-1.5 flex-wrap">
                        {template.exercises.slice(0, 4).map((ex) => (
                          <span key={ex.id} className="chip tpl-card-chip max-w-full truncate">
                            {splitExerciseName(ex.exerciseName).primary}
                          </span>
                        ))}
                        {template.exercises.length > 4 && (
                          <span dir="ltr" className="chip tpl-card-chip-more kinetic-number">
                            +{template.exercises.length - 4}
                          </span>
                        )}
                      </div>
                    )}

                    {/* Primary Start/Fill CTA (>= 48px) + Compact secondary tools */}
                    <div className="flex flex-col gap-2.5">
                      <button
                        type="button"
                        onClick={() => (isEmpty ? onEdit(template) : onStart(template.id))}
                        className="btn-primary tpl-empty-cta focus-ring w-full inline-flex items-center justify-center gap-2 whitespace-nowrap active:scale-[0.98] motion-reduce:active:scale-100"
                      >
                        {isEmpty ? (
                          <>
                            <Plus size={16} aria-hidden="true" />
                            <span>הוספת תרגילים</span>
                          </>
                        ) : (
                          <>
                            <Play size={16} aria-hidden="true" />
                            <span>התחלת אימון</span>
                          </>
                        )}
                      </button>

                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => onEdit(template)}
                            aria-label={`עריכת ${template.name}`}
                            className="liquid-glass-pill tpl-wallet-tool focus-ring inline-flex items-center justify-center rounded-full active:scale-[0.96] motion-reduce:active:scale-100"
                          >
                            <Pencil size={15} aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onToggleFavorite(template)}
                            disabled={isFavoriting}
                            aria-label={
                              template.isFavorite
                                ? `הסרת ${template.name} מהמועדפים`
                                : `הוספת ${template.name} למועדפים`
                            }
                            aria-busy={isFavoriting}
                            className={cn(
                              'liquid-glass-pill tpl-wallet-tool focus-ring inline-flex items-center justify-center rounded-full active:scale-[0.96] motion-reduce:active:scale-100',
                              template.isFavorite && 'tpl-wallet-tool--fav'
                            )}
                          >
                            <Star
                              size={15}
                              fill={template.isFavorite ? 'var(--fs-accent)' : 'none'}
                              aria-hidden="true"
                            />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDuplicate(template)}
                            aria-label={`שכפול ${template.name}`}
                            className="liquid-glass-pill tpl-wallet-tool focus-ring inline-flex items-center justify-center rounded-full active:scale-[0.96] motion-reduce:active:scale-100"
                          >
                            <Copy size={15} aria-hidden="true" />
                          </button>
                        </div>

                        <button
                          type="button"
                          onClick={() => {
                            if (isDeleting) return;
                            if (confirmDelete) {
                              setConfirmDeleteId(null);
                              onDelete(template.id);
                            } else {
                              setConfirmDeleteId(template.id);
                            }
                          }}
                          disabled={isDeleting}
                          aria-label={
                            confirmDelete
                              ? `אישור מחיקת ${template.name}`
                              : `מחיקת ${template.name}`
                          }
                          aria-busy={isDeleting}
                          className={cn(
                            'liquid-glass-pill tpl-wallet-tool tpl-wallet-tool--delete focus-ring inline-flex items-center justify-center gap-1.5 rounded-full active:scale-[0.96] motion-reduce:active:scale-100',
                            confirmDelete && 'tpl-wallet-tool--delete-confirm'
                          )}
                        >
                          <Trash2 size={15} aria-hidden="true" />
                          {confirmDelete && <span>מחיקה?</span>}
                        </button>
                      </div>
                    </div>
                  </div>
                </m.div>
              )}
            </AnimatePresence>
          </m.article>
        );
      })}
    </section>
  );
});

export default TemplateWalletStack;
