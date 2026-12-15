/**
 * Cloud mirror for localStorage-only user state.
 *
 * ---------------------------------------------------------------------------
 * Why
 * ---------------------------------------------------------------------------
 * Several pieces of genuinely important user data live only in localStorage AND
 * are listed in `USER_SCOPED_STORAGE_REGISTRY`, which means `clearUserScopedLocalData()`
 * deletes them when a different account signs in. With no cloud copy that deletion
 * is permanent. This is the exact shape of the bug that destroyed a real user's
 * six weeks of 12-week-program progress; `programService` was fixed individually,
 * and these keys had the same defect:
 *
 *   • `user_profile`    — age, height, weight, gender, activity level, goal. Drives
 *                         TDEE and every macro target. Re-entering it is a full
 *                         onboarding pass.
 *   • `workout_prefs`   — rest timers, warmup preference, units, haptics.
 *   • `nutrition_goals` — the calorie/macro targets the whole nutrition screen
 *                         compares against.
 *   • `appSettings`     — theme and app-level configuration.
 *
 * ---------------------------------------------------------------------------
 * How
 * ---------------------------------------------------------------------------
 * Each key is mirrored into the cloud-synced `user_settings` table (key/value
 * jsonb, RLS-scoped to the owner) and rehydrated after a pull. Last-write-wins on
 * a `__mirroredAt` stamp, so a genuinely newer local value is never clobbered by
 * an older cloud copy — which matters because the pull runs on every sign-in.
 *
 * This is intentionally the SAME mechanism `programService` uses rather than a
 * second one; the whole point of the original bug was that one-off persistence
 * decisions drift apart.
 *
 * NOT mirrored, on purpose:
 *   • `active_workout_v3_state` — an in-progress workout is device-local by
 *     nature. Syncing a half-finished workout between devices is a different
 *     feature with its own conflict rules, not a backup.
 *   • guidance flags, scroll positions, food caches — recomputable or trivial.
 */

import { logger } from '../utils/logger';
import { safeJsonParse } from '../utils/safeJson';
import { STORES, dbGetAll, dbPut } from './indexedDBCore';

/** Wrapper stored in the cloud so we can compare versions without touching the payload. */
interface MirroredValue {
  /** ISO timestamp of the local write. The LWW clock. */
  __mirroredAt: string;
  /** The raw localStorage string, kept verbatim so no parsing/serialisation drift. */
  raw: string;
}

/**
 * localStorage keys mirrored to the cloud.
 *
 * Add a key here whenever new user-meaningful state lands in localStorage, and it
 * will survive an account switch instead of being silently destroyed.
 */
export const MIRRORED_LOCAL_KEYS = [
  'user_profile',
  'workout_prefs',
  'nutrition_goals',
  'appSettings',
  'warmup_routine_selections',
  'cooldown_routine_selections',
  // Daily hydration goal + glass size. Written by waterService.saveWaterSettings
  // and wiped by clearUserScopedLocalData, with no cloud copy until now.
  'water_settings',
  // Running: heart-rate settings + weekly km goal, and the race goal
  // (services/running/cardioPrefs.ts, services/running/goals.ts).
  'cardio_prefs_v1',
  'running_goal_v1',
  // User-saved meal templates (nutritionService) and custom weekly volume
  // landmarks (analytics/volumeLandmarks): both call mirrorLocalKey on save.
  'sparkos_meal_templates',
  'sparkos_volume_landmarks_v1',
] as const;

/**
 * Keys a pull may upload when the cloud has no copy yet. Only keys whose every
 * writer mirrors on save: a key saved without mirroring (appSettings, the
 * warm-up and cool-down selections) would get a one-time snapshot in the cloud,
 * and the next restore would put that old snapshot back over newer changes.
 */
const BACKFILL_KEYS: ReadonlySet<string> = new Set(['cardio_prefs_v1', 'running_goal_v1']);

/** Cloud `user_settings.key` for a mirrored localStorage key. */
const cloudKeyFor = (localKey: string): string => `mirror:${localKey}`;

/**
 * Dedicated localStorage stamp map kept independent of post-merge IndexedDB
 * rows so a newer local edit (including keys written outside `mirrorLocalKey`,
 * like `appSettings`) is never clobbered by a stale cloud pull.
 */
export const LOCAL_MIRROR_STAMPS_KEY = 'sparkos_local_mirror_stamps';
const EPOCH_ISO = '1970-01-01T00:00:00.000Z';

interface LocalMirrorStamp {
  raw: string;
  mirroredAt: string;
}

type LocalMirrorStampMap = Record<string, LocalMirrorStamp>;

const readLocalMirrorStamps = (): LocalMirrorStampMap => {
  try {
    const raw = localStorage.getItem(LOCAL_MIRROR_STAMPS_KEY);
    if (!raw) return {};
    const parsed = safeJsonParse<unknown>(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const stamps: LocalMirrorStampMap = {};
    for (const [key, entry] of Object.entries(parsed as Record<string, unknown>)) {
      if (
        entry &&
        typeof entry === 'object' &&
        typeof (entry as LocalMirrorStamp).raw === 'string' &&
        typeof (entry as LocalMirrorStamp).mirroredAt === 'string'
      ) {
        stamps[key] = {
          raw: (entry as LocalMirrorStamp).raw,
          mirroredAt: (entry as LocalMirrorStamp).mirroredAt,
        };
      }
    }
    return stamps;
  } catch {
    return {};
  }
};

const writeLocalMirrorStamp = (localKey: string, raw: string, mirroredAt: string): void => {
  try {
    const next: LocalMirrorStampMap = {
      ...readLocalMirrorStamps(),
      [localKey]: { raw, mirroredAt },
    };
    localStorage.setItem(LOCAL_MIRROR_STAMPS_KEY, JSON.stringify(next));
  } catch (err) {
    logger.app.warn('Failed to persist local mirror stamp', { localKey, err });
  }
};

const isMirroredValue = (v: unknown): v is MirroredValue =>
  typeof v === 'object' &&
  v !== null &&
  typeof (v as MirroredValue).raw === 'string' &&
  typeof (v as MirroredValue).__mirroredAt === 'string';

/**
 * Mirror one key's current localStorage value to the cloud.
 *
 * Fire-and-forget: this runs on settings/profile writes and must never block or
 * fail them. localStorage stays the synchronous source of truth and the offline
 * queue retries the upload.
 */
export const mirrorLocalKey = (localKey: string): void => {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(localKey);
  } catch (err) {
    logger.app.warn('Failed to read local key to mirror to the cloud', { localKey, err });
    return;
  }
  if (raw == null) return;

  const mirroredAt = new Date().toISOString();
  writeLocalMirrorStamp(localKey, raw, mirroredAt);

  const value: MirroredValue = { __mirroredAt: mirroredAt, raw };
  const key = cloudKeyFor(localKey);
  void (async () => {
    try {
      await dbPut(STORES.USER_SETTINGS, {
        key,
        value,
        createdAt: mirroredAt,
        updatedAt: mirroredAt,
      });
      const { queueMutation } = await import('./offlineQueue');
      await queueMutation('setting:update', {
        key,
        value,
        createdAt: mirroredAt,
        updatedAt: mirroredAt,
      });
    } catch (err) {
      logger.app.warn('Failed to mirror local key to the cloud', { localKey, err });
    }
  })();
};

/** Mirror every registered key. Used after a bulk local change (e.g. a restore). */
export const mirrorAllLocalKeys = (): void => {
  for (const key of MIRRORED_LOCAL_KEYS) mirrorLocalKey(key);
};

export interface RestoreMirroredOptions {
  /**
   * The settings store holds a complete, fresh copy of the cloud rows (the
   * user_settings fetch and merge both landed). Only then does "no cloud row"
   * mean the key was never mirrored — a key added to MIRRORED_LOCAL_KEYS after
   * the value was saved — so the local value is uploaded once instead of being
   * lost at the next sign-out. Limited to BACKFILL_KEYS.
   */
  backfillMissing?: boolean;
}

/** Tell open screens a key changed under them (the same event another tab sends). */
const announceRestored = (localKey: string): void => {
  try {
    window.dispatchEvent(new StorageEvent('storage', { key: localKey }));
  } catch {
    // No window (tests, workers): nothing on screen to refresh.
  }
};

/**
 * Rehydrate mirrored keys from the cloud-synced settings store.
 *
 * Call AFTER a pull has merged cloud rows into IndexedDB. Last-write-wins on
 * `__mirroredAt`, so this both restores what a wipe destroyed and leaves a newer
 * local value alone.
 *
 * @returns the local keys that were actually restored.
 */
export const restoreMirroredLocalKeys = async ({
  backfillMissing = false,
}: RestoreMirroredOptions = {}): Promise<string[]> => {
  const restored: string[] = [];
  try {
    const rows = await dbGetAll<{ key: string; value: unknown }>(STORES.USER_SETTINGS);
    const byKey = new Map(rows.map((r) => [r.key, r.value]));
    const localStamps = readLocalMirrorStamps();

    for (const localKey of MIRRORED_LOCAL_KEYS) {
      const cloudValue = byKey.get(cloudKeyFor(localKey));
      if (
        cloudValue === undefined &&
        backfillMissing &&
        BACKFILL_KEYS.has(localKey) &&
        localStorage.getItem(localKey) != null
      ) {
        mirrorLocalKey(localKey);
        continue;
      }
      if (!isMirroredValue(cloudValue)) continue;

      const localRaw = localStorage.getItem(localKey);
      if (localRaw != null) {
        if (localRaw === cloudValue.raw) {
          const existingStamp = localStamps[localKey];
          if (!existingStamp || cloudValue.__mirroredAt > existingStamp.mirroredAt) {
            writeLocalMirrorStamp(localKey, localRaw, cloudValue.__mirroredAt);
            localStamps[localKey] = { raw: localRaw, mirroredAt: cloudValue.__mirroredAt };
          }
          continue;
        }

        // Compare against our dedicated local stamp map rather than post-merge
        // IndexedDB rows so newer local edits are never clobbered by stale pulls.
        const localStamp = localStamps[localKey];
        const localMirroredAt = localStamp?.mirroredAt ?? EPOCH_ISO;
        if (cloudValue.__mirroredAt <= localMirroredAt) continue;
      }

      // Only write back something that still parses — a corrupted cloud value
      // must not replace a working local one. `safeJsonParse` returns UNDEFINED
      // on failure (not null), and `'null'` is itself valid JSON, so both cases
      // have to be distinguished explicitly.
      if (cloudValue.raw !== 'null' && safeJsonParse<unknown>(cloudValue.raw) === undefined) {
        logger.app.warn('Skipping unparseable mirrored value', { localKey });
        continue;
      }

      try {
        localStorage.setItem(localKey, cloudValue.raw);
        writeLocalMirrorStamp(localKey, cloudValue.raw, cloudValue.__mirroredAt);
        localStamps[localKey] = { raw: cloudValue.raw, mirroredAt: cloudValue.__mirroredAt };
        restored.push(localKey);
        announceRestored(localKey);
      } catch (err) {
        logger.app.warn('Failed to write restored mirrored value', { localKey, err });
      }
    }
  } catch (err) {
    logger.app.warn('Failed to restore mirrored local keys', err);
  }
  return restored;
};
