/**
 * Workout Session Database Service
 *
 * CRUD operations for workout sessions, cloud hand-off/flush orchestration,
 * and tombstone-aware cloud merge/replace helpers.
 *
 * The unsynced-record ledger lives in `./session-db/unsyncedLedger.ts` and is
 * re-exported here so every existing consumer keeps its import path.
 */

import { ValidationError } from '../errors';
import { isSupabaseConfigured, readStoredAuthSession } from '../lib/supabase';
import type { WorkoutSession } from '../types';
import { logger } from '../utils/logger';
import { withTimeout } from '../utils/withTimeout';
import { safeTimestamp } from './cloudMerge';
import { emitWorkoutSaved } from './dataEvents';
import { STORES, dbDelete, dbGetAll, dbPut, initDB } from './indexedDBCore';
import {
  type MutationType,
  getQueuedRecordIds,
  queueMutation,
  resolveQueueOwner,
} from './offlineQueue';
import {
  type UnsyncedRecordCounts,
  type UnsyncedRecordRef,
  clearUnsyncedRecordMarker,
  clearUnsyncedRecordMarkersBatch,
  clearUnsyncedSessionMarker,
  getUnsyncedRecordCounts,
  getUnsyncedRecords,
  getUnsyncedSessionCount,
  getUnsyncedSessionIds,
  isTombstoned,
  ledgeredSessionIds,
  markRecordUnsynced,
  markRecordsUnsyncedBatch,
  markSessionUnsynced,
} from './session-db/unsyncedLedger';
import { resolveCurrentUserOrNull } from './supabaseAuth';
import {
  deleteCloudWorkoutSession,
  syncWorkoutSession,
  syncWorkoutSessionsBatch,
} from './supabaseSync';
import { syncWithRetry } from './syncEngine';
import { LAST_SIGNED_IN_USER_ID_KEY } from './userScopedLocalData';

export {
  clearUnsyncedRecordMarker,
  clearUnsyncedRecordMarkersBatch,
  getUnsyncedRecordCounts,
  getUnsyncedRecords,
  getUnsyncedSessionCount,
  getUnsyncedSessionIds,
  markRecordUnsynced,
  markRecordsUnsyncedBatch,
  type UnsyncedRecordCounts,
  type UnsyncedRecordRef,
};

// ── Auth on the write path ──────────────────────────────────────────────────

const WRITE_AUTH_LOOKUP_TIMEOUT_MS = 2_000;

type WriteUser = Awaited<ReturnType<typeof resolveCurrentUserOrNull>>;

const resolveUserForWrite = async (): Promise<WriteUser> => {
  try {
    return await withTimeout(
      resolveCurrentUserOrNull(),
      WRITE_AUTH_LOOKUP_TIMEOUT_MS,
      'write-path auth lookup'
    );
  } catch (err) {
    logger.sync.warn('Auth did not answer in time on a write path; queueing instead', err);
    return null;
  }
};

const storedOwnerId = (): string | null => {
  try {
    return readStoredAuthSession()?.user?.id ?? null;
  } catch {
    return null;
  }
};

const localDataOwnerId = (): string | null => {
  try {
    return localStorage.getItem(LAST_SIGNED_IN_USER_ID_KEY);
  } catch {
    return null;
  }
};

const queueSessionWrite = (
  type: MutationType,
  payload: unknown,
  ownerId: string | null
): Promise<void> =>
  ownerId ? queueMutation(type, payload, { ownerId }) : queueMutation(type, payload);

// ── Unsynced session flush & hand-off tracking ──────────────────────────────

/** What one flush of the ledger did. */
export interface FlushResult {
  pushed: number;
  queued: number;
}

const NOTHING_FLUSHED: FlushResult = { pushed: 0, queued: 0 };

const pendingCloudHandoffs = new Set<Promise<void>>();
const sessionsHandingOff = new Map<string, number>();

const holdForHandoff = (sessionId: string): (() => void) => {
  sessionsHandingOff.set(sessionId, (sessionsHandingOff.get(sessionId) ?? 0) + 1);
  let released = false;
  return () => {
    if (released) return;
    released = true;
    const left = (sessionsHandingOff.get(sessionId) ?? 1) - 1;
    if (left > 0) sessionsHandingOff.set(sessionId, left);
    else sessionsHandingOff.delete(sessionId);
  };
};

const flushLedgeredSessions = async (
  sessionIds: readonly string[],
  expectedOwner?: string
): Promise<FlushResult> => {
  const storedOwner = storedOwnerId();
  const user = await resolveUserForWrite();
  if (expectedOwner && user && user.id !== expectedOwner) return NOTHING_FLUSHED;
  const owner = user?.id ?? expectedOwner ?? storedOwner;

  let pushed = 0;
  let queued = 0;
  let serverAnswering = true;

  for (const sessionId of sessionIds) {
    const session = await getWorkoutSession(sessionId);
    if (!session) {
      await clearUnsyncedSessionMarker(sessionId);
      continue;
    }

    const payload = { ...session, endTime: session.endTime ?? undefined };
    if (user && serverAnswering) {
      const synced = await syncWithRetry(
        () => syncWorkoutSession(user.id, payload),
        `flushUnsyncedSession:${session.id}`,
        1,
        { type: 'session:update', payload, ownerId: user.id }
      );
      if (synced) {
        await clearUnsyncedSessionMarker(session.id);
        pushed++;
      } else {
        queued++;
        serverAnswering = false;
      }
    } else {
      await queueSessionWrite('session:update', payload, owner);
      queued++;
    }
  }

  return { pushed, queued };
};

let flushInFlight: Promise<FlushResult> | null = null;

const singleFlightFlush = (run: () => Promise<FlushResult>): Promise<FlushResult> => {
  if (flushInFlight) return flushInFlight;
  const promise = run().finally(() => {
    if (flushInFlight === promise) flushInFlight = null;
  });
  flushInFlight = promise;
  return promise;
};

/**
 * Push every ledgered session to the cloud (or hand it to the offline queue)
 * and prune stale markers. Used by the "sync now" button and sign-out guard.
 */
export const flushUnsyncedSessions = (): Promise<FlushResult> =>
  singleFlightFlush(async () => {
    if (!isSupabaseConfigured()) return NOTHING_FLUSHED;
    const ids = await ledgeredSessionIds();
    const due = (ids ?? []).filter((id) => !sessionsHandingOff.has(id));
    return due.length > 0 ? flushLedgeredSessions(due) : NOTHING_FLUSHED;
  });

/**
 * Automatic background drain for ledgered sessions not already queued or held.
 */
export const drainUnsyncedSessions = (): Promise<FlushResult> =>
  singleFlightFlush(async () => {
    if (!isSupabaseConfigured()) return NOTHING_FLUSHED;
    const owner = storedOwnerId();
    if (!owner || localDataOwnerId() !== owner) return NOTHING_FLUSHED;

    const ids = await ledgeredSessionIds();
    if (!ids || ids.length === 0) return NOTHING_FLUSHED;
    let queuedOrHeld: Set<string>;
    try {
      queuedOrHeld = await getQueuedRecordIds('session');
    } catch (err) {
      logger.sync.warn('Could not read the queue before draining the ledger', err);
      return NOTHING_FLUSHED;
    }
    const due = ids.filter((id) => !sessionsHandingOff.has(id) && !queuedOrHeld.has(id));
    return due.length > 0 ? flushLedgeredSessions(due, owner) : NOTHING_FLUSHED;
  });

const handOffSessionToCloud = async (
  session: WorkoutSession,
  ownerAtSave: string | null,
  release: () => void
): Promise<void> => {
  const payload = { ...session, endTime: session.endTime ?? undefined };
  let pushStarted = false;
  try {
    const user = await resolveUserForWrite();
    if (!(await getWorkoutSession(session.id))) {
      logger.sync.info('Saved workout was removed locally before its hand-off; not sending it', {
        id: session.id,
      });
      return;
    }
    if (user && (!ownerAtSave || user.id === ownerAtSave)) {
      pushStarted = true;
      void syncWithRetry(
        () => syncWorkoutSession(user.id, payload),
        `saveWorkoutSession:${session.id}`,
        3,
        { type: 'session:update', payload, ownerId: user.id }
      )
        .then((synced) => {
          if (synced) void clearUnsyncedSessionMarker(session.id);
        })
        .finally(release);
      return;
    }
    await queueSessionWrite('session:update', payload, ownerAtSave);
  } catch (err) {
    logger.sync.error('Could not hand a saved workout to the cloud or the queue', {
      id: session.id,
      err,
    });
  } finally {
    if (!pushStarted) release();
  }
};

/** Wait until all background session hand-offs have either started pushing or queued. */
export const settleSessionCloudHandoffs = async (): Promise<void> => {
  while (pendingCloudHandoffs.size > 0) {
    await Promise.allSettled([...pendingCloudHandoffs]);
  }
};

// ── Session CRUD ────────────────────────────────────────────────────────────

/**
 * Save a workout session locally + ledger first, then hand off to the cloud
 * in the background.
 */
export const saveWorkoutSession = async (session: WorkoutSession): Promise<void> => {
  const ownerAtSave = storedOwnerId();
  await dbPut(STORES.WORKOUT_SESSIONS, session);

  if (isSupabaseConfigured()) {
    await markSessionUnsynced(session.id);

    const release = holdForHandoff(session.id);
    const handoff: Promise<void> = handOffSessionToCloud(session, ownerAtSave, release).finally(
      () => {
        pendingCloudHandoffs.delete(handoff);
      }
    );
    pendingCloudHandoffs.add(handoff);
  }

  emitWorkoutSaved();
};

const IMPORT_BATCH_SIZE = 50;

/**
 * Save many imported sessions atomically, mark them unsynced, and batch-push
 * (or queue per-session if the cloud refuses).
 */
export const saveImportedWorkoutSessions = async (
  sessions: readonly WorkoutSession[]
): Promise<void> => {
  if (sessions.length === 0) return;
  const ownerAtImport = storedOwnerId();

  const db = await initDB();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORES.WORKOUT_SESSIONS, 'readwrite');
    const store = tx.objectStore(STORES.WORKOUT_SESSIONS);
    for (const session of sessions) store.put(session);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error ?? new Error('Import transaction aborted'));
  });

  if (isSupabaseConfigured()) {
    const releases = sessions.map((session) => holdForHandoff(session.id));
    try {
      await markRecordsUnsyncedBatch(
        sessions.map((session) => ({ store: STORES.WORKOUT_SESSIONS, recordId: session.id }))
      );
      const user = await resolveUserForWrite();
      const owner = user?.id ?? ownerAtImport ?? (await resolveQueueOwner());
      let serverAnswering = Boolean(user);

      for (let i = 0; i < sessions.length; i += IMPORT_BATCH_SIZE) {
        const batch = sessions.slice(i, i + IMPORT_BATCH_SIZE);
        const payloads = batch.map((s) => ({ ...s, endTime: s.endTime ?? undefined }));
        let pushed = false;
        if (user && serverAnswering) {
          try {
            await syncWorkoutSessionsBatch(user.id, payloads);
            pushed = true;
          } catch (err) {
            serverAnswering = false;
            logger.sync.warn(
              `saveImportedWorkoutSessions: batch of ${batch.length} refused; queueing the rest`,
              err
            );
          }
        }
        if (pushed) {
          await clearUnsyncedRecordMarkersBatch(
            STORES.WORKOUT_SESSIONS,
            batch.map((s) => s.id)
          );
        } else {
          for (const payload of payloads) {
            await queueSessionWrite('session:update', payload, owner);
          }
        }
      }
    } finally {
      for (const release of releases) release();
    }
  }

  emitWorkoutSaved();
};

/** Get a single workout session by ID. */
export const getWorkoutSession = async (id: string): Promise<WorkoutSession | null> => {
  if (!id) return null;
  try {
    const db = await initDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORES.WORKOUT_SESSIONS, 'readonly');
      const store = tx.objectStore(STORES.WORKOUT_SESSIONS);
      const request = store.get(id);
      request.onsuccess = () => resolve(request.result || null);
      request.onerror = () => reject(request.error);
    });
  } catch {
    return null;
  }
};

/** Get workout sessions sorted by startTime descending (newest first). */
export const getWorkoutSessions = async (limit = 20): Promise<WorkoutSession[]> => {
  try {
    const db = await initDB();
    const store = db
      .transaction(STORES.WORKOUT_SESSIONS, 'readonly')
      .objectStore(STORES.WORKOUT_SESSIONS);

    if (!store.indexNames.contains('startTime')) {
      throw new Error('startTime index missing — falling back to full scan');
    }

    return await new Promise<WorkoutSession[]>((resolve, reject) => {
      const out: WorkoutSession[] = [];
      const request = store.index('startTime').openCursor(null, 'prev');
      request.onerror = () => reject(request.error);
      request.onsuccess = (event) => {
        const cursor = (event.target as IDBRequest<IDBCursorWithValue>).result;
        if (!cursor || out.length >= limit) {
          resolve(out);
          return;
        }
        const session = cursor.value as WorkoutSession;
        if (!isTombstoned(session)) {
          out.push(session);
        }
        cursor.continue();
      };
    });
  } catch {
    const sessions = await dbGetAll<WorkoutSession>(STORES.WORKOUT_SESSIONS);
    return sessions
      .filter((s) => !isTombstoned(s))
      .sort((a, b) => new Date(b.startTime).getTime() - new Date(a.startTime).getTime())
      .slice(0, limit);
  }
};

/** Get every live workout session sorted by startTime descending. */
export const getAllWorkoutSessions = async (): Promise<WorkoutSession[]> => {
  try {
    const db = await initDB();
    const store = db
      .transaction(STORES.WORKOUT_SESSIONS, 'readonly')
      .objectStore(STORES.WORKOUT_SESSIONS);

    if (!store.indexNames.contains('startTime')) {
      throw new Error('startTime index missing — falling back to full scan');
    }

    return await new Promise<WorkoutSession[]>((resolve, reject) => {
      const out: WorkoutSession[] = [];
      const request = store.index('startTime').openCursor(null, 'prev');
      request.onerror = () => reject(request.error);
      request.onsuccess = (event) => {
        const cursor = (event.target as IDBRequest<IDBCursorWithValue>).result;
        if (!cursor) {
          resolve(out);
          return;
        }
        const session = cursor.value as WorkoutSession;
        if (!isTombstoned(session)) {
          out.push(session);
        }
        cursor.continue();
      };
    });
  } catch {
    const sessions = await dbGetAll<WorkoutSession>(STORES.WORKOUT_SESSIONS);
    return sessions
      .filter((s) => !isTombstoned(s))
      .sort((a, b) => new Date(b.startTime).getTime() - new Date(a.startTime).getTime());
  }
};

/** Re-add workout session from cloud (no cloud sync trigger). */
export const reAddWorkoutSession = (session: WorkoutSession): Promise<void> =>
  dbPut(STORES.WORKOUT_SESSIONS, session);

/** Replace all workout sessions with cloud data. */
export const replaceWorkoutSessionsFromCloud = async (
  sessions: WorkoutSession[]
): Promise<void> => {
  const db = await initDB();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORES.WORKOUT_SESSIONS, 'readwrite');
    const store = tx.objectStore(STORES.WORKOUT_SESSIONS);
    store.clear();
    for (const session of sessions) {
      store.put(session);
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error ?? new Error('Transaction aborted'));
  });

  await clearUnsyncedRecordMarkersBatch(
    STORES.WORKOUT_SESSIONS,
    sessions.map((session) => session.id)
  );
};

/** Delete a workout session locally and propagate tombstone to cloud / offline queue. */
export const deleteWorkoutSession = async (sessionId: string): Promise<void> => {
  if (!sessionId) throw new ValidationError('Session ID is required for deletion.');
  const ownerAtDelete = storedOwnerId();
  await dbDelete(STORES.WORKOUT_SESSIONS, sessionId);
  await clearUnsyncedSessionMarker(sessionId);

  if (isSupabaseConfigured()) {
    const user = await resolveUserForWrite();
    if (user) {
      void syncWithRetry(
        () => deleteCloudWorkoutSession(user.id, sessionId),
        `deleteWorkoutSession:${sessionId}`,
        3,
        { type: 'session:delete', payload: sessionId, ownerId: user.id }
      );
    } else {
      await queueSessionWrite('session:delete', sessionId, ownerAtDelete);
    }
  }

  emitWorkoutSaved();
};

/** Tombstone-aware atomic merge of cloud workout sessions into IndexedDB. */
export const mergeWorkoutSessionsFromCloud = async (
  cloudSessions: WorkoutSession[]
): Promise<{ added: number; updated: number; kept: number; deleted: number }> => {
  const localSessions = await dbGetAll<WorkoutSession>(STORES.WORKOUT_SESSIONS);
  const localMap = new Map(localSessions.map((s) => [s.id, s]));

  let added = 0;
  let updated = 0;
  let kept = 0;
  let deleted = 0;

  const writes: WorkoutSession[] = [];
  const deletes: string[] = [];

  for (const cloud of cloudSessions) {
    if (!cloud.id) continue;

    if (isTombstoned(cloud)) {
      if (localMap.has(cloud.id)) {
        deletes.push(cloud.id);
        deleted++;
      }
      continue;
    }

    const local = localMap.get(cloud.id);
    if (!local) {
      writes.push(cloud);
      added++;
    } else {
      const localTime = safeTimestamp(local.updatedAt) || safeTimestamp(local.createdAt);
      const cloudTime = safeTimestamp(cloud.updatedAt) || safeTimestamp(cloud.createdAt);
      if (cloudTime > localTime || (cloudTime > 0 && localTime === 0)) {
        writes.push(cloud);
        updated++;
      } else {
        kept++;
      }
    }
  }

  if (writes.length > 0 || deletes.length > 0) {
    const db = await initDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORES.WORKOUT_SESSIONS, 'readwrite');
      const store = tx.objectStore(STORES.WORKOUT_SESSIONS);
      for (const session of writes) {
        store.put(session);
      }
      for (const id of deletes) {
        store.delete(id);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error ?? new Error('Merge transaction aborted'));
    });
  }

  await clearUnsyncedRecordMarkersBatch(
    STORES.WORKOUT_SESSIONS,
    writes.map((session) => session.id)
  );

  return { added, updated, kept, deleted };
};
