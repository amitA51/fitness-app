// ============================================================================
// TemplateWalletStack — Apple Wallet pass stack inspired by Scrolltide's
// Wallet Stack. Shows stacked template headers; tapping any tucked pass rises
// it into an expanded sheet with exercises and Start/Edit/Favorite controls.
// Strictly Fresh Steel / Obsidian tokens, RTL Hebrew, Haptics & reduced motion.
// ============================================================================

import { AnimatePresence, m } from 'framer-motion';
import { Clock, Copy, Dumbbell, Pencil, Play, Plus, Star, Trash2 } from 'lucide-react';
import { memo, useEffect, useState } from 'react';
import { useHighContrast } from '../../../components/charts/useHighContrast';
import { resolveMuscleKey, translateMuscle } from '../../../constants/muscleNames';
import { useReducedMotion } from '../../../hooks/useReducedMotion';
import type { WorkoutTemplate } from '../../../types';
import { triggerHapticEffect } from '../../../utils/haptics';
import { formatLastUsed } from '../constants';

function formatExerciseChip(name: string | undefined): string {
  const raw = (name ?? '').trim();
  if (!raw) return 'תרגיל';
  const pipe = raw.indexOf('|');
  if (pipe === -1) return raw;
  const he = raw.slice(0, pipe).trim();
  return he || raw;
}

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

function summarizeMuscles(template: WorkoutTemplate): string {
  const seen: string[] = [];
  for (const ex of template.exercises) {
    const he = translateMuscle(resolveMuscleKey(ex));
    if (he && !seen.includes(he)) seen.push(he);
    if (seen.length >= 2) break;
  }
  return seen.join(' · ');
}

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
  const highContrast = useHighContrast();
  const [activeId, setActiveId] = useState<string | null>(() => templates[0]?.id ?? null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  useEffect(() => {
    if (!templates.some((t) => t.id === activeId)) {
      setActiveId(templates[0]?.id ?? null);
    }
  }, [templates, activeId]);

  useEffect(() => {
    if (!confirmDeleteId) return;
    const timer = setTimeout(() => setConfirmDeleteId(null), 3000);
    return () => clearTimeout(timer);
  }, [confirmDeleteId]);

  if (templates.length === 0) return null;

  return (
    <div
      className="flex flex-col"
      role="region"
      aria-label="ארנק תבניות אימון"
      style={{ paddingBottom: 12 }}
    >
      {templates.map((template, idx) => {
        const isOpen = template.id === activeId;
        const isEmpty = template.exercises.length === 0;
        const isDeleting = deletingIds.has(template.id);
        const isFavoriting = favoritingIds.has(template.id);
        const confirmDelete = confirmDeleteId === template.id;
        const muscles = summarizeMuscles(template);

        return (
          <m.article
            key={template.id}
            layout={!reduced}
            transition={reduced ? { duration: 0 } : PASS_SPRING}
            className="glass-surface relative overflow-hidden transition-colors [@media(hover:hover)]:hover:border-[var(--color-border-strong)]"
            style={{
              marginTop: idx === 0 ? 0 : isOpen ? 10 : -14,
              zIndex: isOpen ? templates.length + 2 : idx + 1,
              borderRadius: 'var(--radius-2xl)',
              border: highContrast
                ? isOpen
                  ? '2px solid var(--fs-accent)'
                  : '2px solid var(--color-border)'
                : isOpen
                  ? '1.5px solid color-mix(in srgb, var(--fs-accent) 55%, var(--color-border))'
                  : '1px solid var(--color-border)',
              background: isOpen
                ? 'var(--fs-surface)'
                : highContrast
                  ? 'var(--fs-surface)'
                  : idx % 2 === 0
                    ? 'var(--fs-surface)'
                    : 'color-mix(in srgb, var(--fs-surface) 88%, var(--fs-surface-2) 12%)',
              boxShadow: highContrast
                ? 'none'
                : isOpen
                  ? 'inset 0 1px 0 var(--fs-surface-shine-strong), var(--elevation-2)'
                  : 'inset 0 1px 0 var(--fs-surface-shine), 0 -4px 14px rgba(13, 21, 22, 0.08)',
            }}
          >
            {/* Top accent strip — differentiates passes in the wallet */}
            <div
              aria-hidden="true"
              style={{
                height: 3,
                width: '100%',
                background: template.isFavorite
                  ? 'var(--fs-accent)'
                  : idx % 2 === 0
                    ? 'var(--fs-accent-2)'
                    : 'var(--fs-steel)',
                opacity: isOpen ? 1 : 0.65,
              }}
            />

            {/* Always-visible Wallet Pass header strip */}
            <button
              type="button"
              onClick={() => {
                triggerHapticEffect('selection', 'light');
                setActiveId(template.id);
              }}
              aria-expanded={isOpen}
              className="focus-ring w-full text-start flex items-center justify-between gap-3"
              style={{
                padding: isOpen ? '16px 18px 10px' : '15px 18px 22px',
                background: 'transparent',
                border: 'none',
                cursor: 'pointer',
              }}
            >
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <h3
                    className="truncate"
                    style={{
                      margin: 0,
                      fontFamily: 'var(--font-display)',
                      fontWeight: 700,
                      fontSize: isOpen ? 20 : 17,
                      lineHeight: 1.2,
                      letterSpacing: '-0.02em',
                      color: 'var(--fs-ink)',
                    }}
                  >
                    {template.name}
                  </h3>
                  {template.isFavorite && (
                    <Star
                      size={14}
                      fill="var(--fs-accent)"
                      aria-hidden="true"
                      style={{ color: 'var(--fs-accent)', flexShrink: 0 }}
                    />
                  )}
                </div>
                <div
                  className="flex items-center gap-2 mt-1"
                  style={{
                    fontFamily: 'var(--font-body)',
                    fontSize: 12.5,
                    color: 'var(--fs-muted)',
                  }}
                >
                  <span className="inline-flex items-center gap-1">
                    <Dumbbell size={12} aria-hidden="true" />
                    <span dir="ltr" className="kinetic-number">
                      {template.exercises.length}
                    </span>{' '}
                    תרגילים
                  </span>
                  {muscles && (
                    <>
                      <span>·</span>
                      <span className="truncate">{muscles}</span>
                    </>
                  )}
                </div>
              </div>

              <span
                className="shrink-0"
                style={{
                  fontFamily: 'var(--font-body)',
                  fontSize: 11.5,
                  fontWeight: 600,
                  color: isOpen ? 'var(--fs-accent-text)' : 'var(--fs-muted)',
                }}
              >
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
                  style={{ overflow: 'hidden' }}
                >
                  <div style={{ padding: '4px 18px 18px', display: 'grid', gap: 14 }}>
                    <div
                      className="flex items-center gap-2"
                      style={{
                        fontFamily: 'var(--font-body)',
                        fontSize: 12.5,
                        color: 'var(--fs-muted)',
                      }}
                    >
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
                          <span
                            key={ex.id}
                            className="chip max-w-full truncate"
                            style={{ fontSize: 12, border: '1px solid var(--color-border)' }}
                          >
                            {formatExerciseChip(ex.exerciseName)}
                          </span>
                        ))}
                        {template.exercises.length > 4 && (
                          <span
                            dir="ltr"
                            className="chip kinetic-number"
                            style={{
                              fontSize: 12,
                              background: 'var(--fs-surface-2)',
                              border: '1px solid var(--color-border)',
                              fontWeight: 700,
                            }}
                          >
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
                        className="btn-primary focus-ring w-full inline-flex items-center justify-center gap-2 whitespace-nowrap active:scale-[0.98] motion-reduce:active:scale-100"
                        style={{ minHeight: 48 }}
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
                            className="liquid-glass-pill focus-ring inline-flex items-center justify-center rounded-full active:scale-[0.96] motion-reduce:active:scale-100"
                            style={{ width: 44, height: 44, color: 'var(--fs-ink)' }}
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
                            className="liquid-glass-pill focus-ring inline-flex items-center justify-center rounded-full active:scale-[0.96] motion-reduce:active:scale-100"
                            style={{
                              width: 44,
                              height: 44,
                              color: template.isFavorite
                                ? 'var(--fs-accent-text)'
                                : 'var(--fs-ink)',
                            }}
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
                            className="liquid-glass-pill focus-ring inline-flex items-center justify-center rounded-full active:scale-[0.96] motion-reduce:active:scale-100"
                            style={{ width: 44, height: 44, color: 'var(--fs-ink)' }}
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
                          className="liquid-glass-pill focus-ring inline-flex items-center justify-center gap-1.5 rounded-full active:scale-[0.96] motion-reduce:active:scale-100"
                          style={{
                            minWidth: 44,
                            height: 44,
                            paddingInline: confirmDelete ? 12 : 0,
                            color: 'var(--color-error-fg)',
                            fontSize: 12,
                            fontWeight: 700,
                          }}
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
    </div>
  );
});

export default TemplateWalletStack;
