import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  PUSH_RATIONALE_KEY,
  PUSH_TOKEN_KEY,
  type PushNotificationsLike,
  RATIONALE_REOFFER_MS,
  acceptPushRationale,
  declinePushRationale,
  disableNativePush,
  getNativePushStatus,
  installPushTapHandler,
  isSafeInternalPath,
  refreshPushRegistration,
  removeNativePushDevice,
  shouldOfferPushRationale,
} from '../nativePush';

type Permission = 'prompt' | 'prompt-with-rationale' | 'granted' | 'denied';

const env = vi.hoisted(() => ({
  native: true,
  platform: 'ios' as 'ios' | 'android' | 'web',
  plugin: null as unknown,
  user: { id: 'user-1' } as { id: string } | null,
}));

const db = vi.hoisted(() => ({
  rpc: vi.fn(),
  from: vi.fn(),
  eq: vi.fn(),
}));

const loadCapacitorPlugin = vi.hoisted(() => vi.fn());

vi.mock('../../../utils/platform', () => ({
  isNativePlatform: () => env.native,
  getPlatform: () => env.platform,
  loadCapacitorPlugin,
}));

vi.mock('../../supabaseAuth', () => ({
  getCurrentUser: vi.fn(async () => env.user),
}));

vi.mock('../../../lib/supabase', () => ({
  isSupabaseConfigured: () => true,
  supabase: {
    rpc: (...args: unknown[]) => db.rpc(...args),
    from: (...args: unknown[]) => db.from(...args),
  },
}));

const APPLE_TOKEN = 'AB'.repeat(32); // the plugin emits upper-case hex
const SAVED_TOKEN = 'ab'.repeat(32);

const makePlugin = (
  opts: { permission?: Permission; answer?: Permission; failRegister?: boolean } = {}
) => {
  const listeners = new Map<string, (arg: unknown) => void>();
  return {
    checkPermissions: vi.fn(async () => ({ receive: opts.permission ?? 'prompt' })),
    requestPermissions: vi.fn(async () => ({ receive: opts.answer ?? 'granted' })),
    register: vi.fn(async () => {
      if (opts.failRegister) listeners.get('registrationError')?.({ error: 'no entitlement' });
      else listeners.get('registration')?.({ value: APPLE_TOKEN });
    }),
    unregister: vi.fn(async () => undefined),
    addListener: vi.fn(async (name: string, listener: (arg: unknown) => void) => {
      listeners.set(name, listener);
      return {
        remove: vi.fn(async () => {
          listeners.delete(name);
        }),
      };
    }),
    fire: (name: string, arg: unknown) => listeners.get(name)?.(arg),
  };
};

let plugin: ReturnType<typeof makePlugin>;

const usePlugin = (p: ReturnType<typeof makePlugin>) => {
  plugin = p;
  env.plugin = p as unknown as PushNotificationsLike;
};

beforeEach(() => {
  localStorage.clear();
  env.native = true;
  env.platform = 'ios';
  env.user = { id: 'user-1' };
  usePlugin(makePlugin());
  loadCapacitorPlugin.mockReset();
  loadCapacitorPlugin.mockImplementation(async () => ({ plugin: env.plugin }));
  db.rpc.mockReset();
  db.rpc.mockResolvedValue({ error: null });
  db.eq.mockReset();
  db.eq.mockResolvedValue({ error: null });
  db.from.mockReset();
  db.from.mockImplementation(() => ({ delete: () => ({ eq: db.eq }) }));
});

describe('registers only on iOS', () => {
  it.each([
    ['the web', false, 'web'],
    ['Android', true, 'android'],
  ] as const)('does nothing on %s', async (_label, native, platform) => {
    env.native = native;
    env.platform = platform;
    expect(await shouldOfferPushRationale()).toBe(false);
    expect(await acceptPushRationale()).toEqual({ ok: false, error: 'unsupported' });
    expect(await refreshPushRegistration()).toEqual({ ok: false, error: 'unsupported' });
    expect(loadCapacitorPlugin).not.toHaveBeenCalled();
    expect(db.rpc).not.toHaveBeenCalled();
  });
});

describe('registers only when signed in', () => {
  it('a signed-out user sees no rationale and nothing is registered', async () => {
    env.user = null;
    expect(await shouldOfferPushRationale()).toBe(false);
    expect(await acceptPushRationale()).toEqual({ ok: false, error: 'unauthenticated' });
    expect(plugin.requestPermissions).not.toHaveBeenCalled();
    expect(plugin.register).not.toHaveBeenCalled();
  });
});

describe('registers only after the in-app rationale', () => {
  it('offers the rationale and does not register on its own before an answer', async () => {
    expect(await shouldOfferPushRationale()).toBe(true);
    expect(await refreshPushRegistration()).toEqual({ ok: false, error: 'not_accepted' });
    expect(plugin.requestPermissions).not.toHaveBeenCalled();
    expect(plugin.register).not.toHaveBeenCalled();
    expect(db.rpc).not.toHaveBeenCalled();
  });

  it('after "enable": iOS prompt, register, save the token in lower case', async () => {
    expect(await acceptPushRationale()).toEqual({ ok: true });
    expect(plugin.requestPermissions).toHaveBeenCalledTimes(1);
    expect(plugin.register).toHaveBeenCalledTimes(1);
    expect(db.rpc).toHaveBeenCalledWith('register_push_device', { p_token: SAVED_TOKEN });
    expect(localStorage.getItem(PUSH_TOKEN_KEY)).toBe(SAVED_TOKEN);
    expect(await shouldOfferPushRationale()).toBe(false);
  });

  it('when iOS answers no, nothing is registered', async () => {
    usePlugin(makePlugin({ answer: 'denied' }));
    expect(await acceptPushRationale()).toEqual({ ok: false, error: 'denied' });
    expect(plugin.register).not.toHaveBeenCalled();
    expect(db.rpc).not.toHaveBeenCalled();
  });

  it('a registration error saves nothing', async () => {
    usePlugin(makePlugin({ failRegister: true }));
    expect(await acceptPushRationale()).toEqual({ ok: false, error: 'register_failed' });
    expect(db.rpc).not.toHaveBeenCalled();
  });

  it('once accepted and granted, later visits re-register silently (refreshes last_seen)', async () => {
    await acceptPushRationale();
    usePlugin(makePlugin({ permission: 'granted' }));
    db.rpc.mockClear();
    expect(await refreshPushRegistration()).toEqual({ ok: true });
    expect(plugin.requestPermissions).not.toHaveBeenCalled();
    expect(db.rpc).toHaveBeenCalledWith('register_push_device', { p_token: SAVED_TOKEN });
  });

  it('"not now" hides the rationale for two weeks, then offers it again', async () => {
    const now = 1_800_000_000_000;
    declinePushRationale(now);
    expect(await shouldOfferPushRationale(now + 24 * 60 * 60 * 1000)).toBe(false);
    expect(await shouldOfferPushRationale(now + RATIONALE_REOFFER_MS + 1)).toBe(true);
  });

  it('no rationale when notifications are already denied in iOS Settings', async () => {
    usePlugin(makePlugin({ permission: 'denied' }));
    expect(await shouldOfferPushRationale()).toBe(false);
  });
});

describe('sign-out removes the token', () => {
  it('deletes exactly this device token and forgets the local decision', async () => {
    await acceptPushRationale();
    await removeNativePushDevice();
    expect(db.from).toHaveBeenCalledWith('push_devices');
    expect(db.eq).toHaveBeenCalledWith('token', SAVED_TOKEN);
    expect(localStorage.getItem(PUSH_TOKEN_KEY)).toBeNull();
    expect(localStorage.getItem(PUSH_RATIONALE_KEY)).toBeNull();
    expect(plugin.unregister).not.toHaveBeenCalled();
  });

  it('when the server delete fails, drops the APNs registration on the device', async () => {
    await acceptPushRationale();
    db.eq.mockResolvedValue({ error: { message: 'offline' } });
    await removeNativePushDevice();
    expect(plugin.unregister).toHaveBeenCalledTimes(1);
  });

  it('without a saved token it touches nothing remote', async () => {
    await removeNativePushDevice();
    expect(db.from).not.toHaveBeenCalled();
    expect(plugin.unregister).not.toHaveBeenCalled();
  });
});

describe('Settings switch (T-167)', () => {
  it('status: unsupported off iOS or signed out, blocked when iOS says no', async () => {
    env.platform = 'android';
    expect(await getNativePushStatus()).toBe('unsupported');
    env.platform = 'ios';
    env.user = null;
    expect(await getNativePushStatus()).toBe('unsupported');
    env.user = { id: 'user-1' };
    usePlugin(makePlugin({ permission: 'denied' }));
    expect(await getNativePushStatus()).toBe('blocked');
  });

  it('status: off after "not now", on after enabling', async () => {
    declinePushRationale();
    expect(await getNativePushStatus()).toBe('off');
    expect(await acceptPushRationale()).toEqual({ ok: true });
    usePlugin(makePlugin({ permission: 'granted' }));
    expect(await getNativePushStatus()).toBe('on');
  });

  it('off deletes this device row, keeps the account signed in, and the card never asks again', async () => {
    await acceptPushRationale();
    usePlugin(makePlugin({ permission: 'granted' }));
    await disableNativePush(1_800_000_000_000);
    expect(db.from).toHaveBeenCalledWith('push_devices');
    expect(db.eq).toHaveBeenCalledWith('token', SAVED_TOKEN);
    expect(localStorage.getItem(PUSH_TOKEN_KEY)).toBeNull();
    expect(plugin.unregister).not.toHaveBeenCalled();
    expect(await getNativePushStatus()).toBe('off');
    // Not even after the two weeks a "not now" waits.
    expect(await shouldOfferPushRationale(1_800_000_000_000 + RATIONALE_REOFFER_MS + 1)).toBe(
      false
    );
    // And the silent refresh does not bring the device back.
    db.rpc.mockClear();
    expect(await refreshPushRegistration()).toEqual({ ok: false, error: 'not_accepted' });
    expect(db.rpc).not.toHaveBeenCalled();
  });

  it('off drops the APNs registration on the device when the server delete fails', async () => {
    await acceptPushRationale();
    db.eq.mockResolvedValue({ error: { message: 'offline' } });
    await disableNativePush();
    expect(plugin.unregister).toHaveBeenCalledTimes(1);
  });

  it('on again after off registers this device again', async () => {
    await acceptPushRationale();
    await disableNativePush();
    db.rpc.mockClear();
    expect(await acceptPushRationale()).toEqual({ ok: true });
    expect(db.rpc).toHaveBeenCalledWith('register_push_device', { p_token: SAVED_TOKEN });
    expect(localStorage.getItem(PUSH_TOKEN_KEY)).toBe(SAVED_TOKEN);
  });

  it('off waits for a registration in flight, so the token is not saved back after the delete', async () => {
    let finishRpc: (value: { error: null }) => void = () => undefined;
    db.rpc.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finishRpc = resolve;
        })
    );
    const enabling = acceptPushRationale();
    const disabling = disableNativePush();
    await vi.waitFor(() => expect(db.rpc).toHaveBeenCalledTimes(1));
    expect(db.eq).not.toHaveBeenCalled();
    finishRpc({ error: null });
    await enabling;
    await disabling;
    expect(db.eq).toHaveBeenCalledWith('token', SAVED_TOKEN);
    expect(localStorage.getItem(PUSH_TOKEN_KEY)).toBeNull();
  });

  it('does nothing outside the iPhone app', async () => {
    env.platform = 'web';
    env.native = false;
    localStorage.setItem(PUSH_TOKEN_KEY, SAVED_TOKEN);
    await disableNativePush();
    expect(db.from).not.toHaveBeenCalled();
    expect(localStorage.getItem(PUSH_TOKEN_KEY)).toBe(SAVED_TOKEN);
  });
});

describe('tapping a notification opens the thread', () => {
  it('navigates to an in-app path and ignores anything else', async () => {
    const navigate = vi.fn();
    const cleanup = await installPushTapHandler(navigate);
    plugin.fire('pushNotificationActionPerformed', {
      notification: { data: { url: '/my-coach/messages/coach-1' } },
    });
    plugin.fire('pushNotificationActionPerformed', {
      notification: { data: { url: 'https://evil.example/' } },
    });
    plugin.fire('pushNotificationActionPerformed', { notification: { data: {} } });
    expect(navigate).toHaveBeenCalledTimes(1);
    expect(navigate).toHaveBeenCalledWith('/my-coach/messages/coach-1');
    cleanup();
  });

  it.each([
    ['/coach/messages/abc', true],
    ['/my-coach/groups/g1/chat', true],
    ['//evil.example', false],
    ['https://evil.example', false],
    ['/\\evil', false],
    ['/ javascript:alert(1)', false],
    ['/line\nbreak', false],
    [42, false],
  ])('isSafeInternalPath(%j) is %s', (value, expected) => {
    expect(isSafeInternalPath(value)).toBe(expected);
  });
});
