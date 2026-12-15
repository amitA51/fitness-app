/**
 * Sync dispatch for replaying queued mutations against Supabase services
 * and clearing unsynced-ledger markers once the cloud confirms a write.
 */

import { logger } from '../../utils/logger';
import { getRecordId, markerStoreFor } from './queueStorage';
import type { MutationType } from './types';

// Lazy-load supabaseSync once and cache the resolved module, rather than
// calling import() for every queued mutation processed.
let supabaseSyncModulePromise: Promise<typeof import('../supabaseSync')> | null = null;
const loadSupabaseSync = (): Promise<typeof import('../supabaseSync')> => {
  if (!supabaseSyncModulePromise) {
    supabaseSyncModulePromise = import('../supabaseSync');
  }
  return supabaseSyncModulePromise;
};

export async function getSyncFn(type: MutationType, payload: unknown, userId: string) {
  // Handle routes that do not use supabaseSync BEFORE loading it (async-defer-await).
  if (type === 'water:create') {
    return async () => {
      const { syncWaterEntryToCloud } = await import('../waterService');
      await syncWaterEntryToCloud(
        userId,
        payload as { id: string; date: string; amountMl: number; createdAt: string }
      );
    };
  }
  if (type === 'water:delete') {
    return async () => {
      const { deleteCloudWaterEntry } = await import('../waterService');
      await deleteCloudWaterEntry(userId, payload as string);
    };
  }
  if (type === 'schedule:reconcile') {
    return async () => {
      const { reconcileScheduleForSession } = await import('../coach/scheduleService');
      await reconcileScheduleForSession(
        payload as Parameters<typeof reconcileScheduleForSession>[0]
      );
    };
  }

  const {
    syncWorkoutTemplate,
    deleteCloudWorkoutTemplate,
    syncWorkoutSession,
    deleteCloudWorkoutSession,
    syncPersonalExercise,
    deleteCloudPersonalExercise,
    syncBodyWeight,
    deleteCloudBodyWeight,
    syncBodyMeasurement,
    deleteCloudBodyMeasurement,
    syncPersonalRecord,
    deleteCloudPersonalRecord,
    syncRecoveryLog,
    deleteCloudRecoveryLog,
    syncNutritionLog,
    deleteCloudNutritionLog,
    syncUserSetting,
    syncAIConversation,
    softDeleteCloudAIConversation,
  } = await loadSupabaseSync();

  switch (type) {
    case 'template:create':
    case 'template:update':
      return () =>
        syncWorkoutTemplate(userId, payload as Parameters<typeof syncWorkoutTemplate>[1]);
    case 'template:delete':
      return () => deleteCloudWorkoutTemplate(userId, payload as string);
    case 'session:create':
    case 'session:update':
      return () => syncWorkoutSession(userId, payload as Parameters<typeof syncWorkoutSession>[1]);
    case 'session:delete':
      return () => deleteCloudWorkoutSession(userId, payload as string);
    case 'exercise:create':
    case 'exercise:update':
      return () =>
        syncPersonalExercise(userId, payload as Parameters<typeof syncPersonalExercise>[1]);
    case 'exercise:delete':
      return () => deleteCloudPersonalExercise(userId, payload as string);
    case 'bodyweight:create':
      return () => syncBodyWeight(userId, payload as Parameters<typeof syncBodyWeight>[1]);
    case 'bodyweight:delete':
      return () => deleteCloudBodyWeight(userId, payload as string);
    case 'measurement:create':
      return () =>
        syncBodyMeasurement(userId, payload as Parameters<typeof syncBodyMeasurement>[1]);
    case 'measurement:delete':
      return () => deleteCloudBodyMeasurement(userId, payload as string);
    case 'record:create':
      return () => syncPersonalRecord(userId, payload as Parameters<typeof syncPersonalRecord>[1]);
    case 'record:delete':
      return () => deleteCloudPersonalRecord(userId, payload as string);
    case 'recovery:create':
      return () => syncRecoveryLog(userId, payload as Parameters<typeof syncRecoveryLog>[1]);
    case 'recovery:delete':
      return () => deleteCloudRecoveryLog(userId, payload as string);
    case 'nutrition:create':
    case 'nutrition:update':
      return () => syncNutritionLog(userId, payload as Parameters<typeof syncNutritionLog>[1]);
    case 'nutrition:delete':
      return () => deleteCloudNutritionLog(userId, payload as string);
    case 'setting:update':
      return () => syncUserSetting(userId, payload as Parameters<typeof syncUserSetting>[1]);
    case 'ai:create':
    case 'ai:update':
      return () => syncAIConversation(userId, payload as Parameters<typeof syncAIConversation>[1]);
    case 'ai:delete':
      return () => softDeleteCloudAIConversation(userId, payload as string);
    default:
      return null;
  }
}

/**
 * Drop the unsynced-ledger marker for a mutation the cloud has just confirmed.
 * Imported lazily to avoid closing a static cycle with sessionDb.
 */
export async function clearMarkerForMutation(type: MutationType, payload: unknown): Promise<void> {
  const store = markerStoreFor(type);
  if (!store) return;
  const recordId = getRecordId(type, payload);
  if (!recordId) return;
  try {
    const { clearUnsyncedRecordMarker } = await import('../sessionDb');
    await clearUnsyncedRecordMarker(store, recordId);
  } catch (err) {
    logger.sync.warn('Could not clear the unsynced marker for a confirmed mutation', {
      type,
      recordId,
      err,
    });
  }
}
