// ============================================================================
// COACH PLATFORM — coachApi readers (direct-to-Supabase trainee reads)
// ============================================================================
// Direct-to-Supabase reads of a TRAINEE's data, parameterized by clientId.
// RLS enforces that the caller is an ACTIVE coach of `clientId`.

import type { BodyWeightEntry, WorkoutSession, WorkoutTemplate } from '../../types';
import { logger } from '../../utils/logger';
import type { BodyMeasurement, NutritionLog, PersonalRecordRow } from '../supabaseSyncMappers';
import {
  toCanonicalBodyWeight,
  toCanonicalSession,
  toCanonicalTemplate,
} from '../supabaseSyncMappers';
import { requireClient } from './mappers';
import { extractSessionAvgRpe } from './sessionRpe';

export { extractSessionAvgRpe };

export const getClientSessions = async (
  clientId: string,
  limit = 100,
  opts?: { throwOnError?: boolean }
): Promise<WorkoutSession[]> => {
  const supabase = requireClient();
  // `exercises` carries cardio too (time/distance per set). `status` is NOT
  // selected: its column ships in 20260728120000_workout_sessions_status_template,
  // which may not be live yet — toCanonicalSession derives it from end_time.
  const { data, error } = await supabase
    .from('workout_sessions')
    .select(
      'id, title, date, start_time, end_time, duration, exercises, total_volume, notes, created_at, updated_at'
    )
    .eq('user_id', clientId)
    .is('deleted_at', null)
    .order('start_time', { ascending: false })
    .limit(limit);
  if (error) {
    logger.db.error('getClientSessions failed', error);
    // throwOnError lets aggregates (e.g. week adherence) distinguish a fetch
    // failure from a genuinely empty result instead of rendering fake zeros.
    if (opts?.throwOnError) throw new Error(error.message);
    return [];
  }
  return (data ?? []).map((r) =>
    toCanonicalSession({
      id: r.id,
      title: r.title,
      date: r.date,
      startTime: r.start_time,
      endTime: r.end_time,
      duration: r.duration,
      exercises: r.exercises ?? [],
      totalVolume: r.total_volume,
      notes: r.notes,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    })
  );
};

/** One workout of a client, as the roster signals need it. */
export interface ClientActivity {
  startTime: string;
  totalVolume: number;
  /** Mean working-set RPE for the session, when any completed working sets logged RPE. */
  avgRpe?: number | null;
}

/**
 * PostgREST `or` filter: the session is a finished workout. Same rule as
 * `toCanonicalSession` — `status = 'completed'`, or no status (rows written
 * before the column existed, and coach-logged rows) with an end time. An
 * in-progress (`active`) or `cancelled` session is not a workout.
 */
export const COMPLETED_SESSION_FILTER =
  'status.eq.completed,and(status.is.null,end_time.not.is.null)';

/** Days of history the roster window reads: 30 days, back to that week's Sunday. */
export const ACTIVITY_WINDOW_DAYS = 36;
/** Rows per page — Supabase's default PostgREST `max_rows`. */
const SESSION_PAGE = 1000;
/** Hard stop for the page loop (20k rows). */
const SESSION_MAX_PAGES = 20;

interface CompletedSessionPageRow {
  user_id: string;
  start_time: string;
  total_volume: number | null;
  exercises?: unknown;
}

/**
 * Completed sessions of the given clients that started at or after `sinceIso`,
 * grouped by client, newest first. Every requested id gets a list, empty or
 * not. Paged, so a big roster is never cut at the server's row cap. RLS keeps
 * rows scoped to the coach's active links. THROWS on a db error.
 */
export const getClientsCompletedSessionsSince = async (
  clientIds: readonly string[],
  sinceIso: string,
  opts?: { includeRpe?: boolean }
): Promise<Record<string, ClientActivity[]>> => {
  const grouped: Record<string, ClientActivity[]> = {};
  for (const id of clientIds) grouped[id] = [];
  if (clientIds.length === 0) return grouped;
  const supabase = requireClient();
  const columns = opts?.includeRpe
    ? ('user_id, start_time, total_volume, exercises' as const)
    : ('user_id, start_time, total_volume' as const);
  for (let page = 0; page < SESSION_MAX_PAGES; page++) {
    const start = page * SESSION_PAGE;
    const { data, error } = await supabase
      .from('workout_sessions')
      .select(columns)
      .in('user_id', [...clientIds])
      .is('deleted_at', null)
      .gte('start_time', sinceIso)
      .or(COMPLETED_SESSION_FILTER)
      .order('start_time', { ascending: false })
      .order('id', { ascending: true })
      .range(start, start + SESSION_PAGE - 1);
    if (error) {
      logger.db.error('getClientsCompletedSessionsSince failed', error);
      throw new Error(error.message);
    }
    const rows = (data ?? []) as unknown as CompletedSessionPageRow[];
    for (const row of rows) {
      let list = grouped[row.user_id];
      if (!list) {
        list = [];
        grouped[row.user_id] = list;
      }
      const avgRpe = opts?.includeRpe ? extractSessionAvgRpe(row.exercises) : null;
      list.push({
        startTime: row.start_time,
        totalVolume: row.total_volume ?? 0,
        ...(avgRpe !== null ? { avgRpe } : {}),
      });
    }
    if (rows.length < SESSION_PAGE) break;
  }
  return grouped;
};

/** The newest completed session of one client that started before `beforeIso`, or null. */
const getLastCompletedSessionBefore = async (
  clientId: string,
  beforeIso: string
): Promise<ClientActivity | null> => {
  const supabase = requireClient();
  const { data, error } = await supabase
    .from('workout_sessions')
    .select('start_time, total_volume')
    .eq('user_id', clientId)
    .is('deleted_at', null)
    .lt('start_time', beforeIso)
    .or(COMPLETED_SESSION_FILTER)
    .order('start_time', { ascending: false })
    .limit(1);
  if (error) {
    logger.db.error('getLastCompletedSessionBefore failed', error);
    throw new Error(error.message);
  }
  const row = (data ?? [])[0] as { start_time: string; total_volume: number | null } | undefined;
  return row ? { startTime: row.start_time, totalVolume: row.total_volume ?? 0 } : null;
};

/**
 * Batched activity fetch for the coach overview and roster: the completed
 * sessions of the last ACTIVITY_WINDOW_DAYS (local midnight) for ALL clients in
 * one paged read (no N+1; reduces working-set RPE to a single `avgRpe` number
 * and discards raw exercises JSON immediately). A client with no workout in
 * that window gets their single last workout appended from a one-row read, so
 * "ללא אימון 60 ימים" still reads 60 and not "never". Grouped by clientId,
 * newest first. THROWS on a db error: an empty map would render the whole
 * roster as "all calm".
 */
export const getClientsActivity = async (
  clientIds: string[],
  now: number = Date.now()
): Promise<Record<string, ClientActivity[]>> => {
  if (clientIds.length === 0) return {};
  const today = new Date(now);
  const sinceIso = new Date(
    today.getFullYear(),
    today.getMonth(),
    today.getDate() - ACTIVITY_WINDOW_DAYS
  ).toISOString();
  try {
    const grouped = await getClientsCompletedSessionsSince(clientIds, sinceIso, {
      includeRpe: true,
    });
    const idle = clientIds.filter((id) => (grouped[id]?.length ?? 0) === 0);
    if (idle.length > 0) {
      const last = await Promise.all(idle.map((id) => getLastCompletedSessionBefore(id, sinceIso)));
      for (let i = 0; i < idle.length; i++) {
        const id = idle[i];
        const row = last[i];
        if (id && row) grouped[id] = [row];
      }
    }
    return grouped;
  } catch (e) {
    logger.db.error('getClientsActivity failed', e);
    throw e instanceof Error ? e : new Error('clients_activity_failed');
  }
};

export const getClientTemplates = async (
  clientId: string,
  opts?: { throwOnError?: boolean }
): Promise<WorkoutTemplate[]> => {
  const supabase = requireClient();
  const { data, error } = await supabase
    .from('workout_templates')
    .select('id, name, description, exercises, created_at, updated_at')
    .eq('user_id', clientId)
    .is('deleted_at', null)
    .order('created_at', { ascending: false })
    .limit(200);
  if (error) {
    logger.db.error('getClientTemplates failed', error);
    // Throw by default (and whenever throwOnError: true) so callers like
    // ScheduleCalendar show their error UI instead of "no templates yet".
    if (opts?.throwOnError !== false) throw new Error(error.message);
    return [];
  }
  return (data ?? []).map((r) =>
    toCanonicalTemplate({
      id: r.id,
      name: r.name,
      description: r.description,
      exercises: r.exercises ?? [],
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    })
  );
};

export const getClientBodyWeight = async (
  clientId: string,
  opts?: { throwOnError?: boolean }
): Promise<BodyWeightEntry[]> => {
  const supabase = requireClient();
  // body_weight has a `notes` column (migration 20260608000500) that
  // upsertClientBodyWeight writes, so it is selected and mapped here.
  const { data, error } = await supabase
    .from('body_weight')
    .select('id, weight, date, notes, created_at, updated_at')
    .eq('user_id', clientId)
    .is('deleted_at', null)
    .order('date', { ascending: false })
    .limit(500);
  if (error) {
    logger.db.error('getClientBodyWeight failed', error);
    if (opts?.throwOnError) throw new Error(error.message);
    return [];
  }
  return (data ?? []).map((r) =>
    toCanonicalBodyWeight({
      id: r.id,
      weight: r.weight,
      date: r.date,
      notes: r.notes,
      createdAt: r.created_at,
    })
  );
};

export const getClientPRs = async (
  clientId: string,
  opts?: { throwOnError?: boolean }
): Promise<PersonalRecordRow[]> => {
  const supabase = requireClient();
  const { data, error } = await supabase
    .from('personal_records')
    .select(
      'id, exercise_id, exercise_name, weight, reps, date, record_type, created_at, updated_at'
    )
    .eq('user_id', clientId)
    .is('deleted_at', null)
    .order('date', { ascending: false })
    .limit(500);
  if (error) {
    logger.db.error('getClientPRs failed', error);
    if (opts?.throwOnError) throw new Error(error.message);
    return [];
  }
  return (data ?? []).map((r) => ({
    id: r.id,
    exerciseId: r.exercise_id,
    exerciseName: r.exercise_name,
    weight: r.weight,
    reps: r.reps,
    date: r.date,
    recordType: r.record_type,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  }));
};

export const getClientNutrition = async (
  clientId: string,
  limit = 60,
  opts?: { throwOnError?: boolean }
): Promise<NutritionLog[]> => {
  const supabase = requireClient();
  const { data, error } = await supabase
    .from('nutrition_logs')
    .select('id, date, calories, protein, carbs, fat, meals, notes, created_at, updated_at')
    .eq('user_id', clientId)
    .is('deleted_at', null)
    .order('date', { ascending: false })
    .limit(limit);
  if (error) {
    logger.db.error('getClientNutrition failed', error);
    if (opts?.throwOnError) throw new Error(error.message);
    return [];
  }
  return (data ?? []).map((r) => ({
    id: r.id,
    date: r.date,
    calories: r.calories,
    protein: r.protein,
    carbs: r.carbs,
    fat: r.fat,
    meals: r.meals ?? [],
    notes: r.notes,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  }));
};

export const getClientMeasurements = async (
  clientId: string,
  opts?: { throwOnError?: boolean }
): Promise<BodyMeasurement[]> => {
  const supabase = requireClient();
  const { data, error } = await supabase
    .from('body_measurements')
    .select('id, date, measurements, notes, created_at, updated_at')
    .eq('user_id', clientId)
    .is('deleted_at', null)
    .order('date', { ascending: false })
    .limit(500);
  if (error) {
    logger.db.error('getClientMeasurements failed', error);
    if (opts?.throwOnError) throw new Error(error.message);
    return [];
  }
  return (data ?? []).map((r) => ({
    id: r.id,
    date: r.date,
    measurements: r.measurements ?? {},
    notes: r.notes,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  }));
};
