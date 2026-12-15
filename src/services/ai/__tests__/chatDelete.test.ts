import { afterEach, describe, expect, it, vi } from 'vitest';

// deleteConversation must propagate a CLOUD soft-delete (tombstone) — previously
// it only removed the local row, so a deleted AI conversation resurrected on the
// next pull and never reached the user's other devices.

const softDeleteSpy = vi.fn();
const dbDeleteSpy = vi.fn();
const dbGetAllSpy = vi.fn(async () => [] as Array<Record<string, unknown>>);

vi.mock('../../indexedDBCore', () => ({
  STORES: { AI_CONVERSATIONS: 'ai_conversations' },
  dbDelete: (...args: unknown[]) => dbDeleteSpy(...args),
  dbGet: vi.fn(),
  dbGetAll: () => dbGetAllSpy(),
  dbPut: vi.fn(),
}));

// The cloud leg is now gated on `isSupabaseConfigured()` (no cloud means nothing
// to sync to and nothing at risk), so it has to read as configured here.
vi.mock('../../../lib/supabase', () => ({ isSupabaseConfigured: () => true, supabase: null }));

vi.mock('../../supabaseAuth', () => {
  const getCurrentUser = vi.fn(async () => ({ id: 'user-1' }));
  return {
    getCurrentUser,
    resolveCurrentUserOrNull: () => getCurrentUser().catch(() => null),
  };
});

// Only reached when auth resolves NO user; with a user the direct push is used.
vi.mock('../../offlineQueue', () => ({ queueMutation: vi.fn() }));

vi.mock('../../supabaseSync', () => ({
  softDeleteCloudAIConversation: (...args: unknown[]) => softDeleteSpy(...args),
}));

// syncWithRetry is fire-and-forget in production; invoke its fn immediately so
// the test can assert the cloud call happened.
vi.mock('../../syncEngine', () => ({
  syncWithRetry: (fn: () => Promise<unknown>) => {
    void fn();
  },
}));

vi.mock('../core', () => ({ getAIProvider: vi.fn() }));

describe('createConversation — UUID ids', () => {
  it('mints a UUID conversation id (cloud ai_conversations.id is uuid — 22P02 on conv- ids)', async () => {
    const { createConversation } = await import('../chat');

    const conversation = await createConversation();

    expect(conversation.id).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
    );
  });
});

describe('deleteConversation — cloud soft-delete propagation', () => {
  it('soft-deletes the conversation in the cloud after removing it locally', async () => {
    const { deleteConversation } = await import('../chat');

    await deleteConversation('conv-123');
    // allow the fire-and-forget cloud call to resolve
    await Promise.resolve();

    expect(dbDeleteSpy).toHaveBeenCalledWith('ai_conversations', 'conv-123');
    expect(softDeleteSpy).toHaveBeenCalledWith('user-1', 'conv-123');
  });
});

describe('chat — storage guards, immutable sort, and abort hygiene', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('survives localStorage exceptions during create, read, delete, and clear', async () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('Blocked', 'SecurityError');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('Quota exceeded', 'QuotaExceededError');
    });
    vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => {
      throw new DOMException('Blocked', 'SecurityError');
    });

    const { createConversation, getCurrentConversation, deleteConversation, clearConversation } =
      await import('../chat');

    const created = await createConversation('שיחה');
    expect(created.id).toBeTruthy();
    await expect(getCurrentConversation()).resolves.toBeNull();
    await expect(deleteConversation(created.id)).resolves.toBeUndefined();
    await expect(clearConversation()).resolves.toBeUndefined();
  });

  it('sorts conversations newest-first without mutating source array and tolerates invalid dates', async () => {
    const raw = [
      { id: 'old', title: 'Old', messages: [], createdAt: '', updatedAt: '2026-01-01T00:00:00Z' },
      { id: 'bad', title: 'Bad', messages: [], createdAt: '', updatedAt: 'not-a-date' },
      { id: 'new', title: 'New', messages: [], createdAt: '', updatedAt: '2026-12-01T00:00:00Z' },
    ];
    dbGetAllSpy.mockResolvedValueOnce(raw);

    const { getAllConversations } = await import('../chat');
    const sorted = await getAllConversations();

    expect(sorted.map((c) => c.id)).toEqual(['new', 'old', 'bad']);
    expect(raw.map((c) => c.id)).toEqual(['old', 'bad', 'new']);
  });

  it('rejects immediately with AbortError when sendMessage receives an aborted signal', async () => {
    const { sendMessage } = await import('../chat');
    const controller = new AbortController();
    controller.abort();

    await expect(sendMessage('שלום', undefined, controller.signal)).rejects.toMatchObject({
      name: 'AbortError',
    });
  });
});
