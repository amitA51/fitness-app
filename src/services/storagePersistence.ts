/**
 * Persistent-storage request.
 *
 * The app is IndexedDB-first (workouts, templates) with localStorage for
 * onboarding/program progress. Under storage pressure a browser may EVICT an
 * origin's storage unless it has been marked persistent — which would silently
 * wipe a trainee's 12-week program and its progress. `navigator.storage.persist()`
 * asks the browser to exempt us from eviction.
 *
 * It MUST be triggered from a real user gesture: Firefox shows a permission
 * prompt (which is blocked off a bare page-load), while installed PWAs on
 * Chromium/Safari grant it silently. Call this from a tap (e.g. start-workout),
 * never on boot. Idempotent and best-effort — it never throws.
 */
import { logger } from '../utils/logger';

let attempted = false;

export interface StorageHealth {
  persisted: boolean;
  usageBytes: number | null;
  quotaBytes: number | null;
  usagePercent: number | null;
}

/**
 * Ensure the origin's storage is persistent. Returns the resulting persisted
 * state. Safe to call repeatedly; the actual request fires at most once per
 * session unless already granted.
 */
export async function ensurePersistentStorage(): Promise<boolean> {
  try {
    if (typeof navigator === 'undefined' || !navigator.storage?.persist) return false;
    // Already persistent (e.g. installed PWA, or granted earlier) — nothing to do.
    const alreadyPersisted =
      typeof navigator.storage.persisted === 'function' && (await navigator.storage.persisted());
    if (alreadyPersisted) return true;
    if (attempted) return false;
    attempted = true;
    const granted = await navigator.storage.persist();
    logger.app?.info?.(`Persistent storage ${granted ? 'granted' : 'denied'}`);
    return granted;
  } catch (err) {
    logger.app?.warn?.('Persistent storage request failed', err);
    return false;
  }
}

/**
 * Inspect the origin's persistence status and storage quota safely.
 * Returns null metrics when `navigator.storage.estimate()` is unsupported or fails.
 */
export async function getStorageHealth(): Promise<StorageHealth> {
  const storage = typeof navigator !== 'undefined' ? navigator.storage : undefined;
  if (!storage) {
    return {
      persisted: false,
      usageBytes: null,
      quotaBytes: null,
      usagePercent: null,
    };
  }

  const persistedPromise: Promise<boolean> =
    typeof storage.persisted === 'function'
      ? storage.persisted().catch((err) => {
          logger.app?.warn?.('Failed to query persistent storage status', err);
          return false;
        })
      : Promise.resolve(false);

  const estimatePromise: Promise<StorageEstimate | null> =
    typeof storage.estimate === 'function'
      ? storage.estimate().catch((err) => {
          logger.app?.warn?.('Failed to estimate storage quota', err);
          return null;
        })
      : Promise.resolve(null);

  const [persisted, estimate] = await Promise.all([persistedPromise, estimatePromise]);

  let usageBytes: number | null = null;
  let quotaBytes: number | null = null;
  if (estimate) {
    if (typeof estimate.usage === 'number' && Number.isFinite(estimate.usage)) {
      usageBytes = Math.max(0, estimate.usage);
    }
    if (typeof estimate.quota === 'number' && Number.isFinite(estimate.quota)) {
      quotaBytes = Math.max(0, estimate.quota);
    }
  }

  const usagePercent =
    usageBytes !== null && quotaBytes !== null && quotaBytes > 0
      ? Math.min(100, Math.round((usageBytes / quotaBytes) * 1000) / 10)
      : null;

  return {
    persisted,
    usageBytes,
    quotaBytes,
    usagePercent,
  };
}
