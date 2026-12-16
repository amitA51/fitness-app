/**
 * SparkOS Fitness — Dashboard (Fresh Steel)
 * Lean home: entry point + primary CTA + quick actions + glanceable weekly bento.
 * Deep analytics (consistency, muscle distribution, full history) live in Progress.
 */

import { Suspense, lazy, useCallback, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { COACH_INTENT_KEY } from '../appOnboarding';
import { ActiveWorkoutResumeBanner } from '../components/dashboard/ActiveWorkoutResumeBanner';
import { DashboardAlertStack } from '../components/dashboard/DashboardAlertStack';
import { DashboardContentGrid } from '../components/dashboard/DashboardContentGrid';
import { SectionTitle } from '../components/dashboard/DashboardCorePrimitives';
import { DashboardHeader } from '../components/dashboard/DashboardHeader';
import { DashboardOverlaySheets } from '../components/dashboard/DashboardOverlaySheets';
import { DashboardQuickActions } from '../components/dashboard/DashboardQuickActions';
import { DashboardStartCta } from '../components/dashboard/DashboardStartCta';
import { TemplateStrip } from '../components/dashboard/TemplateQuickStart';
import { TodaysWorkoutCard } from '../components/dashboard/TodaysWorkoutCard';
import { computeHomeStats, headerSubtitle } from '../components/dashboard/homeStats';
import type { DashboardInsight } from '../components/dashboard/insightPicker';
import { pickDashboardInsight } from '../components/dashboard/insightPicker';
import {
  coachHeaderLine,
  pickCoachFocus,
  useCoachPlan,
} from '../components/dashboard/useCoachPlan';
import { useDashboardState } from '../components/dashboard/useDashboardState';
import { translateMuscle } from '../constants/muscleNames';
import { useData } from '../contexts/DataContext';
import { useFitnessInsights } from '../hooks/fitness/useFitnessInsights';
import { usePullToRefresh } from '../hooks/usePullToRefresh';
import { TRAINING_DAYS, getProgress } from '../services/programProgressService';
import {
  getDeclaredDaysPerWeek,
  getTrainingInterests,
  leadsWithCardio,
} from '../services/trainingProfile';
import { toLocalDateStr } from '../utils/dateUtils';

const LazyPullToRefreshIndicator = lazy(() =>
  import('../components/dashboard/DashboardCards').then((m) => ({
    default: m.PullToRefreshIndicator,
  }))
);

export default function Dashboard() {
  const navigate = useNavigate();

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

  const completedSessions = useMemo(
    () => workoutSessions.filter((s) => s.status === 'completed'),
    [workoutSessions]
  );

  const hasAnySession = completedSessions.length > 0;
  const showSkeleton = Boolean(isFirstLoad);
  const todayKey = toLocalDateStr(new Date());

  const {
    state,
    dispatch,
    loadTemplates,
    loadRecoveryLogs,
    todayRecoveryLog,
    trainingLoad,
    sortedTemplates,
    lastUsedTemplate,
    hasSessionToday,
    handleSaveRecovery,
    openStartSheet,
    closeStartSheet,
    openSmartBuilder,
    closeSmartBuilder,
    openRecoveryModal,
    closeRecoveryModal,
    handleScheduleChange,
    handleCoachScheduleChanged,
  } = useDashboardState(completedSessions, todayKey);

  const { isPulling, isRefreshing, pullDistance, threshold, handlers } = usePullToRefresh({
    onRefresh: async () => {
      await Promise.all([refreshData(), loadTemplates(), loadRecoveryLogs()]);
    },
    threshold: 80,
  });

  const coachPlan = useCoachPlan(state.coachPlanKey);
  const hasCoachSchedule =
    state.reportedHasSchedule !== null
      ? state.reportedHasSchedule
      : coachPlan.coached && coachPlan.rows.some((r) => r.scheduledDate === todayKey);
  const coachFocus = pickCoachFocus(coachPlan, hasCoachSchedule, todayKey);
  const coachLeadsToday = coachFocus.kind === 'today';

  const showFirstRunHero = !showSkeleton && !insightsError && !hasAnySession && !coachLeadsToday;

  const closeAndNavigate = useCallback(
    (path: string, navState?: Record<string, unknown>) => {
      dispatch({ type: 'set-start-sheet', open: false });
      navigate(path, navState ? { state: navState } : undefined);
    },
    [dispatch, navigate]
  );

  const openAiCoach = useCallback(() => closeAndNavigate('/ai-coach'), [closeAndNavigate]);
  const openFormLab = useCallback(() => closeAndNavigate('/form-lab'), [closeAndNavigate]);
  const openExercises = useCallback(() => closeAndNavigate('/exercises'), [closeAndNavigate]);
  const handlePickTemplate = useCallback(() => closeAndNavigate('/templates'), [closeAndNavigate]);
  const handleCardio = useCallback(() => closeAndNavigate('/cardio'), [closeAndNavigate]);
  const handleEmptyWorkout = useCallback(
    () => closeAndNavigate('/workout', { startEmpty: true }),
    [closeAndNavigate]
  );
  const handleContinueLast = useCallback(() => {
    dispatch({ type: 'set-start-sheet', open: false });
    if (lastUsedTemplate) navigate(`/workout/${lastUsedTemplate.id}`);
  }, [dispatch, lastUsedTemplate, navigate]);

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

  const quickActionsStrip = hasAnySession ? (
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
  ) : null;

  return (
    <div
      dir="rtl"
      className="ambient-mesh ambient-mesh-soft db-page-root min-h-screen min-h-[100dvh]"
      {...handlers}
    >
      {(isPulling || isRefreshing) && (
        <Suspense fallback={null}>
          <LazyPullToRefreshIndicator
            isPulling={isPulling}
            isRefreshing={isRefreshing}
            pullDistance={pullDistance}
            threshold={threshold}
          />
        </Suspense>
      )}

      <DashboardHeader hasSessionToday={hasSessionToday} subtitle={headerLine} />

      <div className="page-shell page-shell--wide db-page-shell-offset">
        <div className="page-stack-loose">
          <ActiveWorkoutResumeBanner />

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

          {!showSkeleton && !hasAnySession && sortedTemplates.length > 0 && (
            <section className="section-block" aria-label="האימונים שלי">
              <SectionTitle
                text="האימונים שלי"
                action={{ label: 'כל התבניות', onClick: goToTemplates }}
              />
              <TemplateStrip templates={sortedTemplates} onNavigate={handleNavigate} />
            </section>
          )}

          <DashboardAlertStack
            showNoviceHint={showNoviceHint}
            showSkeleton={showSkeleton}
            hasTemplatesSection={state.templatesError || sortedTemplates.length > 0}
            insightsError={insightsError}
            hasAnySession={hasAnySession}
            hasCoachIntent={hasCoachIntent}
            coachLeadsToday={coachLeadsToday}
            coached={coachPlan.coached}
            onRetryInsights={refreshData}
            onStartTemplate={goToTemplates}
            onStartEmpty={handleEmptyWorkout}
            onCardio={handleCardio}
          />

          {!showSkeleton && hasAnySession && (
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
              onGoToHistory={goToHistory}
              onGoToStrength={goToStrength}
              onGoToTemplates={goToTemplates}
              onReloadTemplates={loadTemplates}
              onNavigate={handleNavigate}
              onOpenStartSheet={openStartSheet}
              onOpenRecoveryModal={openRecoveryModal}
              onSelectInsight={handleSelectInsight}
            />
          )}
        </div>

        <DashboardOverlaySheets
          isStartSheetOpen={state.isStartSheetOpen}
          onCloseStartSheet={closeStartSheet}
          lastUsedTemplate={lastUsedTemplate}
          onContinueLast={handleContinueLast}
          onPickTemplate={handlePickTemplate}
          onEmptyWorkout={handleEmptyWorkout}
          onCardio={handleCardio}
          onSmartBuilder={openSmartBuilder}
          onAiCoach={openAiCoach}
          smartBuilderMounted={state.smartBuilderMounted}
          isSmartBuilderOpen={state.isSmartBuilderOpen}
          onCloseSmartBuilder={closeSmartBuilder}
          onTemplateSaved={handleTemplateSaved}
          recoveryModalMounted={state.recoveryModalMounted}
          isRecoveryModalOpen={state.isRecoveryModalOpen}
          recoveryModalOpenKey={state.recoveryModalOpenKey}
          todayRecoveryLog={todayRecoveryLog}
          onSaveRecovery={handleSaveRecovery}
          onCloseRecoveryModal={closeRecoveryModal}
        />
      </div>
    </div>
  );
}
