// ============================================================================
// COACH PLATFORM — async analytics & roster queries
// ============================================================================

import type { CoachClient } from '../../types/coach';
import { toLocalDateStr } from '../../utils/dateUtils';
import { logger } from '../../utils/logger';
import { listCoachAssignments } from './assignmentService';
import { getRecentCheckInFlags } from './checkInService';
import {
  attentionRank,
  computeClientAnalytics,
  computeWeekAdherence,
} from './coachAnalyticsActivity';
import { cardioLastWeeks } from './coachAnalyticsCardio';
import {
  bucketRank,
  computeRosterStanding,
  matchScheduledWorkouts,
} from './coachAnalyticsStanding';
import {
  type ClientAnalytics,
  type ClientOverviewRow,
  type ClientsRosterOptions,
  type DayAdherence,
  INACTIVE_AFTER_DAYS,
  type RosterEntry,
  dayNumber,
  dayString,
  localDay,
  localMidnightIso,
  weekStartDay,
} from './coachAnalyticsTypes';
import {
  getClientNutrition,
  getClientSessions,
  getClientsActivity,
  getClientsCompletedSessionsSince,
} from './coachApi';
import {
  type TodayScheduleCount,
  type WeekScheduleCount,
  getClientSchedule,
  getClientsScheduleSince,
} from './scheduleService';

/**
 * Fetch all required data for a client and return 7-day adherence.
 * THROWS on any fetch failure (the readers run with throwOnError) so callers'
 * error states fire — a failed load must never render as an all-zero week.
 */
export async function getClientWeekAdherence(clientId: string): Promise<DayAdherence[]> {
  try {
    // Same 7-day window as computeWeekAdherence (today and the prior 6 days).
    const now = new Date();
    const fromDate = toLocalDateStr(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6));
    const toDate = toLocalDateStr(now);

    const [sessions, nutrition, assignments, schedule] = await Promise.all([
      getClientSessions(clientId, 30, { throwOnError: true }),
      getClientNutrition(clientId, 10, { throwOnError: true }),
      listCoachAssignments(clientId, { throwOnError: true }),
      getClientSchedule(clientId, fromDate, toDate, { throwOnError: true }),
    ]);

    // Find the newest active nutrition_target assignment with a numeric calories payload.
    let targetCalories: number | null = null;
    for (const a of assignments) {
      if (a.kind === 'nutrition_target' && a.status === 'active') {
        const cal = a.payload?.calories;
        if (typeof cal === 'number') {
          targetCalories = cal;
          break; // listCoachAssignments is ordered newest-first
        }
      }
    }

    const nutritionRows = nutrition.map((n) => ({
      date: n.date,
      calories: n.calories ?? null,
    }));
    const scheduleRows = schedule.map((s) => ({
      scheduledDate: s.scheduledDate,
      status: s.status,
    }));
    return computeWeekAdherence(sessions, nutritionRows, targetCalories, scheduleRows);
  } catch (e) {
    logger.db.error('getClientWeekAdherence failed', e);
    throw e instanceof Error ? e : new Error('week_adherence_failed');
  }
}

/** Fetch a client's recent sessions and compute their analytics. */
export async function getClientAnalytics(
  clientId: string,
  inactiveDays = INACTIVE_AFTER_DAYS,
  opts?: { throwOnError?: boolean }
): Promise<ClientAnalytics> {
  const sessions = await getClientSessions(clientId, 100, {
    throwOnError: opts?.throwOnError ?? true,
  });
  const now = Date.now();
  return {
    ...computeClientAnalytics(sessions, inactiveDays, now),
    cardioLast4Weeks: cardioLastWeeks(sessions, 4, now),
  };
}

/**
 * Build per-client analytics for the WHOLE roster with ONE batched activity
 * query (no N+1). Sorted attention-first: inactive/at_risk before active, then
 * by days since last activity descending so the stalest float to the top.
 */
export async function getClientsOverview(
  clients: CoachClient[],
  inactiveDays = INACTIVE_AFTER_DAYS,
  now: number = Date.now()
): Promise<ClientOverviewRow[]> {
  if (clients.length === 0) return [];
  const ids = clients.map((c) => c.clientId);
  const activity = await getClientsActivity(ids, now);
  const rows = clients.map((client) => ({
    client,
    analytics: computeClientAnalytics(activity[client.clientId] ?? [], inactiveDays, now),
  }));
  return rows.sort((a, b) => attentionRank(b.analytics) - attentionRank(a.analytics));
}

/** One schedule row with the shared rule's verdict. */
interface MatchedRow {
  day: number;
  status: string;
  done: boolean;
  /** The trainee logged a completed session on the row's own day. */
  trainedThatDay: boolean;
}

/**
 * Every schedule row from the Sunday of `fromDay`'s week on, per client, each
 * judged by matchScheduledWorkouts against that client's completed sessions
 * of the same weeks — the rule the roster's adherence uses. Reading from the
 * week's Sunday lets a make-up session early in the week count, exactly as it
 * does on the roster. THROWS on a db error.
 */
async function matchedScheduleSince(
  clientIds: readonly string[],
  fromDay: number,
  now: number
): Promise<Record<string, MatchedRow[]>> {
  const weekStart = weekStartDay(fromDay);
  const [schedule, sessions] = await Promise.all([
    getClientsScheduleSince(clientIds, dayString(weekStart)),
    getClientsCompletedSessionsSince(clientIds, localMidnightIso(weekStart)),
  ]);
  const out: Record<string, MatchedRow[]> = {};
  for (const id of clientIds) {
    const rows = schedule[id] ?? [];
    const clientSessions = sessions[id] ?? [];
    const done = matchScheduledWorkouts(rows, clientSessions, now);
    const trainedDays = new Set<number>();
    for (const s of clientSessions) {
      const t = new Date(s.startTime).getTime();
      const day = Number.isFinite(t) && t <= now ? localDay(t) : null;
      if (day !== null) trainedDays.add(day);
    }
    const matched: MatchedRow[] = [];
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      if (!row) continue;
      const day = dayNumber(row.scheduledDate);
      if (day === null) continue;
      matched.push({
        day,
        status: row.status,
        done: done[i] ?? false,
        trainedThatDay: trainedDays.has(day),
      });
    }
    out[id] = matched;
  }
  return out;
}

/**
 * Coach read: today's scheduled workouts per client, split {planned, done} —
 * the numbers behind CoachHome's "מתוכננים להיום / כבר התאמנו" and the
 * "התאמן" / "מתאמן היום" row chips. Best-effort unless `{ throwOnError: true }`.
 */
export async function getScheduledTodayByClient(
  clientIds: string[],
  now: Date = new Date(),
  opts?: { throwOnError?: boolean }
): Promise<Record<string, TodayScheduleCount>> {
  const result: Record<string, TodayScheduleCount> = {};
  const nowMs = now.getTime();
  const today = localDay(nowMs);
  if (clientIds.length === 0 || today === null) return result;
  try {
    const matched = await matchedScheduleSince(clientIds, today, nowMs);
    for (const [id, rows] of Object.entries(matched)) {
      for (const row of rows) {
        if (row.day !== today) continue;
        const bucket = result[id] ?? { planned: 0, done: 0 };
        if (row.status === 'done' || (row.done && row.trainedThatDay)) bucket.done += 1;
        else if (row.status === 'planned') bucket.planned += 1;
        result[id] = bucket;
      }
    }
    return result;
  } catch (e) {
    logger.db.error('getScheduledTodayByClient failed', e);
    if (opts?.throwOnError) throw e instanceof Error ? e : new Error('scheduled_today_failed');
    return {};
  }
}

/**
 * Coach read: how each client did against the plan over the last 7 days,
 * today excluded (today's workout is not missed yet). Same window and same
 * rule as the roster's 7-day adherence, so `missed` here always equals that
 * adherence's due − completed. Best-effort unless `{ throwOnError: true }`.
 */
export async function getWeekScheduleByClient(
  clientIds: string[],
  now: Date = new Date(),
  opts?: { throwOnError?: boolean }
): Promise<Record<string, WeekScheduleCount>> {
  const result: Record<string, WeekScheduleCount> = {};
  const nowMs = now.getTime();
  const today = localDay(nowMs);
  if (clientIds.length === 0 || today === null) return result;
  try {
    const matched = await matchedScheduleSince(clientIds, today - 7, nowMs);
    for (const [id, rows] of Object.entries(matched)) {
      for (const row of rows) {
        if (row.day < today - 7 || row.day >= today) continue;
        const bucket = result[id] ?? { planned: 0, done: 0, missed: 0 };
        bucket.planned += 1;
        if (row.done) bucket.done += 1;
        else bucket.missed += 1;
        result[id] = bucket;
      }
    }
    return result;
  } catch (e) {
    logger.db.error('getWeekScheduleByClient failed', e);
    if (opts?.throwOnError) throw e instanceof Error ? e : new Error('week_schedule_failed');
    return {};
  }
}

/**
 * The full roster with each trainee's standing: ONE batched activity read and
 * ONE (paged) schedule read for the whole roster — no N+1. Sorted at risk
 * first, then needs attention, then by staleness.
 */
export async function getClientsRoster(
  clients: CoachClient[],
  now: number = Date.now(),
  opts?: ClientsRosterOptions
): Promise<RosterEntry[]> {
  if (clients.length === 0) return [];
  const ids = clients.map((c) => c.clientId);
  const today = localDay(now) ?? 0;
  // From the Sunday of the week 30 days back, so a make-up session early in
  // that week is seen by the week match.
  const fromDate = dayString(weekStartDay(today - 30));
  const shouldFetchCheckIns =
    opts?.includeCheckIns === true && !opts.checkInFlags && !opts.lowReadinessIds;

  const [activity, schedule, fetchedCheckIns] = await Promise.all([
    getClientsActivity(ids, now),
    getClientsScheduleSince(ids, fromDate),
    shouldFetchCheckIns ? getRecentCheckInFlags(ids) : Promise.resolve(undefined),
  ]);
  const lowReadinessIds =
    opts?.lowReadinessIds ??
    opts?.checkInFlags?.lowReadinessIds ??
    fetchedCheckIns?.lowReadinessIds;

  const rows = clients.map((client) => {
    const sessions = activity[client.clientId] ?? [];
    return {
      client,
      analytics: computeClientAnalytics(sessions, INACTIVE_AFTER_DAYS, now),
      standing: computeRosterStanding({
        sessions,
        schedule: schedule[client.clientId] ?? [],
        joinedAt: client.consentAt ?? client.createdAt ?? null,
        lowReadiness: lowReadinessIds?.has(client.clientId) ?? false,
        now,
      }),
    };
  });
  return rows.sort(
    (a, b) =>
      bucketRank(b.standing.bucket) - bucketRank(a.standing.bucket) ||
      attentionRank(b.analytics) - attentionRank(a.analytics)
  );
}
