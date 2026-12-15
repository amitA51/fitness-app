import { useEffect } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { logger } from '../utils/logger';

/** Ask Strava for new activities at most this often while the app is open. */
const SYNC_EVERY_MS = 10 * 60 * 1000;
/** How often the open app checks whether a sync or a detail backfill is due. */
const TICK_MS = 5 * 60 * 1000;
/**
 * Without the local "linked" flag (a wiped browser, a second device, the app
 * reinstalled) ask the server at most this often whether a link exists.
 */
const STATUS_RECHECK_MS = 24 * 60 * 60 * 1000;
const STATUS_CHECKED_KEY = 'strava_status_checked_at';
/** Mirrors STRAVA_LINKED_KEY in services/strava/stravaSync.ts so boot never fetches the chunk. */
const STRAVA_LINKED_KEY = 'strava_linked';
/** Mirrors STRAVA_PENDING_KEY in services/strava/stravaSync.ts. */
const STRAVA_PENDING_KEY = 'strava_connect_pending_until';

const readNumber = (key: string): number => {
  try {
    return Number(localStorage.getItem(key)) || 0;
  } catch {
    return 0;
  }
};

const isStravaLinkedLocally = (): boolean => {
  try {
    return localStorage.getItem(STRAVA_LINKED_KEY) === '1';
  } catch {
    return false;
  }
};

const writeStorage = (key: string, value: string | null): void => {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    // Storage unavailable (private mode / quota) — continue best-effort.
  }
};

/**
 * Brings Strava activities in while the app is open: when it opens, when it
 * comes back to the foreground, and every few minutes. Nearly free for anyone
 * who never linked Strava — one status call a day per device, and the Strava
 * sync chunk loads only past that gate.
 *
 * It also finishes a connect started on this device: on an iPhone the Strava
 * redirect lands in Safari, so the installed app learns about the new link by
 * asking the server when the user switches back to it.
 */
export function useStravaAutoSync(): void {
  const { status } = useAuth();

  useEffect(() => {
    if (status !== 'authenticated') return;
    let active = true;
    let running = false;

    const run = async () => {
      if (running || document.visibilityState !== 'visible') return;
      running = true;
      try {
        // Gate purely on localStorage before dynamically importing stravaSync.ts
        // so non-Strava users never fetch the Strava sync chunk on boot.
        if (!isStravaLinkedLocally()) {
          const now = Date.now();
          const pending = readNumber(STRAVA_PENDING_KEY) > now;
          if (!pending && now - readNumber(STATUS_CHECKED_KEY) < STATUS_RECHECK_MS) return;
          writeStorage(STATUS_CHECKED_KEY, String(now));
          const { fetchStravaStatus } = await import('../services/strava/stravaApi');
          if (!active) return;
          const res = await fetchStravaStatus();
          if (!active || !res.ok || !res.connected) return;
          writeStorage(STRAVA_PENDING_KEY, null);
          writeStorage(STRAVA_LINKED_KEY, '1');
        }
        const strava = await import('../services/strava/stravaSync');
        if (!active) return;
        const last = strava.lastStravaSyncAt() ?? 0;
        if (Date.now() - last >= SYNC_EVERY_MS) await strava.syncStrava();
        if (active && strava.isStravaLinkedHere()) await strava.backfillStravaDetails();
      } catch (err) {
        logger.sync.warn('strava: auto-sync failed', err);
      } finally {
        running = false;
      }
    };

    void run();
    const interval = window.setInterval(() => void run(), TICK_MS);
    const onVisible = () => void run();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      active = false;
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [status]);
}
