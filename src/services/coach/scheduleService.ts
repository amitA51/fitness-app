// ============================================================================
// COACH PLATFORM — Weekly schedule service (public.workout_schedule)
// ============================================================================
// A coach plans concrete dated workouts for a trainee; the trainee sees today's
// plan and can start it. Online-only (requireClient()), RLS-gated: owner sees
// own rows, a coach sees rows of clients they are an ACTIVE coach of. Coach
// writes stamp `updated_by` and best-effort writeAudit. Schedule rows are NOT
// part of the local-first sync, so deletes are a hard delete (no tombstone).

import { readStoredAuthSession } from '../../lib/supabase';
import { logger } from '../../utils/logger';
import {
  GUEST_OWNER,
  UNKNOWN_OWNER,
  isTransientError,
  queueMutation,
  resolveQueueOwner,
} from '../offlineQueue';
import { getCurrentUser } from '../supabaseAuth';
import { writeAudit } from './auditService';
import type { ScheduleEntry } from './coachAnalytics';
import { requireClient } from './mappers';

const TABLE = 'workout_schedule';
const CONFLICT_KEY = 'user_id,scheduled_date,template_id';
const MS_PER_DAY = 86_400_000;

export type ScheduleStatus = 'planned' | 'done' | 'skipped';

export interface ScheduledWorkout {
  id: string;
  coachId: string | null;
  userId: string;
  templateId: string | null;
  assignmentId: string | null;
  /** Local calendar date in YYYY-MM-DD format. */
  scheduledDate: string;
  title: string | null;
  status: ScheduleStatus;
  sessionId: string | null;
  completedAt: string | null;
  createdAt?: string;
  updatedAt?: string;
}

type Row = Record<string, unknown>;

/** Map a snake_case workout_schedule row to the camelCase domain shape. */
export const toScheduledWorkout = (r: Row): ScheduledWorkout => ({
  id: r.id as string,
  coachId: (r.coach_id as string | null) ?? null,
  userId: r.user_id as string,
  templateId: (r.template_id as string | null) ?? null,
  assignmentId: (r.assignment_id as string | null) ?? null,
  scheduledDate: r.scheduled_date as string,
  title: (r.title as string | null) ?? null,
  status: ((r.status as ScheduleStatus) ?? 'planned') as ScheduleStatus,
  sessionId: (r.session_id as string | null) ?? null,
  completedAt: (r.completed_at as string | null) ?? null,
  createdAt: r.created_at as string | undefined,
  updatedAt: r.updated_at as string | undefined,
});

// ---- helpers ---------------------------------------------------------------

/** Build a local YYYY-MM-DD string without UTC conversion (avoids timezone bug). */
function toLocalDateString(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/** Today's local calendar date (YYYY-MM-DD). */
function todayLocal(now: Date = new Date()): string {
  return toLocalDateString(now);
}

/** Add `days` whole days to a YYYY-MM-DD string and return YYYY-MM-DD. */
function addDays(dateStr: string, days: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const base = new Date(y ?? 1970, (m ?? 1) - 1, d ?? 1);
  base.setDate(base.getDate() + days);
  return toLocalDateString(base);
}

// ============================================================================
// COACH FUNCTIONS (write path — stamp updated_by + audit)
// ============================================================================

/** Schedule a single dated workout for a client. */
export const scheduleWorkout = async (
  clientId: string,
  input: {
    templateId: string | null;
    scheduledDate: string;
    title?: string | null;
    assignmentId?: string | null;
  }
): Promise<{ error: string | null; id?: string }> => {
  let db: ReturnType<typeof requireClient>;
  try {
    db = requireClient();
  } catch (e) {
    return { error: e instanceof Error ? e.message : 'offline' };
  }

  const coach = await getCurrentUser();
  const { data, error } = await db
    .from(TABLE)
    .insert({
      coach_id: coach?.id ?? null,
      user_id: clientId,
      template_id: input.templateId ?? null,
      assignment_id: input.assignmentId ?? null,
      scheduled_date: input.scheduledDate,
      title: input.title?.trim() || null,
      status: 'planned',
      updated_by: coach?.id ?? null,
    })
    .select('id')
    .single();

  if (error) {
    logger.db.error('scheduleWorkout failed', error);
    return { error: error.message };
  }

  const id = (data as { id: string } | null)?.id;
  await writeAudit({
    subjectUserId: clientId,
    tableName: TABLE,
    action: 'schedule_workout',
    rowId: id ?? null,
  }).catch(() => undefined);
  return { error: null, id };
};

/**
 * Expand a weekly day-map into concrete dated rows and upsert them.
 * `weekStart` is the Sunday (or any anchor) the `weekday` offsets are relative
 * to. Upsert on the (user_id, scheduled_date, template_id) conflict key keeps
 * re-runs idempotent (no duplicate rows when a coach re-applies a week).
 */
export const scheduleProgramWeek = async (
  clientId: string,
  input: {
    assignmentId?: string | null;
    weekStart: string;
    dayMap: Array<{ templateId: string; name: string; weekday: number }>;
    weeks?: number;
  }
): Promise<{ error: string | null; count: number }> => {
  let db: ReturnType<typeof requireClient>;
  try {
    db = requireClient();
  } catch (e) {
    return { error: e instanceof Error ? e.message : 'offline', count: 0 };
  }

  const weeks = Math.max(1, input.weeks ?? 1);
  const coach = await getCurrentUser();

  const rows: Array<Record<string, unknown>> = [];
  for (let w = 0; w < weeks; w++) {
    for (const entry of input.dayMap) {
      const offset = w * 7 + entry.weekday;
      rows.push({
        coach_id: coach?.id ?? null,
        user_id: clientId,
        template_id: entry.templateId,
        assignment_id: input.assignmentId ?? null,
        scheduled_date: addDays(input.weekStart, offset),
        title: entry.name?.trim() || null,
        status: 'planned',
        updated_by: coach?.id ?? null,
      });
    }
  }

  if (rows.length === 0) return { error: null, count: 0 };

  const { error } = await db.from(TABLE).upsert(rows, { onConflict: CONFLICT_KEY });
  if (error) {
    logger.db.error('scheduleProgramWeek failed', error);
    return { error: error.message, count: 0 };
  }

  await writeAudit({
    subjectUserId: clientId,
    tableName: TABLE,
    action: 'schedule_program_week',
    rowId: null,
  }).catch(() => undefined);
  return { error: null, count: rows.length };
};

/** Patch a scheduled workout (date / template / status / title). */
export const updateScheduledWorkout = async (
  id: string,
  patch: {
    scheduledDate?: string;
    templateId?: string | null;
    status?: ScheduleStatus;
    title?: string | null;
  }
): Promise<{ error: string | null }> => {
  let db: ReturnType<typeof requireClient>;
  try {
    db = requireClient();
  } catch (e) {
    return { error: e instanceof Error ? e.message : 'offline' };
  }

  const coach = await getCurrentUser();
  const update: Record<string, unknown> = { updated_by: coach?.id ?? null };
  if (patch.scheduledDate !== undefined) update.scheduled_date = patch.scheduledDate;
  if (patch.templateId !== undefined) update.template_id = patch.templateId;
  if (patch.title !== undefined) update.title = patch.title?.trim() || null;
  if (patch.status !== undefined) {
    update.status = patch.status;
    update.completed_at = patch.status === 'done' ? new Date().toISOString() : null;
  }

  const { data, error } = await db
    .from(TABLE)
    .update(update)
    .eq('id', id)
    .select('user_id')
    .single();
  if (error) {
    logger.db.error('updateScheduledWorkout failed', error);
    return { error: error.message };
  }

  // audit_log.subject_user_id is a NOT NULL FK, so an empty subject would
  // silently reject the audit insert. Use the row's owner; skip if unresolved.
  const subjectUserId = (data as { user_id: string } | null)?.user_id;
  if (subjectUserId) {
    await writeAudit({
      subjectUserId,
      tableName: TABLE,
      action: 'update_scheduled_workout',
      rowId: id,
    }).catch(() => undefined);
  }
  return { error: null };
};

/** Hard-delete a scheduled workout (schedule rows are not in local-first sync). */
export const deleteScheduledWorkout = async (id: string): Promise<{ error: string | null }> => {
  let db: ReturnType<typeof requireClient>;
  try {
    db = requireClient();
  } catch (e) {
    return { error: e instanceof Error ? e.message : 'offline' };
  }

  // Resolve the row's owner BEFORE deleting — after the delete the row is gone,
  // and audit_log.subject_user_id is a NOT NULL FK (an empty subject is rejected).
  const { data: owner } = await db.from(TABLE).select('user_id').eq('id', id).single();
  const subjectUserId = (owner as { user_id: string } | null)?.user_id;

  const { error } = await db.from(TABLE).delete().eq('id', id);
  if (error) {
    logger.db.error('deleteScheduledWorkout failed', error);
    return { error: error.message };
  }

  if (subjectUserId) {
    await writeAudit({
      subjectUserId,
      tableName: TABLE,
      action: 'delete_scheduled_workout',
      rowId: id,
    }).catch(() => undefined);
  }
  return { error: null };
};

/** Coach read: a client's schedule over an inclusive [fromDate, toDate] window. */
export const getClientSchedule = async (
  clientId: string,
  fromDate: string,
  toDate: string,
  opts?: { throwOnError?: boolean }
): Promise<ScheduledWorkout[]> => {
  let db: ReturnType<typeof requireClient>;
  try {
    db = requireClient();
  } catch (e) {
    if (opts?.throwOnError) throw e;
    return [];
  }

  const { data, error } = await db
    .from(TABLE)
    .select('*')
    .eq('user_id', clientId)
    .gte('scheduled_date', fromDate)
    .lte('scheduled_date', toDate)
    .order('scheduled_date', { ascending: true });

  if (error) {
    logger.db.error('getClientSchedule failed', error);
    // throwOnError lets aggregates distinguish a fetch failure from no data.
    if (opts?.throwOnError) throw new Error(error.message);
    return [];
  }
  return (data ?? []).map(toScheduledWorkout);
};

/** Per-client planned/done split of today's scheduled workouts. */
export interface TodayScheduleCount {
  planned: number;
  done: number;
}

/** Per-client planned workouts of the trailing week that were not done. */
export interface WeekScheduleCount {
  /** Workouts the coach planned for the last 7 days, today excluded. */
  planned: number;
  /** Of those, how many are done (the roster's matching rule). */
  done: number;
  /** planned − done: their day passed and no session fulfilled them. */
  missed: number;
}

// getScheduledTodayByClient / getWeekScheduleByClient live in coachAnalytics:
// "done" needs the trainee's sessions and the roster's matching rule
// (matchScheduledWorkouts), and importing that here would close an import
// cycle (coachAnalytics already imports this module).

/** Rows per schedule page — Supabase's default PostgREST `max_rows`. */
const SCHEDULE_PAGE = 1000;
/** Hard stop for the page loop (20k rows). */
const SCHEDULE_MAX_PAGES = 20;

/**
 * Coach read: every schedule row of the given clients from `fromDate` on
 * (future included — the program end needs it), grouped by client. Paged so a
 * big roster is never cut at the server's row cap. RLS limits rows to the
 * coach's active clients. THROWS on a db error: a failed read must not render
 * the roster as all calm.
 */
export async function getClientsScheduleSince(
  clientIds: readonly string[],
  fromDate: string
): Promise<Record<string, ScheduleEntry[]>> {
  const grouped: Record<string, ScheduleEntry[]> = {};
  if (clientIds.length === 0) return grouped;
  const db = requireClient();
  for (let page = 0; page < SCHEDULE_MAX_PAGES; page++) {
    const start = page * SCHEDULE_PAGE;
    const { data, error } = await db
      .from(TABLE)
      .select('id, user_id, scheduled_date, status, assignment_id')
      .in('user_id', [...clientIds])
      .gte('scheduled_date', fromDate)
      .order('scheduled_date', { ascending: true })
      .order('id', { ascending: true })
      .range(start, start + SCHEDULE_PAGE - 1);
    if (error) {
      logger.db.error('getClientsScheduleSince failed', error);
      throw new Error(error.message);
    }
    const rows = (data ?? []) as Array<{
      user_id: string;
      scheduled_date: string;
      status: string;
      assignment_id: string | null;
    }>;
    for (const r of rows) {
      const list = grouped[r.user_id] ?? [];
      list.push({
        scheduledDate: r.scheduled_date,
        status: r.status,
        assignmentId: r.assignment_id ?? null,
      });
      grouped[r.user_id] = list;
    }
    if (rows.length < SCHEDULE_PAGE) break;
  }
  return grouped;
}

// ============================================================================
// TRAINEE FUNCTIONS (RLS scopes user_id to self)
// ============================================================================

/** Trainee read: own schedule over an inclusive [fromDate, toDate] window. */
export const getMySchedule = async (
  fromDate: string,
  toDate: string
): Promise<ScheduledWorkout[]> => {
  let db: ReturnType<typeof requireClient>;
  try {
    db = requireClient();
  } catch {
    return [];
  }

  const user = await getCurrentUser();
  if (!user) return [];

  const { data, error } = await db
    .from(TABLE)
    .select('*')
    .eq('user_id', user.id)
    .gte('scheduled_date', fromDate)
    .lte('scheduled_date', toDate)
    .order('scheduled_date', { ascending: true });

  if (error) {
    logger.db.error('getMySchedule failed', error);
    return [];
  }
  return (data ?? []).map(toScheduledWorkout);
};

/** Trainee read: today's scheduled workouts (local date). */
export const getTodaysScheduledWorkouts = async (
  now: Date = new Date()
): Promise<ScheduledWorkout[]> => {
  const today = todayLocal(now);
  return getMySchedule(today, today);
};

/** Trainee write: mark a scheduled row done/skipped (sets completed_at on done). */
export const markScheduleStatus = async (
  id: string,
  status: 'done' | 'skipped',
  sessionId?: string | null
): Promise<{ error: string | null }> => {
  let db: ReturnType<typeof requireClient>;
  try {
    db = requireClient();
  } catch (e) {
    return { error: e instanceof Error ? e.message : 'offline' };
  }

  const user = await getCurrentUser();
  const update: Record<string, unknown> = {
    status,
    completed_at: status === 'done' ? new Date().toISOString() : null,
    session_id: sessionId ?? null,
    updated_by: user?.id ?? null,
  };

  let query = db.from(TABLE).update(update).eq('id', id);
  // Defense-in-depth ownership scoping (RLS already restricts to the owner).
  if (user?.id) query = query.eq('user_id', user.id);
  const { error } = await query;
  if (error) {
    logger.db.error('markScheduleStatus failed', error);
    return { error: error.message };
  }
  return { error: null };
};

/**
 * Trainee write: undo a skip — put a row the trainee skipped back to `planned`.
 * Scoped to `status = skipped`, so it can never reopen a workout that is done.
 * The owner policy `ws_owner_all` (20260608000100_workout_schedule.sql) already
 * lets the owner write any status on their own rows, so no migration is needed.
 */
export const undoScheduleSkip = async (id: string): Promise<{ error: string | null }> => {
  let db: ReturnType<typeof requireClient>;
  try {
    db = requireClient();
  } catch (e) {
    return { error: e instanceof Error ? e.message : 'offline' };
  }

  const user = await getCurrentUser();
  let query = db
    .from(TABLE)
    .update({
      status: 'planned',
      completed_at: null,
      session_id: null,
      updated_by: user?.id ?? null,
    })
    .eq('id', id)
    .eq('status', 'skipped');
  if (user?.id) query = query.eq('user_id', user.id);
  const { error } = await query;
  if (error) {
    logger.db.error('undoScheduleSkip failed', error);
    return { error: error.message };
  }
  return { error: null };
};

/**
 * What a schedule reconcile needs from a saved session. It is also the payload
 * of a queued `schedule:reconcile` mutation, keyed (deduped) by `id`.
 */
export interface ScheduleReconcileInput {
  /** The saved workout session's id. */
  id: string;
  templateId?: string | null;
  startTime?: string | null;
  status?: string;
  /**
   * When the workout was finished. Stamped on the first attempt, so a retry
   * that lands the next morning still records the real finish time.
   */
  completedAt?: string | null;
}

export type ScheduleReconcileOutcome =
  | 'not-applicable'
  | 'no-match'
  | 'already-done'
  | 'marked-done';

/** A PostgREST failure as an Error that keeps the code and HTTP status the queue classifies by. */
function reconcileError(error: { message?: string; code?: string }, status?: number): Error {
  return Object.assign(new Error(error.message || 'schedule reconcile failed'), {
    code: error.code,
    status,
  });
}

/**
 * Mark the coach-planned row this session fulfilled as `done`. THROWS on any
 * failure (no client, auth unable to answer, a db or network error), so the
 * offline queue can tell a transient failure from a refusal and retry it.
 *
 * The row: same templateId, planned, on the session's local date — or, when
 * there is none, the day before (a late-night workout that ran past midnight).
 * Idempotent: when any row in that window already carries this session id it
 * is left alone and nothing else is marked, so a retry after a success (or a
 * duplicate queue drain) never flips a second row. The update is also scoped
 * to `status = planned`, so a row the coach changed in the meantime is not
 * overwritten.
 */
export const reconcileScheduleForSession = async (
  session: ScheduleReconcileInput
): Promise<ScheduleReconcileOutcome> => {
  if (session.status !== 'completed' || !session.templateId) return 'not-applicable';

  const start = session.startTime ? new Date(session.startTime) : new Date();
  if (!Number.isFinite(start.getTime())) return 'not-applicable';
  const sessionDate = toLocalDateString(start);
  const dayBefore = toLocalDateString(new Date(start.getTime() - MS_PER_DAY));

  const db = requireClient();
  const user = await getCurrentUser();
  if (!user) {
    // Signed in on this device, but auth cannot answer right now (a token
    // refresh failing during an outage answers "no user"): not now, not never.
    if (readStoredAuthSession()?.user?.id) throw new Error('session could not be refreshed');
    return 'not-applicable';
  }

  const read = await db
    .from(TABLE)
    .select('*')
    .eq('user_id', user.id)
    .eq('template_id', session.templateId)
    .gte('scheduled_date', dayBefore)
    .lte('scheduled_date', sessionDate);
  if (read.error) throw reconcileError(read.error, read.status);

  const rows = ((read.data ?? []) as Row[])
    .map(toScheduledWorkout)
    .filter(
      (r) =>
        r.templateId === session.templateId &&
        (r.scheduledDate === sessionDate || r.scheduledDate === dayBefore)
    );
  if (rows.some((r) => r.sessionId === session.id)) return 'already-done';

  const planned = rows.filter((r) => r.status === 'planned');
  const match =
    planned.find((r) => r.scheduledDate === sessionDate) ??
    planned.find((r) => r.scheduledDate === dayBefore);
  if (!match) return 'no-match';

  const write = await db
    .from(TABLE)
    .update({
      status: 'done',
      completed_at: session.completedAt ?? new Date().toISOString(),
      session_id: session.id,
      updated_by: user.id,
    })
    .eq('id', match.id)
    .eq('user_id', user.id)
    .eq('status', 'planned');
  if (write.error) throw reconcileError(write.error, write.status);
  return 'marked-done';
};

/** True when the browser reports no connectivity. Unknown = online. */
function isDeviceOffline(): boolean {
  return typeof navigator !== 'undefined' && navigator.onLine === false;
}

/**
 * Reconcile the schedule after a workout session is saved (see
 * {@link reconcileScheduleForSession}). Never throws. When the attempt cannot
 * reach the server — no signal in the gym, a timeout, a 5xx — it is put on the
 * offline queue, which replays it on reconnect, on app start and every 90 s
 * until it lands. Without that, a workout finished offline stayed `planned`
 * and the coach saw a missed workout. A refusal (RLS, bad data) is logged and
 * not retried. Nothing is queued when nobody is signed in on this device.
 */
export const reconcileScheduleOnSessionSave = async (
  session: ScheduleReconcileInput
): Promise<void> => {
  try {
    if (session.status !== 'completed' || !session.templateId) return;
    const input: ScheduleReconcileInput = {
      id: session.id,
      templateId: session.templateId,
      startTime: session.startTime ?? null,
      status: session.status,
      completedAt: session.completedAt ?? new Date().toISOString(),
    };

    if (!isDeviceOffline()) {
      try {
        await reconcileScheduleForSession(input);
        return;
      } catch (e) {
        if (!isTransientError(e)) {
          logger.db.warn('reconcileScheduleOnSessionSave refused (non-fatal, not retried)', e);
          return;
        }
      }
    }

    const owner = await resolveQueueOwner();
    if (owner === GUEST_OWNER || owner === UNKNOWN_OWNER) return;
    await queueMutation('schedule:reconcile', input, { ownerId: owner });
  } catch (e) {
    logger.db.warn('reconcileScheduleOnSessionSave failed (non-fatal)', e);
  }
};
