/**
 * Program progress service — persisted pointer, substitutions, and cloud mirror.
 *
 * This deliberately contains no exercise catalog import. The Dashboard,
 * ordinary workout save path, and cloud restore all need this state even when a
 * trainee never opens the built-in program; importing the 218 kB generated
 * catalog there was the measured cold-route regression.
 */

import { BBT_PROGRAM_METADATA, TRAINING_DAYS, type TrainingDay } from '../data/bbtProgramMetadata';
import { logger } from '../utils/logger';
import { safeJsonParse } from '../utils/safeJson';
import { emitProgramProgressUpdated } from './dataEvents';
import { STORES, dbGetAll, dbPut } from './indexedDBCore';

export { TRAINING_DAYS, type TrainingDay } from '../data/bbtProgramMetadata';

const PROGRESS_KEY = 'bbt_program_progress_v1';
/** Per-slot exercise substitutions chosen by the trainee (movement swaps). */
const SWAPS_KEY = 'bbt_program_swaps_v1';
/** Companion metadata storing the LWW timestamp for local exercise swaps. */
const SWAPS_META_KEY = 'sparkos_program_swaps_meta';
const EPOCH_ISO = '1970-01-01T00:00:00.000Z';
/** Deterministic id for the single, reusable hidden "current day" template. */
export const PROGRAM_DAY_TEMPLATE_ID = '__bbt_program_day__';

export interface CompletedDay {
  week: number;
  dayType: TrainingDay;
  date: string;
  sessionId: string;
}

export interface PendingDay {
  week: number;
  dayType: TrainingDay;
  startedAt: string;
  /**
   * Only the template id created for this program day can advance progress.
   * This prevents an unrelated free/template workout from marking it complete.
   */
  expectedTemplateId: string;
}

export interface ProgramProgress {
  programId: string;
  startedAt: string;
  /** 1..12 */
  currentWeek: number;
  /** 0..4 — index into TRAINING_DAYS */
  currentDayIndex: number;
  completed: CompletedDay[];
  pending: PendingDay | null;
  status: 'active' | 'completed';
  /** Last session id reconciled — guards against double-advance on re-entry. */
  lastReconciledSessionId?: string;
  /** Last-write-wins clock for the cloud mirror. */
  updatedAt?: string;
}

/** Linear position within the program (week*days + dayIndex) for ordering. */
const linearIndex = (week: number, dayIndex: number): number =>
  (week - 1) * TRAINING_DAYS.length + dayIndex;

export const getProgress = (): ProgramProgress | null => {
  try {
    const raw = localStorage.getItem(PROGRESS_KEY);
    if (!raw) return null;
    return safeJsonParse<ProgramProgress>(raw) ?? null;
  } catch (err) {
    logger.app?.warn?.('Failed to read program progress', err);
    return null;
  }
};

const getSwapsUpdatedAt = (localRaw: string): string => {
  try {
    const metaRaw = localStorage.getItem(SWAPS_META_KEY);
    const metaStamp = metaRaw ? safeJsonParse<{ updatedAt?: string }>(metaRaw)?.updatedAt : null;
    if (typeof metaStamp === 'string' && metaStamp.length > 0) {
      return metaStamp;
    }
  } catch {
    // Fall back to payload inspection below when metadata is unreadable.
  }
  return safeJsonParse<{ updatedAt?: string }>(localRaw)?.updatedAt ?? EPOCH_ISO;
};

const writeSwapsMeta = (updatedAt: string): void => {
  try {
    localStorage.setItem(SWAPS_META_KEY, JSON.stringify({ updatedAt }));
  } catch (err) {
    logger.app?.warn?.('Failed to persist program swaps metadata', err);
  }
};

/**
 * Mirror a localStorage-only key into the cloud-synced `user_settings` store.
 *
 * Progress is user-scoped local data and gets correctly cleared on sign-out,
 * session expiry, and account switches. Mirroring makes that privacy-preserving
 * wipe recoverable after the next authenticated pull instead of resetting a
 * multi-week program permanently. Attempts an immediate cloud upsert when online
 * and authenticated, falling back to `offlineQueue` on failure or while offline.
 */
const mirrorToCloud = (key: string, value: unknown, updatedAt: string): void => {
  void (async () => {
    const row = { key, value, updatedAt, createdAt: updatedAt };
    try {
      await dbPut(STORES.USER_SETTINGS, row);
    } catch (err) {
      logger.app?.warn?.('Failed to mirror program state to IndexedDB', err);
    }

    let ownerId: string | undefined;
    try {
      const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
      if (!offline) {
        const { isSupabaseConfigured } = await import('../lib/supabase');
        if (isSupabaseConfigured()) {
          const { resolveCurrentUserOrNull } = await import('./supabaseAuth');
          const user = await resolveCurrentUserOrNull();
          if (user?.id) {
            ownerId = user.id;
            const { syncUserSetting } = await import('./supabaseMiscSync');
            await syncUserSetting(user.id, row);
            return;
          }
        }
      }
    } catch (err) {
      logger.app?.warn?.('Immediate program state sync failed; falling back to queue', err);
    }

    try {
      const { queueMutation } = await import('./offlineQueue');
      if (ownerId) {
        await queueMutation('setting:update', row, { ownerId });
      } else {
        await queueMutation('setting:update', row);
      }
    } catch (err) {
      logger.app?.warn?.('Failed to mirror program state to the cloud', err);
    }
  })();
};

const saveProgress = (progress: ProgramProgress): void => {
  const updatedAt = new Date().toISOString();
  const stamped: ProgramProgress = { ...progress, updatedAt };
  try {
    localStorage.setItem(PROGRESS_KEY, JSON.stringify(stamped));
  } catch (err) {
    logger.app?.warn?.('Failed to persist program progress', err);
  }
  mirrorToCloud(PROGRESS_KEY, stamped, updatedAt);
};

/**
 * Rehydrate program progress and swaps after a cloud pull has merged
 * `user_settings` into IndexedDB. Newer local state wins to protect an offline
 * session that has not uploaded yet.
 */
export const restoreProgramProgressFromCloud = async (): Promise<boolean> => {
  let restored = false;
  try {
    const rows = await dbGetAll<{ key: string; value: unknown; updatedAt?: string }>(
      STORES.USER_SETTINGS
    );

    for (const key of [PROGRESS_KEY, SWAPS_KEY]) {
      const row = rows.find((candidate) => candidate.key === key);
      if (!row || row.value === undefined) continue;

      const localRaw = localStorage.getItem(key);

      // Propagate an explicit reset tombstone (`value: null`) when newer than
      // local state so resetting on one device clears other devices too.
      if (row.value === null) {
        if (key === PROGRESS_KEY && localRaw) {
          const localUpdatedAt =
            safeJsonParse<{ updatedAt?: string }>(localRaw)?.updatedAt ?? EPOCH_ISO;
          if (row.updatedAt && row.updatedAt > localUpdatedAt) {
            try {
              localStorage.removeItem(PROGRESS_KEY);
              restored = true;
            } catch (err) {
              logger.app?.warn?.('Failed to clear reset program progress', err);
            }
          }
        }
        continue;
      }

      if (localRaw) {
        const localUpdatedAt =
          key === SWAPS_KEY
            ? getSwapsUpdatedAt(localRaw)
            : (safeJsonParse<{ updatedAt?: string }>(localRaw)?.updatedAt ?? EPOCH_ISO);
        if (!row.updatedAt || row.updatedAt <= localUpdatedAt) continue;
      }

      try {
        localStorage.setItem(key, JSON.stringify(row.value));
        if (key === SWAPS_KEY && row.updatedAt) {
          writeSwapsMeta(row.updatedAt);
        }
        restored = true;
      } catch (err) {
        logger.app?.warn?.('Failed to write restored program state', err);
      }
    }
  } catch (err) {
    logger.app?.warn?.('Failed to restore program progress from the cloud', err);
  }

  if (restored) {
    emitProgramProgressUpdated();
  }
  return restored;
};

export const startProgram = (): ProgramProgress => {
  const existing = getProgress();
  if (existing) return existing;

  const fresh: ProgramProgress = {
    programId: BBT_PROGRAM_METADATA.id,
    startedAt: new Date().toISOString(),
    currentWeek: 1,
    currentDayIndex: 0,
    completed: [],
    pending: null,
    status: 'active',
  };
  saveProgress(fresh);
  return fresh;
};

export const resetProgram = (): void => {
  const resetAt = new Date().toISOString();
  try {
    localStorage.removeItem(PROGRESS_KEY);
    localStorage.removeItem(SWAPS_KEY);
    localStorage.removeItem(SWAPS_META_KEY);
  } catch (err) {
    logger.app?.warn?.('Failed to reset program progress', err);
  }

  // Preserve an explicit reset across the next cloud restore. Empty values are
  // tombstones for the existing user_settings upsert path.
  mirrorToCloud(PROGRESS_KEY, null, resetAt);
  mirrorToCloud(SWAPS_KEY, {}, resetAt);
};

export const isDayCompleted = (week: number, dayType: TrainingDay): boolean => {
  const progress = getProgress();
  return !!progress?.completed.some(
    (completed) => completed.week === week && completed.dayType === dayType
  );
};

export const getCurrentPosition = (): { week: number; dayType: TrainingDay } => {
  const progress = getProgress() ?? startProgram();
  return {
    week: progress.currentWeek,
    dayType: TRAINING_DAYS[progress.currentDayIndex] ?? 'Upper',
  };
};

/** Persist the pending identity only after programCatalogService materializes a day template. */
export const markProgramDayPending = (
  progress: ProgramProgress,
  week: number,
  dayType: TrainingDay,
  expectedTemplateId: string
): void => {
  saveProgress({
    ...progress,
    pending: {
      week,
      dayType,
      startedAt: new Date().toISOString(),
      expectedTemplateId,
    },
  });
};

// ---------------------------------------------------------------------------
// Exercise substitutions — state only. Catalog lookup/materialization belongs
// in programCatalogService so reading a swap cannot pull exercise payloads.
// ---------------------------------------------------------------------------

export const programDaySwapKey = (week: number, dayType: TrainingDay, order: number): string =>
  `${week}-${dayType}-${order}`;

export const getSwaps = (): Record<string, string> => {
  try {
    const raw = localStorage.getItem(SWAPS_KEY);
    if (!raw) return {};
    return safeJsonParse<Record<string, string>>(raw) ?? {};
  } catch (err) {
    logger.app?.warn?.('Failed to read program swaps', err);
    return {};
  }
};

const saveSwaps = (swaps: Record<string, string>): void => {
  const updatedAt = new Date().toISOString();
  try {
    localStorage.setItem(SWAPS_KEY, JSON.stringify(swaps));
  } catch (err) {
    logger.app?.warn?.('Failed to persist program swaps', err);
  }
  writeSwapsMeta(updatedAt);
  mirrorToCloud(SWAPS_KEY, swaps, updatedAt);
};

export const getSwapFor = (week: number, dayType: TrainingDay, order: number): string | null =>
  getSwaps()[programDaySwapKey(week, dayType, order)] ?? null;

/** Set (choice = label) or clear (choice = null) a movement substitution. */
export const setSwap = (
  week: number,
  dayType: TrainingDay,
  order: number,
  choice: string | null
): void => {
  const swaps = getSwaps();
  const key = programDaySwapKey(week, dayType, order);
  if (choice == null) delete swaps[key];
  else swaps[key] = choice;
  saveSwaps(swaps);
};

/**
 * Advance after a completed workout only when it matches the pending program
 * template. This function is intentionally catalog-free because every normal
 * workout save calls it best-effort.
 */
export const reconcileProgramOnSessionSave = (session: {
  startTime?: string;
  status?: string;
  id: string;
  templateId?: string | null;
}): void => {
  try {
    const progress = getProgress();
    if (!progress || !progress.pending || session.status !== 'completed') return;
    if (session.templateId !== progress.pending.expectedTemplateId) return;
    if (progress.lastReconciledSessionId === session.id) return;

    const startedAt = new Date(progress.pending.startedAt).getTime();
    const parsedSessionStart = session.startTime
      ? new Date(session.startTime).getTime()
      : Date.now();
    const sessionStart = Number.isFinite(parsedSessionStart) ? parsedSessionStart : Date.now();
    if (Number.isFinite(startedAt) && sessionStart < startedAt - 60_000) return;

    const { week, dayType } = progress.pending;
    const completed: CompletedDay[] = progress.completed.some(
      (day) => day.week === week && day.dayType === dayType
    )
      ? progress.completed
      : [
          ...progress.completed,
          { week, dayType, date: new Date(sessionStart).toISOString(), sessionId: session.id },
        ];

    const completedIndex = TRAINING_DAYS.indexOf(dayType);
    let nextWeek = week;
    let nextDayIndex = completedIndex + 1;
    if (nextDayIndex >= TRAINING_DAYS.length) {
      nextDayIndex = 0;
      nextWeek += 1;
    }

    const advanced =
      linearIndex(nextWeek, nextDayIndex) >
      linearIndex(progress.currentWeek, progress.currentDayIndex);
    const done = nextWeek > BBT_PROGRAM_METADATA.totalWeeks;

    saveProgress({
      ...progress,
      completed,
      pending: null,
      lastReconciledSessionId: session.id,
      currentWeek: done ? progress.currentWeek : advanced ? nextWeek : progress.currentWeek,
      currentDayIndex: done
        ? progress.currentDayIndex
        : advanced
          ? nextDayIndex
          : progress.currentDayIndex,
      status: done ? 'completed' : progress.status,
    });
  } catch (err) {
    logger.app?.warn?.('Program reconcile failed', err);
  }
};
