/**
 * SparkOS Fitness - Templates Page (Fresh Steel / Obsidian Design System)
 * Muscle deep-link filtering (?muscle=...), 1-tap muscle chips, search, view switch & AI builder.
 */

import { AnimatePresence, m } from 'framer-motion';
import { Dumbbell, Plus, Search, SlidersHorizontal, Sparkles, X } from 'lucide-react';
import React, { useCallback, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import PageHeader from '../components/ui/PageHeader';
import {
  MUSCLE_FILTER_KEYS,
  matchesMuscleFilter,
  resolveMuscleKey,
  translateMuscle,
} from '../constants/muscleNames';
import { useMountWhileOpen } from '../hooks/useMountWhileOpen';
import { useReducedMotion } from '../hooks/useReducedMotion';
import type { WorkoutTemplate } from '../types';
import { type SegmentOption, SegmentedControl } from './progress/components/SegmentedControl';
import { CreateTemplateModal } from './templates/components/CreateTemplateModal';
import { TemplateList } from './templates/components/TemplateList';
import { ErrorState, LoadingState } from './templates/components/TemplateStates';
import { TemplateWalletStack } from './templates/components/TemplateWalletStack';
import { containerVariants, itemVariants } from './templates/constants';
import { useTemplates } from './templates/hooks/useTemplates';

const SmartWorkoutBuilderSheet = React.lazy(() =>
  import('../components/ai/SmartWorkoutBuilderSheet').then((mod) => ({
    default: mod.SmartWorkoutBuilderSheet,
  }))
);

const TIP_DISMISSED_KEY = 'sparkos_templates_tip_dismissed';
const VIEW_MODE_KEY = 'sparkos_templates_view';
type TemplateViewMode = 'grid' | 'wallet';

const VIEW_OPTIONS: readonly SegmentOption<TemplateViewMode>[] = [
  { key: 'grid', label: 'כרטיסים' },
  { key: 'wallet', label: 'ארנק' },
];

/** Primary quick-filter muscle groups shown as 1-tap chips. */
const QUICK_MUSCLE_KEYS = ['Chest', 'Back', 'Legs', 'Shoulders', 'Arms', 'Core'] as const;

/** Hebrew arm sub-muscles that belong under the coarse Arms ("ידיים") chip. */
const ARMS_HEBREW_MEMBERS = new Set(['ידיים', 'יד קדמית', 'יד אחורית']);

function resolveCoarseMuscleKey(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const lower = trimmed.toLowerCase();
  const targetHe = translateMuscle(trimmed);
  for (const key of MUSCLE_FILTER_KEYS) {
    if (key.toLowerCase() === lower || translateMuscle(key) === targetHe) {
      return key;
    }
  }
  return null;
}

function entryMatchesMuscle(
  entry: { targetMuscle?: string; muscleGroup?: string },
  rawTarget: string,
  coarseKey: string | null,
  targetHe: string
): boolean {
  const rawKey = resolveMuscleKey(entry);
  if (!rawKey) return false;

  if (coarseKey) {
    if (matchesMuscleFilter(coarseKey, entry)) return true;
    const entryHe = translateMuscle(rawKey);
    if (entryHe === targetHe) return true;
    if (coarseKey === 'Arms' && ARMS_HEBREW_MEMBERS.has(entryHe)) return true;
    return false;
  }

  return rawKey.toLowerCase() === rawTarget.toLowerCase() || translateMuscle(rawKey) === targetHe;
}

/**
 * Matches a workout template against a muscle filter from either a URL query
 * (?muscle=חזה / ?muscle=Chest / ?muscle=יד קדמית) or a quick muscle chip.
 */
export function templateMatchesMuscle(template: WorkoutTemplate, muscleFilter: string): boolean {
  const trimmed = muscleFilter.trim();
  if (!trimmed) return true;

  const coarseKey = resolveCoarseMuscleKey(trimmed);
  const targetHe = translateMuscle(trimmed);

  const exercises = template.exercises ?? [];
  if (exercises.some((ex) => entryMatchesMuscle(ex, trimmed, coarseKey, targetHe))) {
    return true;
  }

  const muscleGroups = template.muscleGroups ?? [];
  if (
    muscleGroups.some((mg) =>
      entryMatchesMuscle({ targetMuscle: mg }, trimmed, coarseKey, targetHe)
    )
  ) {
    return true;
  }

  return false;
}

export default function Templates() {
  const [searchParams, setSearchParams] = useSearchParams();
  const reduced = useReducedMotion() ?? false;
  const [showSmartBuilder, setShowSmartBuilder] = useState(false);
  const smartBuilderMounted = useMountWhileOpen(showSmartBuilder);

  const {
    templates,
    isLoading,
    error,
    showCreateModal,
    setShowCreateModal,
    editingTemplate,
    setEditingTemplate,
    deletingIds,
    favoritingIds,
    favorites,
    regular,
    loadTemplates,
    handleCreate,
    handleUpdate,
    handleToggleFavorite,
    handleDelete,
    handleDuplicate,
    handleStartTemplate,
  } = useTemplates();

  const [query, setQuery] = useState('');
  const [viewMode, setViewMode] = useState<TemplateViewMode>(() => {
    try {
      return localStorage.getItem(VIEW_MODE_KEY) === 'wallet' ? 'wallet' : 'grid';
    } catch {
      return 'grid';
    }
  });
  const handleViewModeChange = (next: TemplateViewMode) => {
    setViewMode(next);
    try {
      localStorage.setItem(VIEW_MODE_KEY, next);
    } catch {
      /* ignore storage errors */
    }
  };
  const [tipDismissed, setTipDismissed] = useState<boolean>(() => {
    try {
      return localStorage.getItem(TIP_DISMISSED_KEY) === 'true';
    } catch {
      return false;
    }
  });

  const dismissTip = () => {
    setTipDismissed(true);
    try {
      localStorage.setItem(TIP_DISMISSED_KEY, 'true');
    } catch {
      /* ignore storage errors */
    }
  };

  // Deep-link & quick-chip muscle filter synced with URL (?muscle=<label>)
  const rawMuscleParam = (searchParams.get('muscle') ?? '').trim();
  const activeMuscleLabel = useMemo(
    () => (rawMuscleParam ? translateMuscle(rawMuscleParam) : ''),
    [rawMuscleParam]
  );

  const setMuscleFilter = useCallback(
    (nextMuscleLabel: string | null) => {
      const next = new URLSearchParams(searchParams);
      const cleaned = nextMuscleLabel?.trim();
      if (cleaned) {
        next.set('muscle', cleaned);
      } else {
        next.delete('muscle');
      }
      setSearchParams(next, { replace: true });
    },
    [searchParams, setSearchParams]
  );

  const clearAllFilters = useCallback(() => {
    setQuery('');
    if (rawMuscleParam) {
      setMuscleFilter(null);
    }
  }, [rawMuscleParam, setMuscleFilter]);

  const quickMuscleChips = useMemo(() => {
    const hasCardioTemplate = templates.some((t) => templateMatchesMuscle(t, 'Cardio'));
    const keys: string[] = [...QUICK_MUSCLE_KEYS];
    if (hasCardioTemplate) keys.push('Cardio');
    return keys.map((key) => ({
      key,
      label: translateMuscle(key),
    }));
  }, [templates]);

  const normalizedQuery = query.trim().toLowerCase();

  const matchesActiveFilters = useCallback(
    (t: WorkoutTemplate) => {
      if (rawMuscleParam && !templateMatchesMuscle(t, rawMuscleParam)) {
        return false;
      }
      if (!normalizedQuery) return true;
      return (
        t.name.toLowerCase().includes(normalizedQuery) ||
        (t.exercises ?? []).some((ex) =>
          (ex.exerciseName || ex.name || '').toLowerCase().includes(normalizedQuery)
        )
      );
    },
    [rawMuscleParam, normalizedQuery]
  );

  const filteredFavorites = useMemo(
    () => favorites.filter(matchesActiveFilters),
    [favorites, matchesActiveFilters]
  );

  const filteredRegular = useMemo(
    () => regular.filter(matchesActiveFilters),
    [regular, matchesActiveFilters]
  );

  if (isLoading) return <LoadingState />;
  if (error) return <ErrorState onRetry={loadTemplates} />;

  const sheetTemplate = editingTemplate ?? undefined;
  const filteredTotal = filteredFavorites.length + filteredRegular.length;
  const hasActiveFilter = Boolean(rawMuscleParam || normalizedQuery);
  const isEmptyFiltered = hasActiveFilter && filteredTotal === 0;

  return (
    <>
      <m.div
        className="min-h-screen min-h-[100dvh]"
        style={{ background: 'var(--fs-bg)' }}
        dir="rtl"
        variants={reduced ? undefined : containerVariants}
        initial={reduced ? false : 'hidden'}
        animate={reduced ? undefined : 'show'}
      >
        <PageHeader
          title="תבניות"
          eyebrow={
            hasActiveFilter ? (
              <>
                <span dir="ltr" className="kinetic-number">
                  {filteredTotal}
                </span>{' '}
                מתוך{' '}
                <span dir="ltr" className="kinetic-number">
                  {templates.length}
                </span>{' '}
                תבניות
              </>
            ) : (
              <>
                <span dir="ltr" className="kinetic-number">
                  {templates.length}
                </span>{' '}
                תבניות אימון
              </>
            )
          }
        />

        <div className="page-shell page-shell--wide page-stack" style={{ paddingTop: 10, gap: 14 }}>
          {/* Action & View Toolbar — compact 2-col button bar on mobile so first template stays high above the fold */}
          <m.div variants={reduced ? undefined : itemVariants} className="flex flex-col gap-2.5">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div
                className={
                  templates.length > 0
                    ? 'grid grid-cols-2 gap-2 sm:flex sm:items-center sm:gap-2.5'
                    : 'flex items-center gap-2.5'
                }
              >
                <m.button
                  type="button"
                  whileTap={reduced ? undefined : { scale: 0.98 }}
                  onClick={() => setShowSmartBuilder(true)}
                  className="btn-primary focus-ring sm:!w-auto px-3.5 sm:px-5 min-w-0 shrink-0 inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
                  style={{ minHeight: 46, fontSize: 14.5 }}
                  aria-label="בנייה חכמה של אימון בעזרת AI"
                >
                  <Sparkles size={16} strokeWidth={2.25} aria-hidden="true" />
                  <span>
                    בנייה חכמה · <bdi dir="ltr">AI</bdi>
                  </span>
                </m.button>

                {templates.length > 0 && (
                  <m.button
                    type="button"
                    whileTap={reduced ? undefined : { scale: 0.98 }}
                    onClick={() => setShowCreateModal(true)}
                    className="cta-secondary focus-ring sm:!w-auto px-3.5 sm:px-5 min-w-0 shrink-0 whitespace-nowrap"
                    style={{ minHeight: 46, fontSize: 14.5 }}
                    aria-label="יצירת תבנית חדשה"
                  >
                    <Plus size={17} strokeWidth={2.25} aria-hidden="true" />
                    <span>תבנית חדשה</span>
                  </m.button>
                )}
              </div>

              {templates.length >= 2 && (
                <div style={{ minWidth: 168 }}>
                  <SegmentedControl
                    options={VIEW_OPTIONS}
                    value={viewMode}
                    onChange={handleViewModeChange}
                    ariaLabel="תצוגת תבניות"
                    idPrefix="templates-view"
                  />
                </div>
              )}
            </div>

            {/* Search Input */}
            {(templates.length >= 4 || query.length > 0) && (
              <div className="relative w-full">
                <Search
                  size={16}
                  aria-hidden="true"
                  style={{
                    position: 'absolute',
                    insetInlineStart: 14,
                    top: '50%',
                    transform: 'translateY(-50%)',
                    color: 'var(--fs-muted)',
                    pointerEvents: 'none',
                  }}
                />
                <input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="חיפוש תבנית או תרגיל..."
                  aria-label="חיפוש תבניות"
                  className="w-full focus-ring"
                  style={{
                    minHeight: 46,
                    paddingInlineStart: 40,
                    paddingInlineEnd: query ? 48 : 14,
                    background: 'var(--fs-surface)',
                    border: '1px solid var(--color-border)',
                    borderRadius: 'var(--radius-lg)',
                    color: 'var(--fs-ink)',
                    fontFamily: 'var(--font-body)',
                    fontSize: 14,
                    boxShadow: 'var(--elevation-1)',
                  }}
                />
                {query && (
                  <button
                    type="button"
                    onClick={() => setQuery('')}
                    aria-label="ניקוי החיפוש"
                    className="focus-ring active:scale-[0.98] motion-reduce:active:scale-100 transition-transform inline-flex items-center justify-center"
                    style={{
                      position: 'absolute',
                      insetInlineEnd: 2,
                      top: '50%',
                      transform: 'translateY(-50%)',
                      width: 44,
                      height: 44,
                      borderRadius: 'var(--radius-md)',
                      background: 'transparent',
                      border: 'none',
                      color: 'var(--fs-muted)',
                      cursor: 'pointer',
                    }}
                  >
                    <X size={16} aria-hidden="true" />
                  </button>
                )}
              </div>
            )}

            {/* Quick 1-Tap Muscle Filter Chips */}
            {templates.length > 0 && (
              <div
                role="group"
                aria-label="סינון תבניות לפי קבוצת שריר"
                className="scroll-fade-end flex items-center gap-2 overflow-x-auto sm:flex-wrap pb-1"
                style={{ scrollbarWidth: 'none' }}
              >
                <button
                  type="button"
                  onClick={() => setMuscleFilter(null)}
                  aria-pressed={!rawMuscleParam}
                  className="focus-ring active:scale-[0.98] motion-reduce:active:scale-100 transition-colors shrink-0 inline-flex items-center justify-center whitespace-nowrap"
                  style={{
                    minHeight: 44,
                    paddingInline: 16,
                    borderRadius: 'var(--radius-full)',
                    fontFamily: 'var(--font-body)',
                    fontSize: 13.5,
                    fontWeight: 600,
                    cursor: 'pointer',
                    background: !rawMuscleParam ? 'var(--btn-primary-bg)' : 'var(--fs-surface)',
                    color: !rawMuscleParam ? 'var(--btn-primary-text)' : 'var(--fs-ink)',
                    border: !rawMuscleParam
                      ? '1px solid transparent'
                      : '1px solid var(--color-border)',
                  }}
                >
                  הכל
                </button>

                {quickMuscleChips.map((chip) => {
                  const isSelected = Boolean(rawMuscleParam && activeMuscleLabel === chip.label);
                  return (
                    <button
                      key={chip.key}
                      type="button"
                      onClick={() => setMuscleFilter(isSelected ? null : chip.label)}
                      aria-pressed={isSelected}
                      className="focus-ring active:scale-[0.98] motion-reduce:active:scale-100 transition-colors shrink-0 inline-flex items-center justify-center whitespace-nowrap"
                      style={{
                        minHeight: 44,
                        paddingInline: 16,
                        borderRadius: 'var(--radius-full)',
                        fontFamily: 'var(--font-body)',
                        fontSize: 13.5,
                        fontWeight: 600,
                        cursor: 'pointer',
                        background: isSelected ? 'var(--btn-primary-bg)' : 'var(--fs-surface)',
                        color: isSelected ? 'var(--btn-primary-text)' : 'var(--fs-ink)',
                        border: isSelected
                          ? '1px solid transparent'
                          : '1px solid var(--color-border)',
                      }}
                    >
                      {chip.label}
                    </button>
                  );
                })}
              </div>
            )}

            {/* Active Muscle Deep-Link / Removable Filter Chip Bar */}
            <AnimatePresence initial={false}>
              {rawMuscleParam && (
                <m.div
                  key={activeMuscleLabel}
                  initial={reduced ? false : { opacity: 0, y: -6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={reduced ? { opacity: 0 } : { opacity: 0, y: -6 }}
                  transition={{ duration: reduced ? 0 : 0.16 }}
                  role="region"
                  aria-label="סינון פעיל לפי שריר"
                  className="flex items-center justify-between gap-3 px-4 py-2"
                  style={{
                    background: 'color-mix(in srgb, var(--fs-accent) 12%, var(--fs-surface))',
                    border: '1px solid color-mix(in srgb, var(--fs-accent) 34%, transparent)',
                    borderRadius: 'var(--radius-xl)',
                  }}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <SlidersHorizontal
                      size={15}
                      strokeWidth={2.2}
                      aria-hidden="true"
                      style={{ color: 'var(--fs-accent-text)', flexShrink: 0 }}
                    />
                    <span
                      className="truncate"
                      style={{
                        fontFamily: 'var(--font-body)',
                        fontSize: 14,
                        fontWeight: 600,
                        color: 'var(--fs-ink)',
                      }}
                    >
                      סינון לפי שריר: {activeMuscleLabel}
                    </span>
                    <span
                      className="shrink-0 px-2 py-0.5 rounded-full text-xs font-bold"
                      style={{
                        background: 'var(--fs-surface)',
                        border: '1px solid var(--color-border)',
                        color: 'var(--fs-muted)',
                        fontFamily: 'var(--font-body)',
                      }}
                    >
                      <span dir="ltr" className="kinetic-number">
                        {filteredTotal}
                      </span>
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() => setMuscleFilter(null)}
                    aria-label="הסרת סינון שריר"
                    className="focus-ring active:scale-[0.98] motion-reduce:active:scale-100 transition-colors inline-flex items-center justify-center gap-1.5 px-3 shrink-0 whitespace-nowrap"
                    style={{
                      minHeight: 44,
                      minWidth: 44,
                      borderRadius: 'var(--radius-full)',
                      background: 'var(--fs-surface)',
                      border: '1px solid var(--color-border)',
                      color: 'var(--fs-ink)',
                      fontFamily: 'var(--font-body)',
                      fontSize: 13,
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    <X size={15} strokeWidth={2.25} aria-hidden="true" />
                    <span>הסרה</span>
                  </button>
                </m.div>
              )}
            </AnimatePresence>
          </m.div>

          {templates.length > 0 && !tipDismissed && !rawMuscleParam && (
            <m.div
              variants={reduced ? undefined : itemVariants}
              className="fs-tip-banner flex items-center justify-between gap-2.5"
              style={{ padding: '10px 14px' }}
            >
              <p
                className="min-w-0 flex-1"
                style={{
                  fontFamily: 'var(--font-body)',
                  fontSize: 13,
                  lineHeight: 1.45,
                  color: 'var(--fs-muted)',
                  margin: 0,
                }}
              >
                <strong style={{ color: 'var(--fs-ink)', fontWeight: 700 }}>טיפ: </strong>
                &quot;התחלת אימון&quot; מפעילה את התבנית מיד, ו&quot;עריכה&quot; מאפשרת לשנות סטים,
                חזרות ומנוחה.
              </p>
              <button
                type="button"
                onClick={dismissTip}
                aria-label="הסתרת ההסבר"
                className="w-11 h-11 rounded-lg flex items-center justify-center shrink-0 hover:bg-[var(--fs-surface-2)] focus-ring"
                style={{
                  background: 'transparent',
                  border: 'none',
                  color: 'var(--fs-muted)',
                  cursor: 'pointer',
                  marginInlineEnd: -6,
                }}
              >
                <X size={16} aria-hidden="true" />
              </button>
            </m.div>
          )}

          {isEmptyFiltered ? (
            <div
              className="fs-surface-card flex flex-col items-center text-center py-10 px-5 gap-4"
              style={{ borderRadius: 'var(--radius-card)' }}
              role="status"
            >
              <div
                className="w-14 h-14 rounded-full flex items-center justify-center"
                style={{
                  background: 'color-mix(in srgb, var(--fs-accent) 14%, var(--fs-surface-2))',
                  color: 'var(--fs-accent-text)',
                }}
              >
                <Dumbbell size={24} strokeWidth={1.85} aria-hidden="true" />
              </div>

              <div className="space-y-1.5 max-w-[34ch]">
                <p
                  style={{
                    fontFamily: 'var(--font-display)',
                    fontSize: 19,
                    fontWeight: 600,
                    color: 'var(--fs-heading)',
                    margin: 0,
                    lineHeight: 1.25,
                  }}
                >
                  {rawMuscleParam && normalizedQuery
                    ? `לא נמצאו תבניות לשריר ${activeMuscleLabel} התואמות ל־"${query.trim()}"`
                    : rawMuscleParam
                      ? `אין עדיין תבניות לשריר ${activeMuscleLabel}`
                      : `לא נמצאו תבניות התואמות ל־"${query.trim()}"`}
                </p>
                <p
                  style={{
                    fontFamily: 'var(--font-body)',
                    fontSize: 14,
                    color: 'var(--fs-muted)',
                    margin: 0,
                    lineHeight: 1.5,
                  }}
                >
                  אפשר להציג את כל התבניות בספרייה או ליצור תבנית חדשה מותאמת.
                </p>
              </div>

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-2.5 w-full sm:w-auto pt-1">
                <button
                  type="button"
                  onClick={clearAllFilters}
                  className="btn-primary focus-ring active:scale-[0.98] motion-reduce:active:scale-100 transition-transform inline-flex items-center justify-center gap-2 px-5 whitespace-nowrap"
                  style={{ minHeight: 48 }}
                >
                  <span>הצגת כל התבניות</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowCreateModal(true)}
                  className="cta-secondary focus-ring active:scale-[0.98] motion-reduce:active:scale-100 transition-transform inline-flex items-center justify-center gap-2 px-5 whitespace-nowrap"
                  style={{ minHeight: 48 }}
                >
                  <Plus size={17} strokeWidth={2.25} aria-hidden="true" />
                  <span>יצירת תבנית חדשה</span>
                </button>
              </div>
            </div>
          ) : viewMode === 'wallet' && filteredTotal > 0 ? (
            <TemplateWalletStack
              templates={[...filteredFavorites, ...filteredRegular]}
              deletingIds={deletingIds}
              favoritingIds={favoritingIds}
              onStart={handleStartTemplate}
              onEdit={setEditingTemplate}
              onToggleFavorite={handleToggleFavorite}
              onDuplicate={handleDuplicate}
              onDelete={handleDelete}
            />
          ) : (
            <TemplateList
              favorites={filteredFavorites}
              regular={filteredRegular}
              deletingIds={deletingIds}
              favoritingIds={favoritingIds}
              onStart={handleStartTemplate}
              onEdit={setEditingTemplate}
              onToggleFavorite={handleToggleFavorite}
              onDuplicate={handleDuplicate}
              onDelete={handleDelete}
              onCreateClick={() => setShowCreateModal(true)}
            />
          )}
        </div>
      </m.div>

      <AnimatePresence>
        {(showCreateModal || editingTemplate) && (
          <CreateTemplateModal
            key={editingTemplate?.id ?? 'new-template'}
            template={sheetTemplate}
            onClose={() => {
              setShowCreateModal(false);
              setEditingTemplate(null);
            }}
            onCreate={editingTemplate ? handleUpdate : handleCreate}
          />
        )}
      </AnimatePresence>

      {smartBuilderMounted && (
        <React.Suspense fallback={null}>
          <SmartWorkoutBuilderSheet
            isOpen={showSmartBuilder}
            onClose={() => setShowSmartBuilder(false)}
            onTemplateSaved={() => {
              void loadTemplates();
            }}
          />
        </React.Suspense>
      )}
    </>
  );
}
