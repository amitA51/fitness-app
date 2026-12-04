/**
 * Settings business-logic orchestration layer (AR-4).
 * Composes pure functions from utils/tdee and services/indexedDBCore
 * so the UI just calls settingsService without embedding logic.
 */
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import type { WorkoutSession } from '../types';
import { logger } from '../utils/logger';
import { calculateTDEE, getMacroGoalsForGoal } from '../utils/tdee';
import { exportWorkoutHistoryCSV } from './exportService';
import { STORES, dbGetAll, dbPut } from './indexedDBCore';
import { MIRRORED_LOCAL_KEYS, mirrorLocalKey } from './localStateMirror';
import { markRecordUnsynced } from './sessionDb';
import { getCurrentUser } from './supabaseAuth';
import { clearUserScopedLocalData } from './userScopedLocalData';

// ─── TDEE / Macro orchestration ─────────────────────────────────────────────

/**
 * Profile inputs for the macro calculation. `null` / `''` mean "the user never
 * gave us this", and they are deliberately representable: the calculation must
 * be able to report that it cannot produce a target, instead of the caller
 * inventing a plausible body to make the numbers appear.
 */
export interface ComputeMacrosInput {
  weightKg: number | null;
  heightCm: number | null;
  age: number | null;
  gender: 'male' | 'female' | 'other' | '';
  activityLevel: string;
  weightGoal: string;
}

export interface MacroResult {
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
}

/**
 * Macro targets from the stored profile, or an all-zero result when any input
 * the formula needs is missing. Callers MUST treat zero as "no target" and show
 * nothing — see GoalsEditor.handleAutoCalc.
 */
export function computeMacrosFromProfile(input: ComputeMacrosInput): MacroResult {
  const tdee = calculateTDEE(
    input.weightKg,
    input.heightCm,
    input.age,
    input.gender,
    input.activityLevel
  );
  return getMacroGoalsForGoal(tdee, input.weightGoal);
}

// ─── DB Clear orchestration ─────────────────────────────────────────────────

/** Every cloud table holding rows owned by a single user (keyed by user_id). */
const USER_DATA_TABLES = [
  'workout_templates',
  'workout_sessions',
  'personal_exercises',
  'body_weight',
  'body_measurements',
  'personal_records',
  'recovery_logs',
  'nutrition_logs',
  'user_settings',
  'ai_conversations',
  'water_logs',
] as const;

/**
 * Delete every cloud row owned by `userId` across all synced tables.
 *
 * "Delete all my data" must purge the cloud copy too — otherwise a signed-in
 * user's data silently re-downloads on the next sign-in (AuthContext auto-pulls)
 * and the privacy promise is broken. One bulk `DELETE ... WHERE user_id = ?`
 * per table (instead of fetch-all + N per-row deletes, which was an N+1 storm
 * and silently truncated at the fetch page size). Failures are collected and
 * rethrown so the caller can surface an error rather than report a false
 * success.
 */
async function deleteAllCloudData(userId: string): Promise<void> {
  if (!isSupabaseConfigured() || !supabase) return;

  const results = await Promise.allSettled(
    USER_DATA_TABLES.map(async (table) => {
      const { error } = await supabase!.from(table).delete().eq('user_id', userId);
      if (error) {
        throw new Error(`delete ${table} failed: ${error.message}`);
      }
    })
  );
  const failed = results.filter((r) => r.status === 'rejected');
  if (failed.length > 0) {
    logger.app.error(`deleteAllCloudData: ${failed.length} cloud table purges failed`);
    throw new Error(`Failed to delete cloud data from ${failed.length} tables`);
  }
}

export async function deleteAllUserData(): Promise<void> {
  // Purge the cloud copy first (while still authenticated) so the data cannot
  // silently re-sync on the next sign-in. If cloud deletion fails we abort
  // BEFORE wiping local data, so nothing is lost and the user can retry.
  const user = await getCurrentUser();
  if (user) {
    await deleteAllCloudData(user.id);
  }

  // Drop any queued offline mutations — a later replay must not re-create
  // data the user just asked to erase.
  try {
    const { clearMutationQueue } = await import('./offlineQueue');
    await clearMutationQueue();
  } catch (err) {
    logger.app.warn('deleteAllUserData: failed to clear offline mutation queue', err);
  }

  await clearUserScopedLocalData();
}

// ─── CSV Export orchestration ───────────────────────────────────────────────

export async function exportWorkoutHistory(): Promise<void> {
  const sessions = await dbGetAll<WorkoutSession>(STORES.WORKOUT_SESSIONS);
  exportWorkoutHistoryCSV(sessions);
}

// ─── JSON Backup orchestration ──────────────────────────────────────────────

// ─── JSON Backup (full export + restore) ─────────────────────────────────────
// Inspired by OutRun's "keep full control over your data": ONE portable JSON
// file capturing every user-data store + the localStorage settings, with a
// matching restore. The transient offline-sync queue (PENDING_SYNC) is plumbing,
// not user data, so it is excluded; everything else round-trips.

/** Backup `data` key → IndexedDB store. Single source of truth shared by BOTH
 *  the export (reads these) and the restore (writes them) so they never drift. */
const BACKUP_DATA_TO_STORE: Record<string, string> = {
  sessions: STORES.WORKOUT_SESSIONS,
  templates: STORES.WORKOUT_TEMPLATES,
  personalExercises: STORES.PERSONAL_EXERCISES,
  personalRecords: STORES.PERSONAL_RECORDS,
  bodyWeight: STORES.BODY_WEIGHT,
  bodyMeasurements: STORES.BODY_MEASUREMENTS,
  nutritionLogs: STORES.NUTRITION_LOGS,
  recoveryLogs: STORES.RECOVERY_LOGS,
  waterLogs: STORES.WATER_LOGS,
  personalItems: STORES.PERSONAL_ITEMS,
  aiConversations: STORES.AI_CONVERSATIONS,
  userSettings: STORES.USER_SETTINGS,
};

/** `settings` key → localStorage key (captured alongside the stores). */
const BACKUP_SETTINGS_TO_LS: Record<string, string> = {
  userProfile: 'user_profile',
  workoutPrefs: 'workout_prefs',
  nutritionGoals: 'nutrition_goals',
  // The built-in 12-week program tracks progress only in localStorage (no cloud
  // sync yet); capture it so a manual backup preserves the commitment. Mirrors
  // PROGRESS_KEY in services/programProgressService.ts — duplicated as a literal
  // so this module stays free of a service dependency. Keep the two in sync.
  programProgress: 'bbt_program_progress_v1',
  // Heart-rate settings + weekly distance goal (services/running/cardioPrefs.ts,
  // CARDIO_PREFS_KEY) — also mirrored to the cloud.
  cardioPrefs: 'cardio_prefs_v1',
};

export interface FullBackup {
  version: string;
  exportDate: string;
  data: Record<string, unknown[]>;
  settings: Record<string, string | null>;
}

/** Assemble the full backup object (pure of the download side-effect; testable). */
export async function buildFullBackup(): Promise<FullBackup> {
  const entries = Object.entries(BACKUP_DATA_TO_STORE);
  const rowsPerStore = await Promise.all(entries.map(([, store]) => dbGetAll(store)));
  const data: Record<string, unknown[]> = {};
  entries.forEach(([key, store], i) => {
    let rows = rowsPerStore[i] ?? [];
    // Drop the internal program-day scratch template (isProgramHidden) so it
    // never lands in a user backup and gets reintroduced (possibly stale).
    if (store === STORES.WORKOUT_TEMPLATES) {
      rows = (rows as Array<{ isProgramHidden?: boolean }>).filter((t) => !t.isProgramHidden);
    }
    data[key] = rows;
  });
  return {
    version: '1.1.0',
    exportDate: new Date().toISOString(),
    data,
    settings: Object.fromEntries(
      Object.entries(BACKUP_SETTINGS_TO_LS).map(([key, lsKey]) => [
        key,
        localStorage.getItem(lsKey),
      ])
    ),
  };
}

/** Build a full backup and download it as a .json file. */
export async function exportFullBackup(): Promise<void> {
  const backup = await buildFullBackup();
  const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `sparkos-backup-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

// ─── JSON Backup restore ────────────────────────────────────────────────────
// Completes the round-trip for exportFullBackup above (data ownership). Merges
// records by key (upsert — never wipes existing data) and overwrites the
// captured localStorage settings. A backup you can't restore isn't really yours.

export interface RestoreResult {
  /** Records written across all data stores. */
  records: number;
  /** localStorage settings keys restored. */
  settings: number;
  /**
   * Every restored row that lives in a store carrying an unsynced-ledger marker,
   * each of which was marked unsynced by the restore. The caller uses this to
   * decide whether a cloud push is worth attempting, and the markers keep the
   * restore countable by the sign-out guard until the push confirms it.
   *
   * Only the seven ledgered stores appear here: personal records, personal
   * exercises, personal items, AI conversations and user settings are
   * marker-less by design (no clear-on-pull exists for them, so a marker would
   * stick forever).
   */
  written: { store: string; id: string }[];
}

/**
 * The stores whose write paths keep an unsynced-ledger marker (services/sessionDb).
 * A restore into any other store is not marked, for the same reason its normal
 * write path does not mark it.
 */
const LEDGERED_BACKUP_STORES = new Set<string>([
  STORES.WORKOUT_SESSIONS,
  STORES.WORKOUT_TEMPLATES,
  STORES.NUTRITION_LOGS,
  STORES.BODY_WEIGHT,
  STORES.BODY_MEASUREMENTS,
  STORES.RECOVERY_LOGS,
  STORES.WATER_LOGS,
]);

interface BackupShape {
  version?: string;
  exportDate?: string;
  data?: Record<string, unknown>;
  settings?: Record<string, unknown>;
}

export interface BackupPreview {
  exportDate: string | null;
  sessions: number;
  templates: number;
  bodyWeight: number;
  nutritionLogs: number;
  totalRecords: number;
  settingsCount: number;
}

/**
 * Dry-run validation + summary of a JSON backup file before restoring.
 * Throws the same Hebrew errors as {@link importFullBackup} for malformed or
 * non-SparkOS files so the confirmation dialog only opens on a verified backup.
 */
export function inspectBackupPreview(text: string): BackupPreview {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error('הקובץ אינו קובץ גיבוי תקין (JSON שגוי).');
  }
  const backup = parsed as BackupShape;
  if (
    typeof backup !== 'object' ||
    backup === null ||
    typeof backup.data !== 'object' ||
    backup.data === null ||
    Array.isArray(backup.data)
  ) {
    throw new Error('הקובץ אינו גיבוי של SparkOS.');
  }

  const countArray = (key: string): number => {
    const rows = backup.data?.[key];
    return Array.isArray(rows) ? rows.length : 0;
  };

  let totalRecords = 0;
  for (const key of Object.keys(BACKUP_DATA_TO_STORE)) {
    totalRecords += countArray(key);
  }

  let settingsCount = 0;
  if (backup.settings && typeof backup.settings === 'object' && !Array.isArray(backup.settings)) {
    for (const key of Object.keys(BACKUP_SETTINGS_TO_LS)) {
      if (typeof backup.settings[key] === 'string') settingsCount++;
    }
  }

  return {
    exportDate: typeof backup.exportDate === 'string' ? backup.exportDate : null,
    sessions: countArray('sessions'),
    templates: countArray('templates'),
    bodyWeight: countArray('bodyWeight'),
    nutritionLogs: countArray('nutritionLogs'),
    totalRecords,
    settingsCount,
  };
}

/**
 * Parse + restore a backup produced by {@link exportFullBackup}. Throws a
 * user-facing Hebrew error for malformed JSON or a foreign (non-SparkOS) file.
 */
export async function importFullBackup(text: string): Promise<RestoreResult> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error('הקובץ אינו קובץ גיבוי תקין (JSON שגוי).');
  }
  const backup = parsed as BackupShape;
  if (
    typeof backup !== 'object' ||
    backup === null ||
    typeof backup.data !== 'object' ||
    backup.data === null
  ) {
    throw new Error('הקובץ אינו גיבוי של SparkOS.');
  }

  // Hardening: a restored file is untrusted input (a user may be socially
  // engineered into importing one). Bound what it can do — cap how many rows
  // per store it may write (storage-exhaustion guard) and reject non-record
  // shapes (arrays pass `typeof === 'object'`). Cross-user pollution is already
  // prevented downstream: supabaseSync stamps user_id from the live session.
  const MAX_ROWS_PER_STORE = 50_000;
  const MAX_SETTING_BYTES = 256 * 1024;

  let records = 0;
  // Every row written into a store that carries an unsynced-ledger marker.
  //
  // A restore is the one moment the user has explicitly said "this data matters",
  // and it used to schedule NOTHING: no queue row, no marker, no push. The
  // restored rows were local-only and uncounted, so the sign-out guard reported
  // nothing to lose and the wipe destroyed the whole restore. Markers (not 50,000
  // individual queue rows — that is what the bulk push is for) make the restore
  // visible to the sign-out guard and the offline indicator immediately, and make
  // a failed push honest instead of silent.
  const written: { store: string; id: string }[] = [];
  for (const [key, store] of Object.entries(BACKUP_DATA_TO_STORE)) {
    const rows = backup.data[key];
    if (!Array.isArray(rows)) continue;
    if (rows.length > MAX_ROWS_PER_STORE) {
      logger.app.warn(
        `restore: "${store}" has ${rows.length} rows (> ${MAX_ROWS_PER_STORE}); skipping`
      );
      continue;
    }
    for (const row of rows) {
      // Plain object only — exclude arrays/null which also report as 'object'.
      if (row && typeof row === 'object' && !Array.isArray(row)) {
        try {
          await dbPut(store, row as object);
          records++;
          const id = (row as { id?: unknown }).id;
          if (LEDGERED_BACKUP_STORES.has(store) && typeof id === 'string' && id.length > 0) {
            written.push({ store, id });
          }
        } catch (err) {
          logger.app.warn(`restore: failed to write a row to "${store}"`, err);
        }
      }
    }
  }

  // Same gate as every normal write path: with no cloud there is nothing to
  // push, and a marker nothing ever clears would warn on sign-out forever.
  if (isSupabaseConfigured()) {
    for (const { store, id } of written) {
      await markRecordUnsynced(store, id);
    }
  }

  let settings = 0;
  for (const [key, lsKey] of Object.entries(BACKUP_SETTINGS_TO_LS)) {
    const value = backup.settings?.[key];
    // Stored settings are JSON strings read back through safeJsonParse. Accept
    // only strings that are size-bounded AND parse as JSON, so a crafted file
    // cannot stuff arbitrary/oversized blobs into localStorage.
    if (typeof value === 'string' && value.length <= MAX_SETTING_BYTES) {
      try {
        JSON.parse(value);
      } catch {
        logger.app.warn(`restore: setting "${lsKey}" is not valid JSON; skipping`);
        continue;
      }
      try {
        localStorage.setItem(lsKey, value);
        settings++;
        // A restored value is the newest one: mirror it, or the next pull puts
        // the older cloud copy back over it.
        if ((MIRRORED_LOCAL_KEYS as readonly string[]).includes(lsKey)) mirrorLocalKey(lsKey);
      } catch (err) {
        logger.app.warn(`restore: failed to set localStorage "${lsKey}"`, err);
      }
    }
  }

  return { records, settings, written };
}
