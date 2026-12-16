import { Suspense, lazy, memo, useEffect, useMemo, useState } from 'react';
import type { MuscleGroupLastTrained } from '../../hooks/fitness/insightsAggregator';
import type { RecoveryLog } from '../../services/bodyStatsService';
import type { TrainingLoadResult } from '../../services/trainingLoadService';
import type { PersonalRecord, WorkoutSession, WorkoutTemplate } from '../../types';
import { datedEfforts } from '../../utils/cardio/stats';
import { DashboardBentoPair } from './DashboardBentoPair';
import { FindCoachCard, InsightErrorChip, SectionTitle } from './DashboardCorePrimitives';
import { InsightCard } from './InsightCard';
import { LastWorkoutCard } from './LastWorkoutCard';
import { NextMilestoneCard } from './NextMilestoneCard';
import { ProgramCard } from './ProgramCard';
import { RecentPRsReadinessCard } from './RecentPRsReadinessCard';
import { TemplateStrip } from './TemplateQuickStart';
import { WeekHero } from './WeekHero';
import { WeeklyGrid } from './WeeklyGrid';
import { WorkoutStreak } from './WorkoutStreak';
import type { HomeStats } from './homeStats';
import type { DashboardInsight } from './insightPicker';

const LazyCoachIntentEntry = lazy(() =>
  import('./DashboardCards').then((m) => ({ default: m.CoachIntentEntry }))
);
const LazyRunningNextRow = lazy(() =>
  import('./RunningNextRow').then((m) => ({ default: m.RunningNextRow }))
);

const DAY_MS = 24 * 60 * 60 * 1000;
const RUNNING_GOAL_KEY = 'running_goal_v1';
const RUNNING_GOAL_EVENT = 'running-goal-changed';

function hasStoredRunningGoal(): boolean {
  if (typeof localStorage === 'undefined') return false;
  try {
    const raw = localStorage.getItem(RUNNING_GOAL_KEY);
    return Boolean(raw && raw !== 'null' && raw.trim().startsWith('{'));
  } catch {
    return false;
  }
}

function useHasRunningGoal(): boolean {
  const [hasGoal, setHasGoal] = useState(hasStoredRunningGoal);
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const sync = () => setHasGoal(hasStoredRunningGoal());
    const onStorage = (e: StorageEvent) => {
      if (e.key === null || e.key === RUNNING_GOAL_KEY) sync();
    };
    window.addEventListener(RUNNING_GOAL_EVENT, sync);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(RUNNING_GOAL_EVENT, sync);
      window.removeEventListener('storage', onStorage);
    };
  }, []);
  return hasGoal;
}

const noop = () => {};

interface DashboardContentGridProps {
  insightsError: string | null;
  onRefreshData: () => void;
  homeStats: HomeStats;
  workoutSessions: WorkoutSession[];
  completedSessions: WorkoutSession[];
  allPRs: PersonalRecord[];
  muscleGroups: MuscleGroupLastTrained[];
  trainingLoad: TrainingLoadResult;
  todayRecoveryLog: RecoveryLog | null;
  dashboardInsight: DashboardInsight | null;
  sortedTemplates: WorkoutTemplate[];
  templatesError: boolean;
  cardioFirst: boolean;
  programActive: boolean;
  hasCoachSchedule: boolean;
  hasCoachIntent: boolean;
  coached: boolean;
  onGoToHistory: () => void;
  onGoToStrength: () => void;
  onGoToTemplates: () => void;
  onReloadTemplates: () => void;
  onNavigate: (path: string) => void;
  onOpenStartSheet: () => void;
  onOpenRecoveryModal: () => void;
  onSelectInsight: (insight: DashboardInsight) => void;
}

export const DashboardContentGrid = memo(function DashboardContentGrid({
  insightsError,
  onRefreshData,
  homeStats,
  workoutSessions,
  completedSessions,
  allPRs,
  muscleGroups,
  trainingLoad,
  todayRecoveryLog,
  dashboardInsight,
  sortedTemplates,
  templatesError,
  cardioFirst,
  programActive,
  hasCoachSchedule,
  hasCoachIntent,
  coached,
  onGoToHistory,
  onGoToStrength,
  onGoToTemplates,
  onReloadTemplates,
  onNavigate,
  onOpenStartSheet,
  onOpenRecoveryModal,
  onSelectInsight,
}: DashboardContentGridProps) {
  const hasRunningGoal = useHasRunningGoal();
  const hasRecentRuns = useMemo(() => {
    const now = Date.now();
    let count = 0;
    for (const effort of datedEfforts(completedSessions)) {
      if (effort.discipline === 'running' && effort.at <= now && now - effort.at <= 14 * DAY_MS) {
        count += 1;
        if (count >= 2) return true;
      }
    }
    return false;
  }, [completedSessions]);
  const showRunningRow = hasRunningGoal || hasRecentRuns;

  const runningRowNode = showRunningRow ? (
    <Suspense fallback={null}>
      <LazyRunningNextRow />
    </Suspense>
  ) : null;

  return (
    <div className="flex flex-col gap-5 lg:grid lg:grid-cols-12 lg:gap-6 lg:items-start">
      {insightsError && (
        <div className="lg:col-span-12">
          <InsightErrorChip message={insightsError} onRetry={onRefreshData} />
        </div>
      )}

      {/* Primary desktop column (8/12): Weekly progress, last workout, quick-start templates */}
      <div className="flex flex-col gap-5 lg:col-span-8 min-w-0">
        <WeekHero
          sessions={homeStats.thisWeek}
          target={homeStats.target}
          volumeDeltaPct={homeStats.volumeDeltaPct}
          distanceKm={homeStats.weekDistanceKm}
          historyAction={{ label: 'כל ההיסטוריה', onClick: onGoToHistory }}
        >
          <WeeklyGrid
            compact
            sessions={workoutSessions}
            weekOffset={0}
            onPrevWeek={noop}
            onNextWeek={noop}
          />
        </WeekHero>

        <DashboardBentoPair
          sessions={completedSessions}
          volumeDeltaPct={homeStats.volumeDeltaPct}
          weekDistanceKm={homeStats.weekDistanceKm}
          cardioFirst={cardioFirst}
          onOpenStrength={onGoToStrength}
          onOpenHistory={onGoToHistory}
        />

        <NextMilestoneCard
          completedSessions={completedSessions}
          allPRs={allPRs}
          thisWeekSessions={homeStats.thisWeek}
          weeklyTarget={homeStats.target}
          onStartWorkout={onOpenStartSheet}
          onOpenStrength={onGoToStrength}
          onOpenHistory={onGoToHistory}
        />

        {homeStats.lastWorkout && <LastWorkoutCard recap={homeStats.lastWorkout} />}

        {templatesError ? (
          <section className="section-block">
            <SectionTitle
              text="תבניות"
              action={{ label: 'כל התבניות', onClick: onGoToTemplates }}
            />
            <InsightErrorChip message="לא הצלחנו לטעון את התבניות" onRetry={onReloadTemplates} />
          </section>
        ) : sortedTemplates.length > 0 ? (
          <section className="section-block">
            <SectionTitle
              text="תבניות"
              action={{ label: 'כל התבניות', onClick: onGoToTemplates }}
            />
            <TemplateStrip templates={sortedTemplates} onNavigate={onNavigate} />
          </section>
        ) : null}
      </div>

      {/* Secondary desktop rail (4/12): Plan, Streak, PRs & Readiness, Insight, Coach */}
      <div className="flex flex-col gap-5 lg:col-span-4 min-w-0">
        {cardioFirst && runningRowNode}
        {programActive && !hasCoachSchedule && <ProgramCard />}
        {!cardioFirst && runningRowNode}

        <WorkoutStreak
          sessions={workoutSessions}
          {...(trainingLoad.hasRecoveryData ? { recommendation: trainingLoad.recommendation } : {})}
        />

        <RecentPRsReadinessCard
          allPRs={allPRs}
          muscleGroups={muscleGroups}
          completedSessions={completedSessions}
          onOpenStrength={onGoToStrength}
          trainingLoad={trainingLoad}
          todayRecoveryLog={todayRecoveryLog}
          onLogRecovery={onOpenRecoveryModal}
        />

        <InsightCard insight={dashboardInsight} onSelect={onSelectInsight} />

        {!programActive && !hasCoachSchedule && <ProgramCard />}

        {hasCoachIntent ? (
          <Suspense fallback={null}>
            <LazyCoachIntentEntry />
          </Suspense>
        ) : (
          <FindCoachCard coached={coached} />
        )}
      </div>
    </div>
  );
});
