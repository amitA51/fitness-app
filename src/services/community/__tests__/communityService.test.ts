import { beforeEach, describe, expect, it, vi } from 'vitest';

const fromMock = vi.fn();
const rpcMock = vi.fn();
const getCurrentUserMock = vi.fn();

vi.mock('../../../lib/supabase', () => ({
  supabase: {
    from: (...args: unknown[]) => fromMock(...args),
    rpc: (...args: unknown[]) => rpcMock(...args),
  },
}));

vi.mock('../../supabaseAuth', () => ({
  getCurrentUser: (...args: unknown[]) => getCurrentUserMock(...args),
}));

import {
  addComment,
  createPost,
  listBlockedUsers,
  listFeedPosts,
  toggleLike,
  unblockUser,
} from '../communityService';

interface MockQueryChain {
  select: (...args: unknown[]) => MockQueryChain;
  order: (...args: unknown[]) => MockQueryChain;
  limit: (...args: unknown[]) => MockQueryChain;
  lt: (...args: unknown[]) => MockQueryChain;
  eq: (...args: unknown[]) => MockQueryChain;
  in: (...args: unknown[]) => MockQueryChain;
  delete: (...args: unknown[]) => MockQueryChain;
  then: Promise<{ data: unknown; error: { message: string } | null }>['then'];
}

function makeQueryChain(result: {
  data: unknown;
  error: { message: string } | null;
}): MockQueryChain {
  const promise = Promise.resolve(result);
  const chain: MockQueryChain = {
    select: () => chain,
    order: () => chain,
    limit: () => chain,
    lt: () => chain,
    eq: () => chain,
    in: () => chain,
    delete: () => chain,
    // biome-ignore lint/suspicious/noThenProperty: mimics Supabase PostgREST thenable query builder
    then: promise.then.bind(promise),
  };
  return chain;
}

describe('communityService', () => {
  beforeEach(() => {
    fromMock.mockReset();
    rpcMock.mockReset();
    getCurrentUserMock.mockReset();
  });

  it('listFeedPosts resolves author names and viewer likes in parallel', async () => {
    getCurrentUserMock.mockResolvedValue({ id: 'me-1' });
    fromMock.mockImplementation((table: string) => {
      if (table === 'posts') {
        return makeQueryChain({
          data: [
            {
              id: 'p-1',
              author_id: 'u-1',
              body: 'פוסט ראשון',
              topic: 'אימון',
              image_url: null,
              like_count: 4,
              comment_count: 1,
              created_at: '2026-05-10T10:00:00.000Z',
            },
          ],
          error: null,
        });
      }
      if (table === 'profiles') {
        return makeQueryChain({
          data: [{ id: 'u-1', display_name: 'נועה' }],
          error: null,
        });
      }
      if (table === 'post_reactions') {
        return makeQueryChain({
          data: [{ post_id: 'p-1' }],
          error: null,
        });
      }
      return makeQueryChain({ data: [], error: null });
    });

    const posts = await listFeedPosts({ limit: 10 });
    expect(posts).toHaveLength(1);
    expect(posts[0]?.authorName).toBe('נועה');
    expect(posts[0]?.likedByMe).toBe(true);
  });

  it('createPost rejects empty body without calling RPC and guards auth errors cleanly', async () => {
    const emptyRes = await createPost({ body: '   ' });
    expect(emptyRes).toEqual({ post: null, error: 'empty_body' });
    expect(rpcMock).not.toHaveBeenCalled();

    getCurrentUserMock.mockRejectedValueOnce(new Error('auth_network_down'));
    const errRes = await createPost({ body: 'הודעה תקינה' });
    expect(errRes).toEqual({ post: null, error: 'auth_network_down' });
  });

  it('addComment surfaces rate_limited and blocked errors cleanly', async () => {
    getCurrentUserMock.mockResolvedValue({ id: 'me-1', user_metadata: { name: 'עמית' } });
    fromMock.mockReturnValue(makeQueryChain({ data: [], error: null }));

    rpcMock.mockResolvedValueOnce({
      data: null,
      error: { message: 'rate_limited', code: 'P0001' },
    });
    expect(await addComment('p-1', 'שלום')).toEqual({ comment: null, error: 'rate_limited' });

    rpcMock.mockResolvedValueOnce({
      data: null,
      error: { message: 'user_blocked' },
    });
    expect(await addComment('p-1', 'שלום')).toEqual({ comment: null, error: 'blocked' });
  });

  it('toggleLike returns null on non-boolean or error response', async () => {
    rpcMock.mockResolvedValueOnce({ data: true, error: null });
    expect(await toggleLike('p-1')).toBe(true);

    rpcMock.mockResolvedValueOnce({ data: 'unexpected', error: null });
    expect(await toggleLike('p-1')).toBeNull();

    rpcMock.mockResolvedValueOnce({ data: null, error: { message: 'db error' } });
    expect(await toggleLike('p-1')).toBeNull();
  });

  it('listBlockedUsers and unblockUser maintain backwards-compatible exports for Settings', async () => {
    getCurrentUserMock.mockResolvedValue({ id: 'me-1' });
    fromMock.mockImplementation((table: string) => {
      if (table === 'user_blocks') {
        return makeQueryChain({
          data: [{ blocked_id: 'u-9', created_at: '2026-05-01T00:00:00.000Z' }],
          error: null,
        });
      }
      if (table === 'profiles') {
        return makeQueryChain({
          data: [{ id: 'u-9', display_name: 'אורן' }],
          error: null,
        });
      }
      return makeQueryChain({ data: [], error: null });
    });

    const blocked = await listBlockedUsers({ throwOnError: true });
    expect(blocked).toEqual([{ userId: 'u-9', displayName: 'אורן' }]);

    const unblocked = await unblockUser('u-9');
    expect(unblocked).toEqual({ error: null });
  });
});
