/**
 * IndexedDB storage primitives and dedup/record-key helpers for SparkOS_Queue.
 */

import {
  DEAD_LETTER_STORE,
  type DeadLetterMutation,
  LEASE_STORE,
  type MutationType,
  type QueuedMutation,
  STORE_NAME,
} from './types';

let queueDbInstance: IDBDatabase | null = null;
let queueDbOpenPromise: Promise<IDBDatabase> | null = null;

export function openQueueDB(): Promise<IDBDatabase> {
  if (queueDbInstance) return Promise.resolve(queueDbInstance);
  if (queueDbOpenPromise) return queueDbOpenPromise;

  if (typeof indexedDB === 'undefined') {
    return Promise.reject(new Error('IndexedDB is unavailable in this environment'));
  }

  // v2 added the dead-letter store; v3 added the cross-tab lease store.
  let request: IDBOpenDBRequest;
  try {
    request = indexedDB.open('SparkOS_Queue', 3);
  } catch (err) {
    return Promise.reject(err);
  }

  queueDbOpenPromise = new Promise((resolve, reject) => {
    request.onerror = () => {
      queueDbOpenPromise = null;
      reject(request.error);
    };
    request.onblocked = () => {
      queueDbOpenPromise = null;
      reject(new Error('openQueueDB blocked: close other tabs using this database'));
    };
    request.onsuccess = () => {
      queueDbInstance = request.result;
      queueDbOpenPromise = null;
      queueDbInstance.onversionchange = () => {
        queueDbInstance?.close();
        queueDbInstance = null;
      };
      queueDbInstance.onclose = () => {
        queueDbInstance = null;
      };
      resolve(queueDbInstance);
    };
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: 'id' });
        store.createIndex('timestamp', 'timestamp', { unique: false });
        store.createIndex('type', 'type', { unique: false });
      }
      if (!db.objectStoreNames.contains(DEAD_LETTER_STORE)) {
        const dead = db.createObjectStore(DEAD_LETTER_STORE, { keyPath: 'id' });
        dead.createIndex('failedAt', 'failedAt', { unique: false });
      }
      if (!db.objectStoreNames.contains(LEASE_STORE)) {
        db.createObjectStore(LEASE_STORE, { keyPath: 'name' });
      }
    };
  });
  return queueDbOpenPromise;
}

// Monotonic sequence generator seeded from Date.now(), strictly increasing.
let lastSeq = 0;
export function nextSeq(): number {
  lastSeq = Math.max(lastSeq + 1, Date.now());
  return lastSeq;
}

export async function getAllMutations(): Promise<QueuedMutation[]> {
  const db = await openQueueDB();
  const mutations = await new Promise<QueuedMutation[]>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const store = tx.objectStore(STORE_NAME);
    const index = store.index('timestamp');
    const req = index.getAll();
    req.onsuccess = () => resolve(req.result as QueuedMutation[]);
    req.onerror = () => reject(req.error);
  });
  return mutations.sort((a, b) => (a.seq ?? a.timestamp) - (b.seq ?? b.timestamp));
}

/** True while a row with this id is still in the active queue. */
export async function isStillQueued(id: string): Promise<boolean> {
  const db = await openQueueDB();
  return new Promise((resolve, reject) => {
    const req = db.transaction(STORE_NAME, 'readonly').objectStore(STORE_NAME).count(id);
    req.onsuccess = () => resolve(req.result > 0);
    req.onerror = () => reject(req.error);
  });
}

export async function countMutations(): Promise<number> {
  const db = await openQueueDB();
  return new Promise((resolve, reject) => {
    const req = db.transaction(STORE_NAME, 'readonly').objectStore(STORE_NAME).count();
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function putMutation(mutation: QueuedMutation): Promise<void> {
  const db = await openQueueDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(mutation);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error ?? new Error('putMutation transaction aborted'));
  });
}

export async function deleteMutation(id: string): Promise<void> {
  const db = await openQueueDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error ?? new Error('deleteMutation transaction aborted'));
  });
}

/**
 * Delete a queue row ONLY if it still holds the revision we replayed
 * (protects newer edits overwritten under the same dedup id during replay).
 */
export async function deleteMutationIfUnchanged(
  id: string,
  expectedSeq?: number
): Promise<boolean> {
  const db = await openQueueDB();
  return new Promise((resolve, reject) => {
    let deleted = false;
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const read = store.get(id);
    read.onsuccess = () => {
      const current = read.result as QueuedMutation | undefined;
      if (!current) {
        deleted = true;
        return;
      }
      if (current.seq !== expectedSeq) return;
      store.delete(id);
      deleted = true;
    };
    tx.oncomplete = () => resolve(deleted);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

/**
 * Write back a retried mutation ONLY if the stored row is still the revision we
 * replayed — otherwise a newer revision would be overwritten by a stale snapshot.
 */
export async function putMutationIfUnchanged(
  mutation: QueuedMutation,
  expectedSeq?: number
): Promise<boolean> {
  const db = await openQueueDB();
  return new Promise((resolve, reject) => {
    let written = false;
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const read = store.get(mutation.id);
    read.onsuccess = () => {
      const current = read.result as QueuedMutation | undefined;
      if (!current || current.seq !== expectedSeq) return;
      store.put(mutation);
      written = true;
    };
    tx.oncomplete = () => resolve(written);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

export async function clearQueue(): Promise<void> {
  const db = await openQueueDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).clear();
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error ?? new Error('clearQueue transaction aborted'));
  });
}

/**
 * Atomically move a mutation out of the active queue into the dead-letter store
 * ONLY when the queue row still matches the revision being replayed.
 */
export async function moveToDeadLetter(
  mutation: QueuedMutation,
  reason: DeadLetterMutation['reason']
): Promise<boolean> {
  const db = await openQueueDB();
  const entry: DeadLetterMutation = { ...mutation, failedAt: Date.now(), reason };
  return new Promise((resolve, reject) => {
    let moved = false;
    const tx = db.transaction([STORE_NAME, DEAD_LETTER_STORE], 'readwrite');
    const queue = tx.objectStore(STORE_NAME);
    const read = queue.get(mutation.id);
    read.onsuccess = () => {
      const current = read.result as QueuedMutation | undefined;
      if (!current || current.seq !== mutation.seq) return;
      tx.objectStore(DEAD_LETTER_STORE).put(entry);
      queue.delete(mutation.id);
      moved = true;
    };
    tx.oncomplete = () => resolve(moved);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

export async function getAllDeadLetters(): Promise<DeadLetterMutation[]> {
  const db = await openQueueDB();
  const rows = await new Promise<DeadLetterMutation[]>((resolve, reject) => {
    const tx = db.transaction(DEAD_LETTER_STORE, 'readonly');
    const req = tx.objectStore(DEAD_LETTER_STORE).getAll();
    req.onsuccess = () => resolve(req.result as DeadLetterMutation[]);
    req.onerror = () => reject(req.error);
  });
  return rows.sort((a, b) => b.failedAt - a.failedAt);
}

export async function countDeadLetters(): Promise<number> {
  const db = await openQueueDB();
  return new Promise((resolve, reject) => {
    const req = db
      .transaction(DEAD_LETTER_STORE, 'readonly')
      .objectStore(DEAD_LETTER_STORE)
      .count();
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

/**
 * Atomically move a dead-letter entry back into the active mutation queue
 * and delete it from the dead-letter store in ONE transaction.
 */
export async function requeueDeadLetterAtomically(
  id: string,
  mutation: QueuedMutation
): Promise<void> {
  const db = await openQueueDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction([STORE_NAME, DEAD_LETTER_STORE], 'readwrite');
    tx.objectStore(STORE_NAME).put(mutation);
    tx.objectStore(DEAD_LETTER_STORE).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error ?? new Error('requeueDeadLetter transaction aborted'));
  });
}

export async function clearDeadLetterStore(): Promise<void> {
  const db = await openQueueDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(DEAD_LETTER_STORE, 'readwrite');
    tx.objectStore(DEAD_LETTER_STORE).clear();
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error ?? new Error('clearDeadLetterStore transaction aborted'));
  });
}

// ── Dedup & record-key helpers ──────────────────────────────────────────────

/** Extract the underlying record id from a mutation payload. */
export function getRecordId(type: MutationType, payload: unknown): string | null {
  if (typeof payload === 'string' && payload.length > 0) {
    return payload;
  }
  if (payload && typeof payload === 'object') {
    const obj = payload as { id?: unknown; key?: unknown };
    if (type === 'setting:update') {
      if (typeof obj.key === 'string' && obj.key.length > 0) return obj.key;
      if (typeof obj.id === 'string' && obj.id.length > 0) return obj.id;
      return null;
    }
    if (typeof obj.id === 'string' && obj.id.length > 0) return obj.id;
  }
  return null;
}

/** Compose an in-memory dedup key from mutation type + record id. */
export function getDedupKey(type: MutationType, payload: unknown): string | null {
  const recordId = getRecordId(type, payload);
  if (!recordId) return null;
  return `${type}::${recordId}`;
}

/**
 * The IndexedDB store a mutation type writes to, for the seven stores that
 * carry unsynced-ledger markers (`null` for marker-less stores).
 */
export function markerStoreFor(type: MutationType): string | null {
  switch (type) {
    case 'session:create':
    case 'session:update':
    case 'session:delete':
      return 'workout_sessions';
    case 'template:create':
    case 'template:update':
    case 'template:delete':
      return 'workout_templates';
    case 'nutrition:create':
    case 'nutrition:update':
    case 'nutrition:delete':
      return 'nutrition_logs';
    case 'bodyweight:create':
    case 'bodyweight:delete':
      return 'body_weight';
    case 'measurement:create':
    case 'measurement:delete':
      return 'body_measurements';
    case 'recovery:create':
    case 'recovery:delete':
      return 'recovery_logs';
    case 'water:create':
    case 'water:delete':
      return 'water_logs';
    default:
      return null;
  }
}

/**
 * For `<entity>:delete` of one record, the pending create/update writes of that
 * record it makes obsolete.
 */
export function obsoletedByDelete(
  type: MutationType,
  payload: unknown
): { types: ReadonlySet<string>; recordId: string } | null {
  if (!type.endsWith(':delete')) return null;
  const recordId = getRecordId(type, payload);
  if (!recordId) return null;
  const entity = type.slice(0, -':delete'.length);
  return { types: new Set([`${entity}:create`, `${entity}:update`]), recordId };
}
