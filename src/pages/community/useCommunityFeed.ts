// ============================================================================
// useCommunityFeed — encapsulates CommunityFeed data lifecycle, cursor
// pagination, pull-to-refresh, optimistic likes, and moderation callbacks.
// ============================================================================

import { useCallback, useEffect, useMemo, useReducer, useRef } from 'react';
import type { PostSubmitResult } from '../../components/community/PostComposer';
import type { CommunityTopic } from '../../components/community/communityTopics';
import { showToast } from '../../components/ui/GlobalToast';
import {
  blockUser,
  createPost,
  deletePost,
  listFeedPosts,
  reportContent,
  toggleLike,
} from '../../services/community/communityService';
import type { FeedItem } from '../../services/community/types';
import { INITIAL_COMMUNITY_FEED_STATE, communityFeedReducer } from './communityFeedReducer';

const PAGE_LIMIT = 30;
const RATE_LIMIT_TOAST = 'הגעתם למגבלת הפרסום לשעה. נסו שוב מאוחר יותר.';

export function useCommunityFeed() {
  const [state, dispatch] = useReducer(communityFeedReducer, INITIAL_COMMUNITY_FEED_STATE);
  const requestIdRef = useRef(0);
  const loadingMoreRef = useRef(false);
  const sentinelRef = useRef<HTMLDivElement>(null);
  const postsRef = useRef<FeedItem[]>(state.posts);
  const activeTopicRef = useRef<CommunityTopic | null>(state.activeTopic);

  useEffect(() => {
    postsRef.current = state.posts;
  }, [state.posts]);

  useEffect(() => {
    activeTopicRef.current = state.activeTopic;
  }, [state.activeTopic]);

  const loading = state.status === 'loading';
  const error = state.status === 'error';

  const load = useCallback(async (topic: CommunityTopic | null, opts?: { silent?: boolean }) => {
    const reqId = ++requestIdRef.current;
    const silent = Boolean(opts?.silent);
    dispatch({ type: 'LOAD_START', silent });
    try {
      const items = await listFeedPosts({
        limit: PAGE_LIMIT,
        topic: topic ?? undefined,
        throwOnError: true,
      });
      if (reqId === requestIdRef.current) {
        dispatch({ type: 'LOAD_SUCCESS', posts: items, hasMore: items.length === PAGE_LIMIT });
      }
    } catch {
      if (reqId === requestIdRef.current) {
        if (silent) {
          showToast('לא ניתן לרענן את הפיד כרגע', 'error');
        } else {
          dispatch({ type: 'LOAD_ERROR' });
        }
      }
    }
  }, []);

  useEffect(() => {
    void load(state.activeTopic);
  }, [state.activeTopic, load]);

  const handleRefresh = useCallback(async () => {
    await load(state.activeTopic, { silent: true });
  }, [state.activeTopic, load]);

  const handleManualRefresh = useCallback(async () => {
    if (state.manualRefreshing || loading) return;
    dispatch({ type: 'SET_MANUAL_REFRESHING', refreshing: true });
    try {
      await load(state.activeTopic, { silent: true });
    } finally {
      dispatch({ type: 'SET_MANUAL_REFRESHING', refreshing: false });
    }
  }, [load, loading, state.activeTopic, state.manualRefreshing]);

  const loadMore = useCallback(async () => {
    const currentPosts = postsRef.current;
    const last = currentPosts[currentPosts.length - 1];
    if (loadingMoreRef.current || !last) return;

    const reqId = requestIdRef.current;
    loadingMoreRef.current = true;
    dispatch({ type: 'LOAD_MORE_START' });
    try {
      const page = await listFeedPosts({
        limit: PAGE_LIMIT,
        before: last.createdAt,
        topic: activeTopicRef.current ?? undefined,
        throwOnError: true,
      });
      if (reqId === requestIdRef.current) {
        dispatch({ type: 'LOAD_MORE_SUCCESS', page, hasMore: page.length === PAGE_LIMIT });
      }
    } catch {
      if (reqId === requestIdRef.current) {
        showToast('טעינת פוסטים נוספים נכשלה. נסו שוב.', 'error');
      }
    } finally {
      loadingMoreRef.current = false;
      dispatch({ type: 'LOAD_MORE_END' });
    }
  }, []);

  // Observe a sentinel near the list end and fetch the next page when it enters.
  useEffect(() => {
    if (!state.hasMore || loading || error) return;
    const node = sentinelRef.current;
    if (!node) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          void loadMore();
        }
      },
      { rootMargin: '200px' }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [state.hasMore, loading, error, loadMore]);

  const setActiveTopic = useCallback((topic: CommunityTopic | null) => {
    dispatch({ type: 'SET_TOPIC', topic });
  }, []);

  const handleCreate = useCallback(
    async (body: string, topic?: string | null): Promise<PostSubmitResult> => {
      const { post, error: err } = await createPost({
        body,
        ...(topic ? { topic } : {}),
      });
      if (err === 'rate_limited') {
        showToast(RATE_LIMIT_TOAST, 'info');
        return { ok: false, rateLimited: true };
      }
      if (err || !post) return { ok: false };
      if (!state.activeTopic || post.topic === state.activeTopic) {
        dispatch({ type: 'PREPEND_POST', post });
      } else {
        dispatch({ type: 'SET_TOPIC', topic: null });
      }
      showToast('הפוסט פורסם', 'success');
      return { ok: true };
    },
    [state.activeTopic]
  );

  const handleDeletePost = useCallback(async (postId: string) => {
    const { error: err } = await deletePost(postId);
    if (err) {
      showToast('מחיקת הפוסט נכשלה. נסו שוב.', 'error');
      return;
    }
    dispatch({ type: 'REMOVE_POST', postId });
    showToast('הפוסט נמחק', 'success');
  }, []);

  const handleLike = useCallback(async (postId: string) => {
    // Capture the pre-tap snapshot so a failed RPC restores the exact state.
    const snapshot = postsRef.current.find((p) => p.id === postId);
    if (!snapshot) return;

    dispatch({ type: 'TOGGLE_LIKE_OPTIMISTIC', postId });
    const nowLiked = await toggleLike(postId);
    if (nowLiked === null) {
      dispatch({ type: 'RESTORE_POST', post: snapshot });
    }
  }, []);

  const handleReport = useCallback(async (postId: string, reason: string) => {
    const { error: err } = await reportContent({ postId, reason });
    if (err) {
      showToast('הדיווח נכשל. נסו שוב.', 'error');
      return;
    }
    showToast('הדיווח התקבל', 'success');
  }, []);

  const handleBlock = useCallback(async (authorId: string) => {
    const { error: err } = await blockUser(authorId);
    if (err) {
      showToast('החסימה נכשלה. נסו שוב.', 'error');
      return;
    }
    dispatch({ type: 'HIDE_AUTHOR', authorId });
    showToast('המשתמש נחסם. התוכן שלו לא יוצג לכם.', 'success');
  }, []);

  const handleUserBlockedFromComments = useCallback((authorId: string) => {
    dispatch({ type: 'HIDE_AUTHOR', authorId });
  }, []);

  const handleCommentOpen = useCallback((postId: string) => {
    dispatch({ type: 'SET_OPEN_COMMENT_POST', postId });
  }, []);

  const handleCommentClose = useCallback(() => {
    dispatch({ type: 'SET_OPEN_COMMENT_POST', postId: null });
  }, []);

  const handleCommentAdded = useCallback((postId: string) => {
    dispatch({ type: 'ADJUST_COMMENT_COUNT', postId, delta: 1 });
  }, []);

  const handleCommentDeleted = useCallback((postId: string) => {
    dispatch({ type: 'ADJUST_COMMENT_COUNT', postId, delta: -1 });
  }, []);

  const handleCommentRateLimited = useCallback(() => {
    showToast(RATE_LIMIT_TOAST, 'info');
  }, []);

  const visiblePosts = useMemo(
    () => state.posts.filter((p) => !state.hiddenAuthorIds.has(p.authorId)),
    [state.posts, state.hiddenAuthorIds]
  );

  const totalComments = useMemo(
    () => visiblePosts.reduce((sum, p) => sum + p.commentCount, 0),
    [visiblePosts]
  );

  const retryLoad = useCallback(() => {
    void load(state.activeTopic);
  }, [load, state.activeTopic]);

  return {
    activeTopic: state.activeTopic,
    loading,
    error,
    manualRefreshing: state.manualRefreshing,
    loadingMore: state.loadingMore,
    hasMore: state.hasMore,
    openCommentPostId: state.openCommentPostId,
    visiblePosts,
    totalComments,
    sentinelRef,
    setActiveTopic,
    retryLoad,
    handleRefresh,
    handleManualRefresh,
    loadMore,
    handleCreate,
    handleDeletePost,
    handleLike,
    handleReport,
    handleBlock,
    handleUserBlockedFromComments,
    handleCommentOpen,
    handleCommentClose,
    handleCommentAdded,
    handleCommentDeleted,
    handleCommentRateLimited,
  };
}
