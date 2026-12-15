// ============================================================================
// COACH PLATFORM — coachApi writers (audited trainee-data mutations)
// ============================================================================
// Every coach write to a trainee-owned table goes through `auditedWrite`: it
// stamps `updated_by` = the coach (so the trainee's last-write-wins merge knows
// who touched the row), runs the Supabase op, and — only on success — records an
// audit entry. Deletes are TOMBSTONE updates (deleted_at + a fresh updated_at),
// never hard deletes: a hard delete is resurrected by the trainee's local-first
// push, whereas a tombstone propagates the deletion through the merge.

import type { WorkoutSession, WorkoutTemplate } from '../../types';
import { logger } from '../../utils/logger';
import { completedSetsVolume } from '../../utils/workoutMath';
import { getCurrentUser } from '../supabaseAuth';
import { writeAudit } from './auditService';
import { requireClient } from './mappers';

/**
 * Working volume of completed sets — the same rule every other screen uses
 * (warm-ups, unfinished sets and cardio count 0), so the stored total_volume
 * agrees with what the trainee and the coach see.
 */
const computeTotalVolume = (exercises: WorkoutSession['exercises']): number =>
  (exercises ?? []).reduce((sum, ex) => sum + completedSetsVolume(ex.sets), 0);

interface AuditedWriteParams {
  /** The trainee whose data is being written (audit subject + RLS scope). */
  clientId: string;
  /** Snake_case table name (also recorded in the audit log). */
  tableName: string;
  /** Audit verb: 'create' | 'update' | 'delete'. */
  action: 'create' | 'update' | 'delete';
  /** The affected row's id, for the audit trail. */
  rowId: string;
  /** Runs the actual Supabase write; resolves with a Supabase-style error. */
  run: (coachId: string | null) => PromiseLike<{ error: { message: string } | null }>;
}

/**
 * Run a coach write and, on success, append an audit entry. Returns the same
 * `{ error }` envelope every coach writer uses. The audit write is best-effort
 * (its own failure is logged) and never masks a successful data write.
 */
const auditedWrite = async ({
  clientId,
  tableName,
  action,
  rowId,
  run,
}: AuditedWriteParams): Promise<{ error: string | null }> => {
  try {
    const coach = await getCurrentUser();
    const { error } = await run(coach?.id ?? null);
    if (error) {
      logger.db.error(`coach write failed: ${action} ${tableName}`, error);
      return { error: error.message };
    }
    await writeAudit({ subjectUserId: clientId, tableName, action, rowId }).catch((err) => {
      logger.db.warn(`coach audit write threw: ${action} ${tableName}`, err);
    });
    return { error: null };
  } catch (err) {
    logger.db.error(`coach write threw: ${action} ${tableName}`, err);
    return { error: err instanceof Error ? err.message : 'write_failed' };
  }
};

/** Soft-delete a trainee-owned row by writing a deleted_at + updated_at tombstone. */
const tombstoneClientRow = async (
  clientId: string,
  tableName: 'workout_sessions' | 'nutrition_logs' | 'workout_templates',
  rowId: string
): Promise<{ error: string | null }> => {
  const supabase = requireClient();
  const now = new Date().toISOString();
  return auditedWrite({
    clientId,
    tableName,
    action: 'delete',
    rowId,
    run: (coachId) =>
      supabase
        .from(tableName)
        .update({ deleted_at: now, updated_at: now, updated_by: coachId })
        .eq('id', rowId)
        .eq('user_id', clientId),
  });
};

// ---- workout sessions ------------------------------------------------------
// Session-title model (decided): `notes` is the ONE user-facing title concept —
// the canonical WorkoutSession has no `title` field and nothing in the app
// reads the row's `title` column. Coach writers mirror notes → title so the
// column stays coherent for any future trainee-side title UI.

/** Create a workout session on the trainee's behalf. Returns the new row id. */
export const createClientSession = async (
  clientId: string,
  session: Partial<WorkoutSession>
): Promise<{ error: string | null; id?: string }> => {
  const supabase = requireClient();
  // Cloud id columns are UUID — generateId() (prefixed IndexedDB ids) is invalid here.
  const id = session.id ?? crypto.randomUUID();
  const now = new Date().toISOString();
  const exercises = (session.exercises ?? []) as WorkoutSession['exercises'];
  const { error } = await auditedWrite({
    clientId,
    tableName: 'workout_sessions',
    action: 'create',
    rowId: id,
    run: (coachId) =>
      supabase.from('workout_sessions').insert({
        id,
        user_id: clientId,
        title: session.notes || null,
        date: session.date || now.slice(0, 10),
        start_time: session.startTime || now,
        end_time: session.endTime ?? null,
        duration: session.duration ?? 0,
        exercises,
        total_volume: session.totalVolume ?? computeTotalVolume(exercises),
        notes: session.notes || null,
        created_at: now,
        updated_at: now,
        updated_by: coachId,
      }),
  });
  return error ? { error } : { error: null, id };
};

/** Patch an existing session. Always stamps a fresh updated_at + updated_by. */
export const updateClientSession = async (
  clientId: string,
  sessionId: string,
  patch: Partial<WorkoutSession>
): Promise<{ error: string | null }> => {
  const supabase = requireClient();
  const now = new Date().toISOString();
  const row: Record<string, unknown> = { updated_at: now };
  if (patch.date !== undefined) row.date = patch.date;
  if (patch.startTime !== undefined) row.start_time = patch.startTime;
  if (patch.endTime !== undefined) row.end_time = patch.endTime ?? null;
  if (patch.duration !== undefined) row.duration = patch.duration ?? 0;
  if (patch.exercises !== undefined) {
    row.exercises = patch.exercises;
    row.total_volume =
      patch.totalVolume ?? computeTotalVolume(patch.exercises as WorkoutSession['exercises']);
  } else if (patch.totalVolume !== undefined) {
    row.total_volume = patch.totalVolume;
  }
  if (patch.notes !== undefined) {
    row.notes = patch.notes || null;
    row.title = patch.notes || null; // mirror — notes is the single title concept
  }
  return auditedWrite({
    clientId,
    tableName: 'workout_sessions',
    action: 'update',
    rowId: sessionId,
    run: (coachId) =>
      supabase
        .from('workout_sessions')
        .update({ ...row, updated_by: coachId })
        .eq('id', sessionId)
        .eq('user_id', clientId),
  });
};

/** Soft-delete a session (tombstone). The trainee's merge removes it on pull. */
export const deleteClientSession = (
  clientId: string,
  sessionId: string
): Promise<{ error: string | null }> => tombstoneClientRow(clientId, 'workout_sessions', sessionId);

// ---- nutrition logs --------------------------------------------------------

export interface ClientNutritionInput {
  id?: string;
  date: string;
  calories: number;
  protein?: number;
  carbs?: number;
  fat?: number;
  notes?: string;
}

/** Create or update a daily nutrition log for the trainee. Returns the row id. */
export const upsertClientNutritionLog = async (
  clientId: string,
  log: ClientNutritionInput
): Promise<{ error: string | null; id?: string }> => {
  const supabase = requireClient();
  const isCreate = !log.id;
  const id = log.id ?? crypto.randomUUID();
  const now = new Date().toISOString();
  const { error } = await auditedWrite({
    clientId,
    tableName: 'nutrition_logs',
    action: log.id ? 'update' : 'create',
    rowId: id,
    run: (coachId) =>
      supabase.from('nutrition_logs').upsert({
        id,
        user_id: clientId,
        date: log.date,
        calories: log.calories || null,
        protein: log.protein ?? null,
        carbs: log.carbs ?? null,
        fat: log.fat ?? null,
        notes: log.notes || null,
        updated_at: now,
        updated_by: coachId,
        // Create-only fields: on UPDATE these would wipe the trainee's logged
        // meals (jsonb NOT NULL, defaults to []) and reset the original
        // created_at, so they are sent only when minting a new row.
        ...(isCreate && { meals: [], created_at: now }),
      }),
  });
  return error ? { error } : { error: null, id };
};

/** Soft-delete a nutrition log (tombstone). */
export const deleteClientNutritionLog = (
  clientId: string,
  logId: string
): Promise<{ error: string | null }> => tombstoneClientRow(clientId, 'nutrition_logs', logId);

// ---- body weight -----------------------------------------------------------

export interface ClientBodyWeightInput {
  id?: string;
  date: string;
  weight: number;
  notes?: string;
}

/** Create or update a body-weight entry for the trainee. Returns the row id. */
export const upsertClientBodyWeight = async (
  clientId: string,
  entry: ClientBodyWeightInput
): Promise<{ error: string | null; id?: string }> => {
  const supabase = requireClient();
  const isCreate = !entry.id;
  const id = entry.id ?? crypto.randomUUID();
  const now = new Date().toISOString();
  const { error } = await auditedWrite({
    clientId,
    tableName: 'body_weight',
    action: entry.id ? 'update' : 'create',
    rowId: id,
    run: (coachId) =>
      supabase.from('body_weight').upsert({
        id,
        user_id: clientId,
        weight: entry.weight,
        date: entry.date,
        notes: entry.notes || null,
        updated_at: now,
        updated_by: coachId,
        // Create-only: on UPDATE this would reset the row's original created_at.
        ...(isCreate && { created_at: now }),
      }),
  });
  return error ? { error } : { error: null, id };
};

// ---- workout templates -----------------------------------------------------

/** Create or update a template owned by the trainee. Stamps updated_by = coach. */
export const upsertClientTemplate = async (
  clientId: string,
  template: WorkoutTemplate
): Promise<{ error: string | null }> => {
  const supabase = requireClient();
  const now = new Date().toISOString();
  return auditedWrite({
    clientId,
    tableName: 'workout_templates',
    action: 'update',
    rowId: template.id,
    run: (coachId) =>
      supabase.from('workout_templates').upsert({
        id: template.id,
        user_id: clientId,
        name: template.name,
        description: template.description || null,
        exercises: template.exercises,
        created_at: template.createdAt || now,
        updated_at: now,
        updated_by: coachId,
      }),
  });
};

/**
 * Soft-delete a template (tombstone). Previously a HARD delete, which the
 * trainee's local-first push immediately resurrected; a tombstone (deleted_at +
 * fresh updated_at) lets the deletion propagate through the merge instead.
 */
export const deleteClientTemplate = (
  clientId: string,
  templateId: string
): Promise<{ error: string | null }> =>
  tombstoneClientRow(clientId, 'workout_templates', templateId);
