import { CalendarCheck, ChevronLeft, Flame, Layers, Target, Trophy } from 'lucide-react';
import { type ReactNode, memo, useCallback, useMemo } from 'react';
import { useWorkoutStreak } from '../../hooks/useWorkoutStreak';
import type { PersonalRecord, WorkoutSession } from '../../types';
import {
  type MilestoneAction,
  type MilestoneKind,
  type UpcomingMilestone,
  computeUpcomingMilestones,
} from './milestoneTracker';
import { DASHBOARD_SURFACE_CARD, TACTILE_PRESS } from './surfaceStyles';
import './dashboard.css';

const MILESTONE_ICONS: Record<MilestoneKind, ReactNode> = {
  weekly_goal: <CalendarCheck size={14} strokeWidth={2.2} aria-hidden="true" />,
  lift_milestone: <Trophy size={14} strokeWidth={2.2} aria-hidden="true" />,
  streak: <Flame size={14} strokeWidth={2.2} aria-hidden="true" />,
  monthly_tonnage: <Layers size={14} strokeWidth={2.2} aria-hidden="true" />,
};

export interface NextMilestoneCardProps {
  completedSessions: readonly WorkoutSession[];
  allPRs: readonly PersonalRecord[];
  thisWeekSessions: number;
  weeklyTarget: number | null;
  onStartWorkout: () => void;
  onOpenStrength: () => void;
  onOpenHistory: () => void;
}

interface MilestoneRowProps {
  milestone: UpcomingMilestone;
  onAction: (action: MilestoneAction) => void;
}

const MilestoneRow = memo(function MilestoneRow({ milestone, onAction }: MilestoneRowProps) {
  const fillRatio = Math.max(0.02, Math.min(1, milestone.progress));
  const exerciseIdx = milestone.exerciseName
    ? milestone.title.lastIndexOf(milestone.exerciseName)
    : -1;

  return (
    <div className="db-milestone-row">
      <div className="flex items-center justify-between gap-2">
        <span className="db-milestone-kicker">
          <span className="db-milestone-kicker-icon">{MILESTONE_ICONS[milestone.kind]}</span>
          <span>{milestone.kicker}</span>
        </span>

        <span className="db-milestone-metric">
          <span dir="ltr" className="kinetic-number db-milestone-metric-num">
            {milestone.metricCurrent}/{milestone.metricTarget}
          </span>
          {milestone.metricUnit && (
            <span className="db-milestone-metric-unit">{milestone.metricUnit}</span>
          )}
        </span>
      </div>

      <p className="db-milestone-title">
        {milestone.exerciseName && exerciseIdx >= 0 ? (
          <>
            {milestone.title.slice(0, exerciseIdx)}
            <bdi>{milestone.exerciseName}</bdi>
            {milestone.title.slice(exerciseIdx + milestone.exerciseName.length)}
          </>
        ) : (
          milestone.title
        )}
      </p>

      {/* RTL-native GPU scaleX progress bar paired with semantic <progress>. */}
      <div className="db-milestone-track relative">
        <progress
          value={milestone.percent}
          max={100}
          aria-valuenow={milestone.percent}
          aria-label={`${milestone.kicker}: ${milestone.percent}%`}
          className="sr-only"
        />
        <div
          aria-hidden="true"
          className="db-milestone-fill"
          style={{ transform: `scaleX(${fillRatio})` }}
        />
      </div>

      <div className="flex items-center justify-between gap-2">
        <span className="db-milestone-sub truncate">{milestone.subtitle}</span>
        <button
          type="button"
          onClick={() => onAction(milestone.action)}
          className={`db-milestone-action-btn inline-flex items-center gap-0.5 focus-ring whitespace-nowrap ${TACTILE_PRESS}`}
        >
          <span>{milestone.actionLabel}</span>
          <ChevronLeft size={14} aria-hidden="true" className="ltr:rotate-180 shrink-0" />
        </button>
      </div>
    </div>
  );
});

/**
 * Compact Dashboard card highlighting the top 1–2 closest upcoming milestones
 * (weekly goal, round-number lift PR, streak record, or monthly tonnage).
 * Returns `null` with zero visual clutter when no milestone is genuinely close.
 */
export const NextMilestoneCard = memo(function NextMilestoneCard({
  completedSessions,
  allPRs,
  thisWeekSessions,
  weeklyTarget,
  onStartWorkout,
  onOpenStrength,
  onOpenHistory,
}: NextMilestoneCardProps) {
  const {
    current: currentStreak,
    best: bestStreak,
    activeToday,
  } = useWorkoutStreak(completedSessions);

  const milestones = useMemo(
    () =>
      computeUpcomingMilestones({
        sessions: completedSessions,
        allPRs,
        thisWeekSessions,
        weeklyTarget,
        currentStreak,
        bestStreak,
        activeToday,
      }),
    [
      completedSessions,
      allPRs,
      thisWeekSessions,
      weeklyTarget,
      currentStreak,
      bestStreak,
      activeToday,
    ]
  );

  const handleAction = useCallback(
    (action: MilestoneAction) => {
      if (action === 'start_workout') {
        onStartWorkout();
        return;
      }
      if (action === 'view_strength') {
        onOpenStrength();
        return;
      }
      onOpenHistory();
    },
    [onStartWorkout, onOpenStrength, onOpenHistory]
  );

  if (milestones.length === 0) return null;

  return (
    <section
      aria-label="היעדים הקרובים"
      className={`${DASHBOARD_SURFACE_CARD} db-milestone-card space-y-3`}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span aria-hidden="true" className="db-milestone-header-orb">
            <Target size={16} strokeWidth={2.2} />
          </span>
          <h3 className="db-milestone-heading">
            {milestones.length === 1 ? 'בדרך ליעד הבא' : 'היעדים הקרובים'}
          </h3>
        </div>
        <span dir="ltr" className="kinetic-number db-milestone-pct-badge">
          {milestones[0]?.percent}%
        </span>
      </div>

      <div className="space-y-2.5">
        {milestones.map((milestone) => (
          <MilestoneRow key={milestone.id} milestone={milestone} onAction={handleAction} />
        ))}
      </div>
    </section>
  );
});

export default NextMilestoneCard;
