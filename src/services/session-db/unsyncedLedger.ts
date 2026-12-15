/**
 * Unsynced-record ledger stored in IndexedDB `pending_sync`.
 * Tracks every local record (workouts, templates, nutrition, body stats,
 * recovery, water) that has not yet been confirmed in the cloud, so the
 * sign-out guard, offline indicator, and automatic ledger drain have an
 * accurate inventory even when a write never reached the offline queue.
 */

import { logger } from '../../utils/logger';
import { STORES, dbDelete, dbGetAll, dbPut, initDB } from '../indexedDBCore';

/**
 * True when a record carries a soft-delete tombstone (deletedAt set).
 */
export const isTombstoned = (record: unknown): boolean =>
  Boolean((record as { deletedAt?: string | null }).deletedAt);

const UNSYNCED_TAG_PREFIX = 'unsynced-session:';
const UNSYNCED_RECORD_TAG_PREFIX = 'unsynced-record:';

interface UnsyncedMarkerRow {
  tag: string;
  /** Which object store the record lives in. Absent on legacy workout markers. */
  store?: string;
  /** Legacy field name — workout sessions only, kept so older markers still read. */
  sessionId?: string;
  recordId?: string;
  createdAt: string;
  /** Present only to keep the store's `retryCount` index well-formed. */
  retryCount: number;
}

/** A local record with no confirmed cloud copy. */
export interface UnsyncedRecordRef {
  store: string;
  recordId: string;
}

/** How many unsynced local records exist, split the way the warning copy needs. */
export interface UnsyncedRecordCounts {
  /** Workouts. Named separately because the sign-out dialog names them. */
  sessions: number;
  /** Nutrition, water and body-stat rows. */
  others: number;
  total: number;
}

const markerTag = (store: string, recordId: string): string =>
  store === STORES.WORKOUT_SESSIONS
    ? `${UNSYNCED_TAG_PREFIX}${recordId}`
    : `${UNSYNCED_RECORD_TAG_PREFIX}${store}:${recordId}`;

const parseMarker = (row: UnsyncedMarkerRow): UnsyncedRecordRef | null => {
  if (typeof row?.tag !== 'string') return null;

  if (row.tag.startsWith(UNSYNCED_TAG_PREFIX)) {
    const recordId = row.sessionId || row.tag.slice(UNSYNCED_TAG_PREFIX.length);
    return recordId ? { store: STORES.WORKOUT_SESSIONS, recordId } : null;
  }

  if (row.tag.startsWith(UNSYNCED_RECORD_TAG_PREFIX)) {
    if (row.store && row.recordId) return { store: row.store, recordId: row.recordId };
    const rest = row.tag.slice(UNSYNCED_RECORD_TAG_PREFIX.length);
    const split = rest.indexOf(':');
    if (split <= 0) return null;
    const store = rest.slice(0, split);
    const recordId = rest.slice(split + 1);
    return store && recordId ? { store, recordId } : null;
  }

  return null;
};

const readMarkers = async (): Promise<UnsyncedRecordRef[]> => {
  const rows = await dbGetAll<UnsyncedMarkerRow>(STORES.PENDING_SYNC);
  const refs: UnsyncedRecordRef[] = [];
  for (const row of rows) {
    const ref = parseMarker(row);
    if (ref) refs.push(ref);
  }
  return refs;
};

/**
 * Ids currently present (and not tombstoned) in one store.
 * `null` means the store could not be read — caller must assume the record is
 * still there (over-warning is recoverable; under-warning causes data loss).
 */
const liveIdsForStore = async (store: string): Promise<Set<string> | null> => {
  try {
    const rows = await dbGetAll<{ id?: string }>(store);
    const ids = new Set<string>();
    for (const row of rows) {
      if (row?.id && !isTombstoned(row)) ids.add(row.id);
    }
    return ids;
  } catch (err) {
    logger.sync.warn('Could not reconcile the unsynced ledger against a store', { store, err });
    return null;
  }
};

/**
 * Record that a row exists locally with no confirmed cloud copy.
 * Best-effort: never blocks the local save.
 */
export const markRecordUnsynced = async (store: string, recordId: string): Promise<void> => {
  if (!store || !recordId) return;
  try {
    const marker: UnsyncedMarkerRow = {
      tag: markerTag(store, recordId),
      store,
      recordId,
      ...(store === STORES.WORKOUT_SESSIONS ? { sessionId: recordId } : {}),
      createdAt: new Date().toISOString(),
      retryCount: 0,
    };
    await dbPut(STORES.PENDING_SYNC, marker);
  } catch (err) {
    logger.sync.warn('Could not record an unsynced-record marker', { store, err });
  }
};

/** Drop the marker once the cloud copy is confirmed or the local row is gone. */
export const clearUnsyncedRecordMarker = async (store: string, recordId: string): Promise<void> => {
  if (!store || !recordId) return;
  try {
    await dbDelete(STORES.PENDING_SYNC, markerTag(store, recordId));
  } catch (err) {
    logger.sync.warn('Could not clear an unsynced-record marker', { store, err });
  }
};

/**
 * Mark many local records unsynced in a single IndexedDB transaction.
 * Best-effort: never blocks the caller.
 */
export const markRecordsUnsyncedBatch = async (
  entries: readonly { store: string; recordId: string }[]
): Promise<void> => {
  const valid = entries.filter((entry) => entry.store && entry.recordId);
  if (valid.length === 0) return;

  const now = new Date().toISOString();
  const markers: UnsyncedMarkerRow[] = valid.map(({ store, recordId }) => ({
    tag: markerTag(store, recordId),
    store,
    recordId,
    ...(store === STORES.WORKOUT_SESSIONS ? { sessionId: recordId } : {}),
    createdAt: now,
    retryCount: 0,
  }));

  try {
    if (typeof initDB === 'function') {
      const db = await initDB();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORES.PENDING_SYNC, 'readwrite');
        const store = tx.objectStore(STORES.PENDING_SYNC);
        for (const marker of markers) store.put(marker);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error ?? new Error('Pending sync marker batch aborted'));
      });
      return;
    }
    await Promise.all(markers.map((marker) => dbPut(STORES.PENDING_SYNC, marker)));
  } catch (err) {
    logger.sync.warn('Could not record unsynced-record markers in batch', {
      count: valid.length,
      err,
    });
  }
};

/**
 * Clear many unsynced-record markers for one store in a single IndexedDB transaction.
 * Best-effort: never blocks the caller.
 */
export const clearUnsyncedRecordMarkersBatch = async (
  store: string,
  recordIds: readonly string[]
): Promise<void> => {
  if (!store || recordIds.length === 0) return;
  const tags: string[] = [];
  for (const recordId of recordIds) {
    if (recordId) tags.push(markerTag(store, recordId));
  }
  if (tags.length === 0) return;

  try {
    if (typeof initDB === 'function') {
      const db = await initDB();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORES.PENDING_SYNC, 'readwrite');
        const objectStore = tx.objectStore(STORES.PENDING_SYNC);
        for (const tag of tags) objectStore.delete(tag);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error ?? new Error('Pending sync clear batch aborted'));
      });
      return;
    }
    await Promise.all(tags.map((tag) => dbDelete(STORES.PENDING_SYNC, tag)));
  } catch (err) {
    logger.sync.warn('Could not clear unsynced-record markers in batch', {
      store,
      count: tags.length,
      err,
    });
  }
};

export const markSessionUnsynced = (sessionId: string): Promise<void> =>
  markRecordUnsynced(STORES.WORKOUT_SESSIONS, sessionId);

export const clearUnsyncedSessionMarker = (sessionId: string): Promise<void> =>
  clearUnsyncedRecordMarker(STORES.WORKOUT_SESSIONS, sessionId);

/**
 * Every local record with no confirmed cloud copy, reconciled against what is
 * actually live in each store (read-only).
 */
export const getUnsyncedRecords = async (): Promise<UnsyncedRecordRef[]> => {
  try {
    const refs = await readMarkers();
    if (refs.length === 0) return [];

    const uniqueStores = [...new Set(refs.map((ref) => ref.store))];
    const storeLiveLists = await Promise.all(uniqueStores.map((store) => liveIdsForStore(store)));
    const live = new Map<string, Set<string> | null>();
    uniqueStores.forEach((store, idx) => {
      live.set(store, storeLiveLists[idx] ?? null);
    });

    return refs.filter((ref) => {
      const ids = live.get(ref.store);
      return ids ? ids.has(ref.recordId) : true;
    });
  } catch (err) {
    logger.sync.warn('Could not read the unsynced-record ledger', err);
    return [];
  }
};

export const getUnsyncedRecordCounts = async (): Promise<UnsyncedRecordCounts> => {
  const refs = await getUnsyncedRecords();
  const sessions = refs.filter((ref) => ref.store === STORES.WORKOUT_SESSIONS).length;
  return { sessions, others: refs.length - sessions, total: refs.length };
};

/** Ids of sessions written locally with no confirmed cloud copy. */
export const getUnsyncedSessionIds = async (): Promise<string[]> =>
  (await getUnsyncedRecords())
    .filter((ref) => ref.store === STORES.WORKOUT_SESSIONS)
    .map((ref) => ref.recordId);

/** How many local workouts exist with no confirmed cloud copy. */
export const getUnsyncedSessionCount = async (): Promise<number> =>
  (await getUnsyncedSessionIds()).length;

/** Ids of every ledgered SESSION (unreconciled), or null if unreadable. */
export const ledgeredSessionIds = async (): Promise<string[] | null> => {
  try {
    return (await readMarkers())
      .filter((ref) => ref.store === STORES.WORKOUT_SESSIONS)
      .map((ref) => ref.recordId);
  } catch (err) {
    logger.sync.warn('Could not read the unsynced-session ledger', err);
    return null;
  }
};
