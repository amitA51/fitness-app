/**
 * SparkOS Fitness - Templates Page (Fresh Steel / Obsidian Design System)
 * Muscle deep-link filtering (?muscle=...), 1-tap muscle chips, search, view switch & AI builder.
 */

import { AnimatePresence, m } from 'framer-motion';
import React, { useCallback, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import PageHeader from '../components/ui/PageHeader';
import { pickNextRotationTemplateIndex } from '../components/workout/states/preWorkoutHelpers';
import { translateMuscle } from '../constants/muscleNames';
import { useMountWhileOpen } from '../hooks/useMountWhileOpen';
import { useReducedMotion } from '../hooks/useReducedMotion';
import type { WorkoutTemplate } from '../types';
import { TemplateList } from './templates/components/TemplateList';
import { ErrorState, LoadingState } from './templates/components/TemplateStates';
import { TemplateWalletStack } from './templates/components/TemplateWalletStack';
import { TemplatesEmptyFilterState } from './templates/components/TemplatesEmptyFilterState';
import { TemplatesTipBanner } from './templates/components/TemplatesTipBanner';
import { TemplatesToolbar } from './templates/components/TemplatesToolbar';
import {
  QUICK_MUSCLE_KEYS,
  TIP_DISMISSED_KEY,
  VIEW_MODE_KEY,
  containerVariants,
  templateMatchesMuscle,
} from './templates/constants';
import { useTemplates } from './templates/hooks/useTemplates';
import type { TemplateViewMode } from './templates/types';
import './templates/templates.css';

const CreateTemplateModal = React.lazy(() =>
  import('./templates/components/CreateTemplateModal').then((mod) => ({
    default: mod.CreateTemplateModal,
  }))
);
const StarterPacksSheet = React.lazy(() =>
  import('./templates/components/StarterPacksSheet').then((mod) => ({
    default: mod.StarterPacksSheet,
  }))
);
const SmartWorkoutBuilderSheet = React.lazy(() =>
  import('../components/ai/SmartWorkoutBuilderSheet').then((mod) => ({
    default: mod.SmartWorkoutBuilderSheet,
  }))
);

function readInitialViewMode(): TemplateViewMode {
  try {
    return localStorage.getItem(VIEW_MODE_KEY) === 'wallet' ? 'wallet' : 'grid';
  } catch {
    return 'grid';
  }
}

function readInitialTipDismissed(): boolean {
  try {
    return localStorage.getItem(TIP_DISMISSED_KEY) === 'true';
  } catch {
    return false;
  }
}

export default function Templates() {
  const [searchParams, setSearchParams] = useSearchParams();
  const reduced = useReducedMotion() ?? false;
  const [activeSheet, setActiveSheet] = useState<'none' | 'smartBuilder' | 'starterPacks'>('none');
  const showSmartBuilder = activeSheet === 'smartBuilder';
  const showStarterPacks = activeSheet === 'starterPacks';
  const smartBuilderMounted = useMountWhileOpen(showSmartBuilder);
  const starterPacksMounted = useMountWhileOpen(showStarterPacks);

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
  const [viewMode, setViewMode] = useState<TemplateViewMode>(readInitialViewMode);
  const [tipDismissed, setTipDismissed] = useState<boolean>(readInitialTipDismissed);

  const handleViewModeChange = useCallback((next: TemplateViewMode) => {
    setViewMode(next);
    try {
      localStorage.setItem(VIEW_MODE_KEY, next);
    } catch {
      /* ignore storage errors */
    }
  }, []);

  const dismissTip = useCallback(() => {
    setTipDismissed(true);
    try {
      localStorage.setItem(TIP_DISMISSED_KEY, 'true');
    } catch {
      /* ignore storage errors */
    }
  }, []);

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

  const filteredTotal = filteredFavorites.length + filteredRegular.length;
  const hasActiveFilter = Boolean(rawMuscleParam || normalizedQuery);
  const isEmptyFiltered = hasActiveFilter && filteredTotal === 0;

  const headerEyebrow = useMemo(
    () =>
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
      ),
    [hasActiveFilter, filteredTotal, templates.length]
  );

  const walletTemplates = useMemo(
    () => [...filteredFavorites, ...filteredRegular],
    [filteredFavorites, filteredRegular]
  );

  const recommendedTemplateId = useMemo(() => {
    const ordered = [...favorites, ...regular];
    if (ordered.length < 2) return null;
    const nextIdx = pickNextRotationTemplateIndex(ordered);
    const picked = ordered[nextIdx];
    return picked && picked.exercises.length > 0 ? picked.id : null;
  }, [favorites, regular]);

  const openSmartBuilder = useCallback(() => setActiveSheet('smartBuilder'), []);
  const openStarterPacks = useCallback(() => setActiveSheet('starterPacks'), []);
  const closeActiveSheet = useCallback(() => setActiveSheet('none'), []);
  const handleStarterPackTemplatesAdded = useCallback(() => {
    void loadTemplates();
  }, [loadTemplates]);
  const openCreateModal = useCallback(() => setShowCreateModal(true), [setShowCreateModal]);
  const closeTemplateModal = useCallback(() => {
    setShowCreateModal(false);
    setEditingTemplate(null);
  }, [setShowCreateModal, setEditingTemplate]);

  if (isLoading) return <LoadingState />;
  if (error) return <ErrorState onRetry={loadTemplates} />;

  return (
    <>
      <m.div
        className="tpl-page min-h-screen min-h-[100dvh]"
        dir="rtl"
        variants={reduced ? undefined : containerVariants}
        initial={reduced ? false : 'hidden'}
        animate={reduced ? undefined : 'show'}
      >
        <PageHeader title="תבניות" eyebrow={headerEyebrow} />

        <div className="page-shell page-shell--wide page-stack tpl-page-content">
          <TemplatesToolbar
            totalCount={templates.length}
            filteredTotal={filteredTotal}
            query={query}
            viewMode={viewMode}
            rawMuscleParam={rawMuscleParam}
            activeMuscleLabel={activeMuscleLabel}
            quickMuscleChips={quickMuscleChips}
            reduced={reduced}
            onOpenSmartBuilder={openSmartBuilder}
            onOpenStarterPacks={openStarterPacks}
            onOpenCreateModal={openCreateModal}
            onViewModeChange={handleViewModeChange}
            onQueryChange={setQuery}
            onMuscleFilterChange={setMuscleFilter}
          />

          {templates.length > 0 && !tipDismissed && !rawMuscleParam && (
            <TemplatesTipBanner reduced={reduced} onDismiss={dismissTip} />
          )}

          {isEmptyFiltered ? (
            <TemplatesEmptyFilterState
              rawMuscleParam={rawMuscleParam}
              activeMuscleLabel={activeMuscleLabel}
              query={query}
              onClearAllFilters={clearAllFilters}
              onCreateTemplate={openCreateModal}
            />
          ) : viewMode === 'wallet' && filteredTotal > 0 ? (
            <TemplateWalletStack
              templates={walletTemplates}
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
              recommendedTemplateId={recommendedTemplateId}
              deletingIds={deletingIds}
              favoritingIds={favoritingIds}
              onStart={handleStartTemplate}
              onEdit={setEditingTemplate}
              onToggleFavorite={handleToggleFavorite}
              onDuplicate={handleDuplicate}
              onDelete={handleDelete}
              onCreateClick={openCreateModal}
            />
          )}
        </div>
      </m.div>

      <AnimatePresence>
        {(showCreateModal || editingTemplate) && (
          <React.Suspense fallback={null}>
            <CreateTemplateModal
              key={editingTemplate?.id ?? 'new-template'}
              template={editingTemplate ?? undefined}
              onClose={closeTemplateModal}
              onCreate={editingTemplate ? handleUpdate : handleCreate}
            />
          </React.Suspense>
        )}
      </AnimatePresence>

      {starterPacksMounted && (
        <React.Suspense fallback={null}>
          <StarterPacksSheet
            isOpen={showStarterPacks}
            existingTemplates={templates}
            onClose={closeActiveSheet}
            onTemplatesAdded={handleStarterPackTemplatesAdded}
          />
        </React.Suspense>
      )}

      {smartBuilderMounted && (
        <React.Suspense fallback={null}>
          <SmartWorkoutBuilderSheet
            isOpen={showSmartBuilder}
            onClose={closeActiveSheet}
            onTemplateSaved={() => {
              void loadTemplates();
            }}
          />
        </React.Suspense>
      )}
    </>
  );
}
