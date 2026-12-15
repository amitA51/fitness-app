// ============================================================================
// COACH PLATFORM — per-client activity, fatigue & 7-day adherence (pure)
// ============================================================================

import { toLocalDateStr } from '../../utils/dateUtils';
import {
  ATTENTION_AFTER_DAYS,
  type ClientAnalytics,
  type ClientOverviewRow,
  type ClientStatusLevel,
  DAY_MS,
  type DayAdherence,
  type FatigueSignals,
  HIGH_RPE_MIN_SESSIONS,
  HIGH_RPE_THRESHOLD,
  INACTIVE_AFTER_DAYS,
  RECENT_RPE_WINDOW_DAYS,
  type RosterSummary,
  type SessionActivity,
  type StatusDotShape,
  VOLUME_DROP_THRESHOLD_PERCENT,
  localDay,
} from './coachAnalyticsTypes';
import { extractSessionAvgRpe } from './sessionRpe';

const WEEK_MS = 7 * DAY_MS;

/** Resolve a session's mean RPE from precomputed `avgRpe` or its `exercises` sets. */
export function sessionAvgRpe(
  session: Pick<SessionActivity, 'startTime'> & Partial<SessionActivity>
): number | null {
  if (typeof session.avgRpe === 'number' && Number.isFinite(session.avgRpe) && session.avgRpe > 0) {
    return session.avgRpe;
  }
  if (Array.isArray(session.exercises)) {
    return extractSessionAvgRpe(session.exercises);
  }
  return null;
}

/** Finalize fatigue signals from collected recent RPE candidates and 2-week volumes. */
export function finalizeFatigueSignals(
  recentRpeCandidates: readonly { t: number; rpe: number }[],
  currWeekVolume: number,
  prevWeekVolume: number
): FatigueSignals {
  const sorted = [...recentRpeCandidates].sort((a, b) => b.t - a.t);
  const latest = sorted.slice(0, HIGH_RPE_MIN_SESSIONS);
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
  const rpeWindowMs = RECENT_RPE_WINDOW_DAYS * DAY_MS;

  for (const s of sessions) {
    const t = new Date(s.startTime).getTime();
    if (!Number.isFinite(t) || t > now) continue;

    const vol =
      typeof s.totalVolume === 'number' && Number.isFinite(s.totalVolume) ? s.totalVolume : 0;
    const weeksAgo = Math.floor((now - t) / WEEK_MS);
    if (weeksAgo === 0) currWeekVolume += vol;
    else if (weeksAgo === 1) prevWeekVolume += vol;

    if (now - t <= rpeWindowMs) {
      const rpe = sessionAvgRpe(s);
      if (rpe !== null) recentRpeCandidates.push({ t, rpe });
    }
  }

  return finalizeFatigueSignals(recentRpeCandidates, currWeekVolume, prevWeekVolume);
}

/** Derive activity/adherence and fatigue signals from a client's sessions in one pass. */
export function computeClientAnalytics(
  sessions: SessionActivity[],
  inactiveDays = INACTIVE_AFTER_DAYS,
  now: number = Date.now()
): ClientAnalytics {
  const cutoff7 = now - WEEK_MS;
  const cutoff14 = now - 2 * WEEK_MS;
  const rpeWindowMs = RECENT_RPE_WINDOW_DAYS * DAY_MS;

  let lastTs: number | null = null;
  let sessionsLast7 = 0;
  let sessionsPrev7 = 0;
  const volumeByWeek: [number, number, number, number] = [0, 0, 0, 0];
  const recentRpeCandidates: Array<{ t: number; rpe: number }> = [];

  for (const s of sessions) {
    const t = new Date(s.startTime).getTime();
    if (!Number.isFinite(t)) continue;

    if (t > cutoff7) sessionsLast7 += 1;
    else if (t > cutoff14) sessionsPrev7 += 1;

    // The last workout that already happened. The roster ignores a session
    // stamped ahead of now (a trainee clock running fast), so this does too.
    if (t > now) continue;
    if (lastTs === null || t > lastTs) lastTs = t;

    const vol =
      typeof s.totalVolume === 'number' && Number.isFinite(s.totalVolume) ? s.totalVolume : 0;
    const weeksAgo = Math.floor((now - t) / WEEK_MS);
    if (weeksAgo >= 0 && weeksAgo < 4) {
      volumeByWeek[3 - weeksAgo] = (volumeByWeek[3 - weeksAgo] ?? 0) + vol;
    }

    if (now - t <= rpeWindowMs) {
      const rpe = sessionAvgRpe(s);
      if (rpe !== null) recentRpeCandidates.push({ t, rpe });
    }
  }

  // CALENDAR days — the roster's count (computeRosterStanding), so CoachHome's
  // "ללא אימון N ימים" and the roster's reason give the same N. Monday evening
  // to Wednesday morning is 2, not the 1 that whole 24-hour periods give.
  const today = localDay(now);
  const lastDay = lastTs === null ? null : localDay(lastTs);
  const daysSinceActivity =
    today === null || lastDay === null ? null : Math.max(0, today - lastDay);

  // Same day thresholds as the roster's idle rules (classifyStanding).
  let level: ClientStatusLevel;
  if (lastTs === null) level = 'new';
  else if (daysSinceActivity !== null && daysSinceActivity >= inactiveDays) level = 'inactive';
  else if (daysSinceActivity !== null && daysSinceActivity >= ATTENTION_AFTER_DAYS)
    level = 'at_risk';
  else level = 'active';

  const fatigue = finalizeFatigueSignals(recentRpeCandidates, volumeByWeek[3], volumeByWeek[2]);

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
  // Build the 7-day window (oldest → newest, ending today in local time) and index by date.
  const days: DayAdherence[] = [];
  const dayMap = new Map<string, DayAdherence>();
  for (let i = 6; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
    const entry: DayAdherence = {
      date: toLocalDateStr(d),
      weekday: d.getDay(),
      sessions: 0,
      calories: null,
      targetCalories,
      scheduled: 0,
      completedScheduled: 0,
    };
    days.push(entry);
    dayMap.set(entry.date, entry);
  }

  // Count sessions by local date of startTime.
  for (const s of sessions) {
    if (!s.startTime) continue;
    const d = new Date(s.startTime);
    if (!Number.isFinite(d.getTime())) continue;
    const day = dayMap.get(toLocalDateStr(d));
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
