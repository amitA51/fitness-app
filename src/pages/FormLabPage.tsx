// ============================================================================
// FormLabPage (/form-lab) — Standalone AI Form Coach Hub ("מעבדת טכניקה")
// ============================================================================
// Practice live camera or gallery-video form checks across all camera-supported
// exercises, study 60 fps kinematic guides, and review device-local form
// accuracy trends & recurring faults. Fresh Steel / Obsidian / HC tokens only.

import { Suspense, lazy, useCallback, useMemo, useReducer, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { FormLabExercisePicker } from '../components/formCheck/formLab/FormLabExercisePicker';
import { FormLabHero } from '../components/formCheck/formLab/FormLabHero';
import { FormLabHistoryView } from '../components/formCheck/formLab/FormLabHistoryView';
import { FormLabPracticeStage } from '../components/formCheck/formLab/FormLabPracticeStage';
import {
  type ExerciseHistoryGroup,
  type FilterCategoryId,
  type LabTab,
  type OverlayTab,
  SUPPORTED_EXERCISES,
  type SupportedExerciseItem,
  buildCoachQuestion,
  computeOverallStats,
  createInitialFormLabState,
  formLabReducer,
  groupFormHistory,
  resolveInitialExercise,
} from '../components/formCheck/formLab/formLabCatalog';
import { useIsRTL } from '../hooks/useIsRTL';
import { useReducedMotion } from '../hooks/useReducedMotion';
import {
  type PersonalCalibration,
  clearPersonalCalibration,
  readAllCalibrations,
} from '../services/formCheck/personalCalibration';
import type { MoveKind } from '../services/formCheck/rules';
import { triggerHapticEffect } from '../utils/haptics';
import '../components/formCheck/formCheck.css';

const LazyFormCheckOverlay = lazy(() => import('../components/formCheck/FormCheckOverlay'));
const noop = () => {};

export function FormLabPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const isRTL = useIsRTL();
  const reducedMotion = useReducedMotion();
  const stageRef = useRef<HTMLElement | null>(null);

  const exerciseParam = searchParams.get('exercise');
  const [state, dispatch] = useReducer(formLabReducer, undefined, createInitialFormLabState);
  const [calibrations, setCalibrations] = useState<Partial<Record<MoveKind, PersonalCalibration>>>(
    () => readAllCalibrations()
  );
  const [calibratedOnly, setCalibratedOnly] = useState(false);

  const calibratedKinds = useMemo<ReadonlySet<MoveKind>>(
    () => new Set(Object.keys(calibrations) as MoveKind[]),
    [calibrations]
  );
  const effectiveCalibratedOnly = calibratedOnly && calibratedKinds.size > 0;

  // Selected exercise derives cleanly from ?exercise= deep link unless the user
  // explicitly picked another exercise for the current query parameter.
  const selectedExercise = useMemo(
    () =>
      state.manualExercise && state.manualExercise.forParam === exerciseParam
        ? state.manualExercise.item
        : resolveInitialExercise(exerciseParam),
    [exerciseParam, state.manualExercise]
  );

  const scrollStageIntoView = useCallback(() => {
    const el = stageRef.current;
    if (el && typeof el.scrollIntoView === 'function') {
      el.scrollIntoView({
        behavior: reducedMotion ? 'auto' : 'smooth',
        block: 'start',
      });
    }
  }, [reducedMotion]);

  const historyGroups = useMemo<readonly ExerciseHistoryGroup[]>(
    () => groupFormHistory(state.history.entries),
    [state.history.entries]
  );

  const latestScoreByCatalogName = useMemo(() => {
    const scores = new Map<string, number>();
    for (const group of historyGroups) {
      if (group.trend.latestScore !== null) {
        scores.set(group.key, group.trend.latestScore);
      }
    }
    return scores;
  }, [historyGroups]);

  const overallStats = useMemo(
    () => computeOverallStats(historyGroups, state.history.entries.length),
    [historyGroups, state.history.entries.length]
  );

  const filteredExercises = useMemo(() => {
    const tokens = state.searchQuery.trim().toLowerCase().split(/\s+/).filter(Boolean);
    return SUPPORTED_EXERCISES.filter((ex) => {
      if (effectiveCalibratedOnly && !calibratedKinds.has(ex.kind)) return false;
      if (state.activeCategory !== 'all' && ex.category !== state.activeCategory) return false;
      if (tokens.length === 0) return true;
      return tokens.every((tok) => ex.searchText.includes(tok));
    });
  }, [calibratedKinds, effectiveCalibratedOnly, state.activeCategory, state.searchQuery]);

  const selectedLatestScore = latestScoreByCatalogName.get(selectedExercise.name) ?? null;

  const handleSelectTab = useCallback(
    (nextTab: LabTab) => {
      if (nextTab === state.activeTab) return;
      triggerHapticEffect('selection', 'light');
      dispatch({ type: 'SELECT_TAB', tab: nextTab });
    },
    [state.activeTab]
  );

  const handleSelectExercise = useCallback(
    (item: SupportedExerciseItem) => {
      triggerHapticEffect('selection', 'light');
      dispatch({ type: 'SELECT_EXERCISE', item, forParam: exerciseParam });
      scrollStageIntoView();
    },
    [exerciseParam, scrollStageIntoView]
  );

  const handleSelectCategory = useCallback(
    (category: FilterCategoryId) => {
      if (category !== state.activeCategory) triggerHapticEffect('selection', 'light');
      dispatch({ type: 'SET_CATEGORY', category });
    },
    [state.activeCategory]
  );

  const handleSearchChange = useCallback(
    (query: string) => dispatch({ type: 'SET_SEARCH', query }),
    []
  );

  const handleResetFilters = useCallback(() => {
    dispatch({ type: 'RESET_FILTERS' });
    setCalibratedOnly(false);
  }, []);

  const handleToggleCalibratedOnly = useCallback(() => {
    triggerHapticEffect('selection', 'light');
    setCalibratedOnly((prev) => !prev);
  }, []);

  const handleResetCalibration = useCallback((kind: MoveKind) => {
    triggerHapticEffect('selection', 'light');
    clearPersonalCalibration(kind);
    const next = readAllCalibrations();
    setCalibrations(next);
    if (Object.keys(next).length === 0) {
      setCalibratedOnly(false);
    }
  }, []);

  const handleOpenOverlay = useCallback((tab: OverlayTab) => {
    triggerHapticEffect('impact', 'medium');
    dispatch({ type: 'OPEN_OVERLAY', tab });
  }, []);

  const handleCloseOverlay = useCallback(() => {
    dispatch({ type: 'CLOSE_OVERLAY' });
    const next = readAllCalibrations();
    setCalibrations(next);
    if (Object.keys(next).length === 0) {
      setCalibratedOnly(false);
    }
  }, []);
  const handleRefreshHistory = useCallback(() => {
    dispatch({ type: 'REFRESH_HISTORY' });
    const next = readAllCalibrations();
    setCalibrations(next);
    if (Object.keys(next).length === 0) {
      setCalibratedOnly(false);
    }
  }, []);

  const handlePracticeAgain = useCallback(
    (group: ExerciseHistoryGroup) => {
      triggerHapticEffect('selection', 'light');
      const target = group.catalogMatch ?? resolveInitialExercise(group.titleHe);
      dispatch({ type: 'PRACTICE_EXERCISE', item: target, forParam: exerciseParam });
      setTimeout(() => scrollStageIntoView(), 0);
    },
    [exerciseParam, scrollStageIntoView]
  );

  const handleAskCoach = useCallback(
    (group: ExerciseHistoryGroup) => {
      triggerHapticEffect('selection', 'light');
      navigate('/ai-coach', { state: { prefill: buildCoachQuestion(group) } });
    },
    [navigate]
  );

  const handleStartFirstCheck = useCallback(() => {
    triggerHapticEffect('selection', 'light');
    dispatch({ type: 'SELECT_TAB', tab: 'practice' });
    setTimeout(() => scrollStageIntoView(), 0);
  }, [scrollStageIntoView]);

  return (
    <div
      dir="rtl"
      className="min-h-screen min-h-[100dvh]"
      style={{ background: 'var(--fs-bg)', color: 'var(--fs-ink)' }}
    >
      <div className="page-shell page-shell--wide pt-3">
        <div className="page-stack" style={{ gap: 14 }}>
          <FormLabHero
            activeTab={state.activeTab}
            averageScore={overallStats.averageScore}
            historyCount={state.history.entries.length}
            isRTL={isRTL}
            onSelectTab={handleSelectTab}
          />

          {state.activeTab === 'practice' && (
            <div
              role="tabpanel"
              id="form-lab-panel-practice"
              aria-labelledby="form-lab-tab-practice"
              className="page-stack"
            >
              <FormLabPracticeStage
                stageRef={stageRef}
                selectedExercise={selectedExercise}
                selectedLatestScore={selectedLatestScore}
                selectedCalibration={calibrations[selectedExercise.kind] ?? null}
                overlayOpen={state.overlayOpen}
                onOpenOverlay={handleOpenOverlay}
                onResetCalibration={handleResetCalibration}
              />

              <FormLabExercisePicker
                selectedExerciseName={selectedExercise.name}
                filteredExercises={filteredExercises}
                latestScoreByCatalogName={latestScoreByCatalogName}
                calibratedKinds={calibratedKinds}
                calibratedOnly={effectiveCalibratedOnly}
                searchQuery={state.searchQuery}
                activeCategory={state.activeCategory}
                onSearchChange={handleSearchChange}
                onSelectCategory={handleSelectCategory}
                onToggleCalibratedOnly={handleToggleCalibratedOnly}
                onSelectExercise={handleSelectExercise}
                onResetFilters={handleResetFilters}
              />
            </div>
          )}

          {state.activeTab === 'history' && (
            <div
              role="tabpanel"
              id="form-lab-panel-history"
              aria-labelledby="form-lab-tab-history"
              className="page-stack"
            >
              <FormLabHistoryView
                hasError={state.history.error}
                historyGroups={historyGroups}
                overallStats={overallStats}
                onRefresh={handleRefreshHistory}
                onStartFirstCheck={handleStartFirstCheck}
                onPracticeAgain={handlePracticeAgain}
                onAskCoach={handleAskCoach}
              />
            </div>
          )}
        </div>
      </div>

      {state.overlayOpen && (
        <Suspense
          fallback={
            <output
              aria-live="polite"
              className="fixed inset-0 z-50 flex items-center justify-center fl-suspense-fallback"
            >
              <span className="text-sm font-semibold">טוען את מאמן הטכניקה...</span>
            </output>
          }
        >
          <LazyFormCheckOverlay
            key={`${selectedExercise.name}-${state.overlayTab}`}
            isOpen={state.overlayOpen}
            initialTab={state.overlayTab}
            exerciseName={selectedExercise.name}
            exerciseId={selectedExercise.name}
            kind={selectedExercise.kind}
            canLog={false}
            onCount={noop}
            onCompleteSet={noop}
            onClose={handleCloseOverlay}
          />
        </Suspense>
      )}
    </div>
  );
}

export default FormLabPage;
