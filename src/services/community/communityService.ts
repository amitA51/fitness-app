// ============================================================================
// COMMUNITY SERVICE — CRUD + feed for the trainee social layer.
//
// Schema: 20260611000000_community.sql (posts, post_comments, post_reactions,
// post_reports, user_blocks, follows). RPCs: create_post, create_comment
// (rate-limited; direct INSERT policy dropped), toggle_like, report_content,
// block_user.
//
// ERROR PROPAGATION: list readers accept `{ throwOnError?: boolean }` (default
// true on DB/network errors so callers' error/retry UIs are reachable instead
// of showing misleading empty states). Write/moderation paths return explicit
// `{ error }` envelopes and never report false success on offline/catch.
// ============================================================================

import { supabase } from '../../lib/supabase';
import { logger } from '../../utils/logger';
import { getCurrentUser } from '../supabaseAuth';
import type {
  BlockedUser,
  CreatePostInput,
  FeedItem,
  Post,
  PostComment,
  ReportInput,
} from './types';

const log = logger.db;

type Row = Record<string, unknown>;

// ── Mappers ──────────────────────────────────────────────────────────────────

const asString = (v: unknown): string | null => (typeof v === 'string' ? v : null);
const asNumber = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
const asBool = (v: unknown): boolean => v === true;

function asRow(v: unknown): Row | null {
  const candidate = Array.isArray(v) ? v[0] : v;
  return candidate !== null && typeof candidate === 'object' ? (candidate as Row) : null;
}

/**
 * True when a PostgREST error is the app-layer rate limit raised by the
 * create_post / create_comment RPCs (`RAISE EXCEPTION 'rate_limited'`). The
 * message carries the literal; PostgREST surfaces a raised exception as code
 * 'P0001', so we also treat that as rate-limited when the message matches.
 */
function isRateLimited(error: { message?: string; code?: string } | null): boolean {
  if (!error) return false;
  const message = error.message ?? '';
  if (message.includes('rate_limited')) return true;
  return error.code === 'rate_limited';
}

/**
 * True when create_comment refused because of a block relationship. The RPC
 * enforces blocks in BOTH directions, so the feed's visual filtering is backed by
 * the database rather than being cosmetic.
 */
function isBlocked(error: { message?: string } | null): boolean {
  return (error?.message ?? '').includes('blocked');
}

/** Single-pass extraction of unique non-empty string values for a row field. */
function collectUniqueField(rows: Row[], field: string): string[] {
  const ids = new Set<string>();
  for (const row of rows) {
    const value = asString(row[field]);
    if (value) ids.add(value);
  }
  return [...ids];
}

function toPost(r: Row, myId: string | null): Post {
  return {
    id: asString(r.id) ?? '',
    authorId: asString(r.author_id) ?? '',
    authorName: asString(r.author_name) ?? undefined,
    body: asString(r.body) ?? '',
    topic: asString(r.topic),
    imageUrl: asString(r.image_url),
    likeCount: asNumber(r.like_count),
    commentCount: asNumber(r.comment_count),
    createdAt: asString(r.created_at) ?? '',
    likedByMe: myId ? asBool(r.liked_by_me) : false,
  };
}

function toComment(r: Row): PostComment {
  return {
    id: asString(r.id) ?? '',
    postId: asString(r.post_id) ?? '',
    authorId: asString(r.author_id) ?? '',
    authorName: asString(r.author_name) ?? undefined,
    body: asString(r.body) ?? '',
    createdAt: asString(r.created_at) ?? '',
  };
}

// ── Name resolution ───────────────────────────────────────────────────────────

/**
 * Batch-resolves author display names. posts.author_id / post_comments.author_id
 * FK auth.users (not profiles), so a PostgREST embed does not resolve — we map
 * id→display_name with a single `in(...)` query. Fail-safe: any failure yields an
 * empty map (names fall back to undefined at the UI layer), never throws.
 */
async function resolveAuthorNames(authorIds: string[]): Promise<Map<string, string>> {
  const names = new Map<string, string>();
  if (!supabase || authorIds.length === 0) return names;
  try {
    const { data, error } = await supabase
      .from('profiles')
      .select('id, display_name')
      .in('id', authorIds);
    if (error) {
      log.error('resolveAuthorNames failed', error);
      return names;
    }
    for (const row of (data ?? []) as Row[]) {
      const id = asString(row.id);
      const name = asString(row.display_name);
      if (id && name) names.set(id, name);
    }
    return names;
  } catch (err) {
    log.error('resolveAuthorNames threw', err);
    return names;
  }
}

/**
 * Resolve the current user's display name for newly created posts/comments so
 * they show their real name immediately instead of falling back to "משתמש".
 * Prefers `profiles.display_name` (matching the reloaded feed), then falls back
 * to Supabase Auth `user_metadata`. Fail-safe: never throws.
 */
async function resolveSelfDisplayName(user: {
  id: string;
  user_metadata?: Record<string, unknown>;
}): Promise<string | null> {
  const names = await resolveAuthorNames([user.id]);
  const profileName = names.get(user.id)?.trim();
  if (profileName) return profileName;

  const meta = user.user_metadata;
  if (meta && typeof meta === 'object') {
    for (const key of ['display_name', 'full_name', 'name'] as const) {
      const raw = meta[key];
      if (typeof raw === 'string' && raw.trim()) return raw.trim();
    }
  }
  return null;
}

/**
 * The subset of postIds the given user has liked, resolved with a single query
 * scoped to that user's own reactions (no O(N) full-table read, no cross-user
 * data leak). Fail-safe: any failure yields an empty set (likedByMe = false).
 */
async function resolveLikedPostIds(myId: string, postIds: string[]): Promise<Set<string>> {
  const liked = new Set<string>();
  if (!supabase || postIds.length === 0) return liked;
  try {
    const { data, error } = await supabase
      .from('post_reactions')
      .select('post_id')
      .eq('user_id', myId)
      .in('post_id', postIds);
    if (error) {
      log.error('resolveLikedPostIds failed', error);
      return liked;
    }
    for (const row of (data ?? []) as Row[]) {
      const id = asString(row.post_id);
      if (id) liked.add(id);
    }
    return liked;
  } catch (err) {
    log.error('resolveLikedPostIds threw', err);
    return liked;
  }
}

// ── Feed ─────────────────────────────────────────────────────────────────────

/**
 * Latest posts for the feed, excluding content from blocked users (enforced by
 * RLS on the posts table). Display names are batch-resolved against profiles and
 * likedByMe is computed from the viewer's own reactions only. Throws on DB/network
 * failures unless `{ throwOnError: false }` is passed so feed error UI is reachable.
 */
export async function listFeedPosts(opts?: {
  limit?: number;
  before?: string;
  topic?: string;
  throwOnError?: boolean;
}): Promise<FeedItem[]> {
  const shouldThrow = opts?.throwOnError !== false;
  if (!supabase) {
    if (opts?.throwOnError === true) throw new Error('offline');
    return [];
  }

  let myId: string | null = null;
  let queryResult: { data: unknown; error: { message: string } | null };
  try {
    // RLS already filters blocked authors. We deliberately avoid embeds: the
    // author_id FK targets auth.users (not profiles) so profiles!… would not
    // resolve, and an unscoped post_reactions embed would read every reaction.
    let query = supabase
      .from('posts')
      .select('id, author_id, body, topic, image_url, like_count, comment_count, created_at')
      .order('created_at', { ascending: false })
      .limit(opts?.limit ?? 30);

    if (opts?.before) {
      query = query.lt('created_at', opts.before);
    }
    if (opts?.topic) {
      query = query.eq('topic', opts.topic);
    }

    const [user, result] = await Promise.all([
      getCurrentUser().catch((err) => {
        log.error('listFeedPosts auth lookup threw', err);
        return null;
      }),
      query,
    ]);
    myId = user?.id ?? null;
    queryResult = result;
  } catch (err) {
    log.error('listFeedPosts threw', err);
    if (shouldThrow) throw err instanceof Error ? err : new Error('list_feed_failed');
    return [];
  }

  if (queryResult.error) {
    log.error('listFeedPosts failed', queryResult.error);
    if (shouldThrow) throw new Error(queryResult.error.message);
    return [];
  }

  const rows = (queryResult.data ?? []) as Row[];
  if (rows.length === 0) return [];

  // Single pass collects unique authorIds and postIds simultaneously.
  const authorIdSet = new Set<string>();
  const postIds: string[] = [];
  for (const row of rows) {
    const authorId = asString(row.author_id);
    if (authorId) authorIdSet.add(authorId);
    const postId = asString(row.id);
    if (postId) postIds.push(postId);
  }

  const [names, likedIds] = await Promise.all([
    resolveAuthorNames([...authorIdSet]),
    myId ? resolveLikedPostIds(myId, postIds) : Promise.resolve(new Set<string>()),
  ]);

  return rows.map((raw) =>
    toPost(
      {
        ...raw,
        author_name: names.get(asString(raw.author_id) ?? '') ?? null,
        liked_by_me: likedIds.has(asString(raw.id) ?? ''),
      },
      myId
    )
  );
}

// ── Create / delete post ──────────────────────────────────────────────────────

export async function createPost(
  input: CreatePostInput
): Promise<{ post: Post | null; error: string | null }> {
  if (!supabase) return { post: null, error: 'unconfigured' };
  const trimmedBody = input.body.trim();
  if (!trimmedBody) return { post: null, error: 'empty_body' };

  try {
    const user = await getCurrentUser();
    if (!user) return { post: null, error: 'unauthenticated' };

    // Posts can ONLY be created through the rate-limited create_post RPC: the
    // direct INSERT policy and the table-level INSERT privilege were both removed
    // in 20260726140000_community_write_rpcs.sql. The RPC returns the inserted row.
    const [rpcResult, authorName] = await Promise.all([
      supabase.rpc('create_post', {
        _body: trimmedBody,
        _topic: input.topic ?? null,
        _image_url: input.imageUrl ?? null,
      }),
      resolveSelfDisplayName(user),
    ]);

    if (rpcResult.error) {
      if (isRateLimited(rpcResult.error)) return { post: null, error: 'rate_limited' };
      log.error('createPost failed', rpcResult.error);
      return { post: null, error: rpcResult.error.message };
    }

    const row = asRow(rpcResult.data);
    if (!row) return { post: null, error: 'create_failed' };

    return {
      post: toPost({ ...row, author_name: authorName, liked_by_me: false }, user.id),
      error: null,
    };
  } catch (err) {
    log.error('createPost threw', err);
    return { post: null, error: err instanceof Error ? err.message : 'create_failed' };
  }
}

/** Delete a post authored by the current user (defense-in-depth alongside RLS). */
export async function deletePost(postId: string): Promise<{ error: string | null }> {
  if (!supabase) return { error: 'offline' };
  if (!postId) return { error: 'invalid_post' };

  try {
    const user = await getCurrentUser();
    if (!user) return { error: 'unauthenticated' };

    const { error } = await supabase
      .from('posts')
      .delete()
      .eq('id', postId)
      .eq('author_id', user.id);
    if (error) {
      log.error('deletePost failed', error);
      return { error: error.message };
    }
    return { error: null };
  } catch (err) {
    log.error('deletePost threw', err);
    return { error: err instanceof Error ? err.message : 'delete_failed' };
  }
}

// ── Toggle like (RPC) ─────────────────────────────────────────────────────────

/**
 * Calls the toggle_like RPC. Returns the new liked state (true = now liked).
 * Returns null on any failure (caller should treat as no-op).
 */
export async function toggleLike(postId: string): Promise<boolean | null> {
  if (!supabase || !postId) return null;
  try {
    const { data, error } = await supabase.rpc('toggle_like', { _post_id: postId });
    if (error) {
      log.error('toggleLike failed', error);
      return null;
    }
    return typeof data === 'boolean' ? data : null;
  } catch (err) {
    log.error('toggleLike threw', err);
    return null;
  }
}

// ── Comments ──────────────────────────────────────────────────────────────────

export async function listComments(
  postId: string,
  opts?: { throwOnError?: boolean }
): Promise<PostComment[]> {
  if (!postId) return [];
  const shouldThrow = opts?.throwOnError !== false;
  if (!supabase) {
    if (opts?.throwOnError === true) throw new Error('offline');
    return [];
  }

  let queryResult: { data: unknown; error: { message: string } | null };
  try {
    // author_id FKs auth.users, not profiles — resolve names in one batch query.
    queryResult = await supabase
      .from('post_comments')
      .select('id, post_id, author_id, body, created_at')
      .eq('post_id', postId)
      .order('created_at', { ascending: true });
  } catch (err) {
    log.error('listComments threw', err);
    if (shouldThrow) throw err instanceof Error ? err : new Error('list_comments_failed');
    return [];
  }

  if (queryResult.error) {
    log.error('listComments failed', queryResult.error);
    if (shouldThrow) throw new Error(queryResult.error.message);
    return [];
  }

  const rows = (queryResult.data ?? []) as Row[];
  if (rows.length === 0) return [];

  const authorIds = collectUniqueField(rows, 'author_id');
  const names = await resolveAuthorNames(authorIds);

  return rows.map((raw) =>
    toComment({ ...raw, author_name: names.get(asString(raw.author_id) ?? '') ?? null })
  );
}

export async function addComment(
  postId: string,
  body: string
): Promise<{ comment: PostComment | null; error: string | null }> {
  if (!supabase) return { comment: null, error: 'unconfigured' };
  if (!postId) return { comment: null, error: 'invalid_post' };
  const trimmedBody = body.trim();
  if (!trimmedBody) return { comment: null, error: 'empty_body' };

  try {
    const user = await getCurrentUser();
    if (!user) return { comment: null, error: 'unauthenticated' };

    // Comments go through the rate-limited create_comment RPC, which also enforces
    // block relationships in both directions and returns the inserted row.
    const [rpcResult, authorName] = await Promise.all([
      supabase.rpc('create_comment', {
        _post_id: postId,
        _body: trimmedBody,
      }),
      resolveSelfDisplayName(user),
    ]);

    if (rpcResult.error) {
      if (isRateLimited(rpcResult.error)) return { comment: null, error: 'rate_limited' };
      if (isBlocked(rpcResult.error)) return { comment: null, error: 'blocked' };
      log.error('addComment failed', rpcResult.error);
      return { comment: null, error: rpcResult.error.message };
    }

    const row = asRow(rpcResult.data);
    if (!row) return { comment: null, error: 'comment_failed' };

    return {
      comment: toComment({ ...row, author_name: authorName }),
      error: null,
    };
  } catch (err) {
    log.error('addComment threw', err);
    return { comment: null, error: err instanceof Error ? err.message : 'comment_failed' };
  }
}

/** Delete a comment authored by the current user (defense-in-depth alongside RLS). */
export async function deleteComment(commentId: string): Promise<{ error: string | null }> {
  if (!supabase) return { error: 'offline' };
  if (!commentId) return { error: 'invalid_comment' };

  try {
    const user = await getCurrentUser();
    if (!user) return { error: 'unauthenticated' };

    const { error } = await supabase
      .from('post_comments')
      .delete()
      .eq('id', commentId)
      .eq('author_id', user.id);
    if (error) {
      log.error('deleteComment failed', error);
      return { error: error.message };
    }
    return { error: null };
  } catch (err) {
    log.error('deleteComment threw', err);
    return { error: err instanceof Error ? err.message : 'delete_failed' };
  }
}

// ── Report (Apple Guideline 1.2, RPC) ────────────────────────────────────────

export async function reportContent(input: ReportInput): Promise<{ error: string | null }> {
  if (!supabase) return { error: 'offline' };
  if (!input.postId && !input.commentId) return { error: 'invalid_target' };
  try {
    const { error } = await supabase.rpc('report_content', {
      _post_id: input.postId ?? null,
      _comment_id: input.commentId ?? null,
      _reason: input.reason ?? '',
    });
    if (error) {
      log.error('reportContent failed', error);
      return { error: error.message };
    }
    return { error: null };
  } catch (err) {
    log.error('reportContent threw', err);
    return { error: err instanceof Error ? err.message : 'report_failed' };
  }
}

// ── Block user (Apple Guideline 1.2, RPC) ────────────────────────────────────

export async function blockUser(blockedId: string): Promise<{ error: string | null }> {
  if (!supabase) return { error: 'offline' };
  if (!blockedId) return { error: 'invalid_target' };
  try {
    const { error } = await supabase.rpc('block_user', { _blocked: blockedId });
    if (error) {
      log.error('blockUser failed', error);
      return { error: error.message };
    }
    return { error: null };
  } catch (err) {
    log.error('blockUser threw', err);
    return { error: err instanceof Error ? err.message : 'block_failed' };
  }
}

/**
 * The users the current viewer has blocked, with display names batch-resolved
 * against profiles (blocked_id FKs auth.users, not profiles). RLS scopes
 * user_blocks to the caller's own rows. Throws on DB/network failures unless
 * `{ throwOnError: false }` is passed so settings error UI is reachable.
 */
export async function listBlockedUsers(opts?: { throwOnError?: boolean }): Promise<BlockedUser[]> {
  const shouldThrow = opts?.throwOnError !== false;
  if (!supabase) {
    if (opts?.throwOnError === true) throw new Error('offline');
    return [];
  }

  let queryResult: { data: unknown; error: { message: string } | null };
  try {
    const user = await getCurrentUser();
    if (!user) return [];

    queryResult = await supabase
      .from('user_blocks')
      .select('blocked_id, created_at')
      .eq('blocker_id', user.id)
      .order('created_at', { ascending: false });
  } catch (err) {
    log.error('listBlockedUsers threw', err);
    if (shouldThrow) throw err instanceof Error ? err : new Error('list_blocked_failed');
    return [];
  }

  if (queryResult.error) {
    log.error('listBlockedUsers failed', queryResult.error);
    if (shouldThrow) throw new Error(queryResult.error.message);
    return [];
  }

  const rows = (queryResult.data ?? []) as Row[];
  const blockedIds = collectUniqueField(rows, 'blocked_id');
  if (blockedIds.length === 0) return [];

  const names = await resolveAuthorNames(blockedIds);

  return blockedIds.map((userId) => ({
    userId,
    displayName: names.get(userId) ?? undefined,
  }));
}

/**
 * Removes a block so the viewer sees that user's content again. RLS allows the
 * owner (blocker) to delete their own block rows.
 */
export async function unblockUser(blockedId: string): Promise<{ error: string | null }> {
  if (!supabase) return { error: 'offline' };
  if (!blockedId) return { error: 'invalid_target' };

  try {
    const user = await getCurrentUser();
    if (!user) return { error: 'unauthenticated' };

    const { error } = await supabase
      .from('user_blocks')
      .delete()
      .eq('blocker_id', user.id)
      .eq('blocked_id', blockedId);
    if (error) {
      log.error('unblockUser failed', error);
      return { error: error.message };
    }
    return { error: null };
  } catch (err) {
    log.error('unblockUser threw', err);
    return { error: err instanceof Error ? err.message : 'unblock_failed' };
  }
}

// ── Follow / unfollow ─────────────────────────────────────────────────────────

export async function followUser(followeeId: string): Promise<{ error: string | null }> {
  if (!supabase) return { error: 'offline' };
  if (!followeeId) return { error: 'invalid_target' };

  try {
    const user = await getCurrentUser();
    if (!user) return { error: 'unauthenticated' };

    const { error } = await supabase
      .from('follows')
      .insert({ follower_id: user.id, followee_id: followeeId });
    if (error && error.code !== '23505') {
      // 23505 = unique_violation (already following) — treat as no-op
      log.error('followUser failed', error);
      return { error: error.message };
    }
    return { error: null };
  } catch (err) {
    log.error('followUser threw', err);
    return { error: err instanceof Error ? err.message : 'follow_failed' };
  }
}

export async function unfollowUser(followeeId: string): Promise<{ error: string | null }> {
  if (!supabase) return { error: 'offline' };
  if (!followeeId) return { error: 'invalid_target' };

  try {
    const user = await getCurrentUser();
    if (!user) return { error: 'unauthenticated' };

    const { error } = await supabase
      .from('follows')
      .delete()
      .eq('follower_id', user.id)
      .eq('followee_id', followeeId);
    if (error) {
      log.error('unfollowUser failed', error);
      return { error: error.message };
    }
    return { error: null };
  } catch (err) {
    log.error('unfollowUser threw', err);
    return { error: err instanceof Error ? err.message : 'unfollow_failed' };
  }
}
