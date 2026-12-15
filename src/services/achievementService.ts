// ============================================================================
// SPARKOS FITNESS - Streak Calculation
// ============================================================================
// Computes consecutive-day workout counts and week aggregates from sessions.
// Pure utility — no UI, no storage, no badges. Gamification-free.

import type { WorkoutSession } from '../types';

export interface StreakInfo {
  currentStreak: number;
  longestStreak: number;
  lastWorkoutDate: string | null;
  workoutsThisWeek: number;
}

const DAY_MS = 24 * 60 * 60 * 1000;

const parseLocalDayUtcMs = (dateStr: string): number => {
  const [y, m, d] = dateStr.split('-').map(Number);
  if (
    y === undefined ||
    m === undefined ||
    d === undefined ||
    !Number.isFinite(y) ||
    !Number.isFinite(m) ||
    !Number.isFinite(d)
  ) {
    return Number.NaN;
  }
  return Date.UTC(y, m - 1, d);
};

export const calculateStreak = (sessions: WorkoutSession[], now: Date = new Date()): StreakInfo => {
  const datedSessions: { session: WorkoutSession; ms: number }[] = [];
  for (const session of sessions) {
    const ms = new Date(session.startTime).getTime();
    if (Number.isFinite(ms)) {
      datedSessions.push({ session, ms });
    }
  }

  if (datedSessions.length === 0) {
    return {
      currentStreak: 0,
      longestStreak: 0,
      lastWorkoutDate: null,
      workoutsThisWeek: 0,
    };
  }

  datedSessions.sort((a, b) => b.ms - a.ms);
  const lastWorkoutDate = datedSessions[0]?.session.startTime ?? null;

  const weekStart = new Date(now);
  weekStart.setDate(now.getDate() - now.getDay());
  weekStart.setHours(0, 0, 0, 0);
  const weekStartMs = weekStart.getTime();

  let workoutsThisWeek = 0;
  const uniqueDateSet = new Set<string>();
  for (const { ms } of datedSessions) {
    if (ms >= weekStartMs) workoutsThisWeek++;
    const d = new Date(ms);
    uniqueDateSet.add(
      `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
    );
  }

  // Descending YYYY-MM-DD order (newest first), mapped to DST-free UTC midnight ms.
  const uniqueDayMs = Array.from(uniqueDateSet)
    .sort((a, b) => b.localeCompare(a))
    .map(parseLocalDayUtcMs)
    .filter(Number.isFinite);

  let currentStreak = 0;
  let longestStreak = 0;
  let tempStreak = 0;

  const todayUtcMs = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  const yesterdayUtcMs = todayUtcMs - DAY_MS;

  // Determine the anchor date: if the most recent workout was today, start
  // counting from today; otherwise start from yesterday (an active streak
  // shouldn't read 0 just because the user hasn't trained yet today).
  let anchorUtcMs = todayUtcMs;
  if (uniqueDayMs.length > 0 && uniqueDayMs[0] === yesterdayUtcMs) {
    anchorUtcMs = yesterdayUtcMs;
  }

  for (let i = 0; i < uniqueDayMs.length; i++) {
    const dayMs = uniqueDayMs[i]!;
    const expectedUtcMs = anchorUtcMs - i * DAY_MS;

    if (dayMs === expectedUtcMs) {
      tempStreak++;
      currentStreak = tempStreak;
    } else {
      longestStreak = Math.max(longestStreak, tempStreak);
      tempStreak = 0;
      break;
    }
  }

  longestStreak = Math.max(longestStreak, tempStreak, currentStreak);

  // Compute longest streak across all date sequences using UTC calendar-day math
  // so spring/fall DST 23h/25h days never break a consecutive-day streak.
  if (uniqueDayMs.length > 1) {
    let streak = 1;
    for (let i = 1; i < uniqueDayMs.length; i++) {
      const prevMs = uniqueDayMs[i - 1]!;
      const currMs = uniqueDayMs[i]!;
      if (Math.round((prevMs - currMs) / DAY_MS) === 1) {
        streak++;
      } else {
        longestStreak = Math.max(longestStreak, streak);
        streak = 1;
      }
    }
    longestStreak = Math.max(longestStreak, streak);
  }

  return {
    currentStreak,
    longestStreak,
    lastWorkoutDate,
    workoutsThisWeek,
  };
};
