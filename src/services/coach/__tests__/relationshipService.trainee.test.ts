import { beforeEach, describe, expect, it, vi } from 'vitest';

// ── Supabase mock ────────────────────────────────────────────────────────────
// Chainable, awaitable builder (same shape as assignmentService.guard.test.ts).
const mocks = vi.hoisted(() => {
  const resultQueue: Array<{ data?: unknown; error: unknown }> = [];

  function makeBuilder() {
    const builder: Record<string, unknown> = {};
    const chain = () => builder;
    for (const method of ['select', 'eq', 'order']) {
      builder[method] = vi.fn(chain);
    }
    // biome-ignore lint/suspicious/noThenProperty: mock of PostgREST's thenable query builder; production code awaits the chain.
    builder.then = (resolve: (v: unknown) => unknown) =>
      resolve(resultQueue.shift() ?? { data: [], error: null });
    return builder;
  }

  const mockFrom = vi.fn(() => makeBuilder());
  return { resultQueue, mockFrom };
});

vi.mock('../../../lib/supabase', () => ({
  isSupabaseConfigured: vi.fn(() => true),
  supabase: { from: mocks.mockFrom },
}));

vi.mock('../../supabaseAuth', () => ({
  getCurrentUser: vi.fn(async () => ({ id: 'trainee-1' })),
}));

import { getCurrentUser } from '../../supabaseAuth';
import { listMyCoaches } from '../relationshipService';

const mockGetCurrentUser = vi.mocked(getCurrentUser);

const linkRow = {
  id: 'link-1',
  coach_id: 'coach-1',
  client_id: 'trainee-1',
  status: 'active',
  consent_at: '2026-10-01T08:00:00Z',
  created_at: '2026-10-01T08:00:00Z',
  coach_profile: { id: 'coach-1', display_name: 'דנה' },
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.resultQueue.length = 0;
  mockGetCurrentUser.mockResolvedValue({ id: 'trainee-1' } as never);
});

describe('listMyCoaches: a failed read is not "no coach" (T-165)', () => {
  it('returns the active coaches of a signed-in trainee', async () => {
    mocks.resultQueue.push({ data: [linkRow], error: null });

    const out = await listMyCoaches('active', { throwOnError: true });

    expect(mocks.mockFrom).toHaveBeenCalledWith('coach_clients');
    expect(out).toHaveLength(1);
    expect(out[0]?.coachId).toBe('coach-1');
  });

  it('returns [] for a trainee with no coach, also with throwOnError', async () => {
    mocks.resultQueue.push({ data: [], error: null });

    await expect(listMyCoaches('active', { throwOnError: true })).resolves.toEqual([]);
  });

  it('throws with throwOnError when the read fails', async () => {
    mocks.resultQueue.push({ data: null, error: { message: 'fetch failed' } });

    await expect(listMyCoaches('active', { throwOnError: true })).rejects.toThrow('fetch failed');
  });

  it('keeps the old [] on failure without the option (callers that hide on any doubt)', async () => {
    mocks.resultQueue.push({ data: null, error: { message: 'fetch failed' } });

    await expect(listMyCoaches('active')).resolves.toEqual([]);
  });

  it('issues no request for a signed-out caller', async () => {
    mockGetCurrentUser.mockResolvedValue(null);

    await expect(listMyCoaches('active', { throwOnError: true })).resolves.toEqual([]);
    expect(mocks.mockFrom).not.toHaveBeenCalled();
  });
});
