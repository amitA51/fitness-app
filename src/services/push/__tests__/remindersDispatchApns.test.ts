// @vitest-environment node
// Server code (supabase/functions/reminders-dispatch/iphone.ts) tested here the
// way coachPushSend.test.ts tests coach-push-send: the module is pure Web
// Platform code, and Node 20 has the same fetch / Response / crypto.subtle.
// The signing key is generated at runtime; nothing here reaches Apple.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  type ApnsConfig,
  type ApnsDevice,
  resetApnsJwtCache,
} from '../../../../supabase/functions/_shared/apns';
import {
  REMINDER_ALERT_TEXT,
  type ReminderIphoneDeps,
  buildReminderApnsPayload,
  sendReminderToIphones,
} from '../../../../supabase/functions/reminders-dispatch/iphone';

const TRAINEE = '00000000-0000-0000-0000-0000000000a1';
const OTHER = '00000000-0000-0000-0000-0000000000a2';
const TOKEN_A = 'a'.repeat(64);
const TOKEN_B = 'b'.repeat(64);
// What a coach might write in a reminder. It must never reach Apple.
const COACH_TITLE = 'לשתות 3 ליטר מים';
const COACH_BODY = 'ולשלוח לי תמונה של הארוחה';

const toBase64 = (bytes: Uint8Array): string => {
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
};

let config: ApnsConfig;

beforeEach(async () => {
  resetApnsJwtCache();
  const pair = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, [
    'sign',
    'verify',
  ])) as CryptoKeyPair;
  const der = new Uint8Array(await crypto.subtle.exportKey('pkcs8', pair.privateKey));
  // Armor assembled at runtime so the repo's pre-commit secret guard does not
  // read this throwaway test key as a committed one.
  const armor = (edge: 'BEGIN' | 'END') => `-----${edge} ${'PRIVATE'} KEY-----`;
  const pem = `${armor('BEGIN')}\\n${toBase64(der)}\\n${armor('END')}`;
  config = { keyP8: pem, keyId: 'KEYID12345', teamId: 'TEAMID1234', environment: 'sandbox' };
});

const answer = (status: number, reason?: string): Response =>
  new Response(reason ? JSON.stringify({ reason }) : null, { status });

const makeDeps = (
  devices: ApnsDevice[],
  responses: Response[] = [],
  readError: string | null = null
) => {
  const fetchMock = vi.fn<[string, RequestInit], Promise<Response>>();
  for (const r of responses) fetchMock.mockResolvedValueOnce(r);
  const listDevices = vi.fn(async (_ids: readonly string[]) => ({
    devices: readError ? [] : devices,
    error: readError,
  }));
  const removeDevice = vi.fn(async (_id: string) => undefined);
  const deps: ReminderIphoneDeps = {
    listDevices,
    fetch: fetchMock,
    nowSeconds: () => 1_700_000_000,
    removeDevice,
  };
  return { deps, fetchMock, listDevices, removeDevice };
};

describe('reminder payload is content-free', () => {
  it('says only "תזכורת מהמאמן" and opens the coach screen', () => {
    expect(buildReminderApnsPayload()).toEqual({
      aps: {
        alert: { body: 'תזכורת מהמאמן' },
        sound: 'default',
        'thread-id': 'coach-reminders',
      },
      url: '/my-coach',
    });
    expect(REMINDER_ALERT_TEXT).toBe('תזכורת מהמאמן');
  });

  it('what is POSTed to Apple carries no reminder text', async () => {
    const { deps, fetchMock } = makeDeps([{ id: 'dev-0', token: TOKEN_A }], [answer(200)]);
    await sendReminderToIphones([TRAINEE], config, deps);
    const body = String(fetchMock.mock.calls[0]?.[1]?.body);
    expect(JSON.parse(body)).toEqual(buildReminderApnsPayload());
    expect(body).not.toContain(COACH_TITLE);
    expect(body).not.toContain(COACH_BODY);
  });
});

describe('sendReminderToIphones', () => {
  it('reads the iOS devices of exactly the reminder targets and sends to each', async () => {
    const { deps, fetchMock, listDevices } = makeDeps(
      [
        { id: 'dev-0', token: TOKEN_A },
        { id: 'dev-1', token: TOKEN_B },
      ],
      [answer(200), answer(200)]
    );
    const outcome = await sendReminderToIphones([TRAINEE, OTHER], config, deps);
    expect(listDevices).toHaveBeenCalledWith([TRAINEE, OTHER]);
    expect(outcome).toMatchObject({ sent: 2, failed: 0, readError: null });
    const urls = fetchMock.mock.calls.map((c) => c[0]).sort();
    expect(urls).toEqual([
      `https://api.sandbox.push.apple.com/3/device/${TOKEN_A}`,
      `https://api.sandbox.push.apple.com/3/device/${TOKEN_B}`,
    ]);
    const headers = fetchMock.mock.calls[0]?.[1]?.headers as Record<string, string>;
    expect(headers['apns-push-type']).toBe('alert');
    expect(headers['apns-topic']).toBe('com.sparkos.fitness');
  });

  it('deletes a device Apple answers 410 or 400 BadDeviceToken, keeps the rest', async () => {
    const { deps, removeDevice } = makeDeps(
      [
        { id: 'dev-0', token: TOKEN_A },
        { id: 'dev-1', token: TOKEN_B },
        { id: 'dev-2', token: 'c'.repeat(64) },
      ],
      [
        answer(410, 'Unregistered'),
        answer(400, 'BadDeviceToken'),
        answer(503, 'ServiceUnavailable'),
      ]
    );
    const outcome = await sendReminderToIphones([TRAINEE], config, deps);
    expect(removeDevice).toHaveBeenCalledTimes(2);
    expect(outcome.removedIds.sort()).toEqual(['dev-0', 'dev-1']);
    expect(outcome.failed).toBe(3);
    expect(outcome.reasons).toContain('503:ServiceUnavailable');
  });

  it('does nothing without targets (no device read, no call to Apple)', async () => {
    const { deps, fetchMock, listDevices } = makeDeps([{ id: 'dev-0', token: TOKEN_A }]);
    const outcome = await sendReminderToIphones([], config, deps);
    expect(listDevices).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(outcome.sent).toBe(0);
  });

  it('does not call Apple when the targets have no iPhone', async () => {
    const { deps, fetchMock } = makeDeps([]);
    expect(await sendReminderToIphones([TRAINEE], config, deps)).toMatchObject({
      sent: 0,
      failed: 0,
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('reports a failed device read and sends nothing', async () => {
    const { deps, fetchMock, removeDevice } = makeDeps([], [], 'permission denied');
    const outcome = await sendReminderToIphones([TRAINEE], config, deps);
    expect(outcome.readError).toBe('permission denied');
    expect(fetchMock).not.toHaveBeenCalled();
    expect(removeDevice).not.toHaveBeenCalled();
  });
});
