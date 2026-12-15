import {
  DEFAULT_GLASS_ML,
  DEFAULT_WATER_GOAL_ML,
  GLASS_SIZE_BOUNDS,
  WATER_GOAL_BOUNDS,
  WATER_SETTINGS_KEY,
} from '../constants/nutrition';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { todayStr } from '../utils/dateUtils';
import { safeJsonParse, writeJsonStorage } from '../utils/safeJson';
import { STORES, dbGetAll, dbGetByIndex, dbGetByRange, dbPut, initDB } from './indexedDBCore';
import { mirrorLocalKey } from './localStateMirror';
import { queueMutation } from './offlineQueue';
import { serverNowIso } from './serverClock';
import {
  clearUnsyncedRecordMarker,
  clearUnsyncedRecordMarkersBatch,
  markRecordUnsynced,
} from './sessionDb';
import { resolveCurrentUserOrNull } from './supabaseAuth';
import { toWaterRow } from './supabaseRowMappers';
import { fetchAllPages } from './supabaseSyncPagination';

export interface WaterEntry {
  id: string;
  date: string; // YYYY-MM-DD
  amountMl: number;
  createdAt: string;
  // Soft-delete tombstone. Set when the entry is deleted so the deletion
  // propagates to other devices on pull (matching how sessions are handled).
  deletedAt?: string | null;
}

/** Event broadcast after any water mutation so listeners (chart, tracker)
 * can refresh, mirroring the `settings-updated` pattern used for goals. */
export const WATER_UPDATED_EVENT = 'water-updated';

/** Persisted, user-configurable water settings. */
export interface WaterSettings {
  /** Daily hydration goal in milliliters. */
  goalMl: number;
  /** Single-glass size in milliliters (the +/- step). */
  glassMl: number;
}

function broadcastWaterUpdated(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(WATER_UPDATED_EVENT));
  }
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

/**
 * Read the user's water settings from localStorage, falling back to defaults
 * and clamping to sane bounds so a corrupt or hostile value can't break the UI.
 * Mirrors the `nutrition_goals` read pattern used for calorie goals.
 */
export function getWaterSettings(): WaterSettings {
  let parsed: Partial<WaterSettings> | null = null;
  if (typeof localStorage !== 'undefined') {
    try {
      parsed =
        safeJsonParse<Partial<WaterSettings>>(localStorage.getItem(WATER_SETTINGS_KEY)) ?? null;
    } catch {
      parsed = null;
    }
  }
  const goalRaw =
    typeof parsed?.goalMl === 'number' && Number.isFinite(parsed.goalMl)
      ? parsed.goalMl
      : DEFAULT_WATER_GOAL_ML;
  const glassRaw =
    typeof parsed?.glassMl === 'number' && Number.isFinite(parsed.glassMl)
      ? parsed.glassMl
      : DEFAULT_GLASS_ML;
  return {
    goalMl: clamp(goalRaw, WATER_GOAL_BOUNDS.min, WATER_GOAL_BOUNDS.max),
    glassMl: clamp(glassRaw, GLASS_SIZE_BOUNDS.min, GLASS_SIZE_BOUNDS.max),
  };
}

/**
 * Persist water settings and broadcast `water-updated` so the tracker and chart
 * re-read immediately. Values are clamped on the way in. Mirrors
 * `saveNutritionGoals`.
 */
export function saveWaterSettings(settings: WaterSettings): void {
  const goalRaw = Number.isFinite(settings.goalMl) ? settings.goalMl : DEFAULT_WATER_GOAL_ML;
  const glassRaw = Number.isFinite(settings.glassMl) ? settings.glassMl : DEFAULT_GLASS_ML;
  const clamped: WaterSettings = {
    goalMl: clamp(goalRaw, WATER_GOAL_BOUNDS.min, WATER_GOAL_BOUNDS.max),
    glassMl: clamp(glassRaw, GLASS_SIZE_BOUNDS.min, GLASS_SIZE_BOUNDS.max),
  };
  writeJsonStorage(WATER_SETTINGS_KEY, clamped);
  // Back the hydration goal and glass size up to the cloud. They were
  // localStorage-only AND listed in USER_SCOPED_STORAGE_REGISTRY, so
  // `clearUserScopedLocalData` deleted them on an account switch with no copy
  // anywhere — the user's custom goal silently reverted to DEFAULT_WATER_GOAL_ML.
  // Same mechanism `saveNutritionGoals` uses. See services/localStateMirror.
  mirrorLocalKey(WATER_SETTINGS_KEY);
  broadcastWaterUpdated();
}

export function getWaterGoal(): number {
  return getWaterSettings().goalMl;
}

export function getGlassSize(): number {
  return getWaterSettings().glassMl;
}

export async function addWaterEntry(
  amountMl: number,
  date: string = todayStr()
): Promise<WaterEntry> {
  const entry: WaterEntry = {
    id: crypto.randomUUID(),
    date,
    amountMl,
    createdAt: new Date().toISOString(),
  };
  await dbPut(STORES.WATER_LOGS, entry);
  broadcastWaterUpdated();

  // No cloud configured means nothing to sync to and nothing at risk — mirrors
  // syncWithRetry, which returns early in that case rather than queueing.
  if (isSupabaseConfigured()) {
    const user = await resolveCurrentUserOrNull();
    // Ledger FIRST (services/sessionDb). From here until the cloud confirms,
    // this entry exists in exactly one place; recording that is what lets the
    // sign-out guard and the offline indicator see it at all — including if the
    // tab is closed while the request is still in flight.
    await markRecordUnsynced(STORES.WATER_LOGS, entry.id);

    if (user) {
      try {
        await syncWaterEntryToCloud(user.id, entry);
        await clearUnsyncedRecordMarker(STORES.WATER_LOGS, entry.id);
      } catch {
        await queueMutation('water:create', entry);
      }
    } else {
      // THE FIX (T-115, same shape as sessionDb.saveWorkoutSession). This
      // enqueue used to live inside the `if (user)` above, and getCurrentUser()
      // returns null not only for a guest but for a signed-in user whose token
      // refresh just failed (services/supabaseAuth models that 401 path). That
      // user's entry was written locally with NOTHING scheduled to push it: the
      // enqueue IS syncWithRetry's queue argument everywhere else in this
      // codebase, so a guarded call that never runs leaves no queue row at all.
      //
      // queueMutation resolves and stamps ownership itself (real account id, or
      // GUEST_OWNER / UNKNOWN_OWNER), so no user id is needed from here. An
      // ownerless entry is quarantined into the dead-letter store on replay
      // (claimable from Settings) and re-stamped by adoptGuestDataForUser on a
      // first sign-in. Either way it is inside the machinery, not invisible to it.
      await queueMutation('water:create', entry);
    }
  }

  return entry;
}

export async function getTodayWaterTotal(): Promise<number> {
  return getWaterTotalForDate(todayStr());
}

/** Sum non-deleted water for a single day (indexed on `date`, clamped >= 0). */
export async function getWaterTotalForDate(date: string): Promise<number> {
  const rows = await dbGetByIndex<WaterEntry>(STORES.WATER_LOGS, 'date', date);
  let total = 0;
  for (const e of rows) {
    if (!e.deletedAt) total += e.amountMl;
  }
  return Math.max(0, total);
}

export async function getTodayWaterEntries(): Promise<WaterEntry[]> {
  const rows = await dbGetByIndex<WaterEntry>(STORES.WATER_LOGS, 'date', todayStr());
  return rows.filter((e) => !e.deletedAt).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

export async function getWaterByDateRange(
  startDate: string,
  endDate: string
): Promise<WaterEntry[]> {
  const rows = await dbGetByRange<WaterEntry>(STORES.WATER_LOGS, 'date', startDate, endDate);
  return rows.filter((e) => !e.deletedAt);
}

export async function syncWaterEntryToCloud(userId: string, entry: WaterEntry): Promise<void> {
  if (!isSupabaseConfigured() || !supabase) return;
  // Route through the canonical row mapper so updated_at is serverClock
  // skew-corrected and tombstone rules match the bulk push path.
  const { error } = await supabase
    .from('water_logs')
    .upsert(toWaterRow(userId, entry), { onConflict: 'id' });
  if (error) {
    throw new Error(`water sync failed: ${error.message}`);
  }
}

/**
 * Soft-delete a water entry in the cloud by stamping `deleted_at`, rather than
 * hard-deleting the row. This lets the deletion propagate to other devices on
 * pull through the tombstone-aware merge (matching how sessions are handled);
 * a hard delete would simply be re-inserted by an insert-only merge.
 */
export async function deleteCloudWaterEntry(userId: string, id: string): Promise<void> {
  if (!isSupabaseConfigured() || !supabase) return;
  const { error } = await supabase
    .from('water_logs')
    .update({ deleted_at: serverNowIso() })
    .eq('id', id)
    .eq('user_id', userId);
  if (error) {
    throw new Error(`water delete failed: ${error.message}`);
  }
}

export async function fetchWaterLogs(userId: string): Promise<WaterEntry[]> {
  if (!isSupabaseConfigured() || !supabase) return [];
  // Range-paginated like every other synced table — a single query silently
  // truncates at the Supabase ~1000-row cap. fetchAllPages also throws on a
  // page error so the puller can distinguish a genuine fetch failure from a
  // legitimately empty result.
  const data = await fetchAllPages('water_logs', (from, to) =>
    supabase!
      .from('water_logs')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .range(from, to)
  );
  return data.map((row) => ({
    id: row.id,
    date: row.date,
    amountMl: row.amount_ml,
    createdAt: row.created_at,
    deletedAt: row.deleted_at ?? null,
  }));
}

/**
 * Merge water logs from cloud. Tombstone-aware (mirrors the session merge):
 * a cloud row with `deleted_at` removes the local row; otherwise rows missing
 * locally are inserted. Existing non-deleted rows are left untouched (water
 * entries are immutable amounts with no `updatedAt` to reconcile). All writes
 * and deletes run in a single readwrite transaction so the merge is atomic.
 */
export async function mergeWaterLogsFromCloud(cloudEntries: WaterEntry[]): Promise<void> {
  const local = await dbGetAll<WaterEntry>(STORES.WATER_LOGS);
  const localMap = new Map(local.map((e) => [e.id, e]));

  const writes: WaterEntry[] = [];
  const deletes: string[] = [];

  const confirmedIds: string[] = [];

  for (const cloud of cloudEntries) {
    if (!cloud.id) continue;
    confirmedIds.push(cloud.id);
    if (cloud.deletedAt) {
      if (localMap.has(cloud.id)) deletes.push(cloud.id);
      continue;
    }
    if (!localMap.has(cloud.id)) {
      writes.push(cloud);
    }
  }

  if (writes.length > 0 || deletes.length > 0) {
    const db = await initDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORES.WATER_LOGS, 'readwrite');
      const store = tx.objectStore(STORES.WATER_LOGS);
      for (const entry of writes) {
        store.put(entry);
      }
      for (const id of deletes) {
        store.delete(id);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error ?? new Error('Water merge transaction aborted'));
    });
  }

  // Clear unsynced markers AFTER the IndexedDB merge commits so an aborted
  // merge never silently clears ledger markers for rows that didn't land.
  // Any id the CLOUD just reported demonstrably has a cloud copy (water entries
  // are immutable amounts), so leaving markers would warn on sign-out forever.
  await clearUnsyncedRecordMarkersBatch(STORES.WATER_LOGS, confirmedIds);
}
