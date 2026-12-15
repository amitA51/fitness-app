// ============================================================================
// COACH PLATFORM — roster standing: on track / needs attention / at risk (pure)
// ============================================================================
// The first thing a coach reads every morning. Every bucket carries its REASON
// in plain Hebrew, because a coach acts on the reason, not on the colour.
//
// Adherence = scheduled workouts completed ÷ scheduled workouts whose day has
// passed, over the trailing 7 and 30 days (today excluded: today's plan is not
// missed yet — the same window as the "missed this week" signal). A trainee
// with nothing scheduled has NO adherence (null), never 0%.
//
// A scheduled workout counts as completed when its row is `done` (marked by
// the coach, or linked), OR the trainee logged a session that day, OR a
// session on another day of the same Sunday–Saturday week that no other
// scheduled workout used. One session fulfils at most one scheduled workout.

import { attentionRank, finalizeFatigueSignals, sessionAvgRpe } from './coachAnalyticsActivity';
import {
  ATTENTION_AFTER_DAYS,
  AT_RISK_BELOW_PERCENT,
  type Adherence,
  DAY_MS,
  DROP_MIN_MISSED,
  DROP_POINTS,
  HIGH_RPE_THRESHOLD,
  INACTIVE_AFTER_DAYS,
  MIN_DUE_FOR_RATE,
  ON_TRACK_FROM_PERCENT,
  PROGRAM_ENDING_DAYS,
  RECENT_RPE_WINDOW_DAYS,
  type RosterBucket,
  type RosterEntry,
  type RosterStanding,
  type ScheduleEntry,
  type SessionActivity,
  type StandingSignals,
  type StatusDotShape,
  VOLUME_DROP_THRESHOLD_PERCENT,
  dayNumber,
  localDay,
  weekStartDay,
} from './coachAnalyticsTypes';

const WEEK_MS = 7 * DAY_MS;

function matchScheduledWorkoutsFromCounts(
  schedule: readonly ScheduleEntry[],
  sessionsByDay: Map<number, number>,
  today: number | null
): boolean[] {
  const completed = schedule.map(() => false);
  if (today === null) return completed;

  const takeSession = (day: number): boolean => {
    const left = sessionsByDay.get(day) ?? 0;
    if (left === 0) return false;
    sessionsByDay.set(day, left - 1);
    return true;
  };

  const byWeek = new Map<number, Array<{ index: number; day: number }>>();
  for (let index = 0; index < schedule.length; index++) {
    const row = schedule[index];
    if (!row) continue;
    const day = dayNumber(row.scheduledDate);
    if (day === null || day > today) continue;
    const week = weekStartDay(day);
    let rows = byWeek.get(week);
    if (!rows) {
      rows = [];
      byWeek.set(week, rows);
    }
    rows.push({ index, day });
  }

  for (const [week, rows] of byWeek) {
    rows.sort((a, b) => a.day - b.day || a.index - b.index);
    // 1. Marked done: complete, and it uses that day's session if there is one.
    const open: Array<{ index: number; day: number }> = [];
    for (const r of rows) {
      if (schedule[r.index]?.status === 'done') {
        completed[r.index] = true;
        takeSession(r.day);
      } else {
        open.push(r);
      }
    }
    // 2. A session the same day.
    const unmatched: Array<{ index: number; day: number }> = [];
    for (const r of open) {
      if (takeSession(r.day)) {
        completed[r.index] = true;
      } else {
        unmatched.push(r);
      }
    }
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
  const today = localDay(now);
  if (today === null) return schedule.map(() => false);

  const sessionsByDay = new Map<number, number>();
  for (const s of sessions) {
    const t = new Date(s.startTime).getTime();
    if (!Number.isFinite(t) || t > now) continue;
    const day = localDay(t);
    if (day !== null) sessionsByDay.set(day, (sessionsByDay.get(day) ?? 0) + 1);
  }
  return matchScheduledWorkoutsFromCounts(schedule, sessionsByDay, today);
}

const toAdherence = (due: number, completed: number): Adherence => ({
  due,
  completed,
  percent: due === 0 ? null : Math.round((completed / due) * 100),
});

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
    const startDay = today - days;
    for (let i = 0; i < schedule.length; i++) {
      const row = schedule[i];
      if (!row) continue;
      const day = dayNumber(row.scheduledDate);
      if (day === null || day < startDay || day >= today) continue;
      due += 1;
      if (completed[i]) done += 1;
    }
  }
  return toAdherence(due, done);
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
  let programEnd: string | null = null;
  let maxAnyDate: string | null = null;
  for (const row of schedule) {
    if (maxAnyDate === null || row.scheduledDate > maxAnyDate) maxAnyDate = row.scheduledDate;
    if (row.assignmentId && (programEnd === null || row.scheduledDate > programEnd)) {
      programEnd = row.scheduledDate;
    }
  }
  if (programEnd === null) return null;
  if (maxAnyDate !== null && maxAnyDate > programEnd) return null;
  const endDay = dayNumber(programEnd);
  const today = localDay(now);
  if (endDay === null || today === null || endDay < today) return null;
  return endDay - today;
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
  const today = localDay(now);
  const rpeWindowMs = RECENT_RPE_WINDOW_DAYS * DAY_MS;

  // Single pass over sessions: last timestamp, per-day counts for schedule
  // matching, 2-week volume totals, and recent RPE candidates.
  let last: number | null = null;
  const sessionsByDay = new Map<number, number>();
  let currWeekVolume = 0;
  let prevWeekVolume = 0;
  const recentRpeCandidates: Array<{ t: number; rpe: number }> = [];

  for (const s of input.sessions) {
    const t = new Date(s.startTime).getTime();
    if (!Number.isFinite(t) || t > now) continue;
    if (last === null || t > last) last = t;

    if (today !== null) {
      const day = localDay(t);
      if (day !== null) sessionsByDay.set(day, (sessionsByDay.get(day) ?? 0) + 1);
    }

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

  const joined = input.joinedAt ? new Date(input.joinedAt).getTime() : Number.NaN;
  // CALENDAR days (Monday evening → Wednesday = 2), so the reason's "אתמול" /
  // "לפני יומיים" means the day the coach thinks of, not 24-hour periods.
  const sinceDay =
    last !== null ? localDay(last) : Number.isFinite(joined) ? localDay(joined) : null;
  const completed = matchScheduledWorkoutsFromCounts(input.schedule, sessionsByDay, today);

  // Single pass over schedule: 7-day & 30-day adherence + program end bounds.
  let due7 = 0;
  let done7 = 0;
  let due30 = 0;
  let done30 = 0;
  let programEnd: string | null = null;
  let maxAnyDate: string | null = null;
  const start7 = today !== null ? today - 7 : null;
  const start30 = today !== null ? today - 30 : null;

  for (let i = 0; i < input.schedule.length; i++) {
    const row = input.schedule[i];
    if (!row) continue;
    if (maxAnyDate === null || row.scheduledDate > maxAnyDate) maxAnyDate = row.scheduledDate;
    if (row.assignmentId && (programEnd === null || row.scheduledDate > programEnd)) {
      programEnd = row.scheduledDate;
    }
    if (today !== null && start7 !== null && start30 !== null) {
      const day = dayNumber(row.scheduledDate);
      if (day !== null && day >= start30 && day < today) {
        due30 += 1;
        if (completed[i]) done30 += 1;
        if (day >= start7) {
          due7 += 1;
          if (completed[i]) done7 += 1;
        }
      }
    }
  }

  const adherence7 = toAdherence(due7, done7);
  const adherence30 = toAdherence(due30, done30);
  let endsIn: number | null = null;
  if (programEnd !== null && (maxAnyDate === null || maxAnyDate <= programEnd)) {
    const endDay = dayNumber(programEnd);
    if (endDay !== null && today !== null && endDay >= today) {
      endsIn = endDay - today;
    }
  }

  const fatigue = finalizeFatigueSignals(recentRpeCandidates, currWeekVolume, prevWeekVolume);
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
    programEnd,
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
