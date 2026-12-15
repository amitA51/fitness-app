// ============================================================================
// COACH PLATFORM — per-client analytics facade (coach dashboard)
// ============================================================================
// Computes lightweight adherence/activity/standing/cardio/fatigue signals for
// trainees. Re-exports 100% of public types, constants, pure helpers, and
// Supabase-backed queries from the decomposed domain modules.

export {
  attentionRank,
  clientStatusMeta,
  computeClientAnalytics,
  computeFatigueSignals,
  computeWeekAdherence,
  summarizeRoster,
} from './coachAnalyticsActivity';
export { cardioLastWeeks, summarizeCardio } from './coachAnalyticsCardio';
export {
  getClientAnalytics,
  getClientWeekAdherence,
  getClientsOverview,
  getClientsRoster,
  getScheduledTodayByClient,
  getWeekScheduleByClient,
} from './coachAnalyticsQueries';
export {
  applyCheckInReadiness,
  bucketRank,
  classifyStanding,
  computeAdherence,
  computeRosterStanding,
  matchScheduledWorkouts,
  programEndDate,
  programEndsInDays,
  rosterBucketMeta,
} from './coachAnalyticsStanding';
export {
  AT_RISK_BELOW_PERCENT,
  ATTENTION_AFTER_DAYS,
  type Adherence,
  type CardioPeriodTotal,
  type ClientAnalytics,
  type ClientOverviewRow,
  type ClientsRosterOptions,
  type ClientStatusLevel,
  type DayAdherence,
  DROP_MIN_MISSED,
  DROP_POINTS,
  type FatigueSignals,
  HIGH_RPE_MIN_SESSIONS,
  HIGH_RPE_THRESHOLD,
  INACTIVE_AFTER_DAYS,
  MIN_DUE_FOR_RATE,
  ON_TRACK_FROM_PERCENT,
  PROGRAM_ENDING_DAYS,
  RECENT_RPE_WINDOW_DAYS,
  type RosterBucket,
  type RosterEntry,
  type RosterStanding,
  type RosterSummary,
  type ScheduleEntry,
  type SessionActivity,
  type StandingSignals,
  type StatusDotShape,
  VOLUME_DROP_THRESHOLD_PERCENT,
} from './coachAnalyticsTypes';
