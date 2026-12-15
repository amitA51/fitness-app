// ============================================================================
// COACH PLATFORM — analytics types, thresholds & calendar-day math
// ============================================================================

import type { WorkoutSession } from '../../types';
import type { CoachClient } from '../../types/coach';
import type { DisciplineTotal } from '../../utils/cardio';
import { toLocalDateStr } from '../../utils/dateUtils';
import type { RecentCheckInFlags } from './checkInService';

export const DAY_MS = 86_400_000;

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

/** Cardio of one discipline over a period. */
export type CardioPeriodTotal = DisciplineTotal;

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

/**
 * Days without a workout after which a client reads "לא פעיל" (inactive).
 * Between one week and this, they read "בסיכון" (at risk). It must stay above
 * 7: the at_risk tier is "no workout in the last 7 days but not yet inactive",
 * and with a threshold of 7 that window is empty, so the roster could only
 * ever say "פעיל" or jump straight to "לא פעיל".
 */
export const INACTIVE_AFTER_DAYS = 14;

/**
 * Severity shape of a status dot — a NON-color cue so at_risk and inactive (both
 * --fs-warn) stay distinguishable at a glance: `filled` = inactive (graver),
 * `ring` = at_risk, `none` = no dot. Mirrors WeekGrid's scheduled-indicator
 * filled-vs-ring pattern.
 */
export type StatusDotShape = 'filled' | 'ring' | 'none';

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

/** A roster row with its standing. */
export interface RosterEntry extends ClientOverviewRow {
  standing: RosterStanding;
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

// ---- Calendar-day helpers (shared across analytics modules) -----------------

/** Day number of a YYYY-MM-DD date (UTC-based, so DST never shifts it), or null. */
export function dayNumber(date: string): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(date);
  if (!match) return null;
  const t = Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return Number.isFinite(t) ? Math.round(t / DAY_MS) : null;
}

/** YYYY-MM-DD of a day number. */
export function dayString(day: number): string {
  return new Date(day * DAY_MS).toISOString().slice(0, 10);
}

/** Local calendar day number of a timestamp. */
export function localDay(ms: number): number | null {
  return dayNumber(toLocalDateStr(new Date(ms)));
}

/** Day number of the Sunday that opens this day's week (1970-01-01 was a Thursday). */
export function weekStartDay(day: number): number {
  return day - ((((day + 4) % 7) + 7) % 7);
}

/** ISO instant of a calendar day's local midnight. */
export function localMidnightIso(day: number): string {
  const [y, m, d] = dayString(day).split('-').map(Number);
  return new Date(y ?? 1970, (m ?? 1) - 1, d ?? 1).toISOString();
}
