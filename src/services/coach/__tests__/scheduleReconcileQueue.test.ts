// ============================================================================
// A coach-planned workout finished offline still becomes "done"
// ============================================================================
// The reconcile used to be one fire-and-forget online call. A trainee who
// finished in a gym with no signal left the row `planned`, and the coach saw a
// missed workout. These tests drive the REAL offline queue (fake IndexedDB)
// against an in-memory workout_schedule table and pin:
//   - offline finish -> queued -> back online -> exactly one PATCH
//   - a duplicate drain never sends a second PATCH or marks another row
//   - a refusal is not retried; a guest queues nothing
// ============================================================================

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type Row = Record<string, unknown>;

const db = vi.hoisted(() => {
  const state = {
    rows: [] as Record<string, unknown>[],
    patches: [] as Array<{ id: unknown; patch: Record<string, unknown> }>,
    reads: 0,
    /** When set, every request fails the way a dead network does. */
    networkDown: false,
    /** When set, every request is refused the way RLS does. */
    refuse: false,
  };

  type Filter = { op: 'eq' | 'gte' | 'lte'; col: string; value: unknown };
  const matches = (row: Record<string, unknown>, filters: Filter[]) =>
    filters.every(({ op, col, value }) => {
      const v = row[col] as string;
      if (op === 'eq') return v === value;
      if (op === 'gte') return v >= (value as string);
      return v <= (value as string);
    });

  const from = (_table: string) => {
    const filters: Filter[] = [];
    let patch: Record<string, unknown> | null = null;
    const builder: Record<string, unknown> = {};
    builder.select = () => builder;
    builder.update = (p: Record<string, unknown>) => {
      patch = p;
      return builder;
    };
    builder.eq = (col: string, value: unknown) => {
      filters.push({ op: 'eq', col, value });
      return builder;
    };
    builder.gte = (col: string, value: unknown) => {
      filters.push({ op: 'gte', col, value });
      return builder;
    };
    builder.lte = (col: string, value: unknown) => {
      filters.push({ op: 'lte', col, value });
      return builder;
    };
    // biome-ignore lint/suspicious/noThenProperty: mock of PostgREST's thenable query builder; production code awaits the chain.
    builder.then = (resolve: (v: unknown) => unknown) => {
      if (state.networkDown) {
        return resolve({
          data: null,
          error: { message: 'TypeError: Failed to fetch', code: '' },
          status: 0,
        });
      }
      if (state.refuse) {
        return resolve({
          data: null,
          error: { message: 'new row violates row-level security policy', code: '42501' },
          status: 403,
        });
      }
      if (patch) {
        for (const row of state.rows) {
          if (!matches(row, filters)) continue;
          state.patches.push({ id: row.id, patch });
          Object.assign(row, patch);
        }
        return resolve({ data: null, error: null, status: 204 });
      }
      state.reads += 1;
      return resolve({
        data: state.rows.filter((r) => matches(r, filters)).map((r) => ({ ...r })),
        error: null,
        status: 200,
      });
    };
    return builder;
  };

  return { state, from };
});

const auth = vi.hoisted(() => ({
  user: { id: 'user-1' } as { id: string } | null,
  storedUserId: 'user-1' as string | null,
}));

vi.mock('../../../lib/supabase', () => ({
  isSupabaseConfigured: () => true,
  supabase: { from: db.from },
  readStoredAuthSession: () => (auth.storedUserId ? { user: { id: auth.storedUserId } } : null),
}));
vi.mock('../../supabaseAuth', () => ({ getCurrentUser: async () => auth.user }));
vi.mock('../../supabaseSync', () => {
  const noop = vi.fn();
  return {
    syncWorkoutTemplate: noop,
    deleteCloudWorkoutTemplate: noop,
    syncWorkoutSession: noop,
    deleteCloudWorkoutSession: noop,
    syncPersonalExercise: noop,
    deleteCloudPersonalExercise: noop,
    syncBodyWeight: noop,
    deleteCloudBodyWeight: noop,
    syncBodyMeasurement: noop,
    deleteCloudBodyMeasurement: noop,
    syncPersonalRecord: noop,
    deleteCloudPersonalRecord: noop,
    syncRecoveryLog: noop,
    deleteCloudRecoveryLog: noop,
    syncNutritionLog: noop,
    deleteCloudNutritionLog: noop,
    syncUserSetting: noop,
    syncAIConversation: noop,
    softDeleteCloudAIConversation: noop,
  };
});
vi.mock('../auditService', () => ({ writeAudit: vi.fn(async () => ({ error: null })) }));
vi.mock('../../../components/ui/GlobalToast', () => ({ showToast: vi.fn() }));

import { clearMutationQueue, getQueueDepth, processQueue } from '../../offlineQueue';
import { reconcileScheduleForSession, reconcileScheduleOnSessionSave } from '../scheduleService';

const DAY = '2026-10-28';
const DAY_BEFORE = '2026-10-27';

const planned = (id: string, scheduledDate: string, templateId = 'tpl-1'): Row => ({
  id,
  user_id: 'user-1',
  coach_id: 'coach-1',
  template_id: templateId,
  scheduled_date: scheduledDate,
  status: 'planned',
  session_id: null,
  completed_at: null,
});

const session = (id = 'session-1') => ({
  id,
  templateId: 'tpl-1',
  startTime: new Date(`${DAY}T18:00:00`).toISOString(),
  status: 'completed',
  completedAt: '2026-10-28T19:05:00.000Z',
});

const setOnline = (online: boolean) =>
  Object.defineProperty(window.navigator, 'onLine', { configurable: true, get: () => online });

beforeEach(async () => {
  db.state.rows = [];
  db.state.patches = [];
  db.state.reads = 0;
  db.state.networkDown = false;
  db.state.refuse = false;
  auth.user = { id: 'user-1' };
  auth.storedUserId = 'user-1';
  setOnline(true);
  await clearMutationQueue();
});

afterEach(async () => {
  setOnline(true);
  await clearMutationQueue();
});

describe('reconcile after an offline finish', () => {
  it('queues while offline, then sends exactly one PATCH once back online', async () => {
    db.state.rows = [planned('sched-1', DAY)];
    setOnline(false);

    await reconcileScheduleOnSessionSave(session());

    // Nothing reached the server; the reconcile waits in the durable queue.
    expect(db.state.reads).toBe(0);
    expect(db.state.patches).toHaveLength(0);
    expect(await getQueueDepth()).toBe(1);

    setOnline(true);
    const result = await processQueue();

    expect(result).toEqual({ success: 1, failed: 0 });
    expect(db.state.patches).toHaveLength(1);
    expect(db.state.patches[0]?.id).toBe('sched-1');
    expect(db.state.rows[0]).toMatchObject({
      status: 'done',
      session_id: 'session-1',
      // The finish time, not the time the retry landed.
      completed_at: '2026-10-28T19:05:00.000Z',
    });
    expect(await getQueueDepth()).toBe(0);
  });

  it('queues when the device reports online but the request cannot reach the server', async () => {
    db.state.rows = [planned('sched-1', DAY)];
    db.state.networkDown = true;

    await reconcileScheduleOnSessionSave(session());
    expect(db.state.patches).toHaveLength(0);
    expect(await getQueueDepth()).toBe(1);

    db.state.networkDown = false;
    await processQueue();

    expect(db.state.patches).toHaveLength(1);
    expect(await getQueueDepth()).toBe(0);
  });

  it('keeps the entry queued (and unsent) while replays still cannot reach the server', async () => {
    db.state.rows = [planned('sched-1', DAY)];
    setOnline(false);
    await reconcileScheduleOnSessionSave(session());

    setOnline(true);
    db.state.networkDown = true;
    const result = await processQueue();

    expect(result.failed).toBe(1);
    expect(db.state.patches).toHaveLength(0);
    expect(await getQueueDepth()).toBe(1);
  });

  it('a duplicate drain sends no second PATCH and never marks another planned row', async () => {
    // The coach planned the same workout yesterday (missed) and today.
    db.state.rows = [planned('sched-yesterday', DAY_BEFORE), planned('sched-today', DAY)];
    setOnline(false);
    await reconcileScheduleOnSessionSave(session());
    setOnline(true);
    await processQueue();

    // Today's row is the one this workout fulfilled.
    expect(db.state.patches.map((p) => p.id)).toEqual(['sched-today']);

    // The same reconcile arrives again (a retry after a lost response, a second
    // hand-off): the row that already carries this session id stops it.
    setOnline(false);
    await reconcileScheduleOnSessionSave(session());
    setOnline(true);
    await processQueue();

    expect(db.state.patches).toHaveLength(1);
    expect(db.state.rows.find((r) => r.id === 'sched-yesterday')?.status).toBe('planned');
    expect(await getQueueDepth()).toBe(0);
  });

  it('dedups repeated offline attempts for one session into one queued entry', async () => {
    db.state.rows = [planned('sched-1', DAY)];
    setOnline(false);
    await reconcileScheduleOnSessionSave(session());
    await reconcileScheduleOnSessionSave(session());
    expect(await getQueueDepth()).toBe(1);
  });
});

describe('reconcileScheduleOnSessionSave refusals and guests', () => {
  it('does not queue a refusal (RLS) for retry', async () => {
    db.state.rows = [planned('sched-1', DAY)];
    db.state.refuse = true;

    await expect(reconcileScheduleOnSessionSave(session())).resolves.toBeUndefined();
    expect(await getQueueDepth()).toBe(0);
  });

  it('queues nothing for a guest finishing offline', async () => {
    auth.user = null;
    auth.storedUserId = null;
    setOnline(false);

    await reconcileScheduleOnSessionSave(session());
    expect(await getQueueDepth()).toBe(0);
  });

  it('queues (does not drop) when auth cannot answer but this device is signed in', async () => {
    // A token refresh failing during an outage answers "no user" for a minute.
    db.state.rows = [planned('sched-1', DAY)];
    auth.user = null;

    await reconcileScheduleOnSessionSave(session());
    expect(await getQueueDepth()).toBe(1);
    expect(db.state.patches).toHaveLength(0);
  });
});

describe('reconcileScheduleForSession', () => {
  it('leaves a row the coach or trainee already moved off planned alone', async () => {
    db.state.rows = [{ ...planned('sched-1', DAY), status: 'skipped' }];

    await expect(reconcileScheduleForSession(session())).resolves.toBe('no-match');
    expect(db.state.patches).toHaveLength(0);
  });

  it('does not touch a planned row of a different workout', async () => {
    db.state.rows = [planned('sched-other', DAY, 'tpl-OTHER')];

    await expect(reconcileScheduleForSession(session())).resolves.toBe('no-match');
    expect(db.state.patches).toHaveLength(0);
  });

  it('falls back to the day before for a workout that ran past midnight', async () => {
    db.state.rows = [planned('sched-yesterday', DAY_BEFORE)];

    await expect(reconcileScheduleForSession(session())).resolves.toBe('marked-done');
    expect(db.state.patches.map((p) => p.id)).toEqual(['sched-yesterday']);
  });

  it('reports already-done for a row carrying this session id', async () => {
    db.state.rows = [{ ...planned('sched-1', DAY), status: 'done', session_id: 'session-1' }];

    await expect(reconcileScheduleForSession(session())).resolves.toBe('already-done');
    expect(db.state.patches).toHaveLength(0);
  });

  it('throws on a network failure so the queue can retry it', async () => {
    db.state.networkDown = true;
    await expect(reconcileScheduleForSession(session())).rejects.toThrow(/failed to fetch/i);
  });
});
