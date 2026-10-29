import { ValidationError } from '../errors';
import { isSupabaseConfigured } from '../lib/supabase';
import { generateId } from '../utils/id';
import { logger } from '../utils/logger';
import { safeJsonParse } from '../utils/safeJson';
import { STORES, dbDelete, dbGetAll, dbGetByRange, dbPut } from './indexedDBCore';
import { mirrorLocalKey } from './localStateMirror';
import { queueMutation } from './offlineQueue';
import { clearUnsyncedRecordMarker, markRecordUnsynced } from './sessionDb';
import { resolveCurrentUserOrNull } from './supabaseAuth';
import {
  deleteCloudBodyWeight,
  deleteCloudRecoveryLog,
  syncBodyMeasurement,
  syncBodyWeight,
  syncRecoveryLog,
} from './supabaseSync';
import { syncWithRetry } from './syncEngine';

const BODY_MEASUREMENTS_STORE = 'body_measurements';

export interface BodyWeightEntry {
  id: string;
  date: string;
  weight: number;
  notes?: string;
  createdAt: string;
  /** Bumped on every edit so last-writer-wins doesn't collapse to createdAt. */
  updatedAt?: string;
}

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

export interface RecoveryLog {
  id: string;
  date: string; // YYYY-MM-DD
  createdAt: string; // ISO timestamp
  /** Bumped on every edit so last-writer-wins doesn't collapse to createdAt. */
  updatedAt?: string;

  // Sleep
  sleepHours: number;
  sleepQuality: 1 | 2 | 3 | 4 | 5; // 1=terrible, 5=great

  // Body
  sorenessLevel: 1 | 2 | 3 | 4 | 5; // 1=very sore, 5=fresh
  energyLevel: 1 | 2 | 3 | 4 | 5; // 1=exhausted, 5=energized
  stressLevel: 1 | 2 | 3 | 4 | 5; // 1=very stressed, 5=calm

  // Tightness
  tightAreas: string[]; // body part names

  // Optional
  notes?: string;
  sessionId?: string; // reference to workout session

  // Computed
  overallScore?: number; // 0-100, computed from components
}

export interface RecoveryScore {
  overall: number; // 0-100
  sleep: number; // 0-100
  soreness: number; // 0-100
  energy: number; // 0-100
  stress: number; // 0-100
  label: 'poor' | 'fair' | 'good' | 'excellent';
}

// Legacy alias for backwards compatibility
export type LegacyRecoveryScore = RecoveryScore & {
  score: number;
  sleepScore: number;
  sorenessScore: number;
  energyScore: number;
  stressScore: number;
};

export interface WeightTrend {
  change: number;
  changePercent: number;
  direction: 'עלייה' | 'ירידה' | 'יציב';
  weeklyAvg: number;
  dataPoints: number;
}

export async function addBodyWeight(
  entry: Omit<BodyWeightEntry, 'id' | 'createdAt'>
): Promise<BodyWeightEntry> {
  if (entry.weight <= 0 || entry.weight >= 700) {
    throw new ValidationError('Body weight must be greater than 0 and less than 700 kg.');
  }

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

  const user = await resolveCurrentUserOrNull();
  if (isSupabaseConfigured()) {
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
  // Stamp a fresh updatedAt so this edit beats the prior version under LWW
  // merge — without it the merge falls back to createdAt and the later edit
  // is silently discarded under two-device contention.
  const updated: BodyWeightEntry = { ...entry, updatedAt: new Date().toISOString() };
  await dbPut(STORES.BODY_WEIGHT, updated);
  await syncProfileWeightToLatest();

  const user = await resolveCurrentUserOrNull();
  if (isSupabaseConfigured()) {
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

  const user = await resolveCurrentUserOrNull();
  if (isSupabaseConfigured()) {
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

/**
 * Newest weigh-in first: by date, then by the last write. Without the second key
 * two weigh-ins on the same day came back in primary-key (random UUID) order, so
 * "the latest weight" was a coin toss between them — and a Settings edit, which
 * updates today's entry, could lose to the older one it just replaced.
 */
export function compareWeighInsNewestFirst(a: BodyWeightEntry, b: BodyWeightEntry): number {
  return (
    b.date.localeCompare(a.date) ||
    (b.updatedAt ?? b.createdAt ?? '').localeCompare(a.updatedAt ?? a.createdAt ?? '')
  );
}

export async function getLatestWeight(): Promise<BodyWeightEntry | null> {
  const all = await dbGetByRange<BodyWeightEntry>(
    STORES.BODY_WEIGHT,
    'date',
    '0000-01-01',
    '9999-12-31'
  );
  if (all.length === 0) return null;
  return all.sort(compareWeighInsNewestFirst)[0] ?? null;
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

export function calculateWeightTrend(entries: BodyWeightEntry[]): WeightTrend {
  if (entries.length < 2)
    return {
      change: 0,
      changePercent: 0,
      direction: 'יציב',
      weeklyAvg: entries[0]?.weight || 0,
      dataPoints: entries.length,
    };
  const sorted = [...entries].sort((a, b) => a.date.localeCompare(b.date));
  const latest = sorted[sorted.length - 1]?.weight ?? 0;
  const earliest = sorted[0]?.weight ?? 0;
  const change = Math.round((latest - earliest) * 10) / 10;
  const changePercent = earliest === 0 ? 0 : Math.round((change / earliest) * 1000) / 10;
  const weeklyAvg =
    Math.round((sorted.reduce((s, e) => s + e.weight, 0) / sorted.length) * 10) / 10;
  const direction: WeightTrend['direction'] =
    Math.abs(change) < 0.3 ? 'יציב' : change > 0 ? 'עלייה' : 'ירידה';
  return { change, changePercent, direction, weeklyAvg, dataPoints: entries.length };
}

export function calculateBMI(weightKg: number, heightCm: number): number {
  const heightM = heightCm / 100;
  if (heightM <= 0) return 0;
  return Math.round((weightKg / (heightM * heightM)) * 10) / 10;
}

export function getBMICategory(bmi: number): { label: string; color: string } {
  if (bmi < 18.5) return { label: 'תת משקל', color: '#3b82f6' };
  if (bmi < 25) return { label: 'משקל תקין', color: 'var(--color-success-fg)' };
  if (bmi < 30) return { label: 'עודף משקל', color: '#f59e0b' };
  return { label: 'השמנה', color: 'var(--color-error-fg)' };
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

  if (isSupabaseConfigured()) {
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

export async function getLatestMeasurement(): Promise<BodyMeasurement | null> {
  const all = await dbGetByRange<BodyMeasurement>(
    BODY_MEASUREMENTS_STORE,
    'date',
    '0000-01-01',
    '9999-12-31'
  );
  if (all.length === 0) return null;
  return all.sort((a, b) => b.date.localeCompare(a.date))[0] ?? null;
}

export async function addRecoveryLog(
  entry: Omit<RecoveryLog, 'id' | 'createdAt'>
): Promise<RecoveryLog> {
  const existingForDate = (await dbGetAll<RecoveryLog>(STORES.RECOVERY_LOGS))
    .filter((log) => log.date === entry.date)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const canonicalLog = existingForDate[0];
  const score = calculateRecoveryScore({
    ...entry,
    id: canonicalLog?.id ?? '',
    createdAt: canonicalLog?.createdAt ?? '',
  });

  const newEntry: RecoveryLog = {
    ...entry,
    // UUID — cloud recovery_logs.id is uuid (22P02 on prefixed ids).
    id: canonicalLog?.id ?? (crypto.randomUUID?.() || generateId('rec')),
    createdAt: canonicalLog?.createdAt ?? new Date().toISOString(),
    // Re-logging the same day reuses the canonical id+createdAt, so a fresh
    // updatedAt is what lets the newer entry win LWW on another device.
    updatedAt: new Date().toISOString(),
    overallScore: score.overall,
  };
  await dbPut(STORES.RECOVERY_LOGS, newEntry);

  const duplicateLogs = existingForDate.slice(1);
  await Promise.all(duplicateLogs.map((log) => dbDelete(STORES.RECOVERY_LOGS, log.id)));
  // Those rows are gone locally, so they are no longer at risk either way.
  await Promise.all(
    duplicateLogs.map((log) => clearUnsyncedRecordMarker(STORES.RECOVERY_LOGS, log.id))
  );

  const user = await resolveCurrentUserOrNull();
  const syncPayload = {
    id: newEntry.id,
    date: newEntry.date,
    sleepHours: newEntry.sleepHours,
    sleepQuality: newEntry.sleepQuality,
    sorenessLevel: newEntry.sorenessLevel,
    energyLevel: newEntry.energyLevel,
    stressLevel: newEntry.stressLevel,
    tightAreas: newEntry.tightAreas,
    overallScore: newEntry.overallScore,
    sessionId: newEntry.sessionId,
    notes: newEntry.notes,
    createdAt: newEntry.createdAt,
    updatedAt: newEntry.updatedAt,
  };

  if (isSupabaseConfigured()) {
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
      for (const log of duplicateLogs) {
        await queueMutation('recovery:delete', log.id);
      }
    }
  }

  return newEntry;
}

export async function updateRecoveryLog(entry: RecoveryLog): Promise<void> {
  // Fresh updatedAt so the edit wins LWW instead of collapsing to createdAt.
  const updated: RecoveryLog = { ...entry, updatedAt: new Date().toISOString() };
  await dbPut(STORES.RECOVERY_LOGS, updated);

  const user = await resolveCurrentUserOrNull();
  const syncPayload = {
    id: updated.id,
    date: updated.date,
    sleepHours: updated.sleepHours,
    sleepQuality: updated.sleepQuality,
    sorenessLevel: updated.sorenessLevel,
    energyLevel: updated.energyLevel,
    stressLevel: updated.stressLevel,
    tightAreas: updated.tightAreas,
    overallScore: updated.overallScore,
    sessionId: updated.sessionId,
    notes: updated.notes,
    createdAt: updated.createdAt,
    updatedAt: updated.updatedAt,
  };

  if (isSupabaseConfigured()) {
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

  const user = await resolveCurrentUserOrNull();
  if (isSupabaseConfigured()) {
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
  const all = await dbGetAll<RecoveryLog>(STORES.RECOVERY_LOGS);
  return all
    .filter((e) => e.date >= startDate && e.date <= endDate)
    .sort((a, b) => a.date.localeCompare(b.date));
}

export async function getTodayRecoveryLog(now = new Date()): Promise<RecoveryLog | null> {
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const all = await dbGetAll<RecoveryLog>(STORES.RECOVERY_LOGS);
  return (
    all
      .filter((entry) => entry.date === today)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0] ?? null
  );
}

function mapSleepHoursToScore(hours: number): number {
  // Clamp to a sane window so garbage/typo input (e.g. 80h, negative from synced
  // data) can't silently produce a perfect or inverted sub-score (RN-4/RN-5).
  const h = Math.min(16, Math.max(0, Number.isFinite(hours) ? hours : 0));
  // Intentional floor of 20 (not 0): this is a sleep-QUALITY curve, where even
  // a short night leaves some baseline recovery. The composite can still reach
  // the 'poor' band because the Likert components (soreness/energy/stress) zero out.
  if (h <= 5) return 20;
  if (h <= 6) return 20 + (h - 5) * 20;
  if (h <= 7) return 40 + (h - 6) * 20;
  if (h <= 8) return 60 + (h - 7) * 20;
  if (h <= 9) return 80 + (h - 8) * 20;
  return 100;
}

function getScoreLabel(score: number): RecoveryScore['label'] {
  if (score <= 25) return 'poor';
  if (score <= 50) return 'fair';
  if (score <= 75) return 'good';
  return 'excellent';
}

function getScoreColor(overall: number): string {
  if (overall <= 25) return 'var(--color-error-fg)';
  if (overall <= 50) return '#f97316';
  if (overall <= 75) return '#f59e0b';
  return 'var(--color-success-fg)';
}

export function calculateRecoveryScore(log: RecoveryLog): RecoveryScore {
  // Likert 1-5 inputs map to a TRUE 0-100 scale ((level-1)/4*100) so the worst
  // day can actually reach the 'poor' band. Previously level*20 floored every
  // component at 20, so 'overall' never dropped below ~15 even though the
  // poor/fair/good/excellent labels were calibrated for a full 0-100 range (RN-1).
  // Inputs are clamped so out-of-range synced data can't push a component past
  // 100 or below 0 (RN-4).
  const clampLevel = (n: number): number => Math.min(5, Math.max(1, Number.isFinite(n) ? n : 1));
  const levelToScore = (level: number): number => ((clampLevel(level) - 1) / 4) * 100;

  const rawSleepScore = mapSleepHoursToScore(log.sleepHours);
  const sleep = Math.round(rawSleepScore * (clampLevel(log.sleepQuality) / 5));
  const soreness = levelToScore(log.sorenessLevel);
  const energy = levelToScore(log.energyLevel);
  const stress = levelToScore(log.stressLevel);

  const overall = Math.round(sleep * 0.3 + soreness * 0.25 + energy * 0.25 + stress * 0.2);

  return {
    overall,
    sleep,
    soreness,
    energy,
    stress,
    label: getScoreLabel(overall),
  };
}

// Backwards compatibility: returns score with color property
export function getLegacyRecoveryScore(log: RecoveryLog): {
  score: number;
  sleepScore: number;
  sorenessScore: number;
  energyScore: number;
  stressScore: number;
  label: string;
  color: string;
} {
  const result = calculateRecoveryScore(log);
  const labelMap: Record<RecoveryScore['label'], string> = {
    poor: 'גרועה',
    fair: 'חלשה',
    good: 'בינונית',
    excellent: 'טובה',
  };
  return {
    score: result.overall,
    sleepScore: result.sleep,
    sorenessScore: result.soreness,
    energyScore: result.energy,
    stressScore: result.stress,
    label: labelMap[result.label],
    color: getScoreColor(result.overall),
  };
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

  const avgSleep = Math.round((logs.reduce((s, l) => s + l.sleepHours, 0) / logs.length) * 10) / 10;
  const avgEnergy =
    Math.round((logs.reduce((s, l) => s + l.energyLevel, 0) / logs.length) * 10) / 10;
  const avgSoreness =
    Math.round((logs.reduce((s, l) => s + l.sorenessLevel, 0) / logs.length) * 10) / 10;
  const avgStress =
    Math.round((logs.reduce((s, l) => s + l.stressLevel, 0) / logs.length) * 10) / 10;
  const avgScore = Math.round(
    logs.reduce((s, l) => s + calculateRecoveryScore(l).overall, 0) / logs.length
  );

  return { avgSleep, avgEnergy, avgSoreness, avgStress, avgScore };
}

export const BODY_AREAS: string[] = [
  'צוואר',
  'כתפיים',
  'גב עליון',
  'גב תחתון',
  'חזה',
  'ביצפס',
  'טריצפס',
  'אמות',
  'בטן',
  'מפרקי ירך',
  'שרירי ארבע ראשי',
  'ירך אחורית',
  'תאומים',
  'אכילס',
];

// Alias for backwards compatibility
export const TIGHTNESS_AREAS = BODY_AREAS;
