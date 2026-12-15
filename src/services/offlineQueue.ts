/**
 * Offline Mutation Queue
 * Queues failed sync operations for retry when back online and coordinates
 * cross-tab replay, dead-letter recovery, and owner-scoped account transitions.
 *
 * Sub-modules under `./offline-queue/`:
 *   - types.ts               — shared types, owner sentinels, retry/timeout constants
 *   - errorClassification.ts — transient vs permanent error detection
 *   - queueStorage.ts        — IndexedDB storage & dedup/record-key primitives
 *   - syncDispatch.ts        — Supabase replay dispatch & ledger marker clearing
 */

import { logger } from '../utils/logger';
import { isTimeoutError, withTimeout } from '../utils/withTimeout';
import { emitSyncQueueChanged } from './dataEvents';
import { isRetriableError, isTransientError } from './offline-queue/errorClassification';
import {
  clearDeadLetterStore,
  clearQueue,
  countDeadLetters,
  countMutations,
  deleteMutation,
  deleteMutationIfUnchanged,
  getAllDeadLetters,
  getAllMutations,
  getDedupKey,
  getRecordId,
  isStillQueued,
  moveToDeadLetter,
  nextSeq,
  obsoletedByDelete,
  openQueueDB,
  putMutationIfUnchanged,
  requeueDeadLetterAtomically,
} from './offline-queue/queueStorage';
import { clearMarkerForMutation, getSyncFn } from './offline-queue/syncDispatch';
import {
  DEAD_LETTER_STORE,
  type DeadLetterMutation,
  GUEST_OWNER,
  MAX_CONSECUTIVE_TRANSIENT_PER_PASS,
  MAX_RETRIES,
  MAX_UNREACHABLE_MS,
  MIN_UNREACHABLE_ATTEMPTS,
  MUTATION_TIMEOUT_MS,
  type MutationType,
  OWNER_LOOKUP_TIMEOUT_MS,
  PASS_USER_LOOKUP_TIMEOUT_MS,
  type QueueMutationOptions,
  type QueuedMutation,
  STORE_NAME,
  UNKNOWN_OWNER,
  backoffFor,
  isOffline,
  isOwnerless,
} from './offline-queue/types';
import { BUSY, SYNC_LOCK_BUSY_ERROR, withSyncLock } from './syncLock';

export {
  GUEST_OWNER,
  UNKNOWN_OWNER,
  isRetriableError,
  isTransientError,
  type DeadLetterMutation,
  type MutationType,
  type QueueMutationOptions,
};

// ── Ownership ───────────────────────────────────────────────────────────────

/** The account signed in on this device according to its stored session - no network. */
async function storedSessionUserId(): Promise<string | null> {
  try {
    const { readStoredAuthSession } = await import('../lib/supabase');
    return readStoredAuthSession()?.user?.id ?? null;
  } catch {
    return null;
  }
}

/**
 * Who owns a mutation being queued now. Capped at OWNER_LOOKUP_TIMEOUT_MS,
 * falling back to the stored session on this device whenever auth does not
 * answer with a user, and GUEST_OWNER / UNKNOWN_OWNER only when nothing is stored.
 */
export async function resolveQueueOwner(): Promise<string> {
  let authAnswered = false;
  try {
    const { getCurrentUser } = await import('./supabaseAuth');
    const user = await withTimeout(getCurrentUser(), OWNER_LOOKUP_TIMEOUT_MS, 'queue owner lookup');
    if (user?.id) return user.id;
    authAnswered = true;
  } catch (err) {
    if (!isTimeoutError(err)) logger.sync.warn('Queue owner lookup failed', err);
  }
  const stored = await storedSessionUserId();
  if (stored) return stored;
  return authAnswered ? GUEST_OWNER : UNKNOWN_OWNER;
}

// ── Queueing & dedup ────────────────────────────────────────────────────────

/**
 * Queue a mutation for background sync with in-memory dedup by `type::recordId`
 * and atomic superseding of pending create/update rows on `:delete`.
 */
export async function queueMutation(
  type: MutationType,
  payload: unknown,
  options: QueueMutationOptions = {}
): Promise<void> {
  const dedupKey = getDedupKey(type, payload);
  const userId = options.ownerId || (await resolveQueueOwner());
  const obsolete = obsoletedByDelete(type, payload);

  const db = await openQueueDB();

  return new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    let queueId: string = crypto.randomUUID();
    let superseded = 0;

    function doPut() {
      store.put({
        id: queueId,
        type,
        payload,
        userId,
        timestamp: Date.now(),
        seq: nextSeq(),
        retryCount: 0,
      } as QueuedMutation);
    }

    if (dedupKey) {
      const idx = store.index('timestamp');
      const cursorReq = idx.openCursor();
      let matched = false;
      cursorReq.onsuccess = () => {
        const cursor = cursorReq.result;
        if (!cursor) {
          doPut();
          return;
        }
        const m = cursor.value as QueuedMutation;
        if (!matched && getDedupKey(m.type, m.payload) === dedupKey) {
          queueId = m.id;
          matched = true;
          if (!obsolete) {
            doPut();
            return;
          }
        } else if (
          obsolete?.types.has(m.type) &&
          getRecordId(m.type, m.payload) === obsolete.recordId
        ) {
          cursor.delete();
          superseded++;
        }
        cursor.continue();
      };
      cursorReq.onerror = () => doPut();
    } else {
      doPut();
    }

    tx.oncomplete = () => {
      logger.sync.info('Queued offline mutation', {
        type,
        id: queueId,
        ...(superseded > 0 ? { supersededWrites: superseded } : {}),
      });
      emitSyncQueueChanged();
      resolve();
    };
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error ?? new Error('Queue mutation transaction aborted'));
  });
}

/**
 * Drop pending create/update writes made obsolete by a delete pushed directly.
 */
export async function discardWritesObsoletedBy(
  type: MutationType,
  payload: unknown
): Promise<number> {
  const obsolete = obsoletedByDelete(type, payload);
  if (!obsolete) return 0;
  const db = await openQueueDB();
  return new Promise<number>((resolve, reject) => {
    let dropped = 0;
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const cursorReq = tx.objectStore(STORE_NAME).openCursor();
    cursorReq.onsuccess = () => {
      const cursor = cursorReq.result;
      if (!cursor) return;
      const m = cursor.value as QueuedMutation;
      if (obsolete.types.has(m.type) && getRecordId(m.type, m.payload) === obsolete.recordId) {
        cursor.delete();
        dropped++;
      }
      cursor.continue();
    };
    tx.oncomplete = () => {
      if (dropped > 0) {
        logger.sync.info('Dropped writes made obsolete by a delete', { type, dropped });
        emitSyncQueueChanged();
      }
      resolve(dropped);
    };
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

// ── User-facing feedback ─────────────────────────────────────────────────────

async function notify(text: string, variant: 'error' | 'info'): Promise<void> {
  try {
    const { showToast } = await import('../components/ui/GlobalToast');
    showToast(text, variant);
  } catch {
    // Toast unavailable — never let feedback failures break queue processing.
  }
}

let retriableFailureNotified = false;

/**
 * Debounced user-facing notice for retriable sync failures. Exported for tests.
 */
export async function notifyRetriableFailures(): Promise<void> {
  if (retriableFailureNotified) return;
  retriableFailureNotified = true;
  await notify('חלק מהשינויים לא הסתנכרנו — ננסה שוב אוטומטית', 'error');
}

// ── Queue processing ────────────────────────────────────────────────────────

let isProcessing = false;

/**
 * Process all queued mutations under a cross-tab sync lock.
 */
export async function processQueue(): Promise<{ success: number; failed: number }> {
  if (isProcessing) return { success: 0, failed: 0 };
  isProcessing = true;
  try {
    const outcome = await withSyncLock(() => processQueueInternal());
    if (outcome === BUSY) {
      logger.sync.info('Another tab is syncing, skipping queue pass');
      return { success: 0, failed: 0 };
    }
    return outcome;
  } finally {
    isProcessing = false;
  }
}

function isDelayedOnlyByOutage(mutation: QueuedMutation): boolean {
  return mutation.retryCount === 0 && (mutation.transientFailures ?? 0) > 0;
}

function firstFailureOf(mutation: QueuedMutation, now: number): number {
  if (typeof mutation.firstFailedAt === 'number') return mutation.firstFailedAt;
  const failedBefore = mutation.retryCount + (mutation.transientFailures ?? 0) > 0;
  return failedBefore ? mutation.timestamp : now;
}

function isUnreachableTooLong(mutation: QueuedMutation, now: number): boolean {
  return (
    typeof mutation.firstFailedAt === 'number' &&
    now - mutation.firstFailedAt >= MAX_UNREACHABLE_MS &&
    (mutation.transientFailures ?? 0) >= MIN_UNREACHABLE_ATTEMPTS
  );
}

async function processQueueInternal(): Promise<{ success: number; failed: number }> {
  if (isOffline()) {
    logger.sync.info('Offline, deferring queue processing');
    return { success: 0, failed: 0 };
  }

  const { getCurrentUser } = await import('./supabaseAuth');
  let user: Awaited<ReturnType<typeof getCurrentUser>>;
  try {
    user = await withTimeout(getCurrentUser(), PASS_USER_LOOKUP_TIMEOUT_MS, 'queue user lookup');
  } catch (err) {
    logger.sync.warn('Could not resolve the signed-in user; deferring the queue pass', err);
    return { success: 0, failed: 0 };
  }
  if (!user?.id) {
    logger.sync.info('Not authenticated, skipping queue processing');
    return { success: 0, failed: 0 };
  }

  const mutations = await getAllMutations();
  if (mutations.length === 0) {
    retriableFailureNotified = false;
    return { success: 0, failed: 0 };
  }

  logger.sync.info(`Processing ${mutations.length} queued mutations`);

  let success = 0;
  let failed = 0;
  let droppedCount = 0;
  let quarantinedCount = 0;
  let queueChanged = false;

  const processedKeys = new Set<string>();
  let consecutiveTransient = 0;

  const delayedByOutage: QueuedMutation[] = [];
  const backoffWaived = new Set<string>();
  const order: QueuedMutation[] = [...mutations];
  let serverAnswered = false;

  try {
    for (let index = 0; index < order.length; index++) {
      const mutation = order[index];
      if (!mutation) continue;
      if (consecutiveTransient >= MAX_CONSECUTIVE_TRANSIENT_PER_PASS) {
        logger.sync.info('Server not answering; leaving the rest of the queue for the next pass', {
          remaining: order.length - index,
        });
        break;
      }

      if (
        mutation.nextAttemptAt &&
        mutation.nextAttemptAt > Date.now() &&
        !backoffWaived.has(mutation.id) &&
        !(serverAnswered && isDelayedOnlyByOutage(mutation))
      ) {
        if (isDelayedOnlyByOutage(mutation)) delayedByOutage.push(mutation);
        continue;
      }

      if (isOwnerless(mutation.userId)) {
        logger.sync.warn('Quarantining ownerless queued mutation', {
          type: mutation.type,
          id: mutation.id,
          owner: mutation.userId ?? 'legacy',
        });
        if (await moveToDeadLetter(mutation, 'ownerless')) {
          quarantinedCount++;
          queueChanged = true;
        }
        continue;
      }
      if (mutation.userId !== user.id) {
        logger.sync.warn('Dropping queued mutation owned by another user', {
          type: mutation.type,
          id: mutation.id,
        });
        await deleteMutation(mutation.id);
        queueChanged = true;
        continue;
      }

      const dedupKey = getDedupKey(mutation.type, mutation.payload);
      if (dedupKey && processedKeys.has(dedupKey)) {
        logger.sync.info('Skipping already-synced record in this pass', {
          type: mutation.type,
          id: mutation.id,
        });
        await deleteMutation(mutation.id);
        queueChanged = true;
        continue;
      }

      if (!(await isStillQueued(mutation.id))) {
        logger.sync.info('Queued mutation was removed during the pass; not replaying it', {
          type: mutation.type,
          id: mutation.id,
        });
        continue;
      }

      const syncFn = await getSyncFn(mutation.type, mutation.payload, user.id);
      if (!syncFn) {
        logger.sync.warn('Unknown mutation type, dropping', { type: mutation.type });
        await deleteMutation(mutation.id);
        queueChanged = true;
        continue;
      }

      try {
        await withTimeout(syncFn(), MUTATION_TIMEOUT_MS, `queued ${mutation.type}`);
        consecutiveTransient = 0;
        await clearMarkerForMutation(mutation.type, mutation.payload);
        const removed = await deleteMutationIfUnchanged(mutation.id, mutation.seq);
        queueChanged = true;
        if (removed) {
          if (dedupKey) processedKeys.add(dedupKey);
        } else {
          logger.sync.info('Mutation superseded while syncing; keeping newer revision queued', {
            type: mutation.type,
            id: mutation.id,
          });
        }
        success++;
        serverAnswered = true;
        logger.sync.info('Synced queued mutation', { type: mutation.type, id: mutation.id });
        if (delayedByOutage.length > 0) {
          const resumed = delayedByOutage.splice(0);
          for (const delayed of resumed) backoffWaived.add(delayed.id);
          order.push(...resumed);
        }
      } catch (err) {
        const errMsg = err instanceof Error ? err.message : String(err);

        if (!isRetriableError(err)) {
          logger.sync.error('Non-retriable error, moving mutation to dead letter', {
            type: mutation.type,
            id: mutation.id,
            error: errMsg,
          });
          consecutiveTransient = 0;
          if (await moveToDeadLetter({ ...mutation, lastError: errMsg }, 'permanent_error')) {
            droppedCount++;
            queueChanged = true;
          }
          failed++;
          continue;
        }

        const transient = isTransientError(err);
        consecutiveTransient = transient ? consecutiveTransient + 1 : 0;
        const retryCount = transient ? mutation.retryCount : mutation.retryCount + 1;
        const transientFailures = (mutation.transientFailures ?? 0) + (transient ? 1 : 0);
        const now = Date.now();
        const retried: QueuedMutation = {
          ...mutation,
          retryCount,
          transientFailures,
          firstFailedAt: firstFailureOf(mutation, now),
          lastError: errMsg,
          nextAttemptAt: now + backoffFor(retryCount + transientFailures),
        };

        if (retried.retryCount >= MAX_RETRIES) {
          logger.sync.error('Mutation exceeded max retries, moving to dead letter', {
            type: retried.type,
            id: retried.id,
            errors: retried.lastError,
          });
          if (await moveToDeadLetter(retried, 'max_retries')) {
            droppedCount++;
            queueChanged = true;
          }
        } else if (transient && isUnreachableTooLong(retried, now)) {
          logger.sync.error(
            'Server unreachable for this write for too long, moving to dead letter',
            {
              type: retried.type,
              id: retried.id,
              firstFailedAt: retried.firstFailedAt,
              transientFailures: retried.transientFailures,
            }
          );
          if (await moveToDeadLetter(retried, 'unreachable')) {
            droppedCount++;
            queueChanged = true;
          }
        } else {
          const written = await putMutationIfUnchanged(retried, mutation.seq);
          if (written) {
            logger.sync.warn('Mutation failed, will retry', {
              type: retried.type,
              id: retried.id,
              transient,
              retryCount: retried.retryCount,
              nextAttemptAt: retried.nextAttemptAt,
              error: retried.lastError,
            });
          } else {
            logger.sync.info('Mutation failed but was superseded; newer revision kept', {
              type: mutation.type,
              id: mutation.id,
            });
          }
        }
        failed++;
      }
    }
  } finally {
    if (queueChanged) emitSyncQueueChanged();
  }

  if (droppedCount > 0) {
    await notify(
      droppedCount === 1
        ? 'שינוי אחד לא נשמר בענן. הוא נשמר במכשיר וניתן לנסות שוב מההגדרות'
        : `${droppedCount} שינויים לא נשמרו בענן. הם נשמרו במכשיר וניתן לנסות שוב מההגדרות`,
      'error'
    );
  }

  if (quarantinedCount > 0) {
    await notify(
      quarantinedCount === 1
        ? 'שינוי אחד נוצר ללא חשבון מחובר. אשרו אותו מההגדרות כדי לשמור אותו בענן'
        : `${quarantinedCount} שינויים נוצרו ללא חשבון מחובר. אשרו אותם מההגדרות כדי לשמור אותם בענן`,
      'info'
    );
  }

  if (failed === 0) {
    retriableFailureNotified = false;
  }

  return { success, failed };
}

/**
 * Waive outage backoffs and retry immediately once the server answers again.
 */
export async function retryOutageDelayedNow(): Promise<void> {
  const now = Date.now();
  const waiting = (await getAllMutations()).filter(
    (m) => isDelayedOnlyByOutage(m) && (m.nextAttemptAt ?? 0) > now
  );
  if (waiting.length === 0) return;
  await Promise.all(
    waiting.map((mutation) =>
      putMutationIfUnchanged({ ...mutation, nextAttemptAt: undefined }, mutation.seq)
    )
  );
  logger.sync.info('Server answered; retrying writes the outage delayed', {
    count: waiting.length,
  });
  const result = await processQueue();
  if (result.failed > 0) await notifyRetriableFailures();
}

/** Get current active queue depth. */
export async function getQueueDepth(): Promise<number> {
  return countMutations();
}

// ── Account transition & cleanup ────────────────────────────────────────────

/** Clear the entire queue INCLUDING the held/dead-letter changes. */
export async function clearMutationQueue(): Promise<void> {
  await Promise.all([clearQueue(), clearDeadLetterStore()]);
  retriableFailureNotified = false;
  logger.sync.info('Cleared mutation queue');
  emitSyncQueueChanged();
}

/** Drop only entries owned by `userId`, leaving other accounts' held changes intact. */
export async function clearMutationQueueForOwner(userId: string | null): Promise<void> {
  if (!userId) {
    await clearMutationQueue();
    return;
  }

  const db = await openQueueDB();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction([STORE_NAME, DEAD_LETTER_STORE], 'readwrite');
    for (const storeName of [STORE_NAME, DEAD_LETTER_STORE]) {
      const req = tx.objectStore(storeName).getAll();
      req.onsuccess = () => {
        for (const row of (req.result ?? []) as QueuedMutation[]) {
          if (row.userId === userId) tx.objectStore(storeName).delete(row.id);
        }
      };
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
  retriableFailureNotified = false;
  logger.sync.info('Cleared queued mutations for the outgoing account', { userId });
  emitSyncQueueChanged();
}

const ADOPTION_LOCK_RETRY_MS = 3_000;
const ADOPTION_PUSH_ATTEMPTS = 10;

let guestAdoptionPush: Promise<void> | null = null;

/** Resolves once the background adoption push (and follow-up pull) finished. */
export function waitForGuestAdoptionPush(): Promise<void> {
  return guestAdoptionPush ?? Promise.resolve();
}

async function pushAdoptedGuestData(): Promise<void> {
  try {
    const { syncAllData, pullAllData } = await import('./supabaseSyncOrchestrator');
    for (let attempt = 1; attempt <= ADOPTION_PUSH_ATTEMPTS; attempt++) {
      const result = await syncAllData();
      if (result.error !== SYNC_LOCK_BUSY_ERROR) {
        logger.sync.info('Guest data adoption push finished', { result });
        await pullAllData();
        return;
      }
      await new Promise((resolve) => setTimeout(resolve, ADOPTION_LOCK_RETRY_MS));
    }
    logger.sync.warn('Guest data adoption push kept finding the sync lock taken; left queued');
  } catch (err) {
    logger.sync.warn('Guest data adoption push failed; data stays queued locally', err);
  }
}

/** Re-stamp guest-owned entries to `newUserId` and push adopted data in the background. */
export async function adoptGuestDataForUser(newUserId: string | null): Promise<void> {
  if (!newUserId) return;

  const db = await openQueueDB();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction([STORE_NAME, DEAD_LETTER_STORE], 'readwrite');
    for (const storeName of [STORE_NAME, DEAD_LETTER_STORE]) {
      const req = tx.objectStore(storeName).getAll();
      req.onsuccess = () => {
        for (const row of (req.result ?? []) as QueuedMutation[]) {
          if (row.userId === GUEST_OWNER)
            tx.objectStore(storeName).put({ ...row, userId: newUserId });
        }
      };
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });

  const push = pushAdoptedGuestData();
  guestAdoptionPush = push;
  void push.finally(() => {
    if (guestAdoptionPush === push) guestAdoptionPush = null;
  });
}

// ── Dead-letter recovery API ────────────────────────────────────────────────

export async function getDeadLetterCount(): Promise<number> {
  return countDeadLetters();
}

export async function listDeadLetters(): Promise<DeadLetterMutation[]> {
  return getAllDeadLetters();
}

async function resolveOwnerForRequeue(
  entry: DeadLetterMutation,
  cachedCurrentUser?: string | null
): Promise<string | undefined | null> {
  if (entry.reason !== 'ownerless' && !isOwnerless(entry.userId)) {
    return entry.userId;
  }
  if (cachedCurrentUser !== undefined) {
    if (!cachedCurrentUser) {
      logger.sync.warn('Cannot claim an ownerless change while signed out', { id: entry.id });
    }
    return cachedCurrentUser;
  }
  try {
    const { getCurrentUser } = await import('./supabaseAuth');
    const current = (await getCurrentUser())?.id ?? null;
    if (!current) {
      logger.sync.warn('Cannot claim an ownerless change while signed out', { id: entry.id });
      return null;
    }
    return current;
  } catch (err) {
    logger.sync.warn('Cannot resolve the current account to claim a change', err);
    return null;
  }
}

export async function retryDeadLetter(id: string): Promise<boolean> {
  const rows = await getAllDeadLetters();
  const entry = rows.find((row) => row.id === id);
  if (!entry) return false;

  const userId = await resolveOwnerForRequeue(entry);
  if (userId === null) return false;

  const { failedAt: _failedAt, reason: _reason, ...mutation } = entry;
  await requeueDeadLetterAtomically(id, {
    ...mutation,
    userId,
    retryCount: 0,
    transientFailures: 0,
    firstFailedAt: undefined,
    nextAttemptAt: undefined,
  });

  emitSyncQueueChanged();
  await processQueue();
  return true;
}

export async function retryAllDeadLetters(): Promise<number> {
  const rows = await getAllDeadLetters();
  if (rows.length === 0) return 0;

  // Resolve the signed-in account ONCE if any entry needs claiming.
  let cachedCurrentUser: string | null | undefined;
  if (rows.some((row) => row.reason === 'ownerless' || isOwnerless(row.userId))) {
    try {
      const { getCurrentUser } = await import('./supabaseAuth');
      cachedCurrentUser = (await getCurrentUser())?.id ?? null;
    } catch (err) {
      logger.sync.warn('Cannot resolve the current account to claim changes', err);
      cachedCurrentUser = null;
    }
  }

  let requeued = 0;
  for (const entry of rows) {
    const userId = await resolveOwnerForRequeue(entry, cachedCurrentUser);
    if (userId === null) continue;
    const { failedAt: _failedAt, reason: _reason, ...mutation } = entry;
    await requeueDeadLetterAtomically(entry.id, {
      ...mutation,
      userId,
      retryCount: 0,
      transientFailures: 0,
      firstFailedAt: undefined,
      nextAttemptAt: undefined,
    });
    requeued++;
  }

  if (requeued > 0) {
    emitSyncQueueChanged();
    await processQueue();
  }
  return requeued;
}

export async function discardDeadLetter(id: string): Promise<void> {
  const db = await openQueueDB();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(DEAD_LETTER_STORE, 'readwrite');
    tx.objectStore(DEAD_LETTER_STORE).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error ?? new Error('discardDeadLetter transaction aborted'));
  });
  logger.sync.warn('Discarded dead-letter mutation on user request', { id });
  emitSyncQueueChanged();
}

export async function exportDeadLetters(): Promise<string> {
  const rows = await getAllDeadLetters();
  return JSON.stringify({ exportedAt: new Date().toISOString(), mutations: rows }, null, 2);
}

export async function getQueuedRecordIds(entity: string): Promise<Set<string>> {
  const db = await openQueueDB();
  const rows = await new Promise<QueuedMutation[]>((resolve, reject) => {
    const found: QueuedMutation[] = [];
    const tx = db.transaction([STORE_NAME, DEAD_LETTER_STORE], 'readonly');
    for (const storeName of [STORE_NAME, DEAD_LETTER_STORE]) {
      const req = tx.objectStore(storeName).getAll();
      req.onsuccess = () => found.push(...((req.result ?? []) as QueuedMutation[]));
    }
    tx.oncomplete = () => resolve(found);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
  const ids = new Set<string>();
  for (const row of rows) {
    if (!row.type.startsWith(`${entity}:`)) continue;
    const recordId = getRecordId(row.type, row.payload);
    if (recordId) ids.add(recordId);
  }
  return ids;
}

export async function drainUnsyncedLedger(): Promise<void> {
  if (isOffline()) return;
  try {
    const { drainUnsyncedSessions } = await import('./sessionDb');
    const result = await drainUnsyncedSessions();
    if (result.pushed > 0 || result.queued > 0) {
      logger.sync.info('Drained unsynced workouts from the ledger', result);
      emitSyncQueueChanged();
    }
  } catch (err) {
    logger.sync.warn('Could not drain the unsynced-workout ledger', err);
  }
}

// ── Online/offline lifecycle ────────────────────────────────────────────────

function setupOnlineListener() {
  if (typeof window === 'undefined') return;

  window.addEventListener('online', async () => {
    try {
      logger.sync.info('Network back online, processing queue');
      const result = await processQueue();
      if (result.success > 0 || result.failed > 0) {
        logger.sync.info('Queue processing complete', result);
      }
      if (result.failed > 0) {
        await notifyRetriableFailures();
      }
    } catch (err) {
      logger.sync.error('Online-handler queue processing failed', err);
    }
    await drainUnsyncedLedger();
  });

  window.addEventListener('offline', () => {
    logger.sync.info('Network went offline');
  });
}

let initialized = false;
export function initOfflineSync() {
  if (initialized || typeof window === 'undefined') return;
  initialized = true;
  setupOnlineListener();

  processQueue()
    .then((result) => {
      if (result.success > 0) {
        logger.sync.info('Processed queued mutations on startup', result);
      }
      if (result.failed > 0) {
        void notifyRetriableFailures();
      }
    })
    .catch((err) => logger.sync.error('Startup queue processing failed', err))
    .then(() => drainUnsyncedLedger());

  setInterval(async () => {
    try {
      if (!navigator.onLine) return;
      const depth = await getQueueDepth();
      if (depth === 0) return;
      const result = await processQueue();
      if (result.success > 0 || result.failed > 0) {
        logger.sync.info('Periodic queue retry', result);
      }
      if (result.failed > 0) {
        await notifyRetriableFailures();
      }
    } catch (err) {
      logger.sync.error('Periodic queue retry failed', err);
    }
  }, 90_000);
}
