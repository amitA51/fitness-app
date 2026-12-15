// ============================================================================
// COACH PLATFORM — Weekly schedule service (public.workout_schedule)
// ============================================================================
// A coach plans concrete dated workouts for a trainee; the trainee sees today's
// plan and can start it. Online-only (requireClient()), RLS-gated: owner sees
// own rows, a coach sees rows of clients they are an ACTIVE coach of. Coach
// writes stamp `updated_by` and best-effort writeAudit. Schedule rows are NOT
// part of the local-first sync, so deletes are a hard delete (no tombstone).

import { toLocalDateStr } from '../../utils/dateUtils';
import { logger } from '../../utils/logger';
import { getCurrentUser } from '../supabaseAuth';
import { writeAudit } from './auditService';
import type { ScheduleEntry } from './coachAnalyticsTypes';
import { requireClient } from './mappers';
import {
  SCHEDULE_TABLE,
  type ScheduleStatus,
  type ScheduledWorkout,
  type TodayScheduleCount,
  type WeekScheduleCount,
  toScheduledWorkout,
} from './scheduleTypes';

export {
  type ScheduleReconcileInput,
  type ScheduleReconcileOutcome,
  reconcileScheduleForSession,
  reconcileScheduleOnSessionSave,
} from './scheduleReconcile';
export {
  type ScheduleStatus,
  type ScheduledWorkout,
  type TodayScheduleCount,
  type WeekScheduleCount,
  toScheduledWorkout,
};

const CONFLICT_KEY = 'user_id,scheduled_date,template_id';

// ---- helpers ---------------------------------------------------------------

/** Acquire a Supabase client or return an error string without throwing. */
function tryRequireClient():
  | { db: ReturnType<typeof requireClient>; error: null }
  | { db: null; error: string } {
  try {
    return { db: requireClient(), error: null };
  } catch (e) {
    return { db: null, error: e instanceof Error ? e.message : 'offline' };
  }
}

/** Add `days` whole days to a YYYY-MM-DD string and return YYYY-MM-DD. */
function addDays(dateStr: string, days: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const base = new Date(y ?? 1970, (m ?? 1) - 1, d ?? 1);
  base.setDate(base.getDate() + days);
  return toLocalDateStr(base);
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
  const client = tryRequireClient();
  if (!client.db) return { error: client.error };

  const coach = await getCurrentUser();
  const { data, error } = await client.db
    .from(SCHEDULE_TABLE)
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
    tableName: SCHEDULE_TABLE,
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
  const client = tryRequireClient();
  if (!client.db) return { error: client.error, count: 0 };

  if (input.dayMap.length === 0) return { error: null, count: 0 };

  const weeks = Math.max(1, input.weeks ?? 1);
  const coach = await getCurrentUser();
  const coachId = coach?.id ?? null;

  const rows: Array<Record<string, unknown>> = [];
  for (let w = 0; w < weeks; w++) {
    for (const entry of input.dayMap) {
      const offset = w * 7 + entry.weekday;
      rows.push({
        coach_id: coachId,
        user_id: clientId,
        template_id: entry.templateId,
        assignment_id: input.assignmentId ?? null,
        scheduled_date: addDays(input.weekStart, offset),
        title: entry.name?.trim() || null,
        status: 'planned',
        updated_by: coachId,
      });
    }
  }

  const { error } = await client.db.from(SCHEDULE_TABLE).upsert(rows, { onConflict: CONFLICT_KEY });
  if (error) {
    logger.db.error('scheduleProgramWeek failed', error);
    return { error: error.message, count: 0 };
  }

  await writeAudit({
    subjectUserId: clientId,
    tableName: SCHEDULE_TABLE,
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
  const client = tryRequireClient();
  if (!client.db) return { error: client.error };

  const coach = await getCurrentUser();
  const update: Record<string, unknown> = { updated_by: coach?.id ?? null };
  if (patch.scheduledDate !== undefined) update.scheduled_date = patch.scheduledDate;
  if (patch.templateId !== undefined) update.template_id = patch.templateId;
  if (patch.title !== undefined) update.title = patch.title?.trim() || null;
  if (patch.status !== undefined) {
    update.status = patch.status;
    update.completed_at = patch.status === 'done' ? new Date().toISOString() : null;
  }

  const { data, error } = await client.db
    .from(SCHEDULE_TABLE)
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
      tableName: SCHEDULE_TABLE,
      action: 'update_scheduled_workout',
      rowId: id,
    }).catch(() => undefined);
  }
  return { error: null };
};

/** Hard-delete a scheduled workout (schedule rows are not in local-first sync). */
export const deleteScheduledWorkout = async (id: string): Promise<{ error: string | null }> => {
  const client = tryRequireClient();
  if (!client.db) return { error: client.error };

  // Resolve the row's owner BEFORE deleting — after the delete the row is gone,
  // and audit_log.subject_user_id is a NOT NULL FK (an empty subject is rejected).
  const { data: owner } = await client.db
    .from(SCHEDULE_TABLE)
    .select('user_id')
    .eq('id', id)
    .single();
  const subjectUserId = (owner as { user_id: string } | null)?.user_id;

  const { error } = await client.db.from(SCHEDULE_TABLE).delete().eq('id', id);
  if (error) {
    logger.db.error('deleteScheduledWorkout failed', error);
    return { error: error.message };
  }

  if (subjectUserId) {
    await writeAudit({
      subjectUserId,
      tableName: SCHEDULE_TABLE,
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
    .from(SCHEDULE_TABLE)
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
      .from(SCHEDULE_TABLE)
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
      let list = grouped[r.user_id];
      if (!list) {
        list = [];
        grouped[r.user_id] = list;
      }
      list.push({
        scheduledDate: r.scheduled_date,
        status: r.status,
        assignmentId: r.assignment_id ?? null,
      });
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
  const client = tryRequireClient();
  if (!client.db) return [];

  const user = await getCurrentUser();
  if (!user) return [];

  const { data, error } = await client.db
    .from(SCHEDULE_TABLE)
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
  const today = toLocalDateStr(now);
  return getMySchedule(today, today);
};

/** Trainee write: mark a scheduled row done/skipped (sets completed_at on done). */
export const markScheduleStatus = async (
  id: string,
  status: 'done' | 'skipped',
  sessionId?: string | null
): Promise<{ error: string | null }> => {
  const client = tryRequireClient();
  if (!client.db) return { error: client.error };

  const user = await getCurrentUser();
  const update: Record<string, unknown> = {
    status,
    completed_at: status === 'done' ? new Date().toISOString() : null,
    session_id: sessionId ?? null,
    updated_by: user?.id ?? null,
  };

  let query = client.db.from(SCHEDULE_TABLE).update(update).eq('id', id);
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
 */
export const undoScheduleSkip = async (id: string): Promise<{ error: string | null }> => {
  const client = tryRequireClient();
  if (!client.db) return { error: client.error };

  const user = await getCurrentUser();
  let query = client.db
    .from(SCHEDULE_TABLE)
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
