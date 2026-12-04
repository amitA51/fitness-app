import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { CoachClient } from '../../../types/coach';

// T-170: a trainee with no display name is shown by something the coach
// recognises (the invite's label, a typed email's local part, else
// "מתאמן <N>"), and the invite a new coach sends carries the link AND the code.

const mocks = vi.hoisted(() => {
  const calls: Array<{ table: string; method: string; args: unknown[] }> = [];
  const results: Record<string, { data: unknown; error: unknown }> = {};
  function makeBuilder(table: string) {
    const builder: Record<string, unknown> = {};
    for (const method of ['select', 'eq', 'not', 'order', 'insert', 'single']) {
      builder[method] = (...args: unknown[]) => {
        calls.push({ table, method, args });
        return builder;
      };
    }
    // biome-ignore lint/suspicious/noThenProperty: mock of PostgREST's thenable query builder; production code awaits the chain.
    builder.then = (resolve: (v: unknown) => unknown) =>
      resolve(results[table] ?? { data: [], error: null });
    return builder;
  }
  return {
    calls,
    results,
    mockFrom: vi.fn((table: string) => makeBuilder(table)),
  };
});

vi.mock('../../../lib/supabase', () => ({
  isSupabaseConfigured: vi.fn(() => true),
  supabase: { from: mocks.mockFrom },
}));

vi.mock('../../supabaseAuth', () => ({
  getCurrentUser: vi.fn(async () => ({ id: 'coach-1' })),
}));

vi.mock('../../../utils/platform', () => ({
  isNativePlatform: () => false,
}));

import {
  applyFallbackNames,
  createInvite,
  fallbackClientName,
  inviteLink,
  inviteMessage,
  whatsAppInviteUrl,
  withFallbackNames,
} from '../inviteService';

const client = (clientId: string, displayName: string | null, createdAt: string): CoachClient => ({
  id: `link-${clientId}`,
  coachId: 'coach-1',
  clientId,
  status: 'active',
  consentAt: createdAt,
  scopes: {},
  tags: [],
  createdAt,
  clientProfile: { id: clientId, displayName, avatarUrl: null, role: 'trainee' },
});

const nameOf = (list: CoachClient[], clientId: string) =>
  list.find((c) => c.clientId === clientId)?.clientProfile?.displayName;

beforeEach(() => {
  mocks.calls.length = 0;
  mocks.mockFrom.mockClear();
  for (const key of Object.keys(mocks.results)) delete mocks.results[key];
});

describe('fallbackClientName', () => {
  it('uses the label the coach typed, as typed', () => {
    expect(fallbackClientName('דני מהבוקר', 4)).toBe('דני מהבוקר');
    expect(fallbackClientName('  רוני  ', 4)).toBe('רוני');
  });

  it('uses the part before the @ when the label is an email', () => {
    expect(fallbackClientName('dana.cohen@gmail.com', 4)).toBe('dana.cohen');
  });

  it('numbers the trainee when there is no label', () => {
    expect(fallbackClientName(null, 3)).toBe('מתאמן 3');
    expect(fallbackClientName('   ', 3)).toBe('מתאמן 3');
    expect(fallbackClientName(undefined, 1)).toBe('מתאמן 1');
  });

  it('keeps a label with an @ that is not an email', () => {
    expect(fallbackClientName('@dana', 2)).toBe('@dana');
  });
});

describe('applyFallbackNames', () => {
  const links = [
    { client_id: 'c', created_at: '2026-09-03T00:00:00Z' },
    { client_id: 'a', created_at: '2026-09-01T00:00:00Z' },
    { client_id: 'paused', created_at: '2026-09-02T00:00:00Z' },
    { client_id: 'b', created_at: '2026-09-04T00:00:00Z' },
  ];

  it('leaves named trainees alone and names the others in the fallback order', () => {
    const clients = [
      client('a', 'דנה כהן', '2026-09-01T00:00:00Z'),
      client('b', null, '2026-09-04T00:00:00Z'),
      client('c', '', '2026-09-03T00:00:00Z'),
    ];
    const invites = [
      { client_id: 'b', email: 'yossi.m@example.com', created_at: '2026-09-04T00:00:00Z' },
      { client_id: null, email: 'not joined yet', created_at: '2026-09-05T00:00:00Z' },
    ];
    const out = applyFallbackNames(clients, invites, links);
    expect(out[0]).toBe(clients[0]);
    expect(nameOf(out, 'b')).toBe('yossi.m');
    // A blank name counts as no name; "c" is the third link the coach made.
    expect(nameOf(out, 'c')).toBe('מתאמן 3');
  });

  it('takes the label of the newest invite the trainee accepted', () => {
    const out = applyFallbackNames(
      [client('a', null, '2026-09-01T00:00:00Z')],
      [
        { client_id: 'a', email: 'שם ישן', created_at: '2026-08-01T00:00:00Z' },
        { client_id: 'a', email: 'דנה מהערב', created_at: '2026-09-01T00:00:00Z' },
        { client_id: 'a', email: '', created_at: '2026-09-02T00:00:00Z' },
      ],
      links
    );
    expect(nameOf(out, 'a')).toBe('דנה מהערב');
  });

  it('gives a trainee the same number on the active and the paused list', () => {
    const active = applyFallbackNames([client('c', null, '2026-09-03T00:00:00Z')], [], links);
    const paused = applyFallbackNames([client('paused', null, '2026-09-02T00:00:00Z')], [], links);
    expect(nameOf(active, 'c')).toBe('מתאמן 3');
    expect(nameOf(paused, 'paused')).toBe('מתאמן 2');
  });

  it('builds a profile for a client whose profile row was not readable', () => {
    const bare = { ...client('a', null, '2026-09-01T00:00:00Z'), clientProfile: undefined };
    const [named] = applyFallbackNames([bare], [], links);
    expect(named?.clientProfile).toEqual({
      id: 'a',
      displayName: 'מתאמן 1',
      avatarUrl: null,
      role: 'trainee',
    });
  });
});

describe('withFallbackNames', () => {
  it('reads nothing when every trainee has a name', async () => {
    const clients = [client('a', 'דנה', '2026-09-01T00:00:00Z')];
    expect(await withFallbackNames(clients)).toBe(clients);
    expect(mocks.mockFrom).not.toHaveBeenCalled();
  });

  it("reads only the coach's own invites and links, and names from them", async () => {
    mocks.results.coach_invites = {
      data: [{ client_id: 'b', email: 'נועה', created_at: '2026-09-04T00:00:00Z' }],
      error: null,
    };
    mocks.results.coach_clients = {
      data: [
        { client_id: 'a', created_at: '2026-09-01T00:00:00Z' },
        { client_id: 'b', created_at: '2026-09-04T00:00:00Z' },
        { client_id: 'c', created_at: '2026-09-05T00:00:00Z' },
      ],
      error: null,
    };
    const out = await withFallbackNames([
      client('b', null, '2026-09-04T00:00:00Z'),
      client('c', null, '2026-09-05T00:00:00Z'),
    ]);
    expect(nameOf(out, 'b')).toBe('נועה');
    expect(nameOf(out, 'c')).toBe('מתאמן 3');
    const scoped = mocks.calls.filter((c) => c.method === 'eq');
    expect(scoped).toEqual([
      { table: 'coach_invites', method: 'eq', args: ['coach_id', 'coach-1'] },
      { table: 'coach_clients', method: 'eq', args: ['coach_id', 'coach-1'] },
    ]);
    // Only the columns the fallback needs: no other invite or link data.
    expect(mocks.calls.filter((c) => c.method === 'select').map((c) => c.args[0])).toEqual([
      'client_id, email, created_at',
      'client_id, created_at',
    ]);
  });

  it('still numbers the trainees when the read fails', async () => {
    mocks.results.coach_invites = { data: null, error: { message: 'boom' } };
    const out = await withFallbackNames([
      client('a', 'דנה', '2026-09-01T00:00:00Z'),
      client('b', null, '2026-09-02T00:00:00Z'),
    ]);
    expect(nameOf(out, 'b')).toBe('מתאמן 2');
  });
});

describe('the invite message', () => {
  it('carries the join link and the code', () => {
    const text = inviteMessage('K7M2QXAB');
    expect(text).toContain(inviteLink('K7M2QXAB'));
    expect(text).toContain('קוד ההזמנה: K7M2QXAB');
  });

  it("opens WhatsApp's share link with that message", () => {
    const url = new URL(whatsAppInviteUrl('K7M2QXAB'));
    expect(url.origin).toBe('https://wa.me');
    expect(url.searchParams.get('text')).toBe(inviteMessage('K7M2QXAB'));
  });
});

describe('createInvite', () => {
  it('writes the invite as pending, so the screen offers share and copy at once', async () => {
    mocks.results.coach_invites = {
      data: { id: 'i1', coach_id: 'coach-1', code: 'K7M2QXAB', status: 'pending', email: null },
      error: null,
    };
    const invite = await createInvite();
    expect(invite.status).toBe('pending');
    const insert = mocks.calls.find((c) => c.method === 'insert');
    expect(insert?.args[0]).toMatchObject({ coach_id: 'coach-1', status: 'pending', email: null });
  });
});
