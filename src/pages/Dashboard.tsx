/**
 * SparkOS Fitness — Dashboard (Fresh Steel)
 * Lean home: entry point + primary CTA + quick actions + glanceable weekly bento.
 * Deep analytics (consistency, muscle distribution, full history) live in Progress.
 */

import { Activity, ChevronLeft, Play } from 'lucide-react';
import { Suspense, lazy, useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { COACH_INTENT_KEY } from '../appOnboarding';
import { DashboardBentoPair } from '../components/dashboard/DashboardBentoPair';
import {
  CoachIntentEntry,
  DashboardSkeleton,
  FindCoachCard,
  FirstRunHero,
  InsightErrorChip,
  PullToRefreshIndicator,
  SectionTitle,
} from '../components/dashboard/DashboardCards';
import { DashboardHeader } from '../components/dashboard/DashboardHeader';
import { DashboardQuickActions } from '../components/dashboard/DashboardQuickActions';
import { InsightCard } from '../components/dashboard/InsightCard';
import { LastWorkoutCard } from '../components/dashboard/LastWorkoutCard';
import { ProgramCard } from '../components/dashboard/ProgramCard';
import { RecentPRsReadinessCard } from '../components/dashboard/RecentPRsReadinessCard';
import { RunningNextRow } from '../components/dashboard/RunningNextRow';
import { StartWorkoutSheet } from '../components/dashboard/StartWorkoutSheet';
import { TemplateStrip } from '../components/dashboard/TemplateQuickStart';
import { TodaysWorkoutCard } from '../components/dashboard/TodaysWorkoutCard';
import { WeekHero } from '../components/dashboard/WeekHero';
import { WeeklyGrid } from '../components/dashboard/WeeklyGrid';
import { WorkoutStreak } from '../components/dashboard/WorkoutStreak';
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
import {
  type TrainingLoadRecommendation,
  calculateTrainingLoad,
} from '../services/trainingLoadService';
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

const noop = () => {};

const CTA_READINESS_LABEL: Record<TrainingLoadRecommendation, string> = {
  push: 'מוכנים להעלות עומס',
  maintain: 'מוכנים לשמור על הקצב',
  deload: 'מומלץ עומס קל יותר',
  rest: 'מומלץ יום מנוחה',
};

export default function Dashboard() {
  const navigate = useNavigate();
  const [templates, setTemplates] = useState<WorkoutTemplate[]>([]);
  const [isStartSheetOpen, setIsStartSheetOpen] = useState(false);
  const [isSmartBuilderOpen, setIsSmartBuilderOpen] = useState(false);
  const [smartBuilderMounted, setSmartBuilderMounted] = useState(false);
  const [isRecoveryModalOpen, setIsRecoveryModalOpen] = useState(false);
  const [recoveryModalMounted, setRecoveryModalMounted] = useState(false);
  const [recoveryLogs, setRecoveryLogs] = useState<RecoveryLog[]>([]);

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

  const [templatesError, setTemplatesError] = useState(false);
  const loadTemplates = useCallback(async () => {
    try {
      setTemplates(await getWorkoutTemplates());
      setTemplatesError(false);
    } catch (err) {
      logger.workout.warn('Failed to load templates on dashboard', err);
      setTemplatesError(true);
    }
  }, []);

  const loadRecoveryLogs = useCallback(async () => {
    try {
      const today = new Date();
      const weekAgo = new Date(today);
      weekAgo.setDate(weekAgo.getDate() - 7);
      const logs = await getRecoveryLogsByDateRange(toLocalDateStr(weekAgo), toLocalDateStr(today));
      setRecoveryLogs(logs);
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
    () => recoveryLogs.find((r) => r.date === todayKey) ?? null,
    [recoveryLogs, todayKey]
  );
  const trainingLoad = useMemo(
    () => calculateTrainingLoad(completedSessions, recoveryLogs),
    [completedSessions, recoveryLogs]
  );

  const [hasCoachSchedule, setHasCoachSchedule] = useState(false);
  const handleScheduleChange = useCallback((has: boolean) => setHasCoachSchedule(has), []);
  const [coachPlanKey, setCoachPlanKey] = useState(0);
  const handleCoachScheduleChanged = useCallback(() => setCoachPlanKey((k) => k + 1), []);

  const coachPlan = useCoachPlan(coachPlanKey);
  const coachFocus = pickCoachFocus(coachPlan, hasCoachSchedule, todayKey);
  const coachLeadsToday = coachFocus.kind === 'today';

  const showFirstRunHero = !showSkeleton && !insightsError && !hasAnySession && !coachLeadsToday;

  const sortedTemplates = useMemo(() => {
    return [...templates.filter((t) => t.isFavorite), ...templates.filter((t) => !t.isFavorite)];
  }, [templates]);

  const lastUsedTemplate = useMemo(() => {
    const completed = [...templates].filter((t) => t.lastUsed);
    if (completed.length === 0) return null;
    completed.sort((a, b) => {
      const ta = a.lastUsed ? new Date(a.lastUsed).getTime() : 0;
      const tb = b.lastUsed ? new Date(b.lastUsed).getTime() : 0;
      return tb - ta;
    });
    return completed[0] ?? null;
  }, [templates]);

  const openStartSheet = useCallback(() => setIsStartSheetOpen(true), []);
  const closeStartSheet = useCallback(() => setIsStartSheetOpen(false), []);

  const openSmartBuilder = useCallback(() => {
    setIsStartSheetOpen(false);
    setSmartBuilderMounted(true);
    setIsSmartBuilderOpen(true);
  }, []);
  const closeSmartBuilder = useCallback(() => setIsSmartBuilderOpen(false), []);

  const openAiCoach = useCallback(() => {
    setIsStartSheetOpen(false);
    navigate('/ai-coach');
  }, [navigate]);

  const openFormLab = useCallback(() => {
    setIsStartSheetOpen(false);
    navigate('/form-lab');
  }, [navigate]);

  const openExercises = useCallback(() => {
    setIsStartSheetOpen(false);
    navigate('/exercises');
  }, [navigate]);

  const openRecoveryModal = useCallback(() => {
    setRecoveryModalMounted(true);
    setIsRecoveryModalOpen(true);
  }, []);
  const closeRecoveryModal = useCallback(() => setIsRecoveryModalOpen(false), []);

  const handleSaveRecovery = useCallback(async (entry: Omit<RecoveryLog, 'id' | 'createdAt'>) => {
    try {
      const saved = await addRecoveryLog({
        ...entry,
        date: toLocalDateStr(new Date()),
      });
      setRecoveryLogs((prev) => [...prev.filter((r) => r.date !== saved.date), saved]);
      setIsRecoveryModalOpen(false);
      showToast('דיווח ההתאוששות נשמר');
    } catch (err) {
      logger.db.warn('Failed to save recovery log from dashboard', err);
      showToast('שמירת דיווח ההתאוששות נכשלה. נסו שוב.', 'error');
    }
  }, []);

  const handleContinueLast = useCallback(() => {
    setIsStartSheetOpen(false);
    if (lastUsedTemplate) navigate(`/workout/${lastUsedTemplate.id}`);
  }, [lastUsedTemplate, navigate]);

  const handlePickTemplate = useCallback(() => {
    setIsStartSheetOpen(false);
    navigate('/templates');
  }, [navigate]);

  const handleEmptyWorkout = useCallback(() => {
    setIsStartSheetOpen(false);
    navigate('/workout', { state: { startEmpty: true } });
  }, [navigate]);

  const handleCardio = useCallback(() => {
    setIsStartSheetOpen(false);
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
        templates,
        records: allPRs,
        programSessionsPerWeek: declaredSessionsPerWeek,
      }),
    [completedSessions, templates, allPRs, declaredSessionsPerWeek]
  );

  const headerLine =
    coachHeaderLine(coachFocus, new Date()) ?? (hasAnySession ? headerSubtitle(homeStats) : null);

  const showNoviceHint = hasAnySession && completedSessions.length < 3 && !coachLeadsToday;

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
      className="ambient-mesh ambient-mesh-soft min-h-screen min-h-[100dvh]"
      style={{
        background: 'var(--fs-bg)',
        touchAction: 'pan-y',
        WebkitOverflowScrolling: 'touch',
      }}
      {...handlers}
    >
      <PullToRefreshIndicator
        isPulling={isPulling}
        isRefreshing={isRefreshing}
        pullDistance={pullDistance}
        threshold={threshold}
      />

      <DashboardHeader hasSessionToday={hasSessionToday} subtitle={headerLine} />

      <div className="page-shell page-shell--wide" style={{ paddingTop: 12 }}>
        <div className="page-stack-loose">
          <TodaysWorkoutCard
            coachPlan={coachPlan}
            onHasScheduleChange={handleScheduleChange}
            onScheduleChanged={handleCoachScheduleChanged}
          />

          {!showFirstRunHero && coachLeadsToday && (
            <div className="space-y-3">
              <button
                type="button"
                onClick={openStartSheet}
                className="cta-ghost transition-ui focus-ring whitespace-nowrap active:scale-[0.98] motion-reduce:active:scale-100"
                aria-haspopup="dialog"
                aria-expanded={isStartSheetOpen}
                style={{ width: '100%', gap: 6 }}
              >
                בחירת אימון אחר
                <ChevronLeft
                  size={14}
                  aria-hidden="true"
                  className="ltr:rotate-180"
                  style={{ flexShrink: 0 }}
                />
              </button>
              {quickActionsStrip}
            </div>
          )}
          {!showFirstRunHero && !coachLeadsToday && (
            <div className="space-y-3">
              <button
                type="button"
                onClick={openStartSheet}
                className="home-start-cta focus-ring active:scale-[0.98] motion-reduce:active:scale-100"
                aria-haspopup="dialog"
                aria-expanded={isStartSheetOpen}
                aria-label={hasSessionToday ? 'אימון נוסף' : 'התחלת אימון'}
              >
                <span style={{ display: 'grid', gap: 4, textAlign: 'start', minWidth: 0 }}>
                  {todayRecoveryLog && trainingLoad.hasRecoveryData && (
                    <span
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 6,
                        alignSelf: 'start',
                        padding: '3px 10px',
                        borderRadius: 9999,
                        background:
                          'color-mix(in srgb, var(--color-ink-on-accent) 12%, transparent)',
                        color: 'var(--color-ink-on-accent)',
                        fontFamily: 'var(--font-body)',
                        fontSize: 11.5,
                        fontWeight: 700,
                        lineHeight: 1.25,
                        maxWidth: '100%',
                      }}
                    >
                      <Activity size={12} aria-hidden="true" style={{ flexShrink: 0 }} />
                      <span className="truncate">
                        מוכנות{' '}
                        <span dir="ltr" className="kinetic-number">
                          {trainingLoad.readinessScore}
                        </span>
                        {' · '}
                        {CTA_READINESS_LABEL[trainingLoad.recommendation]}
                      </span>
                    </span>
                  )}
                  <span
                    style={{
                      fontFamily: 'var(--font-display)',
                      fontWeight: 700,
                      fontSize: 20,
                      letterSpacing: '-0.02em',
                      lineHeight: 1.15,
                    }}
                  >
                    {hasSessionToday ? 'אימון נוסף' : 'התחלת אימון'}
                  </span>
                  <span
                    style={{
                      fontFamily: 'var(--font-body)',
                      fontSize: 13.5,
                      fontWeight: 600,
                      color: 'color-mix(in srgb, var(--color-ink-on-accent) 82%, var(--fs-accent))',
                      lineHeight: 1.35,
                    }}
                  >
                    {hasSessionToday
                      ? 'לחצו לבחירת תבנית או אימון ריק'
                      : 'תבנית מוכנה · בנייה חכמה · או אימון ריק'}
                  </span>
                </span>
                <span
                  aria-hidden="true"
                  className="glow-ring-orb"
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    width: 44,
                    height: 44,
                    borderRadius: 9999,
                    background: 'var(--fs-panel)',
                    color: 'var(--color-ink-on-dark)',
                    flexShrink: 0,
                  }}
                >
                  <Play
                    size={18}
                    fill="currentColor"
                    aria-hidden="true"
                    style={{ transform: 'translateX(1.5px)' }}
                  />
                </span>
              </button>

              {quickActionsStrip}
            </div>
          )}

          {showNoviceHint && (
            <CoachMark hintKey="hintDashboard" dismissLabel="הבנתי" dismissAriaLabel="הבנתי, סגירה">
              לחצו על הכפתור למעלה — בחרו תבנית או אימון ריק, והאפליקציה תנחה אתכם בסטים.
            </CoachMark>
          )}

          {showSkeleton ? (
            <DashboardSkeleton hasTemplatesSection={templatesError || sortedTemplates.length > 0} />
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
            <div className="flex flex-col gap-5 lg:grid lg:grid-cols-12 lg:gap-6 lg:items-start">
              {insightsError && (
                <div className="lg:col-span-12">
                  <InsightErrorChip message={insightsError} onRetry={refreshData} />
                </div>
              )}

              {/* Primary desktop column (8/12): Weekly progress, last workout, quick-start templates */}
              <div className="flex flex-col gap-5 lg:col-span-8 min-w-0">
                <WeekHero
                  sessions={homeStats.thisWeek}
                  target={homeStats.target}
                  volumeDeltaPct={homeStats.volumeDeltaPct}
                  distanceKm={homeStats.weekDistanceKm}
                  strip={
                    <WeeklyGrid
                      compact
                      sessions={workoutSessions}
                      weekOffset={0}
                      onPrevWeek={noop}
                      onNextWeek={noop}
                    />
                  }
                  historyAction={{ label: 'כל ההיסטוריה', onClick: goToHistory }}
                />

                <DashboardBentoPair
                  sessions={completedSessions}
                  volumeDeltaPct={homeStats.volumeDeltaPct}
                  weekDistanceKm={homeStats.weekDistanceKm}
                  cardioFirst={cardioFirst}
                  onOpenStrength={goToStrength}
                  onOpenHistory={goToHistory}
                />

                {homeStats.lastWorkout && <LastWorkoutCard recap={homeStats.lastWorkout} />}

                {templatesError ? (
                  <section className="section-block">
                    <SectionTitle
                      text="תבניות"
                      action={{ label: 'כל התבניות', onClick: goToTemplates }}
                    />
                    <InsightErrorChip
                      message="לא הצלחנו לטעון את התבניות"
                      onRetry={loadTemplates}
                    />
                  </section>
                ) : sortedTemplates.length > 0 ? (
                  <section className="section-block">
                    <SectionTitle
                      text="תבניות"
                      action={{ label: 'כל התבניות', onClick: goToTemplates }}
                    />
                    <TemplateStrip templates={sortedTemplates} onNavigate={handleNavigate} />
                  </section>
                ) : null}
              </div>

              {/* Secondary desktop rail (4/12): Plan, Streak, PRs & Readiness, Insight, Coach */}
              <div className="flex flex-col gap-5 lg:col-span-4 min-w-0">
                {cardioFirst && <RunningNextRow />}
                {programActive && !hasCoachSchedule && <ProgramCard />}
                {!cardioFirst && <RunningNextRow />}

                <WorkoutStreak
                  sessions={workoutSessions}
                  recommendation={
                    trainingLoad.hasRecoveryData ? trainingLoad.recommendation : undefined
                  }
                />

                <RecentPRsReadinessCard
                  allPRs={allPRs}
                  muscleGroups={muscleGroups}
                  completedSessions={completedSessions}
                  onOpenStrength={goToStrength}
                  trainingLoad={trainingLoad}
                  todayRecoveryLog={todayRecoveryLog}
                  onLogRecovery={openRecoveryModal}
                />

                <InsightCard insight={dashboardInsight} onSelect={handleSelectInsight} />

                {!programActive && !hasCoachSchedule && <ProgramCard />}

                {hasCoachIntent ? (
                  <CoachIntentEntry />
                ) : (
                  <FindCoachCard coached={coachPlan.coached} />
                )}
              </div>
            </div>
          )}
        </div>

        <StartWorkoutSheet
          isOpen={isStartSheetOpen}
          onClose={closeStartSheet}
          lastUsedTemplate={lastUsedTemplate}
          onContinueLast={handleContinueLast}
          onPickTemplate={handlePickTemplate}
          onEmptyWorkout={handleEmptyWorkout}
          onCardio={handleCardio}
          onSmartBuilder={openSmartBuilder}
          onAiCoach={openAiCoach}
        />

        {smartBuilderMounted && (
          <Suspense fallback={null}>
            <SmartWorkoutBuilderSheet
              isOpen={isSmartBuilderOpen}
              onClose={closeSmartBuilder}
              onTemplateSaved={() => void loadTemplates()}
            />
          </Suspense>
        )}

        {recoveryModalMounted && (
          <Suspense fallback={null}>
            <AddRecoveryModal
              isOpen={isRecoveryModalOpen}
              onSave={handleSaveRecovery}
              onClose={closeRecoveryModal}
            />
          </Suspense>
        )}
      </div>
    </div>
  );
}
