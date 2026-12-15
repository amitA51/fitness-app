import { WATER_SETTINGS_KEY } from '../constants/nutrition';
import { logger } from '../utils/logger';
import { STORES, dbClear } from './indexedDBCore';

/** Persisted separately from user data so auth transition handling can compare identities. */
export const LAST_SIGNED_IN_USER_ID_KEY = 'sparkos_last_user_id';

/** Invite state is user-scoped by default, but can be preserved for an active auth round-trip. */
export const PENDING_INVITE_CODE_KEY = 'pending_invite_code';
export const PENDING_AUTH_REDIRECT_KEY = 'sparkos_pending_auth_redirect';

/**
 * Single source of truth for browser and IndexedDB state that belongs to the
 * active account. Add every newly introduced user-scoped key here so sign-out,
 * expiry, account switching, and data deletion cannot drift apart.
 */
export const USER_SCOPED_STORAGE_REGISTRY = {
  indexedDbStores: Object.values(STORES),
  localStorageKeys: [
    'active_workout_v3_state',
    'onboarding_data',
    'onboarding_completed',
    'user_profile',
    'supabase_session',
    'nutrition_goals',
    WATER_SETTINGS_KEY,
    'workout_prefs',
    'last_sync_time',
    'notification_settings',
    'cached_role',
    'view_mode',
    'coach_reminders_fired',
    'bbt_program_progress_v1',
    'bbt_program_swaps_v1',
    'appSettings',
    PENDING_INVITE_CODE_KEY,
    PENDING_AUTH_REDIRECT_KEY,
    'ai_current_conversation',
    'sparkos_last_workout_date',
    'sparkos_legacy_id_normalization_v1',
    'warmup_routine_selections',
    'cooldown_routine_selections',
    'sparkos_recent_food_ids',
    'sparkos_scanned_food_cache',
    'coach:quick-replies',
    'mycoach:ackedAssignments',
    'date_prefs',
    'app_locale',
    'ai_share_consent_v1',
    'ai_share_consent_running_v1',
    'ai_share_consent_nutrition_v1',
    // Running: settings, goal, last activity, and a live run still in progress.
    'cardio_prefs_v1',
    'running_goal_v1',
    'cardio_last_activity',
    'cardio_live_v1',
    // Camera form check: what it found per set, and the voice setting.
    'form_check_history_v1',
    'form_check_prefs_v1',
    // First run: the "I'm a coach" answer (appOnboarding COACH_INTENT_KEY) and
    // the built-in template releases already offered to this library
    // (dataService). Both belong to the account, like onboarding_completed.
    'coach_intent',
    'builtin_template_releases_v1',
    // Invite join (T-163, authContinuation JOINED_COACH_KEY): "this account
    // joined coach X", read by onboarding. Holds the coach's name, so a
    // sign-out mid-onboarding must not leave it for the next account.
    'sparkos_joined_coach_v1',
    // SEC-10: remaining user-scoped keys (rest days, gamification XP, streak
    // banner state, native push rationale/token, exercise autocomplete cache,
    // last backup clock, native resume route, local analytics, unified
    // notification config).
    'workout_rest_days',
    'gamification_xp_total',
    'gamification_xp_sessions',
    'fitness_last_seen_streak',
    'push_rationale_v1',
    'push_device_token_v1',
    'personalExercises',
    'sparkos_last_backup_at',
    'native_last_route',
    'sparkos_analytics',
    'sparkos_notification_config',
    // Wave 3/4 user-scoped keys registered upfront so account switches stay clean.
    'sparkos_meal_templates',
    'sparkos_volume_landmarks',
    'sparkos_volume_landmarks_v1',
    'sparkos_local_mirror_stamps',
    'sparkos_program_swaps_meta',
    'sparkos_ai_consent_coach',
    'sparkos_ai_consent_workout_builder',
    'sparkos_ai_consent_debrief',
    'sparkos_ai_consent_exercise_swap',
  ] as const,
  localStorageKeyPrefixes: [
    'ai_tutorial_',
    // Strava link flags, sync clocks and the connect-in-progress marker.
    'strava_',
    // Apple Health / Health Connect: "import on", last import, workouts seen.
    // Per account, so the next person to sign in on a shared phone does not
    // get the phone owner's watch workouts imported into their account.
    'health_',
    // Last server answer of the consent and age gates, per user id.
    'consent_status_lkg:',
    'age_status_lkg:',
    // One-time public-name fill, per user id (profile/displayNameSync).
    'display_name_filled_v1:',
  ] as const,
  sessionStorageKeys: [
    'onboarding_step',
    'onboarding_draft',
    'sparkos_prewo_started',
    // The running-coach chat (pages/cardio/coach/useCoachChat.ts).
    'running_coach_chat_v1',
  ] as const,
  sessionStorageKeyPrefixes: [
    'scroll:',
    // AI run reviews cached per run (pages/cardio/detail/runReviewCache.ts).
    'run_review_v1:',
    // Wave 3/4 AI workout & weekly debrief caches.
    'workout_debrief_v1:',
    'weekly_debrief_v1:',
  ] as const,
} as const;

export type UserScopedDataCleanupOptions = {
  /** Preserve only transient navigation state that is required after authentication. */
  preserveLocalStorageKeys?: readonly string[];
  preserveSessionStorageKeys?: readonly string[];
};

const clearStorage = (
  storage: Storage,
  storageName: 'localStorage' | 'sessionStorage',
  keys: readonly string[],
  prefixes: readonly string[],
  preservedKeys: ReadonlySet<string>,
  failures: string[]
): void => {
  for (const key of keys) {
    if (preservedKeys.has(key)) continue;
    try {
      storage.removeItem(key);
    } catch (err) {
      logger.app.warn(`Auth cleanup: failed to remove ${storageName} key "${key}"`, err);
      failures.push(`${storageName}:${key}`);
    }
  }

  try {
    const dynamicKeys: string[] = [];
    for (let index = 0; index < storage.length; index++) {
      const key = storage.key(index);
      if (key && prefixes.some((prefix) => key.startsWith(prefix)) && !preservedKeys.has(key)) {
        dynamicKeys.push(key);
      }
    }
    for (const key of dynamicKeys) {
      try {
        storage.removeItem(key);
      } catch (err) {
        logger.app.warn(`Auth cleanup: failed to remove ${storageName} key "${key}"`, err);
        failures.push(`${storageName}:${key}`);
      }
    }
  } catch (err) {
    logger.app.warn(`Auth cleanup: failed to enumerate ${storageName}`, err);
    failures.push(`${storageName}:enumeration`);
  }
};

/**
 * Clear all local data that belongs to the active user. The work completes
 * before this promise resolves, which lets auth transition code wait for a
 * full wipe before it ever pulls another account's cloud records.
 */
export const clearUserScopedLocalData = async (
  options: UserScopedDataCleanupOptions = {}
): Promise<void> => {
  const failures: string[] = [];

  const storeFailures = await Promise.all(
    USER_SCOPED_STORAGE_REGISTRY.indexedDbStores.map(async (store) => {
      try {
        await dbClear(store);
        return null;
      } catch (err) {
        logger.app.warn(`Auth cleanup: failed to clear IndexedDB store "${store}"`, err);
        return `indexedDB:${store}`;
      }
    })
  );
  for (const failure of storeFailures) {
    if (failure) failures.push(failure);
  }

  if (typeof window !== 'undefined') {
    try {
      clearStorage(
        window.localStorage,
        'localStorage',
        USER_SCOPED_STORAGE_REGISTRY.localStorageKeys,
        USER_SCOPED_STORAGE_REGISTRY.localStorageKeyPrefixes,
        new Set(options.preserveLocalStorageKeys),
        failures
      );
    } catch (err) {
      logger.app.warn('Auth cleanup: localStorage is unavailable', err);
      failures.push('localStorage:unavailable');
    }

    try {
      clearStorage(
        window.sessionStorage,
        'sessionStorage',
        USER_SCOPED_STORAGE_REGISTRY.sessionStorageKeys,
        USER_SCOPED_STORAGE_REGISTRY.sessionStorageKeyPrefixes,
        new Set(options.preserveSessionStorageKeys),
        failures
      );
    } catch (err) {
      logger.app.warn('Auth cleanup: sessionStorage is unavailable', err);
      failures.push('sessionStorage:unavailable');
    }
  }

  if (failures.length > 0) {
    throw new Error(`Could not fully clear user-scoped local data: ${failures.join(', ')}`);
  }

  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('auth:local-data-cleared'));
  }
};
