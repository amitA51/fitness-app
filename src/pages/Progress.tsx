import { useCallback, useEffect, useMemo, useReducer } from 'react';
import { useLocation, useSearchParams } from 'react-router-dom';
import { showToast } from '../components/ui/GlobalToast';
import PageHeader from '../components/ui/PageHeader';
import {
  addBodyMeasurement,
  addBodyWeight,
  addRecoveryLog,
  calculateBMI,
  getBMICategory,
  updateBodyWeight,
} from '../services/bodyStatsService';
import type { BodyMeasurement, BodyWeightEntry, RecoveryLog } from '../services/bodyStatsService';
import { detectPlateausAndDeload } from '../services/intelligence/plateauDetector';
import { todayStr } from '../utils/dateUtils';
import { triggerHapticEffect } from '../utils/haptics';
import { ProgressLoadErrorCard } from './progress/components/ProgressLoadErrorCard';
import { ProgressSheetsHost } from './progress/components/ProgressSheetsHost';
import { ProgressSkeleton } from './progress/components/ProgressSkeleton';
import { ProgressTabBar } from './progress/components/ProgressTabBar';
import { ProgressTabPanels } from './progress/components/ProgressTabPanels';
import './progress/progress.css';
import {
  ProgressAnalysisContext,
  type ProgressAnalysisContextValue,
} from './progress/progressAnalysisContext';
import { onlyCompleted } from './progress/progressMetrics';
import {
  createInitialProgressUIState,
  isProgressTab,
  progressPageUIReducer,
  readUserHeightCm,
} from './progress/progressPageState';
import type { ProgressTab, WorkoutsSubTab } from './progress/types';
import { useProgressData } from './progress/useProgressData';

export default function ProgressPage() {
  const { state: routeState } = useLocation();
  const navState = routeState as { tab?: string; subTab?: string; exercise?: string } | null;
  const [searchParams, setSearchParams] = useSearchParams();

  const initialTab: ProgressTab = (() => {
    const requested = navState?.tab ?? searchParams.get('tab');
    return isProgressTab(requested) ? requested : 'overview';
  })();

  const [ui, dispatch] = useReducer(
    progressPageUIReducer,
    initialTab,
    createInitialProgressUIState
  );

  const setActiveTab = useCallback(
    (next: ProgressTab) => {
      dispatch({ type: 'setTab', tab: next });
      setSearchParams(
        (prev) => {
          const updated = new URLSearchParams(prev);
          if (next === 'overview') updated.delete('tab');
          else updated.set('tab', next);
          return updated;
        },
        { replace: true }
      );
    },
    [setSearchParams]
  );

  useEffect(() => {
    const requested = navState?.tab;
    if (isProgressTab(requested)) {
      setActiveTab(requested);
    }
  }, [navState?.tab, setActiveTab]);

  useEffect(() => {
    const syncHeight = () => dispatch({ type: 'setUserHeight', height: readUserHeightCm() });
    const onStorage = (e: StorageEvent) => {
      if (e.key === null || e.key === 'user_profile') syncHeight();
    };
    window.addEventListener('settings-updated', syncHeight);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener('settings-updated', syncHeight);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  const initialWorkoutsSub = useMemo<WorkoutsSubTab | undefined>(
    () =>
      (navState?.subTab as WorkoutsSubTab | undefined) ??
      (navState?.subTab === 'history' ? 'history' : undefined),
    [navState?.subTab]
  );

  const {
    sessions,
    prs,
    weightEntries,
    latestWeight,
    weightTrend,
    measurements,
    latestMeasurement,
    todayRecovery,
    recoveryScore,
    recoveryHistory,
    weeklyRecovery,
    trainingLoad,
    isLoading,
    loadError,
    reload,
  } = useProgressData();

  const handleRetry = useCallback(async () => {
    dispatch({ type: 'setRetrying', value: true });
    try {
      await reload();
    } finally {
      dispatch({ type: 'setRetrying', value: false });
    }
  }, [reload]);

  const completedSessions = useMemo(() => onlyCompleted(sessions), [sessions]);

  const plateauReport = useMemo(
    () => detectPlateausAndDeload(completedSessions, trainingLoad),
    [completedSessions, trainingLoad]
  );

  const progressAnalysis = useMemo<ProgressAnalysisContextValue>(
    () => ({ sessions: completedSessions, trainingLoad, plateauReport }),
    [completedSessions, trainingLoad, plateauReport]
  );

  const bmi = useMemo(
    () => (latestWeight && ui.userHeight ? calculateBMI(latestWeight.weight, ui.userHeight) : null),
    [latestWeight, ui.userHeight]
  );
  const bmiCategory = useMemo(() => (bmi ? getBMICategory(bmi) : null), [bmi]);

  const handleShowAddWeight = useCallback(() => {
    dispatch({ type: 'openAddWeight', entry: null });
  }, []);
  const handleEditWeight = useCallback((entry: BodyWeightEntry) => {
    dispatch({ type: 'openAddWeight', entry });
  }, []);
  const handleShowAddMeasurement = useCallback(() => {
    dispatch({ type: 'openAddMeasurement' });
  }, []);
  const handleShowAddRecovery = useCallback(() => {
    dispatch({ type: 'openAddRecovery' });
  }, []);
  const handleCloseAddWeight = useCallback(() => {
    dispatch({ type: 'closeAddWeight' });
  }, []);
  const handleCloseAddMeasurement = useCallback(() => {
    dispatch({ type: 'closeAddMeasurement' });
  }, []);
  const handleCloseAddRecovery = useCallback(() => {
    dispatch({ type: 'closeAddRecovery' });
  }, []);

  const handleSaveWeight = useCallback(
    async (weight: number, notes: string, date?: string) => {
      const targetDate = date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : todayStr();
      if (ui.editingWeight) {
        await updateBodyWeight({ ...ui.editingWeight, date: targetDate, weight, notes });
      } else {
        await addBodyWeight({ date: targetDate, weight, notes });
      }
      triggerHapticEffect('success');
      dispatch({ type: 'closeAddWeight' });
      void reload();
    },
    [ui.editingWeight, reload]
  );

  const handleSaveMeasurement = useCallback(
    async (measurement: Omit<BodyMeasurement, 'id' | 'createdAt'>) => {
      try {
        await addBodyMeasurement(measurement);
        triggerHapticEffect('success');
        dispatch({ type: 'closeAddMeasurement' });
        void reload();
      } catch {
        showToast('שמירת ההיקפים נכשלה. נסו שוב.', { variant: 'error' });
      }
    },
    [reload]
  );

  const handleSaveRecovery = useCallback(
    async (recovery: Omit<RecoveryLog, 'id' | 'createdAt'>) => {
      try {
        await addRecoveryLog(recovery);
        triggerHapticEffect('success');
        dispatch({ type: 'closeAddRecovery' });
        void reload();
      } catch {
        showToast('שמירת דיווח ההתאוששות נכשלה. נסו שוב.', { variant: 'error' });
      }
    },
    [reload]
  );

  const todayLabel = useMemo(
    () =>
      new Date().toLocaleDateString('he-IL', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
      }),
    []
  );

  const headerEyebrow = useMemo(() => <span dir="rtl">{todayLabel}</span>, [todayLabel]);

  return (
    <div
      className="ambient-mesh ambient-mesh-soft"
      style={{ background: 'var(--fs-bg)' }}
      dir="rtl"
    >
      <PageHeader title="התקדמות" eyebrow={headerEyebrow} size="large" />

      <div className="page-shell page-shell--wide">
        <ProgressTabBar activeTab={ui.activeTab} onSelectTab={setActiveTab} />

        <div>
          {isLoading ? (
            <ProgressSkeleton />
          ) : loadError ? (
            <ProgressLoadErrorCard isRetrying={ui.isRetrying} onRetry={handleRetry} />
          ) : (
            <ProgressAnalysisContext.Provider value={progressAnalysis}>
              <ProgressTabPanels
                activeTab={ui.activeTab}
                completedSessions={completedSessions}
                prs={prs}
                isLoading={isLoading}
                initialWorkoutsSub={initialWorkoutsSub}
                initialStrengthSelection={navState?.exercise}
                latestWeight={latestWeight}
                weightTrend={weightTrend}
                bmi={bmi}
                bmiCategory={bmiCategory}
                weightEntries={weightEntries}
                latestMeasurement={latestMeasurement}
                measurements={measurements}
                todayRecovery={todayRecovery}
                recoveryScore={recoveryScore}
                weeklyRecovery={weeklyRecovery}
                recoveryHistory={recoveryHistory}
                trainingLoad={trainingLoad}
                onAddWeight={handleShowAddWeight}
                onEditWeight={handleEditWeight}
                onWeightChanged={reload}
                onAddMeasurement={handleShowAddMeasurement}
                onAddRecovery={handleShowAddRecovery}
              />
            </ProgressAnalysisContext.Provider>
          )}
        </div>
      </div>

      <ProgressSheetsHost
        showAddWeight={ui.showAddWeight}
        editingWeight={ui.editingWeight}
        suggestedWeight={latestWeight?.weight ?? null}
        onSaveWeight={handleSaveWeight}
        onCloseAddWeight={handleCloseAddWeight}
        showAddMeasurement={ui.showAddMeasurement}
        latestMeasurement={latestMeasurement}
        onSaveMeasurement={handleSaveMeasurement}
        onCloseAddMeasurement={handleCloseAddMeasurement}
        showAddRecovery={ui.showAddRecovery}
        onSaveRecovery={handleSaveRecovery}
        onCloseAddRecovery={handleCloseAddRecovery}
      />
    </div>
  );
}
