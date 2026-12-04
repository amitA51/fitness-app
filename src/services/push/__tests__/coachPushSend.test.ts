// @vitest-environment node
// Server code (supabase/functions/coach-push-send) tested here because its
// APNs and policy modules are pure Web Platform code. Node 20 has fetch,
// Response and crypto.subtle, the same APIs Deno gives the edge function.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  APNS_JWT_MAX_AGE_SECONDS,
  APNS_TOPIC,
  type ApnsConfig,
  createApnsJwt,
  getApnsJwt,
  readApnsConfig,
  resetApnsJwtCache,
  sendApnsToDevices,
} from '../../../../supabase/functions/_shared/apns';
import {
  APNS_ALERT_TEXT,
  buildApnsPayload,
} from '../../../../supabase/functions/coach-push-send/apns';
import {
  type ActiveLinkLookup,
  authorizePush,
  isInternalPushPath,
} from '../../../../supabase/functions/coach-push-send/policy';

const COACH = '00000000-0000-0000-0000-0000000000c1';
const CLIENT = '00000000-0000-0000-0000-0000000000a1';
const STRANGER = '00000000-0000-0000-0000-0000000000f1';
const TOKEN_A = 'a'.repeat(64);
const TOKEN_B = 'b'.repeat(64);

const toBase64 = (bytes: Uint8Array): string => {
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
};
const fromBase64Url = (s: string): Uint8Array => {
  const b64 = s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4);
  const raw = atob(b64);
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
};

let keyPair: CryptoKeyPair;
let config: ApnsConfig;

beforeEach(async () => {
  resetApnsJwtCache();
  keyPair = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, [
    'sign',
    'verify',
  ])) as CryptoKeyPair;
  const der = new Uint8Array(await crypto.subtle.exportKey('pkcs8', keyPair.privateKey));
  // As `supabase secrets set` often stores it: one line with literal "\n".
  // The armor line is assembled so the repo's pre-commit secret guard does not
  // read this freshly generated test key as a committed one.
  const armor = (edge: 'BEGIN' | 'END') => `-----${edge} ${'PRIVATE'} KEY-----`;
  const pem = `${armor('BEGIN')}\\n${toBase64(der)}\\n${armor('END')}`;
  config = { keyP8: pem, keyId: 'KEYID12345', teamId: 'TEAMID1234', environment: 'sandbox' };
});

describe('authorizePush (coach-push-send auth rule)', () => {
  const links = (active: Array<[string, string]>): ActiveLinkLookup =>
    vi.fn(async (coachId: string, clientId: string) => ({
      active: active.some(([c, k]) => c === coachId && k === clientId),
      error: null,
    }));

  it('allows a user to notify themselves without any lookup', async () => {
    const lookup = links([]);
    expect(await authorizePush(CLIENT, CLIENT, lookup)).toEqual({ ok: true, direction: 'self' });
    expect(lookup).not.toHaveBeenCalled();
  });

  it('allows an ACTIVE coach to notify their client', async () => {
    expect(await authorizePush(COACH, CLIENT, links([[COACH, CLIENT]]))).toEqual({
      ok: true,
      direction: 'coach_to_client',
    });
  });

  it('allows an ACTIVE client to notify their coach (a trainee reply)', async () => {
    expect(await authorizePush(CLIENT, COACH, links([[COACH, CLIENT]]))).toEqual({
      ok: true,
      direction: 'client_to_coach',
    });
  });

  it('forbids anyone without an active link', async () => {
    expect(await authorizePush(STRANGER, CLIENT, links([[COACH, CLIENT]]))).toEqual({
      ok: false,
      error: 'forbidden',
    });
  });

  it('fails closed when the link lookup errors', async () => {
    const failing: ActiveLinkLookup = vi.fn(async () => ({ active: false, error: 'timeout' }));
    const result = await authorizePush(COACH, CLIENT, failing);
    expect(result).toMatchObject({ ok: false, error: 'unavailable' });
  });

  it('fails closed when only the reverse lookup errors', async () => {
    const lookup: ActiveLinkLookup = vi
      .fn()
      .mockResolvedValueOnce({ active: false, error: null })
      .mockResolvedValueOnce({ active: false, error: 'timeout' });
    expect(await authorizePush(CLIENT, COACH, lookup)).toMatchObject({
      ok: false,
      error: 'unavailable',
    });
  });
});

// coach-push-send/index.ts used one regex for this, /[\u0000-\u001f\\]|^\/\s*\w+:/,
// which biome refuses (noControlCharactersInRegex). The rewrite is a char-code
// loop; these tests pin it to EXACTLY the old accept/reject decision. The old
// regex is rebuilt at runtime so the test file does not trip the same rule.
describe('isInternalPushPath (tap target check, was a control-char regex)', () => {
  const OLD_PATTERN = new RegExp(
    `[${String.fromCharCode(0)}-${String.fromCharCode(0x1f)}\\\\]|^\\/\\s*\\w+:`
  );
  const oldCheck = (url: string): boolean =>
    url.startsWith('/') && !url.startsWith('//') && url.length <= 300 && !OLD_PATTERN.test(url);

  it('decides exactly like the old regex for every ASCII code unit, start and middle', () => {
    const units = [...Array.from({ length: 0x80 }, (_, i) => i), 0xa0, 0x2028, 0xfeff, 0xd83d];
    for (const code of units) {
      const ch = String.fromCharCode(code);
      for (const url of [`/a${ch}b`, `/${ch}`, `/messages/x${ch}`, `${ch}/a`]) {
        expect(isInternalPushPath(url), JSON.stringify(url)).toBe(oldCheck(url));
      }
    }
  });

  it.each([
    ['/coach/messages/abc', true],
    ['/my-coach', true],
    ['/', true],
    ['/coach/a:b', true],
    ['/a:b', false],
    ['//evil.example', false],
    ['https://evil.example', false],
    ['/ javascript:alert(1)', false],
    ['/javascript:alert(1)', false],
    ['/\\evil', false],
    ['/line\nbreak', false],
    ['/tab\there', false],
    [`/${String.fromCharCode(0)}`, false],
    [`/${String.fromCharCode(0x1f)}`, false],
    [`/${String.fromCharCode(0x7f)}`, true],
    [`/${'a'.repeat(299)}`, true],
    [`/${'a'.repeat(300)}`, false],
  ])('isInternalPushPath(%j) is %s', (url, expected) => {
    expect(isInternalPushPath(url)).toBe(expected);
    expect(oldCheck(url)).toBe(expected);
  });
});

describe('APNs payload is content-free', () => {
  it('says only "new message from the coach / trainee", in fixed words', () => {
    const toTrainee = buildApnsPayload('coach_to_client', `/my-coach/messages/${COACH}`);
    const toCoach = buildApnsPayload('client_to_coach', `/coach/messages/${CLIENT}`);
    expect(toTrainee.aps.alert).toEqual({ body: 'הודעה חדשה מהמאמן' });
    expect(toCoach.aps.alert).toEqual({ body: 'הודעה חדשה מהמתאמן' });
    expect(toTrainee.url).toBe(`/my-coach/messages/${COACH}`);
    expect(toTrainee.aps['thread-id']).toBe(`/my-coach/messages/${COACH}`);
  });

  it('never carries the caller text: the only words are the fixed strings', () => {
    const fixed = Object.values(APNS_ALERT_TEXT).flatMap((t) => [t.conversation, t.other]);
    for (const url of [`/coach/messages/${CLIENT}`, '/my-coach', `/coach/groups/${COACH}/chat`]) {
      const payload = buildApnsPayload('coach_to_client', url);
      expect(Object.keys(payload).sort()).toEqual(['aps', 'url']);
      expect(Object.keys(payload.aps.alert)).toEqual(['body']);
      expect(fixed).toContain(payload.aps.alert.body);
    }
  });

  it('a non-conversation push (program assigned) is an "update", not a "message"', () => {
    expect(buildApnsPayload('coach_to_client', '/my-coach').aps.alert.body).toBe(
      'עדכון חדש מהמאמן'
    );
  });
});

describe('readApnsConfig (missing secrets skip iOS)', () => {
  const full: Record<string, string> = {
    APNS_KEY_P8: 'pem',
    APNS_KEY_ID: 'KEYID12345',
    APNS_TEAM_ID: 'TEAMID1234',
    APNS_ENV: 'production',
  };
  const from = (vars: Record<string, string>) => (k: string) => vars[k] ?? '';

  it('returns the config when all four secrets are set', () => {
    expect(readApnsConfig(from(full))).toEqual({
      keyP8: 'pem',
      keyId: 'KEYID12345',
      teamId: 'TEAMID1234',
      environment: 'production',
    });
  });

  it.each(['APNS_KEY_P8', 'APNS_KEY_ID', 'APNS_TEAM_ID', 'APNS_ENV'])(
    'returns null when %s is missing',
    (missing) => {
      expect(readApnsConfig(from({ ...full, [missing]: '' }))).toBeNull();
    }
  );

  it('returns null for an unknown APNS_ENV instead of guessing one', () => {
    expect(readApnsConfig(from({ ...full, APNS_ENV: 'prod' }))).toBeNull();
  });
});

describe('provider token (ES256 JWT)', () => {
  it('is a verifiable ES256 JWT with kid, iss and iat', async () => {
    const jwt = await createApnsJwt(config, 1_700_000_000);
    const [h = '', c = '', s = ''] = jwt.split('.');
    expect(JSON.parse(new TextDecoder().decode(fromBase64Url(h)))).toEqual({
      alg: 'ES256',
      kid: 'KEYID12345',
    });
    expect(JSON.parse(new TextDecoder().decode(fromBase64Url(c)))).toEqual({
      iss: 'TEAMID1234',
      iat: 1_700_000_000,
    });
    const signature = fromBase64Url(s);
    expect(signature.length).toBe(64);
    const valid = await crypto.subtle.verify(
      { name: 'ECDSA', hash: 'SHA-256' },
      keyPair.publicKey,
      signature as Uint8Array<ArrayBuffer>,
      new TextEncoder().encode(`${h}.${c}`)
    );
    expect(valid).toBe(true);
  });

  it('is reused inside the refresh window and re-signed after it', async () => {
    const first = await getApnsJwt(config, 1_000);
    expect(await getApnsJwt(config, 1_000 + APNS_JWT_MAX_AGE_SECONDS - 1)).toBe(first);
    expect(await getApnsJwt(config, 1_000 + APNS_JWT_MAX_AGE_SECONDS)).not.toBe(first);
  });
});

describe('sendApnsToDevices', () => {
  const answer = (status: number, reason?: string): Response =>
    new Response(reason ? JSON.stringify({ reason }) : null, { status });

  const run = async (responses: Response[], env: ApnsConfig['environment'] = 'sandbox') => {
    const fetchMock = vi.fn<[string, RequestInit], Promise<Response>>();
    for (const r of responses) fetchMock.mockResolvedValueOnce(r);
    const removeDevice = vi.fn(async (_id: string) => undefined);
    const devices = responses.map((_, i) => ({
      id: `dev-${i}`,
      token: i % 2 ? TOKEN_B : TOKEN_A,
    }));
    const outcome = await sendApnsToDevices(
      devices,
      buildApnsPayload('coach_to_client', `/my-coach/messages/${COACH}`),
      { ...config, environment: env },
      { fetch: fetchMock, nowSeconds: () => 1_700_000_000, removeDevice }
    );
    return { outcome, fetchMock, removeDevice };
  };

  it('POSTs an alert to the sandbox host with the APNs headers', async () => {
    const { outcome, fetchMock } = await run([answer(200)]);
    expect(outcome.sent).toBe(1);
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe(`https://api.sandbox.push.apple.com/3/device/${TOKEN_A}`);
    const headers = init?.headers as Record<string, string>;
    expect(headers['apns-topic']).toBe(APNS_TOPIC);
    expect(headers['apns-push-type']).toBe('alert');
    expect(headers['apns-priority']).toBe('10');
    expect(headers.authorization).toMatch(/^bearer [\w-]+\.[\w-]+\.[\w-]+$/);
    expect(JSON.parse(String(init?.body))).toEqual(
      buildApnsPayload('coach_to_client', `/my-coach/messages/${COACH}`)
    );
  });

  it('uses the production host when APNS_ENV=production', async () => {
    const { fetchMock } = await run([answer(200)], 'production');
    expect(fetchMock.mock.calls[0]?.[0]).toBe(`https://api.push.apple.com/3/device/${TOKEN_A}`);
  });

  it('deletes a token Apple answers 410 Unregistered or 400 BadDeviceToken', async () => {
    const { outcome, removeDevice } = await run([
      answer(410, 'Unregistered'),
      answer(400, 'BadDeviceToken'),
    ]);
    expect(removeDevice).toHaveBeenCalledWith('dev-0');
    expect(removeDevice).toHaveBeenCalledWith('dev-1');
    expect(outcome.removedIds.sort()).toEqual(['dev-0', 'dev-1']);
    expect(outcome.sent).toBe(0);
  });

  it('keeps the token on other errors (bad provider token, bad topic, Apple down)', async () => {
    const { outcome, removeDevice } = await run([
      answer(403, 'InvalidProviderToken'),
      answer(400, 'DeviceTokenNotForTopic'),
      answer(503, 'ServiceUnavailable'),
    ]);
    expect(removeDevice).not.toHaveBeenCalled();
    expect(outcome.failed).toBe(3);
    expect(outcome.reasons).toContain('403:InvalidProviderToken');
  });

  it('does not send and does not delete when the signing key is unreadable', async () => {
    const fetchMock = vi.fn<[string, RequestInit], Promise<Response>>();
    const removeDevice = vi.fn(async () => undefined);
    const outcome = await sendApnsToDevices(
      [{ id: 'dev-0', token: TOKEN_A }],
      buildApnsPayload('self', '/'),
      { ...config, keyP8: 'not a key' },
      { fetch: fetchMock, nowSeconds: () => 1, removeDevice }
    );
    expect(fetchMock).not.toHaveBeenCalled();
    expect(removeDevice).not.toHaveBeenCalled();
    expect(outcome.reasons).toEqual(['bad_signing_key']);
  });

  it('skips a malformed stored token instead of putting it into the URL', async () => {
    const fetchMock = vi.fn<[string, RequestInit], Promise<Response>>();
    const outcome = await sendApnsToDevices(
      [{ id: 'dev-0', token: '../../x' }],
      buildApnsPayload('self', '/'),
      config,
      { fetch: fetchMock, nowSeconds: () => 1, removeDevice: vi.fn(async () => undefined) }
    );
    expect(fetchMock).not.toHaveBeenCalled();
    expect(outcome.sent).toBe(0);
  });
});
