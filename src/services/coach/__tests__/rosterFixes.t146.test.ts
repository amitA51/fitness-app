import { beforeEach, describe, expect, it, vi } from 'vitest';

// T-146 roster fixes, service side:
//  - the "בסיכון" (at risk) tier is reachable with the default threshold,
//  - "missed this week" counts planned workouts of the last 7 days not done,
//  - invite links shared from the native apps point at the public site,
//  - the invite-accept edge function's status codes keep their own meaning.

const mocks = vi.hoisted(() => {
  const calls: Array<{ method: string; args: unknown[] }> = [];
  let result: { data: unknown; error: unknown } = { data: [], error: null };
  function makeBuilder() {
    const builder: Record<string, unknown> = {};
    for (const method of ['select', 'in', 'eq', 'gte', 'lte', 'order']) {
      builder[method] = (...args: unknown[]) => {
        calls.push({ method, args });
        return builder;
      };
    }
    // biome-ignore lint/suspicious/noThenProperty: mock of PostgREST's thenable query builder; production code awaits the chain.
    builder.then = (resolve: (v: unknown) => unknown) => resolve(result);
    return builder;
  }
  return {
    calls,
    setResult: (next: { data: unknown; error: unknown }) => {
      result = next;
    },
    mockFrom: vi.fn((_table: string) => makeBuilder()),
    native: { value: false },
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
  isNativePlatform: () => mocks.native.value,
}));

import { PUBLIC_SITE_ORIGIN } from '../../../utils/publicSite';
import { INACTIVE_AFTER_DAYS, clientStatusMeta, computeClientAnalytics } from '../coachAnalytics';
import { acceptErrorFromStatus, httpStatusOf, inviteLink } from '../inviteService';
import { getWeekScheduleByClient } from '../scheduleService';

const DAY = 86_400_000;
const NOW = new Date(2026, 9, 28, 12, 0, 0).getTime();
const daysAgo = (n: number) => ({
  startTime: new Date(NOW - n * DAY).toISOString(),
  totalVolume: 100,
});

beforeEach(() => {
  mocks.calls.length = 0;
  mocks.mockFrom.mockClear();
  mocks.setResult({ data: [], error: null });
  mocks.native.value = false;
});

describe('client status tiers with the default threshold', () => {
  it('keeps the threshold above one week, so "at risk" has a window', () => {
    expect(INACTIVE_AFTER_DAYS).toBeGreaterThan(7);
  });

  it('reads active, at risk and inactive as the gap since the last workout grows', () => {
    expect(computeClientAnalytics([daysAgo(2)], undefined, NOW).level).toBe('active');
    // 9 days without a workout: none this week, not yet inactive.
    const atRisk = computeClientAnalytics([daysAgo(9)], undefined, NOW);
    expect(atRisk.level).toBe('at_risk');
    expect(clientStatusMeta(atRisk.level).label).toBe('צריך תשומת לב');
    const inactive = computeClientAnalytics([daysAgo(20)], undefined, NOW);
    expect(inactive.level).toBe('inactive');
    expect(clientStatusMeta(inactive.level).label).toBe('בסיכון');
  });
});

describe('getWeekScheduleByClient', () => {
  it('counts planned workouts of the last 7 days, today excluded, per client', async () => {
    mocks.setResult({
      data: [
        { user_id: 'a', status: 'done' },
        { user_id: 'a', status: 'planned' },
        { user_id: 'a', status: 'skipped' },
        { user_id: 'b', status: 'done' },
      ],
      error: null,
    });

    const result = await getWeekScheduleByClient(['a', 'b'], new Date(2026, 9, 28, 9, 0, 0));

    expect(result).toEqual({
      a: { planned: 3, done: 1, missed: 2 },
      b: { planned: 1, done: 1, missed: 0 },
    });
    expect(mocks.mockFrom).toHaveBeenCalledWith('workout_schedule');
    expect(mocks.calls).toContainEqual({ method: 'in', args: ['user_id', ['a', 'b']] });
    expect(mocks.calls).toContainEqual({ method: 'gte', args: ['scheduled_date', '2026-10-21'] });
    expect(mocks.calls).toContainEqual({ method: 'lte', args: ['scheduled_date', '2026-10-27'] });
  });

  it('skips the query for an empty roster and reads a failure as no data', async () => {
    expect(await getWeekScheduleByClient([])).toEqual({});
    expect(mocks.mockFrom).not.toHaveBeenCalled();

    mocks.setResult({ data: null, error: { message: 'boom' } });
    expect(await getWeekScheduleByClient(['a'])).toEqual({});
  });
});

describe('inviteLink', () => {
  it('uses the page origin on the web', () => {
    expect(inviteLink('ABCD2345')).toBe(`${window.location.origin}/join?code=ABCD2345`);
  });

  it('uses the public site inside the native apps, never the shell origin', () => {
    mocks.native.value = true;
    expect(inviteLink('ABCD2345')).toBe(`${PUBLIC_SITE_ORIGIN}/join?code=ABCD2345`);
  });
});

describe('invite-accept HTTP statuses', () => {
  it('reads the status off a FunctionsHttpError-like error', () => {
    expect(httpStatusOf({ context: { status: 429 } })).toBe(429);
    expect(httpStatusOf({ message: 'Failed to fetch' })).toBeNull();
    expect(httpStatusOf(null)).toBeNull();
  });

  it('maps each refusal to its own message key', () => {
    expect(acceptErrorFromStatus(429)).toBe('rate_limited');
    expect(acceptErrorFromStatus(401)).toBe('unauthenticated');
    expect(acceptErrorFromStatus(400)).toBe('invalid');
    expect(acceptErrorFromStatus(503)).toBe('server');
    expect(acceptErrorFromStatus(null)).toBe('server');
  });
});
