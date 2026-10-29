// ============================================================================
// coach-push-send — Apple Push Notification service, called directly.
// ----------------------------------------------------------------------------
// No Firebase and no Google: the iOS app hands us Apple's own device token
// (src/services/push/nativePush.ts -> public.push_devices) and this module
// POSTs to Apple over HTTP/2 (Deno's fetch negotiates h2 through ALPN; APNs
// refuses HTTP/1.1). Pure Web Platform code (fetch, crypto.subtle), no Deno
// globals, so it is unit-tested from src/services/push/__tests__/.
//
// PRIVACY: the payload is CONTENT-FREE. APNs payloads are not end-to-end
// encrypted, so Apple could read whatever we put in them. The alert therefore
// only says that something arrived and from which side ("הודעה חדשה מהמאמן").
// No message text, no names. The app reads the real message from Supabase
// after the tap. The only identifier is the in-app path to open (opaque ids).
//
// Secrets (all four required; any missing or an unknown APNS_ENV -> iOS is
// skipped quietly and Web Push is unaffected):
//   APNS_KEY_P8   the .p8 signing key, PEM text (literal "\n" sequences are ok)
//   APNS_KEY_ID   the key's 10-character Key ID
//   APNS_TEAM_ID  the 10-character Apple Developer Team ID
//   APNS_ENV      sandbox (Xcode debug builds) | production (TestFlight / App Store)
// ============================================================================

import type { PushDirection } from './policy.ts';

export const APNS_TOPIC = 'com.sparkos.fitness';

export const APNS_HOSTS = {
  sandbox: 'https://api.sandbox.push.apple.com',
  production: 'https://api.push.apple.com',
} as const;

export type ApnsEnvironment = keyof typeof APNS_HOSTS;

export interface ApnsConfig {
  keyP8: string;
  keyId: string;
  teamId: string;
  environment: ApnsEnvironment;
}

/** The APNs secrets, or null when any is missing (iOS sending is then skipped). */
export function readApnsConfig(get: (name: string) => string): ApnsConfig | null {
  const keyP8 = (get('APNS_KEY_P8') ?? '').trim();
  const keyId = (get('APNS_KEY_ID') ?? '').trim();
  const teamId = (get('APNS_TEAM_ID') ?? '').trim();
  const environment = (get('APNS_ENV') ?? '').trim();
  if (!keyP8 || !keyId || !teamId) return null;
  // Required, not defaulted: a sandbox token sent to production (or the reverse)
  // comes back 400 BadDeviceToken, and that answer deletes the token.
  if (environment !== 'sandbox' && environment !== 'production') return null;
  return { keyP8, keyId, teamId, environment };
}

// ---------------------------------------------------------------------------
// Payload
// ---------------------------------------------------------------------------

/** The only words Apple ever sees. Fixed strings: nothing from the caller. */
export const APNS_ALERT_TEXT: Record<PushDirection, { conversation: string; other: string }> = {
  coach_to_client: { conversation: 'הודעה חדשה מהמאמן', other: 'עדכון חדש מהמאמן' },
  client_to_coach: { conversation: 'הודעה חדשה מהמתאמן', other: 'עדכון חדש מהמתאמן' },
  self: { conversation: 'יש לכם הודעה חדשה', other: 'יש לכם עדכון חדש' },
};

/** A 1:1 thread (/coach/messages/:id, /my-coach/messages/:id) or a group chat. */
const isConversationPath = (url: string): boolean =>
  /\/messages\/[^/]+$/.test(url) || /\/groups\/[^/]+\/chat$/.test(url);

export interface ApnsPayload {
  aps: {
    alert: { body: string };
    sound: 'default';
    /** Groups notifications per conversation in Notification Center. */
    'thread-id': string;
  };
  /** In-app path the tap opens (validated again on the device). */
  url: string;
}

export function buildApnsPayload(direction: PushDirection, url: string): ApnsPayload {
  const text = APNS_ALERT_TEXT[direction];
  return {
    aps: {
      alert: { body: isConversationPath(url) ? text.conversation : text.other },
      sound: 'default',
      'thread-id': url,
    },
    url,
  };
}

// ---------------------------------------------------------------------------
// Provider token (ES256 JWT)
// ---------------------------------------------------------------------------

const toBase64Url = (bytes: Uint8Array): string => {
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};

const textToBase64Url = (text: string): string => toBase64Url(new TextEncoder().encode(text));

/** PEM (a "BEGIN PRIVATE KEY" block, as in the .p8 file) -> PKCS#8 DER bytes. */
export function pemToPkcs8(pem: string): Uint8Array<ArrayBuffer> {
  const base64 = pem
    .replace(/\\n/g, '\n')
    .replace(/-----(BEGIN|END) PRIVATE KEY-----/g, '')
    .replace(/\s+/g, '');
  const raw = atob(base64);
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

/** Signs a fresh provider token: header {alg: ES256, kid}, claims {iss, iat}. */
export async function createApnsJwt(config: ApnsConfig, nowSeconds: number): Promise<string> {
  const key = await crypto.subtle.importKey(
    'pkcs8',
    pemToPkcs8(config.keyP8),
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['sign']
  );
  const header = textToBase64Url(JSON.stringify({ alg: 'ES256', kid: config.keyId }));
  const claims = textToBase64Url(JSON.stringify({ iss: config.teamId, iat: nowSeconds }));
  const signingInput = `${header}.${claims}`;
  // Web Crypto returns ECDSA signatures as raw r||s (64 bytes), which is
  // exactly the JWS ES256 format. No DER conversion needed.
  const signature = await crypto.subtle.sign(
    { name: 'ECDSA', hash: 'SHA-256' },
    key,
    new TextEncoder().encode(signingInput)
  );
  return `${signingInput}.${toBase64Url(new Uint8Array(signature))}`;
}

/**
 * Apple: refresh the provider token no more than once every 20 minutes and no
 * less than once every 60 (older -> 403 ExpiredProviderToken). 45 minutes sits
 * inside that window. Cached per warm function instance.
 */
export const APNS_JWT_MAX_AGE_SECONDS = 45 * 60;

let cachedJwt: { jwt: string; iat: number; keyId: string; teamId: string } | null = null;

export function resetApnsJwtCache(): void {
  cachedJwt = null;
}

export async function getApnsJwt(config: ApnsConfig, nowSeconds: number): Promise<string> {
  if (
    cachedJwt &&
    cachedJwt.keyId === config.keyId &&
    cachedJwt.teamId === config.teamId &&
    nowSeconds - cachedJwt.iat < APNS_JWT_MAX_AGE_SECONDS
  ) {
    return cachedJwt.jwt;
  }
  const jwt = await createApnsJwt(config, nowSeconds);
  cachedJwt = { jwt, iat: nowSeconds, keyId: config.keyId, teamId: config.teamId };
  return jwt;
}

// ---------------------------------------------------------------------------
// Sending
// ---------------------------------------------------------------------------

export interface ApnsDevice {
  id: string;
  token: string;
}

export interface ApnsSendDeps {
  /** The global fetch in the edge function; injected so tests need no network. */
  fetch: (url: string, init: RequestInit) => Promise<Response>;
  nowSeconds: () => number;
  /** Deletes a push_devices row Apple says is dead. */
  removeDevice: (id: string) => Promise<void>;
}

export interface ApnsSendOutcome {
  sent: number;
  failed: number;
  removedIds: string[];
  /** "<status>:<reason>" per failure, for the function log. Never a token. */
  reasons: string[];
}

const TOKEN_PATTERN = /^[0-9a-f]{64,200}$/i;

const readReason = async (res: Response): Promise<string> => {
  try {
    const body = (await res.json()) as { reason?: unknown };
    return typeof body.reason === 'string' ? body.reason : 'unknown';
  } catch {
    return 'unknown';
  }
};

/** Apple answered that this token will never work again. */
const isDeadToken = (status: number, reason: string): boolean =>
  status === 410 || (status === 400 && reason === 'BadDeviceToken');

export async function sendApnsToDevices(
  devices: readonly ApnsDevice[],
  payload: ApnsPayload,
  config: ApnsConfig,
  deps: ApnsSendDeps
): Promise<ApnsSendOutcome> {
  const outcome: ApnsSendOutcome = { sent: 0, failed: 0, removedIds: [], reasons: [] };
  const usable = devices.filter((d) => TOKEN_PATTERN.test(d.token));
  if (usable.length === 0) return outcome;

  let jwt: string;
  try {
    jwt = await getApnsJwt(config, deps.nowSeconds());
  } catch {
    // An unreadable APNS_KEY_P8. Nothing can be sent; do not touch any token.
    return { ...outcome, failed: usable.length, reasons: ['bad_signing_key'] };
  }

  const host = APNS_HOSTS[config.environment];
  const body = JSON.stringify(payload);

  await Promise.all(
    usable.map(async (device) => {
      try {
        const res = await deps.fetch(`${host}/3/device/${device.token}`, {
          method: 'POST',
          headers: {
            authorization: `bearer ${jwt}`,
            'apns-topic': APNS_TOPIC,
            'apns-push-type': 'alert',
            'apns-priority': '10',
            'content-type': 'application/json',
          },
          body,
        });
        if (res.status === 200) {
          outcome.sent++;
          return;
        }
        const reason = await readReason(res);
        outcome.failed++;
        outcome.reasons.push(`${res.status}:${reason}`);
        if (isDeadToken(res.status, reason)) {
          await deps.removeDevice(device.id);
          outcome.removedIds.push(device.id);
        } else if (res.status === 403) {
          // ExpiredProviderToken / InvalidProviderToken: sign a new one next time.
          resetApnsJwtCache();
        }
      } catch {
        outcome.failed++;
        outcome.reasons.push('network');
      }
    })
  );
  return outcome;
}
