// ============================================================================
// Apple Health / Health Connect — connect, status, disconnect, import.
// ============================================================================
// One plugin, @capgo/capacitor-health, reads HealthKit on an iPhone and Health
// Connect on Android. Garmin, Polar, Oura, WHOOP, Samsung and Apple Watch all
// write into those stores, so this one link brings in most watches. Nothing
// leaves the phone except through the app's own save path (IndexedDB, then
// the user's own cloud rows): no Firebase, no third party.
//
// READ only: workouts, heart rate and body weight, plus (Android) distance and
// active calories, which Health Connect keeps as separate records that the
// plugin sums over each workout. Nothing is ever written to the store.
//
// An import reads the workouts since the last import, with a week of overlap
// because a watch app may sync into the store hours or days after the workout;
// the overlap costs nothing: each workout has a fixed session id, and every
// workout already looked at is remembered, so a run deleted in the app stays
// deleted. New body weight from a scale becomes a weigh-in.

import type { HealthDataType, HealthPlugin, Workout } from '@capgo/capacitor-health';
import type { WorkoutSession } from '../../types';
import { toLocalDateStr } from '../../utils/dateUtils';
import { logger } from '../../utils/logger';
import { getPlatform, isNativePlatform, loadCapacitorPlugin } from '../../utils/platform';
import { getLatestBodyWeight, saveBodyWeight } from '../bodyWeightDb';
import { getAllWorkoutSessions, saveImportedWorkoutSessions } from '../sessionDb';
import {
  type HealthPlatform,
  type HeartRateSummary,
  activityForWorkout,
  healthSessionFrom,
  healthSessionId,
  healthWorkoutKey,
  planHealthImport,
  summarizeHeartRate,
} from './healthMapping';

const DAY_MS = 24 * 60 * 60 * 1000;

/** localStorage: '1' while the user wants the import (the stores cannot be asked on iOS). */
export const HEALTH_CONNECTED_KEY = 'health_connected';
const LAST_IMPORT_KEY = 'health_last_import_at';
/** localStorage: JSON array of workout keys already looked at, newest last. */
const SEEN_KEY = 'health_seen_workouts';
/** localStorage: epoch ms of the newest weigh-in already brought in. */
const WEIGHT_AT_KEY = 'health_last_weight_at';

/** Health Connect reads only the last ~30 days without an extra permission; HealthKit is held to the same. */
const FIRST_IMPORT_DAYS = 30;
/** Re-read this far behind the last import: watch apps sync into the store late. */
const OVERLAP_DAYS = 7;
/** Keys remembered — far more than a week of overlap can hold. */
const SEEN_LIMIT = 500;
const PAGE_SIZE = 100;
/** Pages per import — 1,000 workouts, more than 30 days can have. */
const MAX_PAGES = 10;

const READ_IOS: HealthDataType[] = ['workouts', 'heartRate', 'weight'];
/** Health Connect keeps a workout's distance and calories as their own records. */
const READ_ANDROID: HealthDataType[] = [...READ_IOS, 'distance', 'calories'];

const readTypes = (platform: HealthPlatform): HealthDataType[] =>
  platform === 'android' ? READ_ANDROID : READ_IOS;

// ---------------------------------------------------------------------------
// Device-local state
// ---------------------------------------------------------------------------

const readValue = (key: string): string | null => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};

const writeValue = (key: string, value: string | null): void => {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch (err) {
    logger.sync.warn(`health: could not write ${key}`, err);
  }
};

const readNumber = (key: string): number => Number(readValue(key)) || 0;

export const isHealthConnectedHere = (): boolean => readValue(HEALTH_CONNECTED_KEY) === '1';

/** When the last import finished on this device (epoch ms), or null. */
export const lastHealthImportAt = (): number | null => readNumber(LAST_IMPORT_KEY) || null;

function readSeen(): string[] {
  try {
    const parsed: unknown = JSON.parse(readValue(SEEN_KEY) ?? '[]');
    return Array.isArray(parsed) ? parsed.filter((k): k is string => typeof k === 'string') : [];
  } catch {
    return [];
  }
}

function rememberSeen(previous: readonly string[], keys: readonly string[]): void {
  if (keys.length === 0) return;
  const fresh = new Set(keys);
  const merged = [...previous.filter((k) => !fresh.has(k)), ...keys];
  writeValue(SEEN_KEY, JSON.stringify(merged.slice(-SEEN_LIMIT)));
}

// ---------------------------------------------------------------------------
// The plugin
// ---------------------------------------------------------------------------

/** The phone's health store, or null on the web (where nothing here applies). */
export function healthPlatform(): HealthPlatform | null {
  if (!isNativePlatform()) return null;
  const p = getPlatform();
  return p === 'web' ? null : p;
}

async function healthPlugin(): Promise<HealthPlugin | null> {
  if (!healthPlatform()) return null;
  return (await loadCapacitorPlugin<HealthPlugin>('Health'))?.plugin ?? null;
}

export interface HealthStatus {
  platform: HealthPlatform;
  /** False when the store is missing (Health Connect not installed or outdated). */
  available: boolean;
  connected: boolean;
  lastImportAt: number | null;
}

/** Where things stand on this phone; null on the web. */
export async function getHealthStatus(): Promise<HealthStatus | null> {
  const platform = healthPlatform();
  if (!platform) return null;
  const health = await healthPlugin();
  if (!health) return null;

  let available = false;
  try {
    available = (await health.isAvailable()).available;
  } catch (err) {
    logger.sync.warn('health: availability check failed', err);
  }
  let connected = available && isHealthConnectedHere();
  if (connected && platform === 'android') {
    // Health Connect says what is granted; the user may have revoked it there.
    try {
      const status = await health.checkAuthorization({ read: readTypes(platform) });
      if (!status.readAuthorized.includes('workouts')) {
        writeValue(HEALTH_CONNECTED_KEY, null);
        connected = false;
      }
    } catch (err) {
      logger.sync.warn('health: permission check failed', err);
    }
  }
  return { platform, available, connected, lastImportAt: lastHealthImportAt() };
}

export type HealthConnectError = 'unavailable' | 'denied' | 'failed';

/**
 * Ask the store for read access. On Android the answer is known, and a refusal
 * of the workouts scope is reported. HealthKit never says whether reading was
 * allowed (Apple hides it on purpose); a refused read just returns nothing.
 */
export async function connectHealth(): Promise<
  { ok: true } | { ok: false; error: HealthConnectError }
> {
  const platform = healthPlatform();
  if (!platform) return { ok: false, error: 'unavailable' };
  const health = await healthPlugin();
  if (!health) return { ok: false, error: 'unavailable' };
  try {
    if (!(await health.isAvailable()).available) return { ok: false, error: 'unavailable' };
    const status = await health.requestAuthorization({ read: readTypes(platform), write: [] });
    if (platform === 'android' && !status.readAuthorized.includes('workouts')) {
      return { ok: false, error: 'denied' };
    }
  } catch (err) {
    logger.sync.warn('health: authorization failed', err);
    return { ok: false, error: 'failed' };
  }
  writeValue(HEALTH_CONNECTED_KEY, '1');
  return { ok: true };
}

/**
 * Stop importing. What already came in stays, and so does the record of what
 * was looked at, so connecting again brings in only what is new. The store's
 * permission itself can only be withdrawn in Health / Health Connect.
 */
export function disconnectHealth(): void {
  writeValue(HEALTH_CONNECTED_KEY, null);
}

// ---------------------------------------------------------------------------
// Import
// ---------------------------------------------------------------------------

export interface HealthImportResult {
  /** New sessions added. */
  imported: number;
  /** Existing sessions that got the watch's heart rate / distance / calories. */
  updated: number;
  /** True when a new weigh-in was added. */
  weighIn: boolean;
  error?: 'unavailable' | 'not_connected' | 'failed';
}

const EMPTY: HealthImportResult = { imported: 0, updated: 0, weighIn: false };

/** The first moment an import reads from. */
export function importWindowStart(now: number, lastImportAt: number | null): number {
  const floor = now - FIRST_IMPORT_DAYS * DAY_MS;
  if (!lastImportAt) return floor;
  return Math.max(floor, lastImportAt - OVERLAP_DAYS * DAY_MS);
}

async function fetchWorkouts(health: HealthPlugin, since: number, now: number): Promise<Workout[]> {
  const startDate = new Date(since).toISOString();
  const endDate = new Date(now).toISOString();
  const out: Workout[] = [];
  let anchor: string | undefined;
  for (let page = 0; page < MAX_PAGES; page++) {
    const res = await health.queryWorkouts({
      startDate,
      endDate,
      limit: PAGE_SIZE,
      ascending: true,
      ...(anchor ? { anchor } : {}),
    });
    out.push(...(res.workouts ?? []));
    // Android's standalone Health Connect ends with an empty token, not none.
    if (!res.anchor || res.anchor === anchor) break;
    anchor = res.anchor;
  }
  return out;
}

async function heartRateOf(health: HealthPlugin, w: Workout): Promise<HeartRateSummary | null> {
  try {
    const res = await health.queryAggregated({
      dataType: 'heartRate',
      startDate: w.startDate,
      endDate: w.endDate,
      bucket: 'day',
      aggregation: ['average', 'max'],
    });
    return summarizeHeartRate(res.samples ?? [], w.startDate, w.endDate);
  } catch (err) {
    // No heart-rate permission or no samples: the workout still counts.
    logger.sync.warn('health: heart rate unavailable for a workout', err);
    return null;
  }
}

async function bodyWeightKg(): Promise<number | null> {
  try {
    const latest = await getLatestBodyWeight();
    return latest && latest > 0 ? latest : null;
  } catch {
    return null;
  }
}

/** The newest weight in the store, saved as a weigh-in when it is new. */
async function importLatestWeight(health: HealthPlugin, now: number): Promise<boolean> {
  try {
    const { samples } = await health.readSamples({
      dataType: 'weight',
      startDate: new Date(now - FIRST_IMPORT_DAYS * DAY_MS).toISOString(),
      endDate: new Date(now).toISOString(),
      limit: 1,
      ascending: false,
    });
    const latest = samples?.[0];
    if (!latest || latest.unit !== 'kilogram') return false;
    const at = Date.parse(latest.startDate);
    if (!Number.isFinite(at) || at <= readNumber(WEIGHT_AT_KEY)) return false;
    const weight = Math.round(latest.value * 10) / 10;
    if (!(weight > 0 && weight < 700)) return false;
    const nowIso = new Date(now).toISOString();
    await saveBodyWeight({
      id: crypto.randomUUID?.() ?? `bw-${now}`,
      date: toLocalDateStr(new Date(at)),
      weight,
      createdAt: nowIso,
    });
    writeValue(WEIGHT_AT_KEY, String(at));
    return true;
  } catch (err) {
    logger.sync.warn('health: weight import failed', err);
    return false;
  }
}

let inFlight: Promise<HealthImportResult> | null = null;

/** Bring in what is new in the phone's health store. Concurrent calls share one run. */
export function importHealth(now: number = Date.now()): Promise<HealthImportResult> {
  if (!inFlight) {
    inFlight = runImport(now).finally(() => {
      inFlight = null;
    });
  }
  return inFlight;
}

async function runImport(now: number): Promise<HealthImportResult> {
  const platform = healthPlatform();
  if (!platform) return { ...EMPTY, error: 'unavailable' };
  const health = await healthPlugin();
  if (!health) return { ...EMPTY, error: 'unavailable' };
  if (!isHealthConnectedHere()) return { ...EMPTY, error: 'not_connected' };

  let workouts: Workout[];
  try {
    workouts = await fetchWorkouts(health, importWindowStart(now, lastHealthImportAt()), now);
  } catch (err) {
    logger.sync.warn('health: reading workouts failed', err);
    return { ...EMPTY, error: 'failed' };
  }

  const weighIn = await importLatestWeight(health, now);
  const [existing, weightKg] = await Promise.all([getAllWorkoutSessions(), bodyWeightKg()]);
  const knownIds = new Set(existing.map((s) => s.id));
  const seen = readSeen();
  const seenSet = new Set(seen);

  const candidates: { workout: Workout; key: string }[] = [];
  for (const w of workouts) {
    if (!activityForWorkout(w)) continue;
    const key = healthWorkoutKey(platform, w);
    if (seenSet.has(key) || knownIds.has(healthSessionId(key))) continue;
    candidates.push({ workout: w, key });
  }

  const looked = candidates.map((c) => c.key);
  const heartRates = await Promise.all(candidates.map((c) => heartRateOf(health, c.workout)));
  const incoming: WorkoutSession[] = [];
  candidates.forEach(({ workout }, idx) => {
    const session = healthSessionFrom(workout, platform, heartRates[idx] ?? null, weightKg, now);
    if (session) incoming.push(session);
  });

  const plan = planHealthImport(incoming, existing, now);
  try {
    await saveImportedWorkoutSessions([...plan.create, ...plan.update]);
  } catch (err) {
    // Nothing is remembered as seen, so the next import tries these again.
    logger.sync.warn('health: saving imported workouts failed', err);
    return { ...EMPTY, weighIn, error: 'failed' };
  }
  rememberSeen(seen, looked);
  writeValue(LAST_IMPORT_KEY, String(now));

  const imported = plan.create.length;
  const updated = plan.update.length;
  if (imported + updated > 0) {
    logger.sync.info(`health: imported ${imported}, enriched ${updated}`);
  }
  return { imported, updated, weighIn };
}
