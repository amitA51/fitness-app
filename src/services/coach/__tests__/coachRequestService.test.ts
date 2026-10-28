import { beforeEach, describe, expect, it, vi } from 'vitest';

// coachRequestService: the trainee half (own request read + insert) and the
// admin half (queue + decision). What matters: a database that does not have
// the migration yet reads as "hide the feature", never as an error; server
// refusals map to typed codes; nothing ever throws.

// ── Supabase mock ────────────────────────────────────────────────────────────
const mockRpc = vi.fn();
const mockMaybeSingle = vi.fn();
const mockSingle = vi.fn();
const mockInsert = vi.fn();
const mockEq = vi.fn();
const mockFrom = vi.fn();
let configured = true;

vi.mock('../../../lib/supabase', () => ({
  isSupabaseConfigured: () => configured,
  supabase: {
    rpc: (...args: unknown[]) => mockRpc(...args),
    from: (...args: unknown[]) => mockFrom(...args),
  },
}));

const mockGetCurrentUser = vi.fn();
vi.mock('../../supabaseAuth', () => ({
  getCurrentUser: () => mockGetCurrentUser(),
}));

import {
  decideCoachRequest,
  getMyCoachRequest,
  isCoachRequestBackendMissing,
  listCoachRequests,
  submitCoachRequest,
  validateCoachRequest,
} from '../coachRequestService';

const ROW = {
  user_id: 'u1',
  business_name: 'סטודיו דנה',
  phone: null,
  message: null,
  status: 'pending',
  created_at: '2026-10-28T10:00:00Z',
  decided_at: null,
};

const MISSING_TABLE = {
  code: 'PGRST205',
  message: "Could not find the table 'public.coach_requests'",
};

beforeEach(() => {
  vi.clearAllMocks();
  configured = true;
  Object.defineProperty(navigator, 'onLine', { value: true, configurable: true });
  mockGetCurrentUser.mockResolvedValue({ id: 'u1' });
  mockEq.mockReturnValue({ maybeSingle: mockMaybeSingle });
  mockInsert.mockReturnValue({ select: () => ({ single: mockSingle }) });
  mockFrom.mockReturnValue({
    select: () => ({ eq: mockEq }),
    insert: (...args: unknown[]) => mockInsert(...args),
  });
  mockMaybeSingle.mockResolvedValue({ data: null, error: null });
  mockSingle.mockResolvedValue({ data: ROW, error: null });
  mockRpc.mockResolvedValue({ data: [], error: null });
});

describe('validateCoachRequest', () => {
  it('requires a business name of at least two letters', () => {
    expect(validateCoachRequest({ businessName: '  ' }).businessName).toBe('required');
    expect(validateCoachRequest({ businessName: 'א' }).businessName).toBe('too_short');
    expect(validateCoachRequest({ businessName: 'סטודיו' })).toEqual({});
  });

  it('accepts an empty phone and refuses letters or a too-short number', () => {
    expect(validateCoachRequest({ businessName: 'סטודיו', phone: '' })).toEqual({});
    expect(validateCoachRequest({ businessName: 'סטודיו', phone: '050-1234567' })).toEqual({});
    expect(validateCoachRequest({ businessName: 'סטודיו', phone: 'abc1234' }).phone).toBe(
      'invalid'
    );
    expect(validateCoachRequest({ businessName: 'סטודיו', phone: '123' }).phone).toBe('invalid');
  });

  it('caps the message at 500 characters', () => {
    expect(validateCoachRequest({ businessName: 'סטודיו', message: 'א'.repeat(501) }).message).toBe(
      'too_long'
    );
  });
});

describe('isCoachRequestBackendMissing', () => {
  it('recognises Postgres and PostgREST "not there" codes only', () => {
    for (const code of ['42P01', '42883', 'PGRST205', 'PGRST202']) {
      expect(isCoachRequestBackendMissing({ code })).toBe(true);
    }
    expect(isCoachRequestBackendMissing({ code: '42501' })).toBe(false);
    expect(isCoachRequestBackendMissing(null)).toBe(false);
  });
});

describe('getMyCoachRequest', () => {
  it('reads as unavailable (hide the card) while the migration is not applied', async () => {
    mockMaybeSingle.mockResolvedValue({ data: null, error: MISSING_TABLE });
    expect(await getMyCoachRequest()).toEqual({ kind: 'unavailable' });
  });

  it('is unavailable for a signed-out user and when Supabase is not configured', async () => {
    mockGetCurrentUser.mockResolvedValue(null);
    expect(await getMyCoachRequest()).toEqual({ kind: 'unavailable' });
    configured = false;
    expect(await getMyCoachRequest()).toEqual({ kind: 'unavailable' });
  });

  it('returns none when the user has not asked yet, and the row when they have', async () => {
    expect(await getMyCoachRequest()).toEqual({ kind: 'none' });
    expect(mockEq).toHaveBeenCalledWith('user_id', 'u1');

    mockMaybeSingle.mockResolvedValue({ data: ROW, error: null });
    const state = await getMyCoachRequest();
    expect(state).toEqual({
      kind: 'request',
      request: expect.objectContaining({ businessName: 'סטודיו דנה', status: 'pending' }),
    });
  });

  it('never rejects when the client throws', async () => {
    mockMaybeSingle.mockRejectedValue(new Error('network'));
    expect(await getMyCoachRequest()).toEqual({ kind: 'unavailable' });
  });
});

describe('submitCoachRequest', () => {
  it('inserts the trimmed fields with blank optionals as null', async () => {
    const res = await submitCoachRequest({
      businessName: '  סטודיו דנה ',
      phone: ' ',
      message: '',
    });

    expect(res.ok).toBe(true);
    expect(mockFrom).toHaveBeenCalledWith('coach_requests');
    expect(mockInsert).toHaveBeenCalledWith({
      user_id: 'u1',
      business_name: 'סטודיו דנה',
      phone: null,
      message: null,
    });
  });

  it('refuses invalid input without a round trip', async () => {
    expect(await submitCoachRequest({ businessName: 'א' })).toEqual({
      ok: false,
      error: 'invalid',
    });
    expect(mockInsert).not.toHaveBeenCalled();
  });

  it('maps a duplicate, the rate limit, a missing table and offline', async () => {
    mockSingle.mockResolvedValueOnce({ data: null, error: { code: '23505', message: 'dup' } });
    expect(await submitCoachRequest({ businessName: 'סטודיו' })).toEqual({
      ok: false,
      error: 'already',
    });

    mockSingle.mockResolvedValueOnce({
      data: null,
      error: { code: 'P0001', message: 'coach_request_rate_limited' },
    });
    expect(await submitCoachRequest({ businessName: 'סטודיו' })).toEqual({
      ok: false,
      error: 'rate_limited',
    });

    mockSingle.mockResolvedValueOnce({ data: null, error: MISSING_TABLE });
    expect(await submitCoachRequest({ businessName: 'סטודיו' })).toEqual({
      ok: false,
      error: 'unavailable',
    });

    Object.defineProperty(navigator, 'onLine', { value: false, configurable: true });
    expect(await submitCoachRequest({ businessName: 'סטודיו' })).toEqual({
      ok: false,
      error: 'offline',
    });
  });
});

describe('listCoachRequests', () => {
  it('asks for pending requests and maps the requester identity', async () => {
    mockRpc.mockResolvedValue({
      data: [{ ...ROW, email: 'dana@example.com', display_name: 'דנה' }],
      error: null,
    });

    const res = await listCoachRequests();

    expect(mockRpc).toHaveBeenCalledWith('admin_list_coach_requests', { _status: 'pending' });
    expect(res).toEqual({
      ok: true,
      data: [
        expect.objectContaining({
          userId: 'u1',
          email: 'dana@example.com',
          displayName: 'דנה',
          businessName: 'סטודיו דנה',
        }),
      ],
    });
  });

  it('reports missing (not an error) before the migration, and not_admin on refusal', async () => {
    mockRpc.mockResolvedValueOnce({ data: null, error: { code: 'PGRST202', message: 'nf' } });
    expect(await listCoachRequests()).toEqual({ ok: false, error: 'missing' });

    mockRpc.mockResolvedValueOnce({
      data: null,
      error: { code: '42501', message: 'not_app_admin' },
    });
    expect(await listCoachRequests()).toEqual({ ok: false, error: 'not_admin' });
  });
});

describe('decideCoachRequest', () => {
  it('sends the user and the decision', async () => {
    mockRpc.mockResolvedValue({ data: null, error: null });

    expect(await decideCoachRequest('u1', true)).toEqual({ ok: true, data: null });
    expect(mockRpc).toHaveBeenCalledWith('admin_decide_coach_request', {
      _user: 'u1',
      _approve: true,
    });
  });

  it('maps a refusal and a request that is no longer pending', async () => {
    mockRpc.mockResolvedValueOnce({
      data: null,
      error: { code: '42501', message: 'not_app_admin' },
    });
    expect(await decideCoachRequest('u1', false)).toEqual({ ok: false, error: 'not_admin' });

    mockRpc.mockResolvedValueOnce({
      data: null,
      error: { code: 'P0002', message: 'coach_request_not_pending' },
    });
    expect(await decideCoachRequest('u1', false)).toEqual({ ok: false, error: 'server' });
  });
});
