import { useEffect } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { logger } from '../utils/logger';
import { isNativePlatform } from '../utils/platform';

/** Read the phone's health store at most this often while the app is open. */
export const HEALTH_IMPORT_EVERY_MS = 30 * 60 * 1000;

/**
 * Brings watch workouts in from Apple Health / Health Connect by itself: when
 * the app opens and when it comes back to the foreground, at most every 30
 * minutes. A coach should not depend on the trainee remembering to tap
 * "ייבוא עכשיו". Only on the Android / iOS apps, only after the user turned
 * the import on here; the health code loads only past those gates. Guests
 * import too: the sessions are saved on the device like any other workout.
 */
export function useHealthAutoImport(): void {
  const { status } = useAuth();

  useEffect(() => {
    if (status !== 'authenticated' && status !== 'guest') return;
    // Web browsers have neither Apple Health nor Health Connect — exit before
    // attaching listeners or dynamically fetching the native health chunk.
    if (!isNativePlatform()) return;
    let cancelled = false;
    let running = false;

    const run = async () => {
      if (cancelled || running || document.visibilityState !== 'visible') return;
      running = true;
      try {
        const health = await import('../services/health/healthImport');
        if (cancelled) return;
        if (!health.healthPlatform() || !health.isHealthConnectedHere()) return;
        const last = health.lastHealthImportAt() ?? 0;
        if (Date.now() - last < HEALTH_IMPORT_EVERY_MS) return;
        await health.importHealth();
      } catch (err) {
        if (!cancelled) {
          logger.sync.warn('health: auto-import failed', err);
        }
      } finally {
        running = false;
      }
    };

    void run();
    const onVisible = () => void run();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [status]);
}
