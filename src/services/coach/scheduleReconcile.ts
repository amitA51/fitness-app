// ============================================================================
// COACH PLATFORM — Offline-resilient schedule reconciliation on session save
// ============================================================================
// Marks the coach-planned workout row a saved session fulfilled as `done`,
// falling back to the durable offline mutation queue when the server cannot
// be reached.

import { readStoredAuthSession } from '../../lib/supabase';
import { toLocalDateStr } from '../../utils/dateUtils';
import { logger } from '../../utils/logger';
import {
  GUEST_OWNER,
  UNKNOWN_OWNER,
  isTransientError,
  queueMutation,
  resolveQueueOwner,
} from '../offlineQueue';
import { getCurrentUser } from '../supabaseAuth';
import { requireClient } from './mappers';
import { SCHEDULE_TABLE, type ScheduledWorkout, toScheduledWorkout } from './scheduleTypes';

const MS_PER_DAY = 86_400_000;

type Row = Record<string, unknown>;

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
  const sessionDate = toLocalDateStr(start);
  const dayBefore = toLocalDateStr(new Date(start.getTime() - MS_PER_DAY));

  const db = requireClient();
  const user = await getCurrentUser();
  if (!user) {
    // Signed in on this device, but auth cannot answer right now (a token
    // refresh failing during an outage answers "no user"): not now, not never.
    if (readStoredAuthSession()?.user?.id) throw new Error('session could not be refreshed');
    return 'not-applicable';
  }

  const read = await db
    .from(SCHEDULE_TABLE)
    .select('*')
    .eq('user_id', user.id)
    .eq('template_id', session.templateId)
    .gte('scheduled_date', dayBefore)
    .lte('scheduled_date', sessionDate);
  if (read.error) throw reconcileError(read.error, read.status);

  // Single pass: check idempotency and prefer a planned row on sessionDate over dayBefore.
  let sameDayMatch: ScheduledWorkout | undefined;
  let prevDayMatch: ScheduledWorkout | undefined;
  for (const raw of (read.data ?? []) as Row[]) {
    const row = toScheduledWorkout(raw);
    if (
      row.templateId !== session.templateId ||
      (row.scheduledDate !== sessionDate && row.scheduledDate !== dayBefore)
    ) {
      continue;
    }
    if (row.sessionId === session.id) return 'already-done';
    if (row.status === 'planned') {
      if (row.scheduledDate === sessionDate && !sameDayMatch) sameDayMatch = row;
      else if (row.scheduledDate === dayBefore && !prevDayMatch) prevDayMatch = row;
    }
  }
  const match = sameDayMatch ?? prevDayMatch;
  if (!match) return 'no-match';

  const write = await db
    .from(SCHEDULE_TABLE)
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
 * until it lands. A refusal (RLS, bad data) is logged and not retried. Nothing
 * is queued when nobody is signed in on this device.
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
