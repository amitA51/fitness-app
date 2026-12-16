import { memo } from 'react';
import type { MuscleGroupLastTrained } from '../../hooks/fitness/insightsAggregator';
import type { RecoveryLog } from '../../services/bodyStatsService';
import type { TrainingLoadResult } from '../../services/trainingLoadService';
import type { PersonalRecord, WorkoutSession, WorkoutTemplate } from '../../types';
import { DashboardBentoPair } from './DashboardBentoPair';
import { CoachIntentEntry, FindCoachCard, InsightErrorChip, SectionTitle } from './DashboardCards';
import { InsightCard } from './InsightCard';
import { LastWorkoutCard } from './LastWorkoutCard';
import { NextMilestoneCard } from './NextMilestoneCard';
import { ProgramCard } from './ProgramCard';
import { RecentPRsReadinessCard } from './RecentPRsReadinessCard';
import { RunningNextRow } from './RunningNextRow';
import { TemplateStrip } from './TemplateQuickStart';
import { WeekHero } from './WeekHero';
import { WeeklyGrid } from './WeeklyGrid';
import { WorkoutStreak } from './WorkoutStreak';
import type { HomeStats } from './homeStats';
import type { DashboardInsight } from './insightPicker';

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
        {cardioFirst && <RunningNextRow />}
        {programActive && !hasCoachSchedule && <ProgramCard />}
        {!cardioFirst && <RunningNextRow />}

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

        {hasCoachIntent ? <CoachIntentEntry /> : <FindCoachCard coached={coached} />}
      </div>
    </div>
  );
});
