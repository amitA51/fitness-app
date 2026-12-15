/**
 * Cloud Merge Service
 *
 * Shared, non-destructive merge helpers for syncing cloud records into local
 * IndexedDB, plus the generic merge/replace operations for record types that do
 * not have a dedicated CRUD module (measurements, personal records, recovery
 * logs, nutrition logs, user settings, AI conversations).
 */

import { logger } from '../utils/logger';
import { STORES, dbGetAll, initDB } from './indexedDBCore';

interface AIMessageLike {
  id: string;
  role?: string;
  content?: string;
  timestamp?: string;
}

interface AIConversationLike {
  id?: string;
  title?: string;
  messages?: AIMessageLike[];
  context?: Record<string, unknown>;
  createdAt?: string;
  updatedAt?: string;
  deletedAt?: string | null;
}

// ==================== REPLACE FROM CLOUD (for pullAllData) ====================
// These functions merge cloud data into local IndexedDB non-destructively.

/**
 * Merge body measurements from cloud into local IndexedDB without dropping
 * local-only records. Name kept for backwards compatibility; the implementation
 * is now non-destructive (delegates to mergeGenericRecords defined below).
 */
export const replaceBodyMeasurementsFromCloud = async (measurements: unknown[]): Promise<void> => {
  await mergeGenericRecords(
    STORES.BODY_MEASUREMENTS,
    (measurements as { id?: string; createdAt?: string; updatedAt?: string }[]) ?? []
  );
};

/**
 * Merge personal records from cloud (non-destructive).
 */
export const replacePersonalRecordsFromCloud = async (records: unknown[]): Promise<void> => {
  await mergeGenericRecords(
    STORES.PERSONAL_RECORDS,
    (records as { id?: string; createdAt?: string; updatedAt?: string }[]) ?? []
  );
};

/**
 * Merge recovery logs from cloud (non-destructive).
 */
export const replaceRecoveryLogsFromCloud = async (logs: unknown[]): Promise<void> => {
  await mergeGenericRecords(
    STORES.RECOVERY_LOGS,
    (logs as { id?: string; createdAt?: string; updatedAt?: string }[]) ?? []
  );
};

/**
 * Merge nutrition logs from cloud (non-destructive).
 */
export const replaceNutritionLogsFromCloud = async (logs: unknown[]): Promise<void> => {
  await mergeGenericRecords(
    STORES.NUTRITION_LOGS,
    (logs as { id?: string; createdAt?: string; updatedAt?: string }[]) ?? []
  );
};

/**
 * Merge user settings from cloud (non-destructive).
 * USER_SETTINGS store uses keyPath 'key', not 'id'.
 */
export const replaceUserSettingsFromCloud = async (settings: unknown[]): Promise<void> => {
  await mergeGenericRecords(
    STORES.USER_SETTINGS,
    (settings as { id?: string; key?: string; createdAt?: string; updatedAt?: string }[]) ?? [],
    'key'
  );
};

/**
 * Merge AI conversations from cloud (non-destructive).
 */
export const replaceAIConversationsFromCloud = async (conversations: unknown[]): Promise<void> => {
  await mergeGenericRecords(
    STORES.AI_CONVERSATIONS,
    (conversations as { id?: string; createdAt?: string; updatedAt?: string }[]) ?? []
  );
};

// ==================== MERGE FROM CLOUD (non-destructive) ====================

interface TimestampedRecord {
  id?: string;
  key?: string;
  createdAt?: string;
  updatedAt?: string;
  deletedAt?: string | null;
}

/** Parse a date string to epoch ms, returning 0 for invalid/missing values. */
export const safeTimestamp = (value: string | undefined | null): number => {
  if (!value) return 0;
  const t = new Date(value).getTime();
  return Number.isNaN(t) ? 0 : t;
};

/**
 * Generic merge for simple timestamped records.
 * @param keyField  The field used as the IDB keyPath (default 'id', 'key' for USER_SETTINGS).
 */
export async function mergeGenericRecords<T extends TimestampedRecord>(
  storeName: string,
  cloudRecords: T[],
  keyField: 'id' | 'key' = 'id'
): Promise<{
  added: number;
  updated: number;
  kept: number;
  deleted: number;
  /**
   * Keys whose local copy was NEWER than the cloud tombstone that removed it.
   * Delete-wins is intentional, but this makes the discarded edits countable
   * instead of invisible.
   */
  conflictedDeletes: number;
  /**
   * Keys whose CLOUD copy is at or ahead of the local one after this merge, so
   * an unsynced-ledger marker for them is now provably stale.
   *
   * Three of the seven ledgered stores already cleared markers on pull; the four
   * that go through this function did not, which left a permanent false "you have
   * unsynced data" warning with no user action able to clear it. The revision
   * rule is the one `mergeWorkoutTemplatesFromCloud` documents: clear when the
   * cloud copy is at or ahead of local, KEEP the marker when the cloud copy is
   * older, because these rows are mutable and an older cloud copy means the local
   * edit really has not been pushed.
   */
  confirmed: string[];
}> {
  const localRecords = await dbGetAll<T>(storeName);
  const localMap = new Map(
    localRecords.map((r) => [String((keyField === 'key' ? r.key : r.id) ?? ''), r])
  );

  let added = 0;
  let updated = 0;
  let kept = 0;
  let deleted = 0;

  const writes: T[] = [];
  const deletes: string[] = [];
  const conflictedDeletes: string[] = [];
  const confirmed: string[] = [];

  for (const cloud of cloudRecords) {
    const cloudKey = String((keyField === 'key' ? cloud.key : cloud.id) ?? '');
    if (!cloudKey) continue; // skip records without a usable key

    // DA-7: a tombstoned cloud record is removed locally.
    //
    // The delete WINS even against a newer local edit. That is the server's
    // stated policy (`sync_lww_guard` applies a new tombstone regardless of
    // timestamps: "a user's delete outranks a concurrent edit"), and the client
    // has to converge on it — pushing the local edit back would be refused,
    // because the guard restores `deleted_at` whenever an incoming payload omits
    // it. Fighting it here would just produce a row that flickers.
    //
    // What was wrong was doing it SILENTLY. A user could edit a record on an
    // offline phone, have it deleted on a laptop, and lose the edit with nothing
    // logged anywhere. The comparison below does not change the outcome; it makes
    // the discarded work visible in the logs and in the returned counts, which is
    // what any support investigation needs.
    if (cloud.deletedAt) {
      const local = localMap.get(cloudKey);
      if (local) {
        const localTime = safeTimestamp(local.updatedAt) || safeTimestamp(local.createdAt);
        const tombstoneTime = safeTimestamp(cloud.deletedAt);
        if (localTime > tombstoneTime) {
          conflictedDeletes.push(cloudKey);
          logger.sync.warn('Cloud deletion discarded a newer local edit (delete-wins policy)', {
            store: storeName,
            key: cloudKey,
            localUpdatedAt: local.updatedAt,
            deletedAt: cloud.deletedAt,
          });
        }
        deletes.push(cloudKey);
        // The local row is going away, so any marker for it is stale by
        // definition — a record that no longer exists cannot be unsynced data.
        confirmed.push(cloudKey);
        deleted++;
      }
      continue;
    }

    const local = localMap.get(cloudKey);
    if (!local) {
      writes.push(cloud);
      confirmed.push(cloudKey);
      added++;
    } else {
      const localTime = safeTimestamp(local.updatedAt) || safeTimestamp(local.createdAt);
      const cloudTime = safeTimestamp(cloud.updatedAt) || safeTimestamp(cloud.createdAt);
      // Cloud wins on strictly newer; on tie or both-zero, keep local (no-op).
      if (cloudTime > localTime) {
        writes.push(cloud);
        confirmed.push(cloudKey);
        updated++;
      } else {
        // A TIE means the cloud already holds this exact revision, so the marker
        // is stale. A cloud copy that is OLDER means the local edit has genuinely
        // not been pushed — keep warning about it.
        if (cloudTime === localTime) confirmed.push(cloudKey);
        kept++;
      }
    }
  }

  // DA-10: Atomic transaction — all writes and deletes succeed or none do
  if (writes.length > 0 || deletes.length > 0) {
    const db = await initDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(storeName, 'readwrite');
      const store = tx.objectStore(storeName);
      for (const record of writes) {
        store.put(record);
      }
      for (const key of deletes) {
        store.delete(key);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error ?? new Error('Merge transaction aborted'));
    });
  }

  return {
    added,
    updated,
    kept,
    deleted,
    conflictedDeletes: conflictedDeletes.length,
    confirmed,
  };
}

/**
 * Drop the unsynced-ledger markers a pull has just proved stale.
 *
 * Imported lazily: `sessionDb` imports `safeTimestamp` from this module, so a
 * static import would close the cycle. Best-effort — a leftover marker is a false
 * warning, never a reason to fail a merge that already wrote its rows.
 */
const clearConfirmedMarkers = async (storeName: string, confirmed: string[]): Promise<void> => {
  if (confirmed.length === 0) return;
  try {
    const { clearUnsyncedRecordMarkersBatch } = await import('./sessionDb');
    await clearUnsyncedRecordMarkersBatch(storeName, confirmed);
  } catch (err) {
    logger.sync.warn('Could not clear unsynced markers after a pull', { store: storeName, err });
  }
};

/**
 * Merge plus marker hygiene, for the stores that carry unsynced-ledger markers.
 * `workout_sessions`, `water_logs` and `workout_templates` already did this in
 * their own merge functions; these four were the ones warning forever.
 */
const mergeLedgeredRecords = async <T extends TimestampedRecord>(
  storeName: string,
  cloudRecords: T[]
) => {
  const result = await mergeGenericRecords(storeName, cloudRecords);
  await clearConfirmedMarkers(storeName, result.confirmed);
  return result;
};

export const mergeBodyMeasurementsFromCloud = (
  measurements: { id: string; createdAt?: string; updatedAt?: string }[]
) => mergeLedgeredRecords(STORES.BODY_MEASUREMENTS, measurements);
export const mergePersonalRecordsFromCloud = (
  records: { id: string; createdAt?: string; updatedAt?: string }[]
) => mergeGenericRecords(STORES.PERSONAL_RECORDS, records);
export const mergeRecoveryLogsFromCloud = (
  logs: { id: string; createdAt?: string; updatedAt?: string }[]
) => mergeLedgeredRecords(STORES.RECOVERY_LOGS, logs);
export const mergeNutritionLogsFromCloud = (
  logs: { id: string; createdAt?: string; updatedAt?: string }[]
) => mergeLedgeredRecords(STORES.NUTRITION_LOGS, logs);
export const mergeUserSettingsFromCloud = (
  settings: { id?: string; key?: string; createdAt?: string; updatedAt?: string }[]
) => mergeGenericRecords(STORES.USER_SETTINGS, settings, 'key');

/**
 * Union two message lists by message id, keeping every unique message from
 * both sides and sorting chronologically by timestamp. When the same id
 * appears on both sides the newer (later timestamp) copy wins. Pure function.
 */
export const unionMessagesById = (
  local: AIMessageLike[] = [],
  cloud: AIMessageLike[] = []
): AIMessageLike[] => {
  const byId = new Map<string, AIMessageLike>();
  const ingest = (msg: AIMessageLike) => {
    if (!msg || !msg.id) return;
    const existing = byId.get(msg.id);
    if (!existing) {
      byId.set(msg.id, msg);
      return;
    }
    // Same id on both sides: keep the one with the newer timestamp.
    if (safeTimestamp(msg.timestamp) >= safeTimestamp(existing.timestamp)) {
      byId.set(msg.id, msg);
    }
  };
  for (const msg of local) ingest(msg);
  for (const msg of cloud) ingest(msg);
  return Array.from(byId.values()).sort(
    (a, b) => safeTimestamp(a.timestamp) - safeTimestamp(b.timestamp)
  );
};

/**
 * Merge AI conversations from cloud with per-message reconciliation.
 *
 * Whole-array LWW (the generic merge) discards messages when two devices append
 * to the same conversation in parallel — the older write's messages vanish.
 * Instead we union messages by `message.id` (keeping both sides, sorted by
 * timestamp) and resolve conversation-level metadata (title/context) by LWW on
 * `updatedAt`. Tombstone-aware and atomic, like mergeGenericRecords.
 */
export async function mergeAIConversationsFromCloud(
  cloudConversations: AIConversationLike[]
): Promise<{ added: number; updated: number; kept: number; deleted: number }> {
  const localRecords = await dbGetAll<AIConversationLike>(STORES.AI_CONVERSATIONS);
  const localMap = new Map(localRecords.map((c) => [String(c.id ?? ''), c]));

  let added = 0;
  let updated = 0;
  let kept = 0;
  let deleted = 0;

  const writes: AIConversationLike[] = [];
  const deletes: string[] = [];

  for (const cloud of cloudConversations) {
    const cloudKey = String(cloud.id ?? '');
    if (!cloudKey) continue;

    if (cloud.deletedAt) {
      if (localMap.has(cloudKey)) {
        deletes.push(cloudKey);
        deleted++;
      }
      continue;
    }

    const local = localMap.get(cloudKey);
    if (!local) {
      writes.push(cloud);
      added++;
      continue;
    }

    const localMessages = local.messages ?? [];
    const mergedMessages = unionMessagesById(localMessages, cloud.messages);
    const localTime = safeTimestamp(local.updatedAt) || safeTimestamp(local.createdAt);
    const cloudTime = safeTimestamp(cloud.updatedAt) || safeTimestamp(cloud.createdAt);
    const cloudIsNewer = cloudTime > localTime;

    // Conversation-level metadata follows LWW; messages are always unioned so
    // no side loses history. Check both count and message content/timestamp so
    // same-length cloud edits are not silently skipped.
    const messagesChanged =
      mergedMessages.length !== localMessages.length ||
      mergedMessages.some((msg, i) => {
        const localMsg = localMessages[i];
        return (
          !localMsg ||
          msg.id !== localMsg.id ||
          msg.role !== localMsg.role ||
          msg.content !== localMsg.content ||
          msg.timestamp !== localMsg.timestamp
        );
      });
    if (!cloudIsNewer && !messagesChanged) {
      kept++;
      continue;
    }

    const base = cloudIsNewer ? cloud : local;
    writes.push({
      ...base,
      id: local.id ?? cloud.id,
      messages: mergedMessages,
      updatedAt:
        cloudTime > localTime
          ? (cloud.updatedAt ?? local.updatedAt)
          : (local.updatedAt ?? cloud.updatedAt),
    });
    updated++;
  }

  if (writes.length > 0 || deletes.length > 0) {
    const db = await initDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORES.AI_CONVERSATIONS, 'readwrite');
      const store = tx.objectStore(STORES.AI_CONVERSATIONS);
      for (const record of writes) {
        store.put(record);
      }
      for (const key of deletes) {
        store.delete(key);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error ?? new Error('AI merge transaction aborted'));
    });
  }

  return { added, updated, kept, deleted };
}
