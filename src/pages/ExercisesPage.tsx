// ============================================================================
// ExercisesPage — Standalone Exercise Library & How-To Guide Browser (/exercises)
// ============================================================================
// Fresh Steel (light) / Obsidian (dark) design tokens only.
// Hebrew RTL-first with LTR isolation for English subtitles and numbers.

import { useCallback, useMemo, useReducer } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import type { MuscleRegion } from '../components/fitness/muscleMapData';
import PageHeader from '../components/ui/PageHeader';
import { Sheet } from '../components/ui/Sheet';
import { useData } from '../contexts/DataContext';
import { ExerciseDetailFooter } from './exercises/ExerciseDetailFooter';
import { ExerciseDetailSheetBody } from './exercises/ExerciseDetailSheetBody';
import { ExerciseFilterToolbar } from './exercises/ExerciseFilterToolbar';
import { ExerciseLibraryCard } from './exercises/ExerciseLibraryCard';
import { ExercisesEmptyState } from './exercises/ExercisesEmptyState';
import {
  CATALOG_ITEMS,
  type CatalogItem,
  TOTAL_CAMERA_SUPPORTED,
  buildExerciseHistoryMap,
  filterAndSortCatalog,
} from './exercises/catalogIndex';
import { exercisesReducer, initExercisesState } from './exercises/exercisesState';
import './exercises/exercisesPage.css';

export function ExercisesPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { sessions, error: sessionsError, refreshData } = useData();
  const [state, dispatch] = useReducer(exercisesReducer, searchParams, initExercisesState);

  const historyById = useMemo(() => buildExerciseHistoryMap(sessions), [sessions]);
  const performedCount = historyById.size;
  const performedOnlyActive = state.performedOnly && performedCount > 0;

  const filteredExercises = useMemo(
    () =>
      filterAndSortCatalog(
        state.searchQuery,
        state.selectedMuscle,
        state.selectedEquipment,
        state.cameraOnly,
        performedOnlyActive ? historyById : null
      ),
    [
      state.searchQuery,
      state.selectedMuscle,
      state.selectedEquipment,
      state.cameraOnly,
      performedOnlyActive,
      historyById,
    ]
  );

  const hasActiveFilters =
    Boolean(state.searchQuery.trim()) ||
    state.selectedMuscle !== 'all' ||
    state.selectedEquipment !== 'all' ||
    state.cameraOnly ||
    performedOnlyActive;

  const visibleExercises = useMemo(
    () => filteredExercises.slice(0, state.visibleCount),
    [filteredExercises, state.visibleCount]
  );

  const remainingCount = Math.max(0, filteredExercises.length - visibleExercises.length);

  const handleSearchChange = useCallback((query: string) => {
    dispatch({ type: 'SET_SEARCH', query });
  }, []);

  const handleMuscleChange = useCallback((muscleKey: string) => {
    dispatch({ type: 'SET_MUSCLE', muscleKey });
  }, []);

  const handleSelectBodyRegion = useCallback((region: MuscleRegion) => {
    dispatch({ type: 'SELECT_BODY_REGION', region });
  }, []);

  const handleToggleBodyMap = useCallback(() => {
    dispatch({ type: 'TOGGLE_BODY_MAP' });
  }, []);

  const handleEquipmentChange = useCallback((equipmentKey: string) => {
    dispatch({ type: 'SET_EQUIPMENT', equipmentKey });
  }, []);

  const handleToggleCameraOnly = useCallback(() => {
    dispatch({ type: 'TOGGLE_CAMERA_ONLY' });
  }, []);

  const handleTogglePerformedOnly = useCallback(() => {
    dispatch({ type: 'TOGGLE_PERFORMED_ONLY' });
  }, []);

  const handleResetFilters = useCallback(() => {
    dispatch({ type: 'RESET_FILTERS' });
  }, []);

  const handleSelectExercise = useCallback((item: CatalogItem) => {
    dispatch({ type: 'SELECT_EXERCISE', item });
  }, []);

  const handleCloseSheet = useCallback(() => {
    dispatch({ type: 'CLOSE_SHEET' });
  }, []);

  const handleOpenFormLab = useCallback(
    (item: CatalogItem) => {
      dispatch({ type: 'CLOSE_SHEET' });
      navigate(`/form-lab?exercise=${encodeURIComponent(item.name)}`);
    },
    [navigate]
  );

  const handleStartWorkout = useCallback(
    (item: CatalogItem) => {
      dispatch({ type: 'CLOSE_SHEET' });
      navigate('/workout', { state: { exerciseName: item.name } });
    },
    [navigate]
  );

  const handleBrowseMuscleTemplates = useCallback(
    (item: CatalogItem) => {
      dispatch({ type: 'CLOSE_SHEET' });
      navigate(`/templates?muscle=${encodeURIComponent(item.coarseMuscleLabel)}`);
    },
    [navigate]
  );

  const handleRetrySessions = useCallback(() => {
    void refreshData();
  }, [refreshData]);

  const selectedHistory = state.selectedExercise
    ? historyById.get(state.selectedExercise.id)
    : undefined;

  const headerEyebrow = useMemo(
    () =>
      hasActiveFilters ? (
        <>
          <span dir="ltr" className="kinetic-number">
            {filteredExercises.length}
          </span>{' '}
          מתוך{' '}
          <span dir="ltr" className="kinetic-number">
            {CATALOG_ITEMS.length}
          </span>{' '}
          תרגילים
        </>
      ) : (
        <>
          <span dir="ltr" className="kinetic-number">
            {CATALOG_ITEMS.length}
          </span>{' '}
          תרגילים ·{' '}
          <span dir="ltr" className="kinetic-number">
            {TOTAL_CAMERA_SUPPORTED}
          </span>{' '}
          נתמכים במצלמה
        </>
      ),
    [hasActiveFilters, filteredExercises.length]
  );

  const sheetFooter = useMemo(
    () =>
      state.selectedExercise ? (
        <ExerciseDetailFooter
          item={state.selectedExercise}
          onOpenFormLab={handleOpenFormLab}
          onStartWorkout={handleStartWorkout}
          onBrowseMuscleTemplates={handleBrowseMuscleTemplates}
        />
      ) : undefined,
    [state.selectedExercise, handleOpenFormLab, handleStartWorkout, handleBrowseMuscleTemplates]
  );

  return (
    <div className="ex-page min-h-screen min-h-[100dvh]" dir="rtl">
      <PageHeader title="ספריית תרגילים" eyebrow={headerEyebrow} />

      <div className="page-shell page-shell--wide page-stack ex-page-content">
        <ExerciseFilterToolbar
          searchQuery={state.searchQuery}
          selectedMuscle={state.selectedMuscle}
          selectedBodyRegion={state.selectedBodyRegion}
          bodyMapOpen={state.bodyMapOpen}
          selectedEquipment={state.selectedEquipment}
          cameraOnly={state.cameraOnly}
          performedOnly={performedOnlyActive}
          performedCount={performedCount}
          filteredCount={filteredExercises.length}
          hasActiveFilters={hasActiveFilters}
          onSearchChange={handleSearchChange}
          onMuscleChange={handleMuscleChange}
          onSelectBodyRegion={handleSelectBodyRegion}
          onToggleBodyMap={handleToggleBodyMap}
          onEquipmentChange={handleEquipmentChange}
          onToggleCameraOnly={handleToggleCameraOnly}
          onTogglePerformedOnly={handleTogglePerformedOnly}
          onResetFilters={handleResetFilters}
        />

        {filteredExercises.length === 0 ? (
          <ExercisesEmptyState onResetFilters={handleResetFilters} />
        ) : (
          <div className="flex flex-col gap-4">
            <div
              className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3"
              aria-label="רשימת תרגילים"
            >
              {visibleExercises.map((item) => (
                <ExerciseLibraryCard
                  key={item.id}
                  item={item}
                  history={historyById.get(item.id)}
                  onSelect={handleSelectExercise}
                />
              ))}
            </div>

            {remainingCount > 0 && (
              <div className="flex justify-center pt-1">
                <button
                  type="button"
                  onClick={() => dispatch({ type: 'LOAD_MORE' })}
                  className="cta-secondary ex-load-more-btn sm:!w-auto whitespace-nowrap focus-ring"
                >
                  <span>
                    הצגת עוד (
                    <span dir="ltr" className="kinetic-number">
                      {remainingCount}
                    </span>{' '}
                    נוספים)
                  </span>
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Interactive Exercise Detail Sheet */}
      <Sheet
        isOpen={Boolean(state.selectedExercise)}
        onClose={handleCloseSheet}
        title={state.selectedExercise?.hebrewName ?? ''}
        desktopMode="dialog"
        desktopSize="lg"
        footer={sheetFooter}
      >
        {state.selectedExercise && (
          <ExerciseDetailSheetBody
            key={state.selectedExercise.id}
            item={state.selectedExercise}
            history={selectedHistory}
            sessionsError={sessionsError}
            onRetrySessions={handleRetrySessions}
          />
        )}
      </Sheet>
    </div>
  );
}

export default ExercisesPage;
