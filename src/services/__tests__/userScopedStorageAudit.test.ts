import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearDatabase } from '../indexedDBCore';
import {
  LAST_SIGNED_IN_USER_ID_KEY,
  PENDING_AUTH_REDIRECT_KEY,
  PENDING_INVITE_CODE_KEY,
  USER_SCOPED_STORAGE_REGISTRY,
  clearUserScopedLocalData,
} from '../userScopedLocalData';

const SEC10_LOCAL_KEYS = [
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
] as const;

const WAVE_3_4_LOCAL_KEYS = [
  'sparkos_meal_templates',
  'sparkos_volume_landmarks',
  'sparkos_ai_consent_coach',
  'sparkos_ai_consent_workout_builder',
  'sparkos_ai_consent_debrief',
  'sparkos_ai_consent_exercise_swap',
] as const;

const WAVE_3_4_SESSION_PREFIXES = ['workout_debrief_v1:', 'weekly_debrief_v1:'] as const;

const CORE_LOCAL_KEYS = [
  'active_workout_v3_state',
  'onboarding_data',
  'onboarding_completed',
  'user_profile',
  'workout_prefs',
  'nutrition_goals',
  'water_settings',
  'bbt_program_progress_v1',
  'coach:quick-replies',
  'cardio_prefs_v1',
  'running_goal_v1',
] as const;

describe('USER_SCOPED_STORAGE_REGISTRY audit', () => {
  beforeEach(async () => {
    localStorage.clear();
    sessionStorage.clear();
    await clearDatabase();
  });

  afterEach(async () => {
    localStorage.clear();
    sessionStorage.clear();
    await clearDatabase();
  });

  it('registers all 10 SEC-10 keys, notification config, and Wave 3/4 keys', () => {
    const keys: readonly string[] = USER_SCOPED_STORAGE_REGISTRY.localStorageKeys;
    for (const key of SEC10_LOCAL_KEYS) {
      expect(keys).toContain(key);
    }
    for (const key of WAVE_3_4_LOCAL_KEYS) {
      expect(keys).toContain(key);
    }
    for (const key of CORE_LOCAL_KEYS) {
      expect(keys).toContain(key);
    }

    const sessionPrefixes: readonly string[] =
      USER_SCOPED_STORAGE_REGISTRY.sessionStorageKeyPrefixes;
    for (const prefix of WAVE_3_4_SESSION_PREFIXES) {
      expect(sessionPrefixes).toContain(prefix);
    }
  });

  it('contains no duplicate entries and keeps LAST_SIGNED_IN_USER_ID_KEY separate', () => {
    const unique = (items: readonly string[]) => new Set(items).size === items.length;
    expect(unique(USER_SCOPED_STORAGE_REGISTRY.localStorageKeys)).toBe(true);
    expect(unique(USER_SCOPED_STORAGE_REGISTRY.localStorageKeyPrefixes)).toBe(true);
    expect(unique(USER_SCOPED_STORAGE_REGISTRY.sessionStorageKeys)).toBe(true);
    expect(unique(USER_SCOPED_STORAGE_REGISTRY.sessionStorageKeyPrefixes)).toBe(true);

    expect(USER_SCOPED_STORAGE_REGISTRY.localStorageKeys).not.toContain(LAST_SIGNED_IN_USER_ID_KEY);
  });

  it('removes all registered keys and prefixes while preserving device-level keys', async () => {
    for (const key of [...SEC10_LOCAL_KEYS, ...WAVE_3_4_LOCAL_KEYS, ...CORE_LOCAL_KEYS]) {
      localStorage.setItem(key, 'user-a-value');
    }
    localStorage.setItem('strava_last_sync', '2026-12-01');
    localStorage.setItem('health_seen_workouts', '["h1"]');
    sessionStorage.setItem('workout_debrief_v1:session-1', '{"summary":"ok"}');
    sessionStorage.setItem('weekly_debrief_v1:2026-W49', '{"summary":"week"}');
    sessionStorage.setItem('run_review_v1:run-1', '{"summary":"run"}');
    sessionStorage.setItem('onboarding_step', '3');

    // Device-level keys that must survive user-scoped cleanup.
    localStorage.setItem('tracking_consent', '{"analytics":false}');
    localStorage.setItem('guidance_welcome_seen_v1', 'true');
    localStorage.setItem(LAST_SIGNED_IN_USER_ID_KEY, 'user-a');

    const clearedListener = vi.fn();
    window.addEventListener('auth:local-data-cleared', clearedListener);
    try {
      await clearUserScopedLocalData();
    } finally {
      window.removeEventListener('auth:local-data-cleared', clearedListener);
    }

    for (const key of [...SEC10_LOCAL_KEYS, ...WAVE_3_4_LOCAL_KEYS, ...CORE_LOCAL_KEYS]) {
      expect(localStorage.getItem(key)).toBeNull();
    }
    expect(localStorage.getItem('strava_last_sync')).toBeNull();
    expect(localStorage.getItem('health_seen_workouts')).toBeNull();
    expect(sessionStorage.getItem('workout_debrief_v1:session-1')).toBeNull();
    expect(sessionStorage.getItem('weekly_debrief_v1:2026-W49')).toBeNull();
    expect(sessionStorage.getItem('run_review_v1:run-1')).toBeNull();
    expect(sessionStorage.getItem('onboarding_step')).toBeNull();

    expect(localStorage.getItem('tracking_consent')).toBe('{"analytics":false}');
    expect(localStorage.getItem('guidance_welcome_seen_v1')).toBe('true');
    expect(localStorage.getItem(LAST_SIGNED_IN_USER_ID_KEY)).toBe('user-a');
    expect(clearedListener).toHaveBeenCalledTimes(1);
  });

  it('honors preserveLocalStorageKeys for active invite continuation state', async () => {
    localStorage.setItem(PENDING_INVITE_CODE_KEY, 'INVITE1');
    localStorage.setItem(PENDING_AUTH_REDIRECT_KEY, '/join?code=INVITE1');
    localStorage.setItem('workout_rest_days', '["2026-12-01"]');

    await clearUserScopedLocalData({
      preserveLocalStorageKeys: [PENDING_INVITE_CODE_KEY, PENDING_AUTH_REDIRECT_KEY],
    });

    expect(localStorage.getItem(PENDING_INVITE_CODE_KEY)).toBe('INVITE1');
    expect(localStorage.getItem(PENDING_AUTH_REDIRECT_KEY)).toBe('/join?code=INVITE1');
    expect(localStorage.getItem('workout_rest_days')).toBeNull();
  });
});

describe('accountService deletion cleanup & DSAR export error parsing', () => {
  afterEach(() => {
    vi.doUnmock('../../lib/supabase');
    vi.doUnmock('../authSessionTransition');
    vi.doUnmock('../push/nativePush');
    vi.resetModules();
  });

  it('unregisters push before deletion and runs forced transitionAuthSession', async () => {
    vi.resetModules();
    const callOrder: string[] = [];
    const removeNativePushDevice = vi.fn(async () => {
      callOrder.push('removeNativePushDevice');
    });
    const invoke = vi.fn(async () => {
      callOrder.push('invoke:account-delete');
      return { data: { ok: true, storageObjectsRemoved: 3 }, error: null };
    });
    const transitionAuthSession = vi.fn(async () => {
      callOrder.push('transitionAuthSession');
      return { previousUserId: 'u1', nextUserId: null, localDataCleared: true };
    });
    const signOut = vi.fn(async () => ({ error: null }));
    const clearStoredAuthSession = vi.fn();

    vi.doMock('../../lib/supabase', () => ({
      supabase: { functions: { invoke }, auth: { signOut } },
      clearStoredAuthSession,
    }));
    vi.doMock('../authSessionTransition', () => ({ transitionAuthSession }));
    vi.doMock('../push/nativePush', () => ({ removeNativePushDevice }));

    const { deleteAccount } = await import('../accountService');
    const result = await deleteAccount('  User@Example.com  ');

    expect(result).toEqual({ ok: true, storageObjectsRemoved: 3 });
    expect(callOrder).toEqual([
      'removeNativePushDevice',
      'invoke:account-delete',
      'transitionAuthSession',
    ]);
    expect(invoke).toHaveBeenCalledWith('account-delete', {
      body: { confirmEmail: 'user@example.com' },
    });
    expect(transitionAuthSession).toHaveBeenCalledWith(null, { forceCleanup: true });
    expect(signOut).toHaveBeenCalledWith({ scope: 'local' });
    expect(clearStoredAuthSession).toHaveBeenCalledTimes(1);
  });

  it('maps non-2xx FunctionsHttpError responses accurately in deleteAccount', async () => {
    const cases: Array<{ status: number; body: Record<string, unknown>; expected: string }> = [
      { status: 401, body: { error: 'unauthenticated' }, expected: 'unauthenticated' },
      { status: 403, body: { error: 'confirmation_mismatch' }, expected: 'confirmation_mismatch' },
      { status: 404, body: { code: 'not_found' }, expected: 'not_found' },
      { status: 429, body: { error: 'rate_limited' }, expected: 'rate_limited' },
    ];

    for (const tc of cases) {
      vi.resetModules();
      const invoke = vi.fn(async () => ({
        data: null,
        error: {
          name: 'FunctionsHttpError',
          context: new Response(JSON.stringify(tc.body), {
            status: tc.status,
            headers: { 'Content-Type': 'application/json' },
          }),
        },
      }));
      vi.doMock('../../lib/supabase', () => ({
        supabase: { functions: { invoke }, auth: { signOut: vi.fn() } },
        clearStoredAuthSession: vi.fn(),
      }));
      vi.doMock('../authSessionTransition', () => ({ transitionAuthSession: vi.fn() }));
      vi.doMock('../push/nativePush', () => ({ removeNativePushDevice: vi.fn(async () => {}) }));

      const { deleteAccount } = await import('../accountService');
      const res = await deleteAccount('user@example.com');
      expect(res).toEqual({ ok: false, error: tc.expected });
    }
  });

  it('returns cloud export data and maps non-2xx errors in exportCloudAccountData', async () => {
    vi.resetModules();
    const exportPayload = { exportedAt: '2026-12-06T12:00:00Z', tables: { profiles: [] } };
    const invoke = vi
      .fn()
      .mockResolvedValueOnce({ data: { ok: true, data: exportPayload }, error: null })
      .mockResolvedValueOnce({
        data: null,
        error: {
          name: 'FunctionsHttpError',
          context: new Response(JSON.stringify({ error: 'rate_limited' }), {
            status: 429,
            headers: { 'Content-Type': 'application/json' },
          }),
        },
      })
      .mockResolvedValueOnce({
        data: null,
        error: {
          name: 'FunctionsHttpError',
          context: new Response('Unauthorized', { status: 401 }),
        },
      });

    vi.doMock('../../lib/supabase', () => ({
      supabase: { functions: { invoke }, auth: { signOut: vi.fn() } },
      clearStoredAuthSession: vi.fn(),
    }));
    vi.doMock('../authSessionTransition', () => ({ transitionAuthSession: vi.fn() }));
    vi.doMock('../push/nativePush', () => ({ removeNativePushDevice: vi.fn(async () => {}) }));

    const { exportCloudAccountData } = await import('../accountService');

    const okRes = await exportCloudAccountData();
    expect(okRes).toEqual({ ok: true, data: exportPayload });
    expect(invoke).toHaveBeenCalledWith('account-export', { body: {} });

    const rateRes = await exportCloudAccountData();
    expect(rateRes.ok).toBe(false);
    if (!rateRes.ok) {
      expect(rateRes.errorCode).toBe('rate_limited');
      expect(rateRes.message.length).toBeGreaterThan(0);
    }

    const authRes = await exportCloudAccountData();
    expect(authRes.ok).toBe(false);
    if (!authRes.ok) {
      expect(authRes.errorCode).toBe('unauthenticated');
    }
  });
});

describe('checkoutService non-2xx FunctionsHttpError parsing', () => {
  afterEach(() => {
    vi.doUnmock('../../lib/supabase');
    vi.resetModules();
  });

  it('maps 401/403/404/409/429 responses to specific CheckoutError codes', async () => {
    const cases: Array<{ status: number; body: Record<string, unknown>; expected: string }> = [
      { status: 401, body: { error: 'unauthenticated' }, expected: 'unauthenticated' },
      { status: 403, body: { error: 'coach_required' }, expected: 'forbidden' },
      { status: 404, body: { error: 'unknown_price' }, expected: 'unknown_price' },
      { status: 409, body: { code: 'already_subscribed' }, expected: 'conflict' },
      { status: 429, body: { error: 'rate_limited' }, expected: 'rate_limited' },
      {
        status: 503,
        body: { error: 'billing_not_configured' },
        expected: 'billing_not_configured',
      },
    ];

    for (const tc of cases) {
      vi.resetModules();
      const invoke = vi.fn(async () => ({
        data: null,
        error: {
          name: 'FunctionsHttpError',
          context: new Response(JSON.stringify(tc.body), {
            status: tc.status,
            headers: { 'Content-Type': 'application/json' },
          }),
        },
      }));
      vi.doMock('../../lib/supabase', () => ({
        supabase: { functions: { invoke } },
      }));

      const { createCheckout } = await import('../billing/checkoutService');
      const result = await createCheckout('pro_monthly');
      expect(result).toEqual({ ok: false, error: tc.expected });
    }
  });
});
