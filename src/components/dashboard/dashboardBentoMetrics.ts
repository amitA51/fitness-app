import type { WorkoutSession } from '../../types';
import { sessionCardioTotals } from '../../utils/cardio/session';
import { weeklyCardio } from '../../utils/cardio/stats';
import { toLocalDateStr } from '../../utils/dateUtils';
import {
  completedOnly,
  sessionVolume,
  sessionsInWeek,
  weekStartAt,
} from '../../utils/trainingWeek';

export function formatCompactVolume(kg: number): string {
  if (kg >= 1000) return `${(kg / 1000).toFixed(1)}k`;
  return String(Math.round(kg));
}

/**
 * Counts completed working strength sets only — excludes warmups, deliberately
 * skipped sets, and cardio exercises (whose single set stores duration/distance).
 */
export function countCompletedWorkingSets(session: WorkoutSession): number {
  let count = 0;
  for (const ex of session.exercises ?? []) {
    if (ex.trackingType === 'cardio') continue;
    for (const set of ex.sets ?? []) {
      if (set.isWarmup || set.skipped) continue;
      if (set.isCompleted || Boolean(set.completedAt)) count++;
    }
  }
  return count;
}

/**
 * Signed % change in cardio distance (this Sunday-based week vs previous week),
 * or `null` when either week has no logged cardio distance.
 */
export function computeCardioDistanceDeltaPct(
  sessions: readonly WorkoutSession[],
  now: Date = new Date()
): number | null {
  const [prevWeek, currWeek] = weeklyCardio(sessions, 2, now);
  const prevKm = prevWeek?.distanceKm ?? 0;
  const currKm = currWeek?.distanceKm ?? 0;
  if (currKm <= 0 || prevKm <= 0) return null;
  return Math.round(((currKm - prevKm) / prevKm) * 100);
}

export interface DashboardBentoMetrics {
  weekVolumeKg: number;
  strengthSparklineValues: number[];
  cardioSparklineValues: number[];
  cardioDistanceDeltaPct: number | null;
  weekSets: number;
  rhythmBars: number[];
  activeDays14: number;
}

function sortSessionsAscending(sessions: readonly WorkoutSession[]): WorkoutSession[] {
  const copy = sessions.slice();
  copy.sort((a, b) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime());
  return copy;
}

/** Pure derivation of all bento card figures from real local completed sessions. */
export function computeDashboardBentoMetrics(
  sessions: readonly WorkoutSession[],
  now: Date = new Date()
): DashboardBentoMetrics {
  const completed = completedOnly(sessions);
  const thisWeekStart = weekStartAt(now);
  const weekSessions = sessionsInWeek(completed, thisWeekStart);

  let totalWeekVol = 0;
  let totalWeekSets = 0;
  for (const s of weekSessions) {
    totalWeekVol += sessionVolume(s);
    totalWeekSets += countCompletedWorkingSets(s);
  }

  // 14-day daily activity buckets (index 0 = 13 days ago, index 13 = today)
  const dayTotals = new Array<number>(14).fill(0);
  const dayKeys = new Map<string, number>();
  for (let i = 0; i < 14; i++) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (13 - i));
    dayKeys.set(toLocalDateStr(d), i);
  }

  const sortedAsc = sortSessionsAscending(completed);
  const cardioDistances: number[] = [];

  for (const s of sortedAsc) {
    const ts = new Date(s.startTime).getTime();
    if (!Number.isNaN(ts)) {
      const setsCount = countCompletedWorkingSets(s);
      const key = s.date || toLocalDateStr(new Date(ts));
      const idx = dayKeys.get(key);
      if (idx !== undefined) {
        // Weight by working sets or duration so both strength & cardio sessions light up the equalizer
        const intensity =
          setsCount > 0 ? setsCount : Math.max(4, Math.round((s.duration || 1800) / 300));
        dayTotals[idx] = (dayTotals[idx] ?? 0) + intensity;
      }
    }
    const km = sessionCardioTotals(s).distanceKm;
    if (km > 0) cardioDistances.push(km);
  }

  let maxDay = 1;
  let activeCount = 0;
  for (const v of dayTotals) {
    if (v > maxDay) maxDay = v;
    if (v > 0) activeCount++;
  }
  const normalizedBars = dayTotals.map((v) => (v > 0 ? 0.28 + (v / maxDay) * 0.72 : 0.14));

  // Strength sparkline from last 7 sessions using computed working volume (never stale totalVolume)
  const recent = sortedAsc.slice(-7);
  const rawStrengthSpark = recent.map((s) => {
    const vol = sessionVolume(s);
    return vol > 0 ? vol : Math.max(1, Math.round((s.duration || 0) / 60));
  });
  const strengthSpark =
    rawStrengthSpark.length >= 2
      ? rawStrengthSpark
      : [0, ...(rawStrengthSpark.length ? rawStrengthSpark : [0])];

  const recentCardioKm = cardioDistances.slice(-7);
  const cardioSpark =
    recentCardioKm.length >= 2
      ? recentCardioKm
      : weeklyCardio(completed, 6, now).map((w) => w.distanceKm);

  return {
    weekVolumeKg: Math.round(totalWeekVol),
    strengthSparklineValues: strengthSpark,
    cardioSparklineValues: cardioSpark,
    cardioDistanceDeltaPct: computeCardioDistanceDeltaPct(completed, now),
    weekSets: totalWeekSets,
    rhythmBars: normalizedBars,
    activeDays14: activeCount,
  };
}
