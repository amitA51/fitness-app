// ============================================================================
// Guest → first account: the adoption must not hold the app up (T-155)
// ============================================================================
// `adoptGuestDataForUser` runs inside the auth transition, and AuthContext only
// paints the signed-in app after the transition returns. It used to await a
// full `syncAllData()` there, so after a guest signed up the Login screen stayed
// up for every table's upload. Now only the re-stamp is awaited; the push runs
// in the background, is retried while the sync lock is taken (so it is never
// skipped), and the first pull runs after it.
// ============================================================================

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const sync = vi.hoisted(() => ({
  syncAllData: vi.fn(),
  pullAllData: vi.fn(),
  order: [] as string[],
}));
vi.mock('../supabaseSyncOrchestrator', () => ({
  syncAllData: () => sync.syncAllData(),
  pullAllData: () => sync.pullAllData(),
}));
vi.mock('../supabaseAuth', () => ({ getCurrentUser: async () => null }));
vi.mock('../../lib/supabase', () => ({
  isSupabaseConfigured: () => true,
  supabase: null,
  readStoredAuthSession: () => null,
}));
vi.mock('../../components/ui/GlobalToast', () => ({ showToast: vi.fn() }));

import {
  GUEST_OWNER,
  adoptGuestDataForUser,
  clearMutationQueue,
  queueMutation,
  waitForGuestAdoptionPush,
} from '../offlineQueue';
import { SYNC_LOCK_BUSY_ERROR } from '../syncLock';

interface Row {
  id: string;
  userId?: string;
  payload: unknown;
}

/** Every row of the active queue, read straight from IndexedDB. */
const queuedRows = (): Promise<Row[]> =>
  new Promise((resolve, reject) => {
    const open = indexedDB.open('SparkOS_Queue', 3);
    open.onsuccess = () => {
      const db = open.result;
      const req = db
        .transaction('mutation_queue', 'readonly')
        .objectStore('mutation_queue')
        .getAll();
      req.onsuccess = () => {
        db.close();
        resolve(req.result as Row[]);
      };
      req.onerror = () => reject(req.error);
    };
    open.onerror = () => reject(open.error);
  });

/** A promise the test resolves by hand. */
const deferred = <T>() => {
  let resolve: (value: T) => void = () => {};
  const promise = new Promise<T>((r) => {
    resolve = r;
  });
  return { promise, resolve };
};

beforeEach(async () => {
  vi.clearAllMocks();
  sync.order = [];
  sync.pullAllData.mockImplementation(async () => {
    sync.order.push('pull');
    return { success: true };
  });
  await clearMutationQueue();
});

afterEach(async () => {
  vi.useRealTimers();
  await waitForGuestAdoptionPush();
  await clearMutationQueue();
});

describe('adoptGuestDataForUser', () => {
  it('re-stamps the guest rows and returns before the push has finished', async () => {
    await queueMutation('session:update', { id: 's1' }, { ownerId: GUEST_OWNER });
    await queueMutation('session:update', { id: 's2' }, { ownerId: GUEST_OWNER });
    await queueMutation('session:update', { id: 'other' }, { ownerId: 'someone-else' });
    const push = deferred<{ success: boolean }>();
    sync.syncAllData.mockImplementation(() => {
      sync.order.push('push');
      return push.promise;
    });

    await adoptGuestDataForUser('user-new');

    // Returned while the upload is still in flight (`push` is unresolved): the
    // app can open now.
    await vi.waitFor(() => expect(sync.syncAllData).toHaveBeenCalledTimes(1));
    expect(sync.pullAllData).not.toHaveBeenCalled();
    // Re-stamped already, nothing lost, nothing duplicated, a foreign row untouched.
    const rows = await queuedRows();
    expect(rows).toHaveLength(3);
    expect(rows.filter((r) => r.userId === 'user-new')).toHaveLength(2);
    expect(rows.filter((r) => r.userId === 'someone-else')).toHaveLength(1);
    expect(rows.some((r) => r.userId === GUEST_OWNER)).toBe(false);

    push.resolve({ success: true });
    await waitForGuestAdoptionPush();
    expect(sync.order).toEqual(['push', 'pull']);
  });

  it('retries the push while the sync lock is taken, then pulls once', async () => {
    vi.useFakeTimers();
    sync.syncAllData
      .mockImplementationOnce(async () => {
        sync.order.push('busy');
        return { success: false, error: SYNC_LOCK_BUSY_ERROR };
      })
      .mockImplementation(async () => {
        sync.order.push('push');
        return { success: true };
      });

    await adoptGuestDataForUser('user-new');
    await vi.runAllTimersAsync();
    await waitForGuestAdoptionPush();

    // The push was not skipped because something else held the lock.
    expect(sync.order).toEqual(['busy', 'push', 'pull']);
    expect(sync.pullAllData).toHaveBeenCalledTimes(1);
  });

  it('still pulls after a push that failed, and never throws', async () => {
    sync.syncAllData.mockResolvedValue({ success: false, error: 'offline' });

    await expect(adoptGuestDataForUser('user-new')).resolves.toBeUndefined();
    await waitForGuestAdoptionPush();

    expect(sync.pullAllData).toHaveBeenCalledTimes(1);
  });

  it('does nothing without an account id', async () => {
    await adoptGuestDataForUser(null);
    await waitForGuestAdoptionPush();
    expect(sync.syncAllData).not.toHaveBeenCalled();
  });
});
