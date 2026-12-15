// Pure data helpers & constants for WorkoutHistory.

import type { WorkoutSession } from '../../../types';
import { cardioActivityConfig } from '../../../utils/cardio/activities';
import { cardioEffortsOf, isCardioSession } from '../../../utils/cardio/session';
import { splitExerciseName } from '../core/exerciseDisplayName';

export const DEFAULT_COMPACT_LIMIT = 5;
export const VIRTUALIZE_THRESHOLD = 20;
export const ESTIMATED_ROW_HEIGHT = 96;
export const ESTIMATED_EXPANDED_HEIGHT = 260;
export const ESTIMATED_HEADER_HEIGHT = 64;
export const MAX_EXPANDED_EXERCISES = 6;

export interface HistoryStats {
  totalWorkouts: number;
  averageVolume: number;
  averageDuration: number; // minutes
  workoutsThisWeek: number;
  workoutsThisMonth: number;
  totalVolume: number;
}

export type HistoryTypeFilter = 'all' | 'strength' | 'cardio';

export type HistoryListItem =
  | { kind: 'header'; key: string; label: string; count: number }
  | { kind: 'session'; key: string; session: WorkoutSession };

/** Completed sessions, newest first. Single source of ordering for both modes. */
export const selectCompleted = (sessions: WorkoutSession[]): WorkoutSession[] =>
  sessions
    .filter((s) => s.status === 'completed')
    .sort((a, b) => new Date(b.startTime).getTime() - new Date(a.startTime).getTime());

/** Summary stats for the full-mode header. */
export const computeStats = (completed: WorkoutSession[]): HistoryStats => {
  const now = Date.now();
  const weekAgo = now - 7 * 86400000;
  const monthAgo = now - 30 * 86400000;

  let totalVolume = 0;
  let liftingSessions = 0;
  let totalDurationMin = 0;
  let workoutsThisWeek = 0;
  let workoutsThisMonth = 0;

  for (const session of completed) {
    totalVolume += session.totalVolume || 0;
    if (!isCardioSession(session)) liftingSessions += 1;

    if (session.duration > 0) {
      totalDurationMin += session.duration / 60;
    } else if (session.startTime && session.endTime) {
      totalDurationMin +=
        (new Date(session.endTime).getTime() - new Date(session.startTime).getTime()) / 60000;
    }

    const started = new Date(session.startTime).getTime();
    if (started >= weekAgo) workoutsThisWeek += 1;
    if (started >= monthAgo) workoutsThisMonth += 1;
  }

  const count = completed.length;
  return {
    totalWorkouts: count,
    averageVolume: liftingSessions > 0 ? Math.round(totalVolume / liftingSessions) : 0,
    averageDuration: count > 0 ? Math.round(totalDurationMin / count) : 0,
    workoutsThisWeek,
    workoutsThisMonth,
    totalVolume: Math.round(totalVolume),
  };
};

const legacyTitle = (session: WorkoutSession): string => {
  const raw = session.exercises[0]?.exerciseName || session.exercises[0]?.name;
  if (raw) {
    const primary = splitExerciseName(raw).primary;
    if (primary) return primary;
  }
  return session.templateId ? 'אימון מתבנית' : 'אימון חופשי';
};

export const sessionTitle = (session: WorkoutSession): string => {
  const cardio = isCardioSession(session) ? cardioEffortsOf(session)[0] : undefined;
  if (cardio) return cardioActivityConfig(cardio.activity).label;
  return legacyTitle(session);
};

export const completedSetCount = (session: WorkoutSession): number =>
  session.exercises.reduce((sum, ex) => sum + ex.sets.filter((s) => s.isCompleted).length, 0);

export const matchesQuery = (session: WorkoutSession, query: string): boolean =>
  session.exercises.some(
    (ex) =>
      (ex.exerciseName ?? ex.name ?? '').toLowerCase().includes(query) ||
      (ex.muscleGroup ?? ex.targetMuscle ?? '').toLowerCase().includes(query)
  );

export const buildMonthItems = (sessions: WorkoutSession[]): HistoryListItem[] => {
  const groups = new Map<string, WorkoutSession[]>();
  for (const session of sessions) {
    const d = new Date(session.startTime);
    const key = `${d.getFullYear()}-${d.getMonth()}`;
    const bucket = groups.get(key);
    if (bucket) bucket.push(session);
    else groups.set(key, [session]);
  }

  const items: HistoryListItem[] = [];
  for (const [key, groupSessions] of groups) {
    const first = groupSessions[0];
    items.push({
      kind: 'header',
      key: `h-${key}`,
      label: first
        ? new Date(first.startTime).toLocaleDateString('he-IL', { month: 'long', year: 'numeric' })
        : '',
      count: groupSessions.length,
    });
    for (const session of groupSessions) {
      items.push({ kind: 'session', key: session.id, session });
    }
  }
  return items;
};
