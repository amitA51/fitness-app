// ============================================================================
// NATIVE PUSH (iPhone) — Apple's push service directly, no Firebase.
// ----------------------------------------------------------------------------
// The iOS app asks Apple for a device token through @capacitor/push-notifications
// and saves it with register_push_device() (public.push_devices). The
// coach-push-send edge function then sends a content-free notice to Apple
// ("הודעה חדשה מהמאמן"); the message itself stays on our servers.
//
// Rules (T-160):
//   * iOS only. Android ships without the plugin (capacitor.config.ts
//     android.includePlugins), and the web keeps Web Push (coach/pushService).
//   * Signed-in users only.
//   * The system permission prompt appears only after the in-app rationale
//     (components/push/PushRationaleCard) at a meaningful moment, never on
//     launch. Once accepted and granted, opening those screens again re-registers
//     silently: Apple asks apps to fetch the token again rather than trust a
//     stored copy, and the call refreshes last_seen on the server.
//   * Sign-out removes this device's row (removeNativePushDevice) while the
//     session is still valid.
// The plugin's JS package is never imported: like every other plugin here it is
// reached by name through loadCapacitorPlugin, so the web bundle stays free of it.
// ============================================================================

import { isSupabaseConfigured, supabase } from '../../lib/supabase';
import { logger } from '../../utils/logger';
import { getPlatform, isNativePlatform, loadCapacitorPlugin } from '../../utils/platform';
import { getCurrentUser } from '../supabaseAuth';

/** Device-level: did this user say yes / not now to the in-app rationale? */
export const PUSH_RATIONALE_KEY = 'push_rationale_v1';
/** The token last saved, so sign-out can delete exactly this device's row. */
export const PUSH_TOKEN_KEY = 'push_device_token_v1';
/** "לא עכשיו" means not now: offer again after two weeks. */
export const RATIONALE_REOFFER_MS = 14 * 24 * 60 * 60 * 1000;

const REGISTER_TIMEOUT_MS = 10_000;
const SIGN_OUT_TIMEOUT_MS = 3_000;

type PushPermission = 'prompt' | 'prompt-with-rationale' | 'granted' | 'denied';

interface ListenerHandle {
  remove: () => Promise<void>;
}

/** The slice of @capacitor/push-notifications this module uses. */
export interface PushNotificationsLike {
  checkPermissions(): Promise<{ receive: PushPermission }>;
  requestPermissions(): Promise<{ receive: PushPermission }>;
  register(): Promise<void>;
  unregister(): Promise<void>;
  addListener(
    eventName: 'registration',
    listener: (token: { value: string }) => void
  ): Promise<ListenerHandle>;
  addListener(
    eventName: 'registrationError',
    listener: (error: { error: string }) => void
  ): Promise<ListenerHandle>;
  addListener(
    eventName: 'pushNotificationActionPerformed',
    listener: (action: { notification?: { data?: unknown } }) => void
  ): Promise<ListenerHandle>;
}

export type PushRegisterResult =
  | { ok: true }
  | {
      ok: false;
      error:
        | 'unsupported'
        | 'unauthenticated'
        | 'not_accepted'
        | 'denied'
        | 'offline'
        | 'register_failed'
        | 'save_failed';
    };

interface RationaleDecision {
  decision: 'accepted' | 'declined';
  at: number;
}

/** True only inside the iOS app. */
export const isNativePushPlatform = (): boolean => isNativePlatform() && getPlatform() === 'ios';

const loadPlugin = async (): Promise<PushNotificationsLike | null> =>
  (await loadCapacitorPlugin<PushNotificationsLike>('PushNotifications'))?.plugin ?? null;

// ---------------------------------------------------------------------------
// Local state
// ---------------------------------------------------------------------------

const readDecision = (): RationaleDecision | null => {
  try {
    const raw = localStorage.getItem(PUSH_RATIONALE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<RationaleDecision>;
    if (
      (parsed.decision === 'accepted' || parsed.decision === 'declined') &&
      typeof parsed.at === 'number'
    ) {
      return { decision: parsed.decision, at: parsed.at };
    }
    return null;
  } catch {
    return null;
  }
};

const writeDecision = (decision: RationaleDecision['decision'], at: number): void => {
  try {
    localStorage.setItem(PUSH_RATIONALE_KEY, JSON.stringify({ decision, at }));
  } catch {
    // Storage full or blocked: the card simply shows again next time.
  }
};

const readStoredToken = (): string | null => {
  try {
    return localStorage.getItem(PUSH_TOKEN_KEY);
  } catch {
    return null;
  }
};

const forgetLocalPushState = (): void => {
  try {
    localStorage.removeItem(PUSH_TOKEN_KEY);
    localStorage.removeItem(PUSH_RATIONALE_KEY);
  } catch {
    // Nothing else to do.
  }
};

const isSignedIn = async (): Promise<boolean> => {
  try {
    return Boolean(await getCurrentUser());
  } catch {
    return false;
  }
};

// ---------------------------------------------------------------------------
// Registration
// ---------------------------------------------------------------------------

/** register() and wait for the token event (or an error / timeout). */
const obtainToken = async (plugin: PushNotificationsLike): Promise<string | null> => {
  let settle: (token: string | null) => void = () => undefined;
  const result = new Promise<string | null>((resolve) => {
    settle = resolve;
  });
  const timer = setTimeout(() => settle(null), REGISTER_TIMEOUT_MS);
  const handles: ListenerHandle[] = [];
  try {
    handles.push(
      await plugin.addListener('registration', (token) =>
        settle(typeof token?.value === 'string' ? token.value : null)
      )
    );
    handles.push(
      await plugin.addListener('registrationError', (error) => {
        logger.app.warn('APNs registration failed', error?.error);
        settle(null);
      })
    );
    await plugin.register();
    return await result;
  } catch (err) {
    logger.app.warn('APNs register() threw', err);
    return null;
  } finally {
    clearTimeout(timer);
    for (const handle of handles) void handle.remove().catch(() => undefined);
  }
};

const registerAndSave = async (plugin: PushNotificationsLike): Promise<PushRegisterResult> => {
  const raw = await obtainToken(plugin);
  if (!raw) return { ok: false, error: 'register_failed' };
  // The plugin emits upper-case hex; the table stores lower-case.
  const token = raw.trim().toLowerCase();
  if (!isSupabaseConfigured() || !supabase) return { ok: false, error: 'offline' };
  const { error } = await supabase.rpc('register_push_device', { p_token: token });
  if (error) {
    logger.app.warn('register_push_device failed', error.message);
    return { ok: false, error: 'save_failed' };
  }
  try {
    localStorage.setItem(PUSH_TOKEN_KEY, token);
  } catch {
    // Without it, sign-out cannot delete the row; the next account to sign in
    // on this device takes the token over (register_push_device).
  }
  return { ok: true };
};

let inFlight: Promise<PushRegisterResult> | null = null;

/** One registration at a time: two screens mounting together share it. */
const runExclusive = (task: () => Promise<PushRegisterResult>): Promise<PushRegisterResult> => {
  if (!inFlight) {
    inFlight = task().finally(() => {
      inFlight = null;
    });
  }
  return inFlight;
};

/**
 * Should the in-app rationale show now? iOS, signed in, not decided yet (or
 * "not now" more than two weeks ago), and iOS has not already said no.
 */
export const shouldOfferPushRationale = async (now: number = Date.now()): Promise<boolean> => {
  if (!isNativePushPlatform()) return false;
  const decision = readDecision();
  if (decision?.decision === 'accepted') return false;
  if (decision?.decision === 'declined' && now - decision.at < RATIONALE_REOFFER_MS) return false;
  if (!(await isSignedIn())) return false;
  const plugin = await loadPlugin();
  if (!plugin) return false;
  try {
    const { receive } = await plugin.checkPermissions();
    // Denied in iOS Settings: the system prompt will not appear again, so a
    // card promising one would be a dead button.
    return receive !== 'denied';
  } catch {
    return false;
  }
};

/**
 * Silent refresh for a user who already said yes AND whom iOS already allowed.
 * Never shows a prompt. Re-saves the token, which refreshes last_seen.
 */
export const refreshPushRegistration = (): Promise<PushRegisterResult> =>
  runExclusive(async () => {
    if (!isNativePushPlatform()) return { ok: false, error: 'unsupported' };
    if (readDecision()?.decision !== 'accepted') return { ok: false, error: 'not_accepted' };
    if (!(await isSignedIn())) return { ok: false, error: 'unauthenticated' };
    const plugin = await loadPlugin();
    if (!plugin) return { ok: false, error: 'unsupported' };
    const { receive } = await plugin.checkPermissions();
    if (receive !== 'granted') return { ok: false, error: 'denied' };
    return registerAndSave(plugin);
  });

/** The user tapped "enable" on the rationale: system prompt, then register. */
export const acceptPushRationale = (now: number = Date.now()): Promise<PushRegisterResult> =>
  runExclusive(async () => {
    if (!isNativePushPlatform()) return { ok: false, error: 'unsupported' };
    if (!(await isSignedIn())) return { ok: false, error: 'unauthenticated' };
    const plugin = await loadPlugin();
    if (!plugin) return { ok: false, error: 'unsupported' };
    writeDecision('accepted', now);
    let receive: PushPermission;
    try {
      receive = (await plugin.requestPermissions()).receive;
    } catch {
      return { ok: false, error: 'register_failed' };
    }
    if (receive !== 'granted') return { ok: false, error: 'denied' };
    return registerAndSave(plugin);
  });

/** "לא עכשיו": hide the card for two weeks. */
export const declinePushRationale = (now: number = Date.now()): void => {
  writeDecision('declined', now);
};

// ---------------------------------------------------------------------------
// Sign-out
// ---------------------------------------------------------------------------

/**
 * Sign-out hook. Call BEFORE the session is dropped: the delete runs under the
 * user's own RLS. Never throws and never waits more than a few seconds. Also
 * forgets the rationale decision, so the next account on this phone is asked
 * for itself. If the server delete did not go through, APNs registration is
 * dropped on the device, so a signed-out phone stops receiving this account's
 * notices (Apple answers 410 and the sender deletes the row). Safe on any
 * platform: without a stored token it does nothing but clear local keys.
 */
export const removeNativePushDevice = async (): Promise<void> => {
  const token = readStoredToken();
  forgetLocalPushState();
  if (!token) return;

  let deleted = false;
  if (isSupabaseConfigured() && supabase) {
    try {
      const outcome = await Promise.race([
        supabase
          .from('push_devices')
          .delete()
          .eq('token', token)
          .then(({ error }) => !error),
        new Promise<boolean>((resolve) => setTimeout(() => resolve(false), SIGN_OUT_TIMEOUT_MS)),
      ]);
      deleted = outcome;
    } catch (err) {
      logger.app.warn('push_devices delete on sign-out failed', err);
    }
  }
  if (deleted || !isNativePushPlatform()) return;
  try {
    await (await loadPlugin())?.unregister();
  } catch (err) {
    logger.app.warn('APNs unregister on sign-out failed', err);
  }
};

// ---------------------------------------------------------------------------
// Tap -> open the conversation
// ---------------------------------------------------------------------------

/** Only in-app paths: the payload is attacker-reachable data, never a URL to follow. */
export const isSafeInternalPath = (value: unknown): value is string =>
  typeof value === 'string' &&
  value.length <= 300 &&
  value.startsWith('/') &&
  !value.startsWith('//') &&
  !value.includes('\\') &&
  ![...value].some((ch) => ch.charCodeAt(0) < 0x20) &&
  !/^\/\s*\w+:/.test(value);

/**
 * Opens the conversation a tapped notification points to. The plugin keeps a
 * cold-start tap until the first listener arrives, so installing this after
 * the app has booted still catches the tap that launched it. Returns a cleanup.
 */
export const installPushTapHandler = async (
  navigate: (path: string) => void
): Promise<() => void> => {
  if (!isNativePushPlatform()) return () => undefined;
  const plugin = await loadPlugin();
  if (!plugin) return () => undefined;
  const handle = await plugin.addListener('pushNotificationActionPerformed', (action) => {
    const data = action?.notification?.data as { url?: unknown } | undefined;
    const url = data?.url;
    if (isSafeInternalPath(url)) navigate(url);
  });
  return () => {
    void handle.remove().catch(() => undefined);
  };
};
