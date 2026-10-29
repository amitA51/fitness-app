import { beforeEach, describe, expect, it, vi } from 'vitest';

const getSession = vi.hoisted(() => vi.fn());
const limit = vi.hoisted(() => vi.fn(async () => ({ error: null })));
const from = vi.hoisted(() => vi.fn(() => ({ select: () => ({ limit }) })));

vi.mock('../../lib/supabase', () => ({
  isSupabaseConfigured: () => true,
  supabase: { auth: { getSession }, from },
}));

import { testConnection } from '../supabaseSyncOrchestrator';

describe('testConnection', () => {
  beforeEach(() => {
    getSession.mockReset();
    from.mockClear();
    limit.mockClear();
  });

  it('a guest is not connected, and no table request is sent', async () => {
    getSession.mockResolvedValue({ data: { session: null } });
    await expect(testConnection()).resolves.toBe(false);
    expect(from).not.toHaveBeenCalled();
  });

  it('a signed-in user is probed against the server', async () => {
    getSession.mockResolvedValue({ data: { session: { access_token: 't' } } });
    await expect(testConnection()).resolves.toBe(true);
    expect(from).toHaveBeenCalledWith('workout_templates');
  });

  it('a server error reads as not connected', async () => {
    getSession.mockResolvedValue({ data: { session: { access_token: 't' } } });
    limit.mockResolvedValueOnce({ error: { code: '500' } } as never);
    await expect(testConnection()).resolves.toBe(false);
  });
});
