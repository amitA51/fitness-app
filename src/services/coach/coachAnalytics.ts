// ============================================================================
// COACH PLATFORM — per-client analytics (coach dashboard)
// ============================================================================
// Computes lightweight adherence/activity signals for a trainee from their
// workout sessions (read via coachApi, RLS-gated to an active link). Pure
// `computeClientAnalytics` is unit-testable; `getClientAnalytics` fetches first.

import type { WorkoutSession } from '../../types';
import type { CoachClient } from '../../types/coach';
import {
  type DatedEffort,
  type DisciplineTotal,
  datedEfforts,
  totalsByDiscipline,
} from '../../utils/cardio';
import { logger } from '../../utils/logger';
import { listCoachAssignments } from './assignmentService';
import { type RecentCheckInFlags, getRecentCheckInFlags } from './checkInService';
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

export type ClientStatusLevel = 'active' | 'at_risk' | 'inactive' | 'new';

/** Minimal session shape the analytics need — WorkoutSession is assignable to this. */
export interface SessionActivity {
  startTime: string;
  totalVolume: number;
  /** Mean working-set RPE of the session, when precomputed. */
  avgRpe?: number | null;
  /** Full exercises array when available (e.g. WorkoutSession). */
  exercises?: WorkoutSession['exercises'];
}

export interface ClientAnalytics {
  /** ISO timestamp of the most recent session, or null when none. */
  lastActivity: string | null;
  /** Whole days since the last session, or null when none. */
  daysSinceActivity: number | null;
  sessionsLast7: number;
  sessionsPrev7: number;
  /** Total volume per week for the last 4 weeks, oldest → newest. */
  volumeByWeek: number[];
  level: ClientStatusLevel;
  /**
   * Cardio of the last 4 weeks per discipline (runs, walks, rides…). Only the
   * per-client read fills it — the roster read carries no exercises.
   */
  cardioLast4Weeks?: CardioPeriodTotal[];
  /** Mean RPE across the last 2 recent sessions with RPE, or null. */
  recentAvgRpe?: number | null;
  /** Week-over-week lifting volume drop percent (0-100), or null when prior week had 0 volume. */
  volumeDropPercent?: number | null;
  /** True when recentAvgRpe >= HIGH_RPE_THRESHOLD or volumeDropPercent >= VOLUME_DROP_THRESHOLD_PERCENT. */
  highFatigue?: boolean;
}

/** Average RPE across recent sessions at or above which fatigue triage fires. */
export const HIGH_RPE_THRESHOLD = 9;
/** Minimum recent sessions with RPE required to flag sustained high RPE. */
export const HIGH_RPE_MIN_SESSIONS = 2;
/** Trailing days window examined for recent high-RPE sessions. */
export const RECENT_RPE_WINDOW_DAYS = 14;
/** Week-over-week lifting volume drop (%) at or above which fatigue triage fires. */
export const VOLUME_DROP_THRESHOLD_PERCENT = 35;

export interface FatigueSignals {
  /** Mean RPE across the last 2 recent sessions with RPE (rounded to 2 dp), or null. */
  recentAvgRpe: number | null;
  /** Week-over-week lifting volume drop percent (0-100), or null when prior week had 0 volume. */
  volumeDropPercent: number | null;
  /** True when recentAvgRpe >= HIGH_RPE_THRESHOLD or volumeDropPercent >= VOLUME_DROP_THRESHOLD_PERCENT. */
  highFatigue: boolean;
}

// ---- Cardio totals ----------------------------------------------------------
// A run is stored as an ordinary session with zero lifting volume. Volume
// sums stay lifting-only (a 0 adds nothing to a sum); the cardio side of the
// same period is reported here as distance + time instead.

/** Cardio of one discipline over a period. */
export type CardioPeriodTotal = DisciplineTotal;

/**
 * Sum the completed cardio efforts that pass `include`, one row per discipline
 * that has any, the disciplines a coach asks about most first. Pure.
 */
export function summarizeCardio(
  sessions: readonly WorkoutSession[],
  include: (effort: DatedEffort) => boolean
): CardioPeriodTotal[] {
  return totalsByDiscipline(datedEfforts(sessions).filter((e) => include(e)));
}

/** Cardio of the trailing `weeks` × 7 days — the same window as `volumeByWeek`. */
export function cardioLastWeeks(
  sessions: readonly WorkoutSession[],
  weeks = 4,
  now: number = Date.now()
): CardioPeriodTotal[] {
  return summarizeCardio(sessions, (e) => e.at <= now && now - e.at < weeks * 7 * DAY);
}

// ---- Week adherence (per-day breakdown for the trailing 7 days) ------------

export interface DayAdherence {
  /** Local date in YYYY-MM-DD format. */
  date: string;
  /** Day of week: 0 = Sunday … 6 = Saturday. */
  weekday: number;
  /** Number of workout sessions that started on this local date. */
  sessions: number;
  /** Total calories logged on this date, or null if no nutrition row exists. */
  calories: number | null;
  /** Calorie target from the client's active nutrition_target assignment, or null. */
  targetCalories: number | null;
  /** Number of workouts the coach scheduled for this date. */
  scheduled: number;
  /** Of the scheduled workouts, how many are marked done. */
  completedScheduled: number;
}

/** Build a local YYYY-MM-DD string without UTC conversion (avoids timezone bug). */
function toLocalDateString(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/**
 * Derive per-day adherence for the trailing 7 days ending today (local time).
 * Pure and unit-testable — no I/O.
 */
export function computeWeekAdherence(
  sessions: Array<{ startTime: string | null }>,
  nutrition: Array<{ date: string; calories: number | null }>,
  targetCalories: number | null,
  schedule: Array<{ scheduledDate: string; status: string }> = [],
  now: Date = new Date()
): DayAdherence[] {
  // Build the 7-day window (oldest → newest, ending today in local time).
  const days: DayAdherence[] = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
    days.push({
      date: toLocalDateString(d),
      weekday: d.getDay(),
      sessions: 0,
      calories: null,
      targetCalories,
      scheduled: 0,
      completedScheduled: 0,
    });
  }

  // Index days by date string for O(1) lookup.
  const dayMap = new Map<string, DayAdherence>();
  for (const day of days) dayMap.set(day.date, day);

  // Count sessions by local date of startTime.
  for (const s of sessions) {
    if (!s.startTime) continue;
    const d = new Date(s.startTime);
    if (!Number.isFinite(d.getTime())) continue;
    const key = toLocalDateString(d);
    const day = dayMap.get(key);
    if (day) day.sessions += 1;
  }

  // Map nutrition calories by date.
  for (const n of nutrition) {
    const day = dayMap.get(n.date);
    if (day) day.calories = n.calories ?? null;
  }

  // Count scheduled vs. completed-scheduled workouts by date.
  for (const item of schedule) {
    const day = dayMap.get(item.scheduledDate);
    if (!day) continue;
    day.scheduled += 1;
    if (item.status === 'done') day.completedScheduled += 1;
  }

  return days;
}

/**
 * Fetch all required data for a client and return 7-day adherence.
 * THROWS on any fetch failure (the readers run with throwOnError) so callers'
 * error states fire — a failed load must never render as an all-zero week.
 */
export async function getClientWeekAdherence(clientId: string): Promise<DayAdherence[]> {
  try {
    // Same 7-day window as computeWeekAdherence (today and the prior 6 days).
    const now = new Date();
    const fromDate = toLocalDateString(
      new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6)
    );
    const toDate = toLocalDateString(now);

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

const DAY = 86_400_000;

/**
 * Days without a workout after which a client reads "לא פעיל" (inactive).
 * Between one week and this, they read "בסיכון" (at risk). It must stay above
 * 7: the at_risk tier is "no workout in the last 7 days but not yet inactive",
 * and with a threshold of 7 that window is empty, so the roster could only
 * ever say "פעיל" or jump straight to "לא פעיל".
 */
export const INACTIVE_AFTER_DAYS = 14;

/** Mean RPE across completed working sets in an exercise list, or null. */
function meanExercisesRpe(exercises: unknown): number | null {
  if (!Array.isArray(exercises)) return null;
  let sum = 0;
  let count = 0;
  for (const ex of exercises) {
    if (!ex || typeof ex !== 'object') continue;
    const sets = (ex as { sets?: unknown }).sets;
    if (!Array.isArray(sets)) continue;
    for (const set of sets) {
      if (!set || typeof set !== 'object') continue;
      const s = set as {
        rpe?: unknown;
        isWarmup?: unknown;
        isCompleted?: unknown;
        skipped?: unknown;
      };
      if (s.isWarmup === true || s.isCompleted === false || s.skipped === true) continue;
      if (typeof s.rpe === 'number' && Number.isFinite(s.rpe) && s.rpe > 0) {
        sum += s.rpe;
        count += 1;
      }
    }
  }
  return count > 0 ? sum / count : null;
}

/** Resolve a session's mean RPE from precomputed `avgRpe` or its `exercises` sets. */
function sessionAvgRpe(
  session: Pick<SessionActivity, 'startTime'> & Partial<SessionActivity>
): number | null {
  if (typeof session.avgRpe === 'number' && Number.isFinite(session.avgRpe) && session.avgRpe > 0) {
    return session.avgRpe;
  }
  if (Array.isArray(session.exercises)) {
    return meanExercisesRpe(session.exercises);
  }
  return null;
}

/**
 * Detect fatigue from recent sessions: sustained high RPE (mean >= 9 across
 * the last 2 sessions within 14 days that logged RPE) or a sharp week-over-week
 * lifting volume drop (>= 35% vs the prior 7-day window). Pure.
 */
export function computeFatigueSignals(
  sessions: readonly (Pick<SessionActivity, 'startTime'> & Partial<SessionActivity>)[],
  now: number = Date.now()
): FatigueSignals {
  const recentRpeCandidates: Array<{ t: number; rpe: number }> = [];
  let currWeekVolume = 0;
  let prevWeekVolume = 0;

  for (const s of sessions) {
    const t = new Date(s.startTime).getTime();
    if (!Number.isFinite(t) || t > now) continue;

    const vol =
      typeof s.totalVolume === 'number' && Number.isFinite(s.totalVolume) ? s.totalVolume : 0;
    const weeksAgo = Math.floor((now - t) / (7 * DAY));
    if (weeksAgo === 0) currWeekVolume += vol;
    else if (weeksAgo === 1) prevWeekVolume += vol;

    if (now - t <= RECENT_RPE_WINDOW_DAYS * DAY) {
      const rpe = sessionAvgRpe(s);
      if (rpe !== null) recentRpeCandidates.push({ t, rpe });
    }
  }

  recentRpeCandidates.sort((a, b) => b.t - a.t);
  const latest = recentRpeCandidates.slice(0, HIGH_RPE_MIN_SESSIONS);
  const recentAvgRpe =
    latest.length >= HIGH_RPE_MIN_SESSIONS
      ? Math.round((latest.reduce((sum, x) => sum + x.rpe, 0) / latest.length) * 100) / 100
      : null;

  const volumeDropPercent =
    prevWeekVolume > 0 && currWeekVolume < prevWeekVolume
      ? Math.floor(((prevWeekVolume - currWeekVolume) * 100 + 1e-9) / prevWeekVolume)
      : prevWeekVolume > 0
        ? 0
        : null;

  const highFatigue =
    (recentAvgRpe !== null && recentAvgRpe >= HIGH_RPE_THRESHOLD) ||
    (volumeDropPercent !== null && volumeDropPercent >= VOLUME_DROP_THRESHOLD_PERCENT);

  return { recentAvgRpe, volumeDropPercent, highFatigue };
}

/** Derive activity/adherence signals from a client's sessions. */
export function computeClientAnalytics(
  sessions: SessionActivity[],
  inactiveDays = INACTIVE_AFTER_DAYS,
  now: number = Date.now()
): ClientAnalytics {
  // Parse each session's startTime once and reuse for both the times list and
  // the volume-by-week loop (avoids re-calling new Date in the hot path).
  const parsed = sessions
    .map((s) => ({ t: new Date(s.startTime).getTime(), totalVolume: s.totalVolume }))
    .filter((p) => Number.isFinite(p.t));

  const times = parsed.map((p) => p.t).sort((a, b) => b - a);

  // The last workout that already happened. The roster ignores a session
  // stamped ahead of now (a trainee clock running fast), so this does too.
  const lastTs = times.find((t) => t <= now) ?? null;
  // CALENDAR days — the roster's count (computeRosterStanding), so CoachHome's
  // "ללא אימון N ימים" and the roster's reason give the same N. Monday evening
  // to Wednesday morning is 2, not the 1 that whole 24-hour periods give.
  const today = localDay(now);
  const lastDay = lastTs === null ? null : localDay(lastTs);
  const daysSinceActivity =
    today === null || lastDay === null ? null : Math.max(0, today - lastDay);
  const sessionsLast7 = times.filter((t) => t > now - 7 * DAY).length;
  const sessionsPrev7 = times.filter((t) => t <= now - 7 * DAY && t > now - 14 * DAY).length;

  const volumeByWeek = [0, 0, 0, 0];
  for (const p of parsed) {
    const weeksAgo = Math.floor((now - p.t) / (7 * DAY));
    if (weeksAgo >= 0 && weeksAgo < 4)
      volumeByWeek[3 - weeksAgo] = (volumeByWeek[3 - weeksAgo] ?? 0) + (p.totalVolume || 0);
  }

  // Same day thresholds as the roster's idle rules (classifyStanding).
  let level: ClientStatusLevel;
  if (lastTs === null) level = 'new';
  else if (daysSinceActivity !== null && daysSinceActivity >= inactiveDays) level = 'inactive';
  else if (daysSinceActivity !== null && daysSinceActivity >= ATTENTION_AFTER_DAYS)
    level = 'at_risk';
  else level = 'active';

  const fatigue = computeFatigueSignals(sessions, now);

  return {
    lastActivity: lastTs === null ? null : new Date(lastTs).toISOString(),
    daysSinceActivity,
    sessionsLast7,
    sessionsPrev7,
    volumeByWeek,
    level,
    recentAvgRpe: fatigue.recentAvgRpe,
    volumeDropPercent: fatigue.volumeDropPercent,
    highFatigue: fatigue.highFatigue,
  };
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
 * Severity shape of a status dot — a NON-color cue so at_risk and inactive (both
 * --fs-warn) stay distinguishable at a glance: `filled` = inactive (graver),
 * `ring` = at_risk, `none` = no dot. Mirrors WeekGrid's scheduled-indicator
 * filled-vs-ring pattern.
 */
export type StatusDotShape = 'filled' | 'ring' | 'none';

/** Display label + Fresh-Steel color token + dot shape for a status level. */
export function clientStatusMeta(level: ClientStatusLevel): {
  label: string;
  color: string;
  dot: StatusDotShape;
} {
  switch (level) {
    case 'active':
      return { label: 'פעיל', color: 'var(--fs-accent-text)', dot: 'filled' };
    case 'at_risk':
      // 8-13 days without a workout. Same words as the roster bucket for that
      // range (rosterBucketMeta 'attention'): a coach saw one trainee called
      // "בסיכון" on the client screen and "צריך תשומת לב" on the roster.
      // Same warn family as inactive, but a hollow ring marks the lighter tier.
      return { label: 'צריך תשומת לב', color: 'var(--fs-warn)', dot: 'ring' };
    case 'inactive':
      // 14+ days: the roster's "בסיכון". A solid dot reads heavier than the ring.
      return { label: 'בסיכון', color: 'var(--fs-warn)', dot: 'filled' };
    default:
      return { label: 'חדש', color: 'var(--fs-muted)', dot: 'none' };
  }
}

// ---- Roster overview (aggregate across ALL clients) ------------------------

export interface ClientOverviewRow {
  client: CoachClient;
  analytics: ClientAnalytics;
}

export interface RosterSummary {
  total: number;
  active: number;
  atRisk: number;
  inactive: number;
  /** at_risk + inactive — clients that need the coach's attention. */
  needsAttention: number;
  /** Clients with no session ever (new). */
  awaitingFirst: number;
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
  const ids = clients.map((c) => c.clientId);
  const activity = await getClientsActivity(ids, now);
  const rows = clients.map((client) => ({
    client,
    analytics: computeClientAnalytics(activity[client.clientId] ?? [], inactiveDays, now),
  }));
  return rows.sort((a, b) => attentionRank(b.analytics) - attentionRank(a.analytics));
}

/** Higher rank = needs more attention (sorts to the top). */
export function attentionRank(a: ClientAnalytics): number {
  const base =
    a.level === 'inactive' ? 3000 : a.level === 'at_risk' ? 2000 : a.level === 'new' ? 1000 : 0;
  return base + (a.daysSinceActivity ?? 0);
}

/** Aggregate counts for the overview header cards. Pure + unit-testable. */
export function summarizeRoster(rows: ClientOverviewRow[]): RosterSummary {
  const summary: RosterSummary = {
    total: rows.length,
    active: 0,
    atRisk: 0,
    inactive: 0,
    needsAttention: 0,
    awaitingFirst: 0,
  };
  for (const { analytics } of rows) {
    if (analytics.level === 'active') summary.active += 1;
    else if (analytics.level === 'at_risk') {
      summary.atRisk += 1;
      summary.needsAttention += 1;
    } else if (analytics.level === 'inactive') {
      summary.inactive += 1;
      summary.needsAttention += 1;
    } else {
      summary.awaitingFirst += 1;
    }
  }
  return summary;
}

// ---- Roster standing: on track / needs attention / at risk ------------------
// The first thing a coach reads every morning. Every bucket carries its REASON
// in plain Hebrew, because a coach acts on the reason, not on the colour.
//
// Adherence = scheduled workouts completed ÷ scheduled workouts whose day has
// passed, over the trailing 7 and 30 days (today excluded: today's plan is not
// missed yet — the same window as the "missed this week" signal). A trainee
// with nothing scheduled has NO adherence (null), never 0%.
//
// "Completed" cannot trust `workout_schedule.status` alone. The trainee's save
// path never flips a row to done today: useWorkoutSave hands the schedule
// reconcile the builder's session.templateId, which is always null, so the
// reconcile returns before matching anything. A status-only rate would read 0%
// for every trainee with a schedule. A scheduled workout therefore counts as
// completed when its row is `done` (marked by the coach, or linked), OR the
// trainee logged a session that day, OR a session on another day of the same
// Sunday–Saturday week that no other scheduled workout used. One session
// fulfils at most one scheduled workout. A `skipped` row is matched like a
// planned one: a skip followed by a make-up session that week counts.

export type RosterBucket = 'on_track' | 'attention' | 'at_risk';

/** Minimal schedule row the adherence math needs — ScheduledWorkout is assignable. */
export interface ScheduleEntry {
  /** Local calendar date, YYYY-MM-DD. */
  scheduledDate: string;
  status: string;
  /** Set when a program assignment placed the row. */
  assignmentId?: string | null;
}

export interface Adherence {
  /** Scheduled workouts in the window whose day has passed. */
  due: number;
  /** Of those, how many were completed. */
  completed: number;
  /** Whole percent, or null when nothing was due (no schedule ≠ 0%). */
  percent: number | null;
}

export interface RosterStanding {
  bucket: RosterBucket;
  /** Plain-Hebrew reason the coach acts on ("3 מתוך 8 אימונים בחודש"). */
  reason: string;
  adherence7: Adherence;
  adherence30: Adherence;
  /** Last scheduled day of the assigned program (YYYY-MM-DD), or null. */
  programEnd: string | null;
  /** True when the trainee's latest recent check-in reported low energy/mood. */
  lowReadiness?: boolean;
  /** True when recent RPE >= 9 or week-over-week lifting volume dropped >= 35%. */
  highFatigue?: boolean;
  /** Mean RPE across the last 2 recent sessions with RPE, or null. */
  recentAvgRpe?: number | null;
  /** Week-over-week lifting volume drop percent (0-100), or null. */
  volumeDropPercent?: number | null;
}

/** Under this 30-day adherence a trainee is at risk (Everfit's line). */
export const AT_RISK_BELOW_PERCENT = 60;
/** From this 30-day adherence up a trainee is on track; between the two, attention. */
export const ON_TRACK_FROM_PERCENT = 80;
/** A 7-day rate this many points under the 30-day rate is a sharp drop (TrueCoach). */
export const DROP_POINTS = 20;
/** Days without a workout from which a trainee needs attention (at risk from INACTIVE_AFTER_DAYS). */
export const ATTENTION_AFTER_DAYS = 7;
/** A program whose last day is this close, with nothing after it, needs its next block. */
export const PROGRAM_ENDING_DAYS = 7;
/**
 * The 30-day rate rules need this many due workouts. The first missed workout
 * of a new program is 0%, which says nothing yet — the missed-this-week rule
 * still flags it as needing attention.
 */
export const MIN_DUE_FOR_RATE = 3;
/**
 * The drop rule needs this many misses in the last 7 days. At 2-3 planned
 * workouts a week ONE miss already drops the weekly rate 33-50 points, so
 * without this a single miss would read "at risk" for a trainee who is fine.
 */
export const DROP_MIN_MISSED = 2;

/** Day number of a YYYY-MM-DD date (UTC-based, so DST never shifts it), or null. */
function dayNumber(date: string): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(date);
  if (!match) return null;
  const t = Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return Number.isFinite(t) ? Math.round(t / DAY) : null;
}

/** YYYY-MM-DD of a day number. */
function dayString(day: number): string {
  return new Date(day * DAY).toISOString().slice(0, 10);
}

/** Local calendar day number of a timestamp. */
function localDay(ms: number): number | null {
  return dayNumber(toLocalDateString(new Date(ms)));
}

/** Day number of the Sunday that opens this day's week (1970-01-01 was a Thursday). */
function weekStartDay(day: number): number {
  return day - ((((day + 4) % 7) + 7) % 7);
}

/**
 * Which scheduled workouts were completed, by index (rules above). Pure. A row
 * after today is never completed: it is not due, and it must not use up a
 * session another row needs.
 */
export function matchScheduledWorkouts(
  schedule: readonly ScheduleEntry[],
  sessions: readonly { startTime: string }[],
  now: number = Date.now()
): boolean[] {
  const completed = schedule.map(() => false);
  const today = localDay(now);
  if (today === null) return completed;

  const sessionsByDay = new Map<number, number>();
  for (const s of sessions) {
    const t = new Date(s.startTime).getTime();
    if (!Number.isFinite(t) || t > now) continue;
    const day = localDay(t);
    if (day !== null) sessionsByDay.set(day, (sessionsByDay.get(day) ?? 0) + 1);
  }
  const takeSession = (day: number): boolean => {
    const left = sessionsByDay.get(day) ?? 0;
    if (left === 0) return false;
    sessionsByDay.set(day, left - 1);
    return true;
  };

  const byWeek = new Map<number, Array<{ index: number; day: number }>>();
  schedule.forEach((row, index) => {
    const day = dayNumber(row.scheduledDate);
    if (day === null || day > today) return;
    const week = weekStartDay(day);
    const rows = byWeek.get(week) ?? [];
    rows.push({ index, day });
    byWeek.set(week, rows);
  });

  for (const [week, rows] of byWeek) {
    rows.sort((a, b) => a.day - b.day || a.index - b.index);
    // 1. Marked done: complete, and it uses that day's session if there is one.
    const open = rows.filter((r) => {
      if (schedule[r.index]?.status !== 'done') return true;
      completed[r.index] = true;
      takeSession(r.day);
      return false;
    });
    // 2. A session the same day.
    const unmatched = open.filter((r) => {
      if (!takeSession(r.day)) return true;
      completed[r.index] = true;
      return false;
    });
    // 3. A session left over on another day of the same week, earliest first.
    for (const r of unmatched) {
      for (let d = week; d < week + 7 && d <= today; d++) {
        if (takeSession(d)) {
          completed[r.index] = true;
          break;
        }
      }
    }
  }
  return completed;
}

/** Adherence over the `days` days before today, from the per-row completion flags. */
export function computeAdherence(
  schedule: readonly ScheduleEntry[],
  completed: readonly boolean[],
  days: number,
  now: number = Date.now()
): Adherence {
  const today = localDay(now);
  let due = 0;
  let done = 0;
  if (today !== null) {
    schedule.forEach((row, i) => {
      const day = dayNumber(row.scheduledDate);
      if (day === null || day < today - days || day >= today) return;
      due += 1;
      if (completed[i]) done += 1;
    });
  }
  return { due, completed: done, percent: due === 0 ? null : Math.round((done / due) * 100) };
}

/** Last scheduled day of a program assignment, or null when no program row exists. */
export function programEndDate(schedule: readonly ScheduleEntry[]): string | null {
  let end: string | null = null;
  for (const row of schedule) {
    if (row.assignmentId && (end === null || row.scheduledDate > end)) end = row.scheduledDate;
  }
  return end;
}

/**
 * Days until the program's last day when NOTHING is scheduled after it, else
 * null (no program, already over, or the coach already planned what follows).
 */
export function programEndsInDays(
  schedule: readonly ScheduleEntry[],
  now: number = Date.now()
): number | null {
  const end = programEndDate(schedule);
  if (end === null) return null;
  if (schedule.some((row) => row.scheduledDate > end)) return null;
  const endDay = dayNumber(end);
  const today = localDay(now);
  if (endDay === null || today === null || endDay < today) return null;
  return endDay - today;
}

/** The numbers a bucket is decided from. */
export interface StandingSignals {
  /**
   * Calendar days without a workout: since the last one, or since joining for
   * a trainee who never trained. Null when unknown.
   */
  daysWithoutWorkout: number | null;
  neverTrained: boolean;
  adherence7: Adherence;
  adherence30: Adherence;
  /** Days until the program's last day with nothing after it; null otherwise. */
  programEndsInDays: number | null;
  /** Latest recent check-in reported low energy (<= 2) or low mood (<= 2). */
  lowReadiness?: boolean;
  /** Mean RPE across the last 2 recent sessions with RPE. */
  recentAvgRpe?: number | null;
  /** Week-over-week lifting volume drop percent (0-100). */
  volumeDropPercent?: number | null;
}

const LOW_READINESS_REASON = 'צ׳ק-אין עם אנרגיה נמוכה';
const HIGH_RPE_REASON = 'עומס גבוה — RPE 9+';
const volumeDropReason = (dropPercent: number) =>
  `ירידה של ${Math.round(dropPercent)}% בנפח השבועי`;

const monthReason = (a: Adherence) => `${a.completed} מתוך ${a.due} אימונים בחודש`;

const weekReason = (a: Adherence) => `${a.completed} מתוך ${a.due} אימונים השבוע`;

const idleReason = (days: number, neverTrained: boolean) =>
  neverTrained ? `ללא אימון ${days} ימים מאז ההצטרפות` : `ללא אימון ${days} ימים`;

const missedReason = (missed: number) =>
  missed === 1 ? 'אימון מתוכנן אחד לא בוצע השבוע' : `${missed} אימונים מתוכננים לא בוצעו השבוע`;

function programEndReason(days: number): string {
  if (days === 0) return 'התוכנית נגמרת היום';
  if (days === 1) return 'התוכנית נגמרת מחר';
  if (days === 2) return 'התוכנית נגמרת בעוד יומיים';
  return `התוכנית נגמרת בעוד ${days} ימים`;
}

function lastWorkoutReason(days: number | null, neverTrained: boolean): string {
  if (neverTrained || days === null) return 'עדיין אין אימון ראשון';
  if (days === 0) return 'אימון אחרון היום';
  if (days === 1) return 'אימון אחרון אתמול';
  if (days === 2) return 'אימון אחרון לפני יומיים';
  return `אימון אחרון לפני ${days} ימים`;
}

/**
 * Decide the bucket and its reason. Pure. The first rule that matches names
 * the reason, so the gravest cause is the one the coach reads.
 */
export function classifyStanding(s: StandingSignals): { bucket: RosterBucket; reason: string } {
  const idle = s.daysWithoutWorkout;
  const rate30 = s.adherence30.due >= MIN_DUE_FOR_RATE ? s.adherence30.percent : null;
  const missed7 = s.adherence7.due - s.adherence7.completed;
  const dropped =
    s.adherence7.percent !== null &&
    s.adherence30.percent !== null &&
    missed7 >= DROP_MIN_MISSED &&
    s.adherence30.percent - s.adherence7.percent >= DROP_POINTS;
  const endsIn = s.programEndsInDays;

  if (idle !== null && idle >= INACTIVE_AFTER_DAYS)
    return { bucket: 'at_risk', reason: idleReason(idle, s.neverTrained) };
  if (rate30 !== null && rate30 < AT_RISK_BELOW_PERCENT)
    return { bucket: 'at_risk', reason: monthReason(s.adherence30) };
  if (dropped) return { bucket: 'at_risk', reason: weekReason(s.adherence7) };
  if (endsIn !== null && endsIn <= PROGRAM_ENDING_DAYS)
    return { bucket: 'at_risk', reason: programEndReason(endsIn) };

  if (idle !== null && idle >= ATTENTION_AFTER_DAYS)
    return { bucket: 'attention', reason: idleReason(idle, s.neverTrained) };
  if (rate30 !== null && rate30 < ON_TRACK_FROM_PERCENT)
    return { bucket: 'attention', reason: monthReason(s.adherence30) };
  if (missed7 > 0) return { bucket: 'attention', reason: missedReason(missed7) };
  if (s.lowReadiness) return { bucket: 'attention', reason: LOW_READINESS_REASON };
  if (s.recentAvgRpe != null && s.recentAvgRpe >= HIGH_RPE_THRESHOLD)
    return { bucket: 'attention', reason: HIGH_RPE_REASON };
  if (s.volumeDropPercent != null && s.volumeDropPercent >= VOLUME_DROP_THRESHOLD_PERCENT)
    return { bucket: 'attention', reason: volumeDropReason(s.volumeDropPercent) };

  return {
    bucket: 'on_track',
    reason: rate30 !== null ? monthReason(s.adherence30) : lastWorkoutReason(idle, s.neverTrained),
  };
}

/** One trainee's standing from their sessions and schedule. Pure. */
export function computeRosterStanding(input: {
  sessions: readonly (Pick<SessionActivity, 'startTime'> & Partial<SessionActivity>)[];
  schedule: readonly ScheduleEntry[];
  /** When the coach link started — judges a trainee who never trained. */
  joinedAt?: string | null;
  /** True when the trainee's latest recent check-in reported low energy/mood. */
  lowReadiness?: boolean;
  now?: number;
}): RosterStanding {
  const now = input.now ?? Date.now();
  let last: number | null = null;
  for (const s of input.sessions) {
    const t = new Date(s.startTime).getTime();
    if (Number.isFinite(t) && t <= now && (last === null || t > last)) last = t;
  }
  const joined = input.joinedAt ? new Date(input.joinedAt).getTime() : Number.NaN;
  // CALENDAR days (Monday evening → Wednesday = 2), so the reason's "אתמול" /
  // "לפני יומיים" means the day the coach thinks of, not 24-hour periods.
  const today = localDay(now);
  const sinceDay =
    last !== null ? localDay(last) : Number.isFinite(joined) ? localDay(joined) : null;
  const completed = matchScheduledWorkouts(input.schedule, input.sessions, now);
  const adherence7 = computeAdherence(input.schedule, completed, 7, now);
  const adherence30 = computeAdherence(input.schedule, completed, 30, now);
  const endsIn = programEndsInDays(input.schedule, now);
  const fatigue = computeFatigueSignals(input.sessions, now);
  const lowReadiness = input.lowReadiness === true;
  return {
    ...classifyStanding({
      daysWithoutWorkout:
        today === null || sinceDay === null ? null : Math.max(0, today - sinceDay),
      neverTrained: last === null,
      adherence7,
      adherence30,
      programEndsInDays: endsIn,
      lowReadiness,
      recentAvgRpe: fatigue.recentAvgRpe,
      volumeDropPercent: fatigue.volumeDropPercent,
    }),
    adherence7,
    adherence30,
    programEnd: programEndDate(input.schedule),
    lowReadiness,
    highFatigue: fatigue.highFatigue,
    recentAvgRpe: fatigue.recentAvgRpe,
    volumeDropPercent: fatigue.volumeDropPercent,
  };
}

/** Higher = needs the coach sooner. */
export function bucketRank(bucket: RosterBucket): number {
  return bucket === 'at_risk' ? 2 : bucket === 'attention' ? 1 : 0;
}

/**
 * Label + colour + dot shape of a bucket. Same non-colour cue as the status
 * dot: `filled` = at risk (graver), `ring` = needs attention, `none` = on
 * track — the quiet majority carries no mark at all.
 */
export function rosterBucketMeta(bucket: RosterBucket): {
  label: string;
  color: string;
  dot: StatusDotShape;
} {
  switch (bucket) {
    case 'at_risk':
      return { label: 'בסיכון', color: 'var(--fs-warn)', dot: 'filled' };
    case 'attention':
      return { label: 'צריך תשומת לב', color: 'var(--fs-warn)', dot: 'ring' };
    default:
      return { label: 'בסדר', color: 'var(--fs-accent-text)', dot: 'none' };
  }
}

/** A roster row with its standing. */
export interface RosterEntry extends ClientOverviewRow {
  standing: RosterStanding;
}

/** ISO instant of a calendar day's local midnight. */
function localMidnightIso(day: number): string {
  const [y, m, d] = dayString(day).split('-').map(Number);
  return new Date(y ?? 1970, (m ?? 1) - 1, d ?? 1).toISOString();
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
    out[id] = rows.flatMap((row, i) => {
      const day = dayNumber(row.scheduledDate);
      if (day === null) return [];
      return [
        { day, status: row.status, done: done[i] ?? false, trainedThatDay: trainedDays.has(day) },
      ];
    });
  }
  return out;
}

/**
 * Coach read: today's scheduled workouts per client, split {planned, done} —
 * the numbers behind CoachHome's "מתוכננים להיום / כבר התאמנו" and the
 * "התאמן" / "מתאמן היום" row chips. `done` does not trust `status` alone (the
 * trainee's save never flips a row to done): today's workout is done when its
 * row is marked done, or the roster's rule calls it done AND the trainee
 * logged a session today. The second condition keeps "כבר התאמנו" literal: a
 * make-up session earlier in the week covers today's plan for adherence (the
 * 7-day count below), but it is not a workout today. `planned` counts the
 * rest that are still 'planned'. Best-effort: a failure reads as no data.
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

export interface ClientsRosterOptions {
  /** Pre-fetched check-in flags to incorporate low-readiness triage without a duplicate query. */
  checkInFlags?: RecentCheckInFlags;
  /** Pre-computed set of client IDs whose latest check-in reports low readiness. */
  lowReadinessIds?: ReadonlySet<string>;
  /**
   * When true (and neither `checkInFlags` nor `lowReadinessIds` was provided),
   * fetch recent check-ins in parallel with activity and schedule.
   */
  includeCheckIns?: boolean;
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

/**
 * Merge already-fetched low-readiness client IDs (e.g. `signals.recentCheckIns.lowReadinessIds`
 * from `useRosterSignals`) into roster entries without issuing a second `check_ins` query. Pure.
 */
export function applyCheckInReadiness(
  entries: readonly RosterEntry[],
  lowReadinessIds: ReadonlySet<string> | null | undefined
): RosterEntry[] {
  if (!lowReadinessIds || lowReadinessIds.size === 0) return [...entries];
  const merged = entries.map((entry) => {
    if (!lowReadinessIds.has(entry.client.clientId)) return entry;
    const standing = entry.standing;
    const promoted: RosterStanding =
      standing.bucket === 'on_track'
        ? {
            ...standing,
            bucket: 'attention',
            reason: LOW_READINESS_REASON,
            lowReadiness: true,
          }
        : {
            ...standing,
            lowReadiness: true,
          };
    return { ...entry, standing: promoted };
  });
  return merged.sort(
    (a, b) =>
      bucketRank(b.standing.bucket) - bucketRank(a.standing.bucket) ||
      attentionRank(b.analytics) - attentionRank(a.analytics)
  );
}
