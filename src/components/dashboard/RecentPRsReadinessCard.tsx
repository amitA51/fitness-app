import { memo, useMemo } from 'react';
import type { MuscleGroupLastTrained } from '../../hooks/fitness/insightsAggregator';
import type { RecoveryLog } from '../../services/bodyStatsService';
import type { TrainingLoadResult } from '../../services/trainingLoadService';
import type { PersonalRecord, WorkoutSession } from '../../types';
import { ReadinessTelemetryBlock } from './ReadinessTelemetryBlock';
import { RecentPRsMusclesBlock } from './RecentPRsMusclesBlock';
import {
  deriveMuscleReadinessLists,
  deriveTopPRs,
  deriveTopReadySummary,
} from './readinessCardData';
import { DASHBOARD_SURFACE_CARD } from './surfaceStyles';

interface RecentPRsReadinessCardProps {
  allPRs: PersonalRecord[];
  muscleGroups: MuscleGroupLastTrained[];
  /** Completed workout sessions used to derive the live per-muscle recovery strip. */
  completedSessions?: WorkoutSession[];
  onOpenStrength: () => void;
  /** Deterministic training-load reading computed from local sessions + recovery logs. */
  trainingLoad?: TrainingLoadResult | null;
  /** Today's recovery log when already recorded. */
  todayRecoveryLog?: RecoveryLog | null;
  /** 1-tap trigger to open the recovery check-in modal directly from Home. */
  onLogRecovery?: () => void;
}

/**
 * Unified Dashboard card for daily readiness, glanceable per-muscle recovery
 * summary (1-tap jump to `/progress?tab=recovery`), genuine PR celebrations
 * (`--fs-signal` lime reserved strictly for real PR badges), and 1-tap muscle
 * template deep links (`/templates?muscle=...`).
 *
 * Container nesting stays <= 2 levels: the card shell itself carries the
 * atmospheric glow when readiness is active, with recessed trays/rows inside.
 */
export const RecentPRsReadinessCard = memo(function RecentPRsReadinessCard({
  allPRs,
  muscleGroups,
  completedSessions,
  onOpenStrength,
  trainingLoad = null,
  todayRecoveryLog = null,
  onLogRecovery,
}: RecentPRsReadinessCardProps) {
  const topReadySummary = useMemo(
    () => deriveTopReadySummary(completedSessions),
    [completedSessions]
  );

  const topPRs = useMemo(() => deriveTopPRs(allPRs), [allPRs]);

  const { readyMuscles, recoveringMuscles } = useMemo(
    () => deriveMuscleReadinessLists(muscleGroups),
    [muscleGroups]
  );

  const showReadinessBadge = Boolean(trainingLoad?.hasRecoveryData);
  const showLogRecoveryPrompt = !todayRecoveryLog && Boolean(onLogRecovery);
  const hasReadinessSection =
    showReadinessBadge || showLogRecoveryPrompt || Boolean(todayRecoveryLog && onLogRecovery);
  const hasMusclesSection = readyMuscles.length > 0 || recoveringMuscles.length > 0;
  const hasTopBlock = hasReadinessSection || Boolean(topReadySummary);

  if (!hasTopBlock && topPRs.length === 0 && !hasMusclesSection) return null;

  const isLowReadiness =
    trainingLoad?.recommendation === 'rest' || trainingLoad?.recommendation === 'deload';

  return (
    <section
      aria-label="מוכנות יומית, שיאים ומוכנות שרירים"
      data-atmo={showReadinessBadge ? (isLowReadiness ? 'strength' : 'readiness') : undefined}
      className={
        showReadinessBadge
          ? 'atmo-hero-card space-y-4'
          : `${DASHBOARD_SURFACE_CARD} db-readiness-card-plain space-y-4`
      }
    >
      {hasTopBlock && (
        <ReadinessTelemetryBlock
          showReadinessBadge={showReadinessBadge}
          trainingLoad={trainingLoad}
          todayRecoveryLog={todayRecoveryLog}
          topReadySummary={topReadySummary}
          showLogRecoveryPrompt={showLogRecoveryPrompt}
          onLogRecovery={onLogRecovery}
        />
      )}

      <RecentPRsMusclesBlock
        topPRs={topPRs}
        readyMuscles={readyMuscles}
        recoveringMuscles={recoveringMuscles}
        hasTopBlock={hasTopBlock}
        onOpenStrength={onOpenStrength}
      />
    </section>
  );
});
