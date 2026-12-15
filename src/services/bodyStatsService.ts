import { ValidationError } from '../errors';
import { isSupabaseConfigured } from '../lib/supabase';
import { generateId } from '../utils/id';
import { logger } from '../utils/logger';
import { safeJsonParse } from '../utils/safeJson';
import { type BodyWeightEntry, compareWeighInsNewestFirst } from './bodyWeightAnalytics';
import { STORES, dbDelete, dbGetByIndex, dbGetByRange, dbPut } from './indexedDBCore';
import { mirrorLocalKey } from './localStateMirror';
import { queueMutation } from './offlineQueue';
import { type RecoveryLog, calculateRecoveryScore } from './recoveryScoring';
import {
  clearUnsyncedRecordMarker,
  clearUnsyncedRecordMarkersBatch,
  markRecordUnsynced,
} from './sessionDb';
import { resolveCurrentUserOrNull } from './supabaseAuth';
import {
  deleteCloudBodyWeight,
  deleteCloudRecoveryLog,
  syncBodyMeasurement,
  syncBodyWeight,
  syncRecoveryLog,
} from './supabaseSync';
import { syncWithRetry } from './syncEngine';

export {
  type BodyWeightEntry,
  type WeightEmaPoint,
  type WeightRateGrade,
  type WeightRateOfChange,
  type WeightRateOfChangeOptions,
  type WeightTrend,
  calculateBMI,
  calculateWeightTrend,
  compareWeighInsNewestFirst,
  computeWeightEmaSeries,
  computeWeightRateOfChange,
  dedupeDailyWeights,
  getBMICategory,
} from './bodyWeightAnalytics';
export {
  BODY_AREAS,
  type LegacyRecoveryScore,
  type RecoveryLog,
  type RecoveryScore,
  TIGHTNESS_AREAS,
  calculateRecoveryScore,
  getLegacyRecoveryScore,
} from './recoveryScoring';

const BODY_MEASUREMENTS_STORE = 'body_measurements';

export interface BodyMeasurement {
  id: string;
  date: string;
  chest?: number;
  waist?: number;
  hips?: number;
  arms?: number;
  thighs?: number;
  neck?: number;
  bodyFat?: number;
  notes?: string;
  createdAt: string;
  /** Bumped on every edit so last-writer-wins doesn't collapse to createdAt. */
  updatedAt?: string;
}

function validateWeight(weight: number): void {
  if (!Number.isFinite(weight) || weight <= 0 || weight >= 700) {
    throw new ValidationError('Body weight must be greater than 0 and less than 700 kg.');
  }
}

export async function addBodyWeight(
  entry: Omit<BodyWeightEntry, 'id' | 'createdAt'>
): Promise<BodyWeightEntry> {
  validateWeight(entry.weight);

  const now = new Date().toISOString();
  const newEntry: BodyWeightEntry = {
    ...entry,
    // UUID — cloud body_weight.id is uuid; PostgREST rejects `bw-...` (22P02).
    id: crypto.randomUUID?.() || generateId('bw'),
    createdAt: now,
    updatedAt: now,
  };
  await dbPut(STORES.BODY_WEIGHT, newEntry);
  await syncProfileWeightToLatest();

  if (isSupabaseConfigured()) {
    const user = await resolveCurrentUserOrNull();
    // Ledger FIRST (services/sessionDb) — see saveWorkoutSession for the full
    // reasoning. Until the cloud confirms, this row exists in exactly one place.
    await markRecordUnsynced(STORES.BODY_WEIGHT, newEntry.id);

    if (user) {
      void syncWithRetry(
        () => syncBodyWeight(user.id, newEntry),
        `addBodyWeight:${newEntry.id}`,
        3,
        { type: 'bodyweight:create', payload: newEntry }
      ).then((synced) => {
        if (synced) void clearUnsyncedRecordMarker(STORES.BODY_WEIGHT, newEntry.id);
      });
    } else {
      // THE FIX — the enqueue IS syncWithRetry's 4th argument, so a guarded call
      // that never runs leaves no queue row at all. getCurrentUser() returns null
      // for a signed-in user mid-failed-token-refresh too, not only for a guest.
      await queueMutation('bodyweight:create', newEntry);
    }
  }

  // Notify TDEE-aware consumers (Settings / Nutrition) that latest weight has changed.
  try {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('BODY_WEIGHT_UPDATED', {
          detail: { weight: newEntry.weight, date: newEntry.date },
        })
      );
    }
  } catch {
    // CustomEvent not supported — ignore
  }

  return newEntry;
}

export async function updateBodyWeight(entry: BodyWeightEntry): Promise<void> {
  validateWeight(entry.weight);

  // Stamp a fresh updatedAt so this edit beats the prior version under LWW
  // merge — without it the merge falls back to createdAt and the later edit
  // is silently discarded under two-device contention.
  const updated: BodyWeightEntry = { ...entry, updatedAt: new Date().toISOString() };
  await dbPut(STORES.BODY_WEIGHT, updated);
  await syncProfileWeightToLatest();

  if (isSupabaseConfigured()) {
    const user = await resolveCurrentUserOrNull();
    await markRecordUnsynced(STORES.BODY_WEIGHT, updated.id);

    if (user) {
      void syncWithRetry(
        () => syncBodyWeight(user.id, updated),
        `updateBodyWeight:${updated.id}`,
        3,
        { type: 'bodyweight:create', payload: updated }
      ).then((synced) => {
        if (synced) void clearUnsyncedRecordMarker(STORES.BODY_WEIGHT, updated.id);
      });
    } else {
      await queueMutation('bodyweight:create', updated);
    }
  }
}

export async function deleteBodyWeight(id: string): Promise<void> {
  await dbDelete(STORES.BODY_WEIGHT, id);
  // The local row is gone, so it can no longer be lost.
  await clearUnsyncedRecordMarker(STORES.BODY_WEIGHT, id);
  await syncProfileWeightToLatest();

  if (isSupabaseConfigured()) {
    const user = await resolveCurrentUserOrNull();
    if (user) {
      // Targeted soft-delete UPDATE (house pattern) — the previous tombstone
      // upsert sent date: '' which Postgres rejected (22007), losing the delete.
      void syncWithRetry(() => deleteCloudBodyWeight(user.id, id), `deleteBodyWeight:${id}`, 3, {
        type: 'bodyweight:delete',
        payload: id,
      });
    } else {
      // The local delete above is unconditional while the cloud tombstone was
      // reachable only with a resolved user — so a null user deleted the row here
      // and the next pull brought it straight back.
      await queueMutation('bodyweight:delete', id);
    }
  }
}

export async function getBodyWeightsByDateRange(
  startDate: string,
  endDate: string
): Promise<BodyWeightEntry[]> {
  return dbGetByRange<BodyWeightEntry>(STORES.BODY_WEIGHT, 'date', startDate, endDate);
}

export async function getLatestWeight(): Promise<BodyWeightEntry | null> {
  const all = await dbGetByRange<BodyWeightEntry>(
    STORES.BODY_WEIGHT,
    'date',
    '0000-01-01',
    '9999-12-31'
  );
  if (all.length === 0) return null;
  let latest = all[0]!;
  for (let i = 1; i < all.length; i++) {
    const candidate = all[i]!;
    if (compareWeighInsNewestFirst(candidate, latest) < 0) {
      latest = candidate;
    }
  }
  return latest;
}

const USER_PROFILE_KEY = 'user_profile';

/**
 * Keep `user_profile.weight` equal to the latest weigh-in, and return that
 * weight (null when there is no weigh-in).
 *
 * The latest weigh-in IS the body weight (services/bodyWeightReader). This
 * write-through exists for the readers that cannot await IndexedDB — the
 * calorie-target auto-calc, workout calories and the AI context all read the
 * profile synchronously — so they no longer compute from the weight typed in
 * at onboarding months ago.
 *
 * Only an EXISTING profile is touched: AppRouter seeds `user_profile` from the
 * onboarding answers only while the key is absent, so creating it here with a
 * lone weight would silently cancel that seed. Never throws — a weigh-in must
 * not fail because the mirror could not be written.
 */
export async function syncProfileWeightToLatest(): Promise<number | null> {
  try {
    const latest = await getLatestWeight();
    if (!latest) return null;
    if (typeof localStorage === 'undefined') return latest.weight;
    const profile = safeJsonParse<Record<string, unknown>>(localStorage.getItem(USER_PROFILE_KEY));
    if (!profile || typeof profile !== 'object' || Array.isArray(profile)) return latest.weight;
    if (profile.weight !== latest.weight) {
      localStorage.setItem(USER_PROFILE_KEY, JSON.stringify({ ...profile, weight: latest.weight }));
      mirrorLocalKey(USER_PROFILE_KEY);
    }
    return latest.weight;
  } catch (err) {
    logger.db.warn('syncProfileWeightToLatest failed', err);
    return null;
  }
}

export async function addBodyMeasurement(
  entry: Omit<BodyMeasurement, 'id' | 'createdAt'>
): Promise<BodyMeasurement> {
  const now = new Date().toISOString();
  const newEntry: BodyMeasurement = {
    ...entry,
    // UUID — cloud body_measurements.id is uuid (22P02 on prefixed ids).
    id: crypto.randomUUID?.() || generateId('bm'),
    createdAt: now,
    updatedAt: now,
  };
  await dbPut(BODY_MEASUREMENTS_STORE, newEntry);

  if (isSupabaseConfigured()) {
    const user = await resolveCurrentUserOrNull();
    // The queue replays the payload straight into syncBodyMeasurement, so the
    // descriptor must carry the mapper shape (nested `measurements`), not the
    // flat local entry — a flat payload replayed as `measurements: undefined`.
    const syncPayload = {
      id: newEntry.id,
      date: newEntry.date,
      measurements: {
        chest: newEntry.chest,
        waist: newEntry.waist,
        hips: newEntry.hips,
        arms: newEntry.arms,
        thighs: newEntry.thighs,
        neck: newEntry.neck,
        bodyFat: newEntry.bodyFat,
      },
      notes: newEntry.notes,
      createdAt: newEntry.createdAt,
      updatedAt: newEntry.updatedAt,
    };

    await markRecordUnsynced(BODY_MEASUREMENTS_STORE, newEntry.id);

    if (user) {
      void syncWithRetry(
        () => syncBodyMeasurement(user.id, syncPayload),
        `addBodyMeasurement:${newEntry.id}`,
        3,
        { type: 'measurement:create', payload: syncPayload }
      ).then((synced) => {
        if (synced) void clearUnsyncedRecordMarker(BODY_MEASUREMENTS_STORE, newEntry.id);
      });
    } else {
      await queueMutation('measurement:create', syncPayload);
    }
  }

  return newEntry;
}

export async function getBodyMeasurementsByDateRange(
  startDate: string,
  endDate: string
): Promise<BodyMeasurement[]> {
  return dbGetByRange<BodyMeasurement>(BODY_MEASUREMENTS_STORE, 'date', startDate, endDate);
}

function compareMeasurementsNewestFirst(a: BodyMeasurement, b: BodyMeasurement): number {
  return (
    b.date.localeCompare(a.date) ||
    (b.updatedAt ?? b.createdAt ?? '').localeCompare(a.updatedAt ?? a.createdAt ?? '')
  );
}

export async function getLatestMeasurement(): Promise<BodyMeasurement | null> {
  const all = await dbGetByRange<BodyMeasurement>(
    BODY_MEASUREMENTS_STORE,
    'date',
    '0000-01-01',
    '9999-12-31'
  );
  if (all.length === 0) return null;
  let latest = all[0]!;
  for (let i = 1; i < all.length; i++) {
    const candidate = all[i]!;
    if (compareMeasurementsNewestFirst(candidate, latest) < 0) {
      latest = candidate;
    }
  }
  return latest;
}

function buildRecoverySyncPayload(entry: RecoveryLog) {
  return {
    id: entry.id,
    date: entry.date,
    sleepHours: entry.sleepHours,
    sleepQuality: entry.sleepQuality,
    sorenessLevel: entry.sorenessLevel,
    energyLevel: entry.energyLevel,
    stressLevel: entry.stressLevel,
    tightAreas: entry.tightAreas,
    overallScore: entry.overallScore,
    sessionId: entry.sessionId,
    notes: entry.notes,
    createdAt: entry.createdAt,
    updatedAt: entry.updatedAt,
  };
}

export async function addRecoveryLog(
  entry: Omit<RecoveryLog, 'id' | 'createdAt'>
): Promise<RecoveryLog> {
  const existingForDate = (
    await dbGetByIndex<RecoveryLog>(STORES.RECOVERY_LOGS, 'date', entry.date)
  ).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const canonicalLog = existingForDate[0];
  const score = calculateRecoveryScore({
    ...entry,
    id: canonicalLog?.id ?? '',
    createdAt: canonicalLog?.createdAt ?? '',
  });

  const now = new Date().toISOString();
  const newEntry: RecoveryLog = {
    ...entry,
    // UUID — cloud recovery_logs.id is uuid (22P02 on prefixed ids).
    id: canonicalLog?.id ?? (crypto.randomUUID?.() || generateId('rec')),
    createdAt: canonicalLog?.createdAt ?? now,
    // Re-logging the same day reuses the canonical id+createdAt, so a fresh
    // updatedAt is what lets the newer entry win LWW on another device.
    updatedAt: now,
    overallScore: score.overall,
  };
  await dbPut(STORES.RECOVERY_LOGS, newEntry);

  const duplicateLogs = existingForDate.slice(1);
  if (duplicateLogs.length > 0) {
    await Promise.all([
      ...duplicateLogs.map((log) => dbDelete(STORES.RECOVERY_LOGS, log.id)),
      // Those rows are gone locally, so they are no longer at risk either way.
      clearUnsyncedRecordMarkersBatch(
        STORES.RECOVERY_LOGS,
        duplicateLogs.map((log) => log.id)
      ),
    ]);
  }

  if (isSupabaseConfigured()) {
    const user = await resolveCurrentUserOrNull();
    const syncPayload = buildRecoverySyncPayload(newEntry);
    await markRecordUnsynced(STORES.RECOVERY_LOGS, newEntry.id);

    if (user) {
      void syncWithRetry(
        () => syncRecoveryLog(user.id, syncPayload),
        `addRecoveryLog:${newEntry.id}`,
        3,
        { type: 'recovery:create', payload: syncPayload }
      ).then((synced) => {
        if (synced) void clearUnsyncedRecordMarker(STORES.RECOVERY_LOGS, newEntry.id);
      });
      for (const log of duplicateLogs) {
        // Targeted soft-delete UPDATE (house pattern) — the previous tombstone
        // upsert sent date: '' which Postgres rejected (22007), losing the delete.
        void syncWithRetry(
          () => deleteCloudRecoveryLog(user.id, log.id),
          `deleteRecoveryLog:${log.id}`,
          3,
          { type: 'recovery:delete', payload: log.id }
        );
      }
    } else {
      await queueMutation('recovery:create', syncPayload);
      // THE SECOND ASYMMETRY, and the half that is easy to miss: the duplicate
      // same-day logs are HARD-DELETED locally above, outside any auth guard,
      // while their cloud tombstones sat INSIDE `if (user)`. With a null user the
      // local delete happened and the cloud delete did not, so the next pull
      // RESURRECTED the duplicate the user had just replaced. Queueing the
      // tombstones keeps the two halves symmetric.
      if (duplicateLogs.length > 0) {
        await Promise.all(duplicateLogs.map((log) => queueMutation('recovery:delete', log.id)));
      }
    }
  }

  return newEntry;
}

export async function updateRecoveryLog(entry: RecoveryLog): Promise<void> {
  // Fresh updatedAt so the edit wins LWW instead of collapsing to createdAt.
  const updated: RecoveryLog = { ...entry, updatedAt: new Date().toISOString() };
  await dbPut(STORES.RECOVERY_LOGS, updated);

  if (isSupabaseConfigured()) {
    const user = await resolveCurrentUserOrNull();
    const syncPayload = buildRecoverySyncPayload(updated);
    await markRecordUnsynced(STORES.RECOVERY_LOGS, updated.id);

    if (user) {
      void syncWithRetry(
        () => syncRecoveryLog(user.id, syncPayload),
        `updateRecoveryLog:${updated.id}`,
        3,
        { type: 'recovery:create', payload: syncPayload }
      ).then((synced) => {
        if (synced) void clearUnsyncedRecordMarker(STORES.RECOVERY_LOGS, updated.id);
      });
    } else {
      await queueMutation('recovery:create', syncPayload);
    }
  }
}

export async function deleteRecoveryLog(id: string): Promise<void> {
  await dbDelete(STORES.RECOVERY_LOGS, id);
  await clearUnsyncedRecordMarker(STORES.RECOVERY_LOGS, id);

  if (isSupabaseConfigured()) {
    const user = await resolveCurrentUserOrNull();
    if (user) {
      // Targeted soft-delete UPDATE (house pattern) — the previous tombstone
      // upsert sent date: '' which Postgres rejected (22007), losing the delete.
      void syncWithRetry(() => deleteCloudRecoveryLog(user.id, id), `deleteRecoveryLog:${id}`, 3, {
        type: 'recovery:delete',
        payload: id,
      });
    } else {
      // Local delete is unconditional, so the cloud tombstone must be too —
      // otherwise the next pull resurrects the log.
      await queueMutation('recovery:delete', id);
    }
  }
}

export async function getRecoveryLogsByDateRange(
  startDate: string,
  endDate: string
): Promise<RecoveryLog[]> {
  const rows = await dbGetByRange<RecoveryLog>(STORES.RECOVERY_LOGS, 'date', startDate, endDate);
  return rows.sort((a, b) => a.date.localeCompare(b.date));
}

export async function getTodayRecoveryLog(now = new Date()): Promise<RecoveryLog | null> {
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const todayLogs = await dbGetByIndex<RecoveryLog>(STORES.RECOVERY_LOGS, 'date', today);
  if (todayLogs.length === 0) return null;
  let latest = todayLogs[0]!;
  for (let i = 1; i < todayLogs.length; i++) {
    const candidate = todayLogs[i]!;
    if (candidate.createdAt.localeCompare(latest.createdAt) > 0) {
      latest = candidate;
    }
  }
  return latest;
}

export async function getWeeklyRecoveryAverage(): Promise<{
  avgSleep: number;
  avgEnergy: number;
  avgSoreness: number;
  avgStress: number;
  avgScore: number;
}> {
  const today = new Date();
  const weekAgo = new Date(today);
  weekAgo.setDate(weekAgo.getDate() - 7);
  const formatLocal = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const logs = await getRecoveryLogsByDateRange(formatLocal(weekAgo), formatLocal(today));

  if (logs.length === 0)
    return { avgSleep: 0, avgEnergy: 0, avgSoreness: 0, avgStress: 0, avgScore: 0 };

  let sleepSum = 0;
  let energySum = 0;
  let sorenessSum = 0;
  let stressSum = 0;
  let scoreSum = 0;
  for (const log of logs) {
    sleepSum += log.sleepHours;
    energySum += log.energyLevel;
    sorenessSum += log.sorenessLevel;
    stressSum += log.stressLevel;
    scoreSum += calculateRecoveryScore(log).overall;
  }

  const count = logs.length;
  return {
    avgSleep: Math.round((sleepSum / count) * 10) / 10,
    avgEnergy: Math.round((energySum / count) * 10) / 10,
    avgSoreness: Math.round((sorenessSum / count) * 10) / 10,
    avgStress: Math.round((stressSum / count) * 10) / 10,
    avgScore: Math.round(scoreSum / count),
  };
}
