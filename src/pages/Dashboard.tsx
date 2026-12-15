/**
 * SparkOS Fitness — Dashboard (Fresh Steel)
 * Lean home: entry point + primary CTA + quick actions + glanceable weekly bento.
 * Deep analytics (consistency, muscle distribution, full history) live in Progress.
 */

import { Suspense, lazy, useCallback, useEffect, useMemo, useReducer } from 'react';
import { useNavigate } from 'react-router-dom';
import { COACH_INTENT_KEY } from '../appOnboarding';
import {
  CoachIntentEntry,
  DashboardSkeleton,
  FirstRunHero,
  InsightErrorChip,
  PullToRefreshIndicator,
} from '../components/dashboard/DashboardCards';
import { DashboardContentGrid } from '../components/dashboard/DashboardContentGrid';
import { DashboardHeader } from '../components/dashboard/DashboardHeader';
import { DashboardQuickActions } from '../components/dashboard/DashboardQuickActions';
import { DashboardStartCta } from '../components/dashboard/DashboardStartCta';
import { StartWorkoutSheet } from '../components/dashboard/StartWorkoutSheet';
import { TodaysWorkoutCard } from '../components/dashboard/TodaysWorkoutCard';
import { computeHomeStats, headerSubtitle } from '../components/dashboard/homeStats';
import type { DashboardInsight } from '../components/dashboard/insightPicker';
import { pickDashboardInsight } from '../components/dashboard/insightPicker';
import {
  coachHeaderLine,
  pickCoachFocus,
  useCoachPlan,
} from '../components/dashboard/useCoachPlan';
import { CoachMark } from '../components/guidance/CoachMark';
import { showToast } from '../components/ui/GlobalToast';
import { translateMuscle } from '../constants/muscleNames';
import { useData } from '../contexts/DataContext';
import { useFitnessInsights } from '../hooks/fitness/useFitnessInsights';
import { usePullToRefresh } from '../hooks/usePullToRefresh';
import {
  type RecoveryLog,
  addRecoveryLog,
  getRecoveryLogsByDateRange,
} from '../services/bodyStatsService';
import { onWorkoutSaved } from '../services/dataEvents';
import { TRAINING_DAYS, getProgress } from '../services/programProgressService';
import { getWorkoutTemplates } from '../services/templateDb';
import { calculateTrainingLoad } from '../services/trainingLoadService';
import {
  getDeclaredDaysPerWeek,
  getTrainingInterests,
  leadsWithCardio,
} from '../services/trainingProfile';
import type { WorkoutTemplate } from '../types';
import { toLocalDateStr } from '../utils/dateUtils';
import { logger } from '../utils/logger';

const SmartWorkoutBuilderSheet = lazy(() => import('../components/ai/SmartWorkoutBuilderSheet'));
const AddRecoveryModal = lazy(() => import('./progress/modals/AddRecoveryModal'));

interface DashboardState {
  templates: WorkoutTemplate[];
  templatesError: boolean;
  recoveryLogs: RecoveryLog[];
  isStartSheetOpen: boolean;
  isSmartBuilderOpen: boolean;
  smartBuilderMounted: boolean;
  isRecoveryModalOpen: boolean;
  recoveryModalMounted: boolean;
  reportedHasSchedule: boolean | null;
  coachPlanKey: number;
}

type DashboardAction =
  | { type: 'templates-loaded'; templates: WorkoutTemplate[] }
  | { type: 'templates-error' }
  | { type: 'recovery-loaded'; logs: RecoveryLog[] }
  | { type: 'recovery-saved'; log: RecoveryLog }
  | { type: 'set-start-sheet'; open: boolean }
  | { type: 'open-smart-builder' }
  | { type: 'close-smart-builder' }
  | { type: 'open-recovery-modal' }
  | { type: 'close-recovery-modal' }
  | { type: 'set-schedule-reported'; hasSchedule: boolean }
  | { type: 'bump-coach-plan' };

const INITIAL_DASHBOARD_STATE: DashboardState = {
  templates: [],
  templatesError: false,
  recoveryLogs: [],
  isStartSheetOpen: false,
  isSmartBuilderOpen: false,
  smartBuilderMounted: false,
  isRecoveryModalOpen: false,
  recoveryModalMounted: false,
  reportedHasSchedule: null,
  coachPlanKey: 0,
};

function dashboardReducer(state: DashboardState, action: DashboardAction): DashboardState {
  switch (action.type) {
    case 'templates-loaded':
      return { ...state, templates: action.templates, templatesError: false };
    case 'templates-error':
      return { ...state, templatesError: true };
    case 'recovery-loaded':
      return { ...state, recoveryLogs: action.logs };
    case 'recovery-saved':
      return {
        ...state,
        recoveryLogs: [...state.recoveryLogs.filter((r) => r.date !== action.log.date), action.log],
        isRecoveryModalOpen: false,
      };
    case 'set-start-sheet':
      return { ...state, isStartSheetOpen: action.open };
    case 'open-smart-builder':
      return {
        ...state,
        isStartSheetOpen: false,
        smartBuilderMounted: true,
        isSmartBuilderOpen: true,
      };
    case 'close-smart-builder':
      return { ...state, isSmartBuilderOpen: false };
    case 'open-recovery-modal':
      return { ...state, recoveryModalMounted: true, isRecoveryModalOpen: true };
    case 'close-recovery-modal':
      return { ...state, isRecoveryModalOpen: false };
    case 'set-schedule-reported':
      return { ...state, reportedHasSchedule: action.hasSchedule };
    case 'bump-coach-plan':
      return { ...state, coachPlanKey: state.coachPlanKey + 1 };
  }
}

export default function Dashboard() {
  const navigate = useNavigate();
  const [state, dispatch] = useReducer(dashboardReducer, INITIAL_DASHBOARD_STATE);

  const { sessions: dataContextSessions, refreshData, isFirstLoad = false } = useData();
  const {
    workoutSessions,
    weekOverWeekDeltas,
    muscleGroups,
    allPRs,
    error: insightsError,
  } = useFitnessInsights(dataContextSessions);

  const dashboardInsight = useMemo(
    () => pickDashboardInsight({ weekOverWeekDeltas, muscleGroups }),
    [weekOverWeekDeltas, muscleGroups]
  );

  const loadTemplates = useCallback(async () => {
    try {
      const next = await getWorkoutTemplates();
      dispatch({ type: 'templates-loaded', templates: next });
    } catch (err) {
      logger.workout.warn('Failed to load templates on dashboard', err);
      dispatch({ type: 'templates-error' });
    }
  }, []);

  const loadRecoveryLogs = useCallback(async () => {
    try {
      const today = new Date();
      const weekAgo = new Date(today);
      weekAgo.setDate(weekAgo.getDate() - 7);
      const logs = await getRecoveryLogsByDateRange(toLocalDateStr(weekAgo), toLocalDateStr(today));
      dispatch({ type: 'recovery-loaded', logs });
    } catch (err) {
      logger.db.warn('Failed to load local recovery logs on dashboard', err);
    }
  }, []);

  const { isPulling, isRefreshing, pullDistance, threshold, handlers } = usePullToRefresh({
    onRefresh: async () => {
      await Promise.all([refreshData(), loadTemplates(), loadRecoveryLogs()]);
    },
    threshold: 80,
  });

  useEffect(() => {
    void loadTemplates();
    void loadRecoveryLogs();
    return onWorkoutSaved(() => {
      void loadTemplates();
      void loadRecoveryLogs();
    });
  }, [loadTemplates, loadRecoveryLogs]);

  const completedSessions = useMemo(
    () => workoutSessions.filter((s) => s.status === 'completed'),
    [workoutSessions]
  );

  const hasAnySession = completedSessions.length > 0;
  const showSkeleton = Boolean(isFirstLoad);

  const todayKey = toLocalDateStr(new Date());
  const todayRecoveryLog = useMemo(
    () => state.recoveryLogs.find((r) => r.date === todayKey) ?? null,
    [state.recoveryLogs, todayKey]
  );
  const trainingLoad = useMemo(
    () => calculateTrainingLoad(completedSessions, state.recoveryLogs),
    [completedSessions, state.recoveryLogs]
  );

  const handleScheduleChange = useCallback(
    (hasSchedule: boolean) => dispatch({ type: 'set-schedule-reported', hasSchedule }),
    []
  );
  const handleCoachScheduleChanged = useCallback(() => dispatch({ type: 'bump-coach-plan' }), []);

  const coachPlan = useCoachPlan(state.coachPlanKey);
  const hasCoachSchedule =
    state.reportedHasSchedule !== null
      ? state.reportedHasSchedule
      : coachPlan.coached && coachPlan.rows.some((r) => r.scheduledDate === todayKey);
  const coachFocus = pickCoachFocus(coachPlan, hasCoachSchedule, todayKey);
  const coachLeadsToday = coachFocus.kind === 'today';

  const showFirstRunHero = !showSkeleton && !insightsError && !hasAnySession && !coachLeadsToday;

  const { sortedTemplates, lastUsedTemplate } = useMemo(() => {
    const favorites: WorkoutTemplate[] = [];
    const regular: WorkoutTemplate[] = [];
    let latest: WorkoutTemplate | null = null;
    let latestMs = Number.NEGATIVE_INFINITY;

    for (const t of state.templates) {
      if (t.isFavorite) favorites.push(t);
      else regular.push(t);
      if (t.lastUsed) {
        const ts = new Date(t.lastUsed).getTime();
        if (!Number.isNaN(ts) && ts > latestMs) {
          latestMs = ts;
          latest = t;
        }
      }
    }
    return { sortedTemplates: [...favorites, ...regular], lastUsedTemplate: latest };
  }, [state.templates]);

  const openStartSheet = useCallback(() => dispatch({ type: 'set-start-sheet', open: true }), []);
  const closeStartSheet = useCallback(() => dispatch({ type: 'set-start-sheet', open: false }), []);
  const openSmartBuilder = useCallback(() => dispatch({ type: 'open-smart-builder' }), []);
  const closeSmartBuilder = useCallback(() => dispatch({ type: 'close-smart-builder' }), []);
  const openRecoveryModal = useCallback(() => dispatch({ type: 'open-recovery-modal' }), []);
  const closeRecoveryModal = useCallback(() => dispatch({ type: 'close-recovery-modal' }), []);

  const openAiCoach = useCallback(() => {
    dispatch({ type: 'set-start-sheet', open: false });
    navigate('/ai-coach');
  }, [navigate]);

  const openFormLab = useCallback(() => {
    dispatch({ type: 'set-start-sheet', open: false });
    navigate('/form-lab');
  }, [navigate]);

  const openExercises = useCallback(() => {
    dispatch({ type: 'set-start-sheet', open: false });
    navigate('/exercises');
  }, [navigate]);

  const handleSaveRecovery = useCallback(async (entry: Omit<RecoveryLog, 'id' | 'createdAt'>) => {
    try {
      const saved = await addRecoveryLog({
        ...entry,
        date: toLocalDateStr(new Date()),
      });
      dispatch({ type: 'recovery-saved', log: saved });
      showToast('דיווח ההתאוששות נשמר');
    } catch (err) {
      logger.db.warn('Failed to save recovery log from dashboard', err);
      showToast('שמירת דיווח ההתאוששות נכשלה. נסו שוב.', 'error');
    }
  }, []);

  const handleContinueLast = useCallback(() => {
    dispatch({ type: 'set-start-sheet', open: false });
    if (lastUsedTemplate) navigate(`/workout/${lastUsedTemplate.id}`);
  }, [lastUsedTemplate, navigate]);

  const handlePickTemplate = useCallback(() => {
    dispatch({ type: 'set-start-sheet', open: false });
    navigate('/templates');
  }, [navigate]);

  const handleEmptyWorkout = useCallback(() => {
    dispatch({ type: 'set-start-sheet', open: false });
    navigate('/workout', { state: { startEmpty: true } });
  }, [navigate]);

  const handleCardio = useCallback(() => {
    dispatch({ type: 'set-start-sheet', open: false });
    navigate('/cardio');
  }, [navigate]);

  const goToHistory = useCallback(
    () => navigate('/progress', { state: { tab: 'workouts', subTab: 'history' } }),
    [navigate]
  );

  const goToStrength = useCallback(
    () => navigate('/progress', { state: { tab: 'workouts', subTab: 'strength' } }),
    [navigate]
  );

  const goToBodyStats = useCallback(
    () => navigate('/progress', { state: { tab: 'body' } }),
    [navigate]
  );

  const goToRecovery = useCallback(
    () => navigate('/progress', { state: { tab: 'recovery' } }),
    [navigate]
  );

  const hasSessionToday = useMemo(() => {
    const now = new Date();
    const y = now.getFullYear();
    const m = now.getMonth();
    const d = now.getDate();
    return completedSessions.some((s) => {
      const sd = new Date(s.startTime);
      return sd.getFullYear() === y && sd.getMonth() === m && sd.getDate() === d;
    });
  }, [completedSessions]);

  const handleNavigate = useCallback((path: string) => navigate(path), [navigate]);
  const goToTemplates = useCallback(() => navigate('/templates'), [navigate]);
  const handleSelectInsight = useCallback(
    (insight: DashboardInsight) => {
      if (insight.kind === 'neglected') {
        navigate(`/templates?muscle=${encodeURIComponent(translateMuscle(insight.muscle))}`);
        return;
      }
      goToStrength();
    },
    [navigate, goToStrength]
  );

  const programSessionsPerWeek = useMemo(() => {
    const progress = getProgress();
    return progress && progress.status !== 'completed' ? TRAINING_DAYS.length : null;
  }, []);
  const programActive = programSessionsPerWeek !== null;
  const declaredSessionsPerWeek = useMemo(
    () => programSessionsPerWeek ?? getDeclaredDaysPerWeek(),
    [programSessionsPerWeek]
  );
  const cardioFirst = useMemo(() => leadsWithCardio(getTrainingInterests()), []);
  const hasCoachIntent = useMemo(() => {
    try {
      return localStorage.getItem(COACH_INTENT_KEY) === 'true';
    } catch {
      return false;
    }
  }, []);

  const homeStats = useMemo(
    () =>
      computeHomeStats({
        sessions: completedSessions,
        templates: state.templates,
        records: allPRs,
        programSessionsPerWeek: declaredSessionsPerWeek,
      }),
    [completedSessions, state.templates, allPRs, declaredSessionsPerWeek]
  );

  const headerLine =
    coachHeaderLine(coachFocus, new Date()) ?? (hasAnySession ? headerSubtitle(homeStats) : null);

  const showNoviceHint = hasAnySession && completedSessions.length < 3 && !coachLeadsToday;
  const handleTemplateSaved = useCallback(() => {
    void loadTemplates();
  }, [loadTemplates]);

  const quickActionsStrip = useMemo(
    () =>
      hasAnySession ? (
        <DashboardQuickActions
          lastUsedTemplate={lastUsedTemplate}
          onContinueLast={handleContinueLast}
          onEmptyWorkout={handleEmptyWorkout}
          onCardio={handleCardio}
          onOpenBodyStats={goToBodyStats}
          onOpenRecovery={goToRecovery}
          onOpenAiCoach={openAiCoach}
          onOpenSmartBuilder={openSmartBuilder}
          onOpenFormLab={openFormLab}
          onOpenExercises={openExercises}
          onQuickLogRecovery={openRecoveryModal}
          hasRecoveryToday={Boolean(todayRecoveryLog)}
        />
      ) : null,
    [
      hasAnySession,
      lastUsedTemplate,
      handleContinueLast,
      handleEmptyWorkout,
      handleCardio,
      goToBodyStats,
      goToRecovery,
      openAiCoach,
      openSmartBuilder,
      openFormLab,
      openExercises,
      openRecoveryModal,
      todayRecoveryLog,
    ]
  );

  return (
    <div
      dir="rtl"
      className="ambient-mesh ambient-mesh-soft db-page-root min-h-screen min-h-[100dvh]"
      {...handlers}
    >
      <PullToRefreshIndicator
        isPulling={isPulling}
        isRefreshing={isRefreshing}
        pullDistance={pullDistance}
        threshold={threshold}
      />

      <DashboardHeader hasSessionToday={hasSessionToday} subtitle={headerLine} />

      <div className="page-shell page-shell--wide db-page-shell-offset">
        <div className="page-stack-loose">
          <TodaysWorkoutCard
            coachPlan={coachPlan}
            onHasScheduleChange={handleScheduleChange}
            onScheduleChanged={handleCoachScheduleChanged}
          />

          {!showFirstRunHero && (
            <DashboardStartCta
              coachLeadsToday={coachLeadsToday}
              isStartSheetOpen={state.isStartSheetOpen}
              hasSessionToday={hasSessionToday}
              todayRecoveryLog={todayRecoveryLog}
              trainingLoad={trainingLoad}
              onOpenStartSheet={openStartSheet}
              quickActions={quickActionsStrip}
            />
          )}

          {showNoviceHint && (
            <CoachMark hintKey="hintDashboard" dismissLabel="הבנתי" dismissAriaLabel="הבנתי, סגירה">
              לחצו על הכפתור למעלה: בחרו תבנית או אימון ריק, והאפליקציה תנחה אתכם בסטים.
            </CoachMark>
          )}

          {showSkeleton ? (
            <DashboardSkeleton
              hasTemplatesSection={state.templatesError || sortedTemplates.length > 0}
            />
          ) : insightsError && !hasAnySession ? (
            <InsightErrorChip message={insightsError} onRetry={refreshData} />
          ) : !hasAnySession ? (
            <>
              {hasCoachIntent && <CoachIntentEntry />}
              {!coachLeadsToday && (
                <div className="lg:max-w-2xl lg:mx-auto w-full">
                  <FirstRunHero
                    onStartTemplate={goToTemplates}
                    onStartEmpty={handleEmptyWorkout}
                    onCardio={handleCardio}
                    hasCoach={coachPlan.coached}
                  />
                </div>
              )}
            </>
          ) : (
            <DashboardContentGrid
              insightsError={insightsError}
              onRefreshData={refreshData}
              homeStats={homeStats}
              workoutSessions={workoutSessions}
              completedSessions={completedSessions}
              allPRs={allPRs}
              muscleGroups={muscleGroups}
              trainingLoad={trainingLoad}
              todayRecoveryLog={todayRecoveryLog}
              dashboardInsight={dashboardInsight}
              sortedTemplates={sortedTemplates}
              templatesError={state.templatesError}
              cardioFirst={cardioFirst}
              programActive={programActive}
              hasCoachSchedule={hasCoachSchedule}
              hasCoachIntent={hasCoachIntent}
              coached={coachPlan.coached}
              onGoToHistory={goToHistory}
              onGoToStrength={goToStrength}
              onGoToTemplates={goToTemplates}
              onReloadTemplates={loadTemplates}
              onNavigate={handleNavigate}
              onOpenRecoveryModal={openRecoveryModal}
              onSelectInsight={handleSelectInsight}
            />
          )}
        </div>

        <StartWorkoutSheet
          isOpen={state.isStartSheetOpen}
          onClose={closeStartSheet}
          lastUsedTemplate={lastUsedTemplate}
          onContinueLast={handleContinueLast}
          onPickTemplate={handlePickTemplate}
          onEmptyWorkout={handleEmptyWorkout}
          onCardio={handleCardio}
          onSmartBuilder={openSmartBuilder}
          onAiCoach={openAiCoach}
        />

        {state.smartBuilderMounted && (
          <Suspense fallback={null}>
            <SmartWorkoutBuilderSheet
              isOpen={state.isSmartBuilderOpen}
              onClose={closeSmartBuilder}
              onTemplateSaved={handleTemplateSaved}
            />
          </Suspense>
        )}

        {state.recoveryModalMounted && (
          <Suspense fallback={null}>
            <AddRecoveryModal
              isOpen={state.isRecoveryModalOpen}
              onSave={handleSaveRecovery}
              onClose={closeRecoveryModal}
            />
          </Suspense>
        )}
      </div>
    </div>
  );
}
