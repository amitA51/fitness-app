import { useEffect, useState } from 'react';
import { calculateStreak } from '../../../services/achievementService';
import { getAllWorkoutSessions } from '../../../services/dataService';
import { calculatePRsFromHistory, countSessionPRs } from '../../../services/prService';
import type { WorkoutSession } from '../../../types';
import { logger } from '../../../utils/logger';
import { computeSessionStats } from '../../../utils/workoutMath';
import type { ComparisonData } from '../components/StatsGrid';

const STREAK_MILESTONES = [7, 21, 30, 66] as const;

function crossedMilestone(before: number, after: number): number | null {
  if (after <= before) return null;
  for (let i = STREAK_MILESTONES.length - 1; i >= 0; i--) {
    const m = STREAK_MILESTONES[i];
    if (m !== undefined && before < m && after >= m) return m;
  }
  return null;
}

export interface WorkoutSummaryHistoryResult {
  comparison: ComparisonData | null;
  prsCount: number;
  prExercises: Set<string>;
  isFirstSession: boolean;
  streakMilestone: number | null;
}

/**
 * Single consolidated IndexedDB history scan for WorkoutSummary.
 * Replaces three separate history fetches (comparison, PR detection, and
 * first-session / streak milestones) with one cancellation-safe pass.
 */
export function useWorkoutSummaryData(
  isOpen: boolean,
  session: Partial<WorkoutSession>
): WorkoutSummaryHistoryResult {
  const [comparison, setComparison] = useState<ComparisonData | null>(null);
  const [prsCount, setPrsCount] = useState(0);
  const [prExercises, setPrExercises] = useState<Set<string>>(() => new Set());
  const [isFirstSession, setIsFirstSession] = useState(false);
  const [streakMilestone, setStreakMilestone] = useState<number | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;

    const load = async () => {
      try {
        const allSessions = await getAllWorkoutSessions();
        if (cancelled) return;

        const currentStartMs = session.startTime ? new Date(session.startTime).getTime() : null;

        const historyBefore = currentStartMs
          ? allSessions.filter((s) => {
              if (!s.startTime) return true;
              return new Date(s.startTime).getTime() < currentStartMs;
            })
          : allSessions;

        // 1. Comparison against most recent prior session (O(n) single pass)
        let nextComparison: ComparisonData | null = null;
        if (allSessions.length >= 2 && historyBefore.length > 0) {
          let prevSession = historyBefore[0];
          let prevTime = prevSession
            ? new Date(prevSession.startTime || 0).getTime()
            : Number.NEGATIVE_INFINITY;
          for (let i = 1; i < historyBefore.length; i++) {
            const candidate = historyBefore[i];
            if (!candidate) continue;
            const t = new Date(candidate.startTime || 0).getTime();
            if (t > prevTime) {
              prevTime = t;
              prevSession = candidate;
            }
          }
          if (prevSession) {
            const prevStats = computeSessionStats(prevSession, { excludeWarmup: true });
            const prevDuration =
              prevSession.duration && prevSession.duration > 0
                ? Math.round(prevSession.duration / 60)
                : 0;
            const currentStats = computeSessionStats(session, { excludeWarmup: true });
            const currentDuration =
              session.duration && session.duration > 0 ? Math.round(session.duration / 60) : 0;

            nextComparison = {
              prevVolume: prevStats.totalVolume,
              prevDuration,
              prevSets: prevStats.totalSets,
              volumeChange: currentStats.totalVolume - prevStats.totalVolume,
              durationChange: currentDuration - prevDuration,
              setsChange: currentStats.totalSets - prevStats.totalSets,
            };
          }
        }

        // 2. PRs against prior history
        let nextPrCount = 0;
        let nextPrNames = new Set<string>();
        if (session.exercises && session.exercises.length > 0) {
          const basePrMap = calculatePRsFromHistory(historyBefore);
          const res = countSessionPRs(session.exercises, basePrMap);
          nextPrCount = res.count;
          nextPrNames = res.prNames;
        }

        // 3. First-session & streak milestone detection
        const others = allSessions.filter((s) => {
          if (session.id && s.id === session.id) return false;
          if (currentStartMs && s.startTime) {
            return new Date(s.startTime).getTime() !== currentStartMs;
          }
          return true;
        });
        const firstSession = !others.some((s) => s.status === 'completed');
        const withCurrent: WorkoutSession[] = [
          ...others,
          { ...(session as WorkoutSession), status: 'completed' },
        ];
        const beforeStreak = calculateStreak(others).currentStreak;
        const afterStreak = calculateStreak(withCurrent).currentStreak;
        const milestone = crossedMilestone(beforeStreak, afterStreak);

        if (!cancelled) {
          setComparison(nextComparison);
          setPrsCount(nextPrCount);
          setPrExercises(nextPrNames);
          setIsFirstSession(firstSession);
          setStreakMilestone(milestone);
        }
      } catch (err) {
        logger.workout.warn('Failed to load workout summary history insights', err);
        if (!cancelled) {
          setComparison(null);
          setPrsCount(0);
          setPrExercises(new Set());
          setIsFirstSession(false);
          setStreakMilestone(null);
        }
      }
    };

    void load();
    return () => {
      cancelled = true;
    };
  }, [isOpen, session]);

  return { comparison, prsCount, prExercises, isFirstSession, streakMilestone };
}
