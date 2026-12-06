// ============================================================================
// CommunityFeed — /community (authed)
// Composer at top, paginated PostCard list. All 4 UI states.
// Fresh Steel / Obsidian. RTL Hebrew-first.
// ============================================================================

import { Loader2, RefreshCw } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CommentSheet } from '../../components/community/CommentSheet';
import { PostCard } from '../../components/community/PostCard';
import {
  POST_TOPICS,
  PostComposer,
  type PostSubmitResult,
} from '../../components/community/PostComposer';
import EmptyState from '../../components/ui/EmptyState';
import { showToast } from '../../components/ui/GlobalToast';
import PageHeader from '../../components/ui/PageHeader';
import { SkeletonBox } from '../../components/ui/SkeletonLoader';
import { useAuth } from '../../contexts/AuthContext';
import { usePullToRefresh } from '../../hooks/usePullToRefresh';
import {
  blockUser,
  createPost,
  deletePost,
  listFeedPosts,
  reportContent,
  toggleLike,
} from '../../services/community/communityService';
import type { FeedItem } from '../../services/community/types';

const PAGE_LIMIT = 30;
const RATE_LIMIT_TOAST = 'הגעתם למגבלת הפרסום לשעה. נסו שוב מאוחר יותר.';

const TOPIC_FILTERS: ReadonlyArray<{ id: string | null; label: string }> = [
  { id: null, label: 'הכל' },
  ...POST_TOPICS.map((t) => ({ id: t, label: t })),
];

// ── Skeleton card ─────────────────────────────────────────────────────────────
function PostSkeleton() {
  return (
    <div
      aria-hidden="true"
      style={{
        background: 'var(--fs-surface)',
        borderRadius: 'var(--radius-asymmetric)',
        border: '1px solid var(--fs-surface-2)',
        padding: '14px 16px',
        display: 'flex',
        flexDirection: 'column',
        gap: 10,
      }}
    >
      <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
        <SkeletonBox width={80} height={12} borderRadius="sm" />
        <SkeletonBox width={48} height={10} borderRadius="sm" />
      </div>
      <SkeletonBox width="100%" height={14} borderRadius="sm" />
      <SkeletonBox width="75%" height={14} borderRadius="sm" />
    </div>
  );
}

// ── Error state ───────────────────────────────────────────────────────────────
function ErrorState({ onRetry }: { onRetry: () => void }) {
  return (
    <div
      role="alert"
      style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        gap: 12,
        padding: '48px 24px',
        textAlign: 'center',
      }}
    >
      <p
        style={{
          margin: 0,
          fontFamily: 'var(--font-body)',
          fontSize: 15,
          color: 'var(--color-error-fg)',
        }}
      >
        לא ניתן לטעון את הפיד כרגע.
      </p>
      <button
        type="button"
        onClick={onRetry}
        className="focus-ring"
        style={{
          padding: '10px 20px',
          background: 'var(--fs-accent)',
          color: 'var(--color-ink-on-accent)',
          border: 'none',
          borderRadius: 10,
          fontFamily: 'var(--font-body)',
          fontSize: 14,
          fontWeight: 700,
          cursor: 'pointer',
          minHeight: 44,
        }}
      >
        נסו שוב
      </button>
    </div>
  );
}

// ── Main page ─────────────────────────────────────────────────────────────────
export default function CommunityFeed() {
  const { user } = useAuth();
  const currentUserId = user?.id ?? null;

  const [posts, setPosts] = useState<FeedItem[]>([]);
  const [activeTopic, setActiveTopic] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [error, setError] = useState(false);
  // ids of posts/authors hidden client-side after block (complement to RLS)
  const [hiddenAuthorIds, setHiddenAuthorIds] = useState<Set<string>>(new Set());
  const requestIdRef = useRef(0);
  const loadingMoreRef = useRef(false);
  const sentinelRef = useRef<HTMLDivElement>(null);

  const load = useCallback(async (topic: string | null, opts?: { silent?: boolean }) => {
    const reqId = ++requestIdRef.current;
    setError(false);
    if (!opts?.silent) setLoading(true);
    try {
      const items = await listFeedPosts({
        limit: PAGE_LIMIT,
        topic: topic ?? undefined,
        throwOnError: true,
      });
      if (reqId !== requestIdRef.current) return;
      setPosts(items);
      setHasMore(items.length === PAGE_LIMIT);
    } catch {
      if (reqId !== requestIdRef.current) return;
      if (opts?.silent) {
        showToast('לא ניתן לרענן את הפיד כרגע', 'error');
      } else {
        setError(true);
      }
    } finally {
      if (reqId === requestIdRef.current && !opts?.silent) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    void load(activeTopic);
  }, [activeTopic, load]);

  const handleRefresh = useCallback(async () => {
    await load(activeTopic, { silent: true });
  }, [activeTopic, load]);

  const { isPulling, isRefreshing, pullDistance, threshold, handlers } = usePullToRefresh({
    onRefresh: handleRefresh,
  });

  // ── Load more (cursor pagination) ──────────────────────────────────────────
  const loadMore = useCallback(async () => {
    if (loadingMoreRef.current) return;
    const last = posts[posts.length - 1];
    if (!last) return;
    loadingMoreRef.current = true;
    setLoadingMore(true);
    try {
      const page = await listFeedPosts({
        limit: PAGE_LIMIT,
        before: last.createdAt,
        topic: activeTopic ?? undefined,
        throwOnError: true,
      });
      setPosts((prev) => [...prev, ...page]);
      setHasMore(page.length === PAGE_LIMIT);
    } catch {
      showToast('טעינת פוסטים נוספים נכשלה. נסו שוב.', 'error');
    } finally {
      loadingMoreRef.current = false;
      setLoadingMore(false);
    }
  }, [posts, activeTopic]);

  // Observe a sentinel near the list end and fetch the next page when it enters.
  useEffect(() => {
    if (!hasMore || loading || error) return;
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
  }, [hasMore, loading, error, loadMore]);

  // ── Composer ──────────────────────────────────────────────────────────────
  // Returns an outcome the composer reacts to: success clears the draft, a
  // rate-limit keeps the draft (we surface the friendly toast here), and a
  // generic failure lets the composer show its inline error.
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
      if (!activeTopic || post.topic === activeTopic) {
        setPosts((prev) => [post, ...prev]);
      } else {
        setActiveTopic(null);
      }
      showToast('הפוסט פורסם', 'success');
      return { ok: true };
    },
    [activeTopic]
  );

  // ── Delete own post ───────────────────────────────────────────────────────
  const handleDeletePost = useCallback(async (postId: string) => {
    const { error: err } = await deletePost(postId);
    if (err) {
      showToast('מחיקת הפוסט נכשלה. נסו שוב.', 'error');
      return;
    }
    setPosts((prev) => prev.filter((p) => p.id !== postId));
    showToast('הפוסט נמחק', 'success');
  }, []);

  // ── Like (optimistic) ─────────────────────────────────────────────────────
  const handleLike = useCallback(
    async (postId: string) => {
      // Capture the original post snapshot up front so a failed toggle restores the
      // exact pre-tap state — robust against rapid double-tap stale-closure reverts.
      const snapshot = posts.find((p) => p.id === postId);
      if (!snapshot) return;

      // Optimistic update
      setPosts((prev) =>
        prev.map((p) =>
          p.id === postId
            ? {
                ...p,
                likedByMe: !p.likedByMe,
                likeCount: p.likedByMe ? Math.max(0, p.likeCount - 1) : p.likeCount + 1,
              }
            : p
        )
      );
      const nowLiked = await toggleLike(postId);
      if (nowLiked === null) {
        // RPC failed — restore the captured snapshot exactly.
        setPosts((prev) => prev.map((p) => (p.id === postId ? snapshot : p)));
      }
    },
    [posts]
  );

  // ── Report ────────────────────────────────────────────────────────────────
  // Called by PostCard after the user picks a reason in ReportReasonSheet.
  const handleReport = useCallback(async (postId: string, reason: string) => {
    const { error: err } = await reportContent({ postId, reason });
    if (err) {
      showToast('הדיווח נכשל. נסו שוב.', 'error');
      return;
    }
    showToast('הדיווח התקבל', 'success');
  }, []);

  // ── Block ─────────────────────────────────────────────────────────────────
  const handleBlock = useCallback(async (authorId: string) => {
    const { error: err } = await blockUser(authorId);
    if (err) {
      showToast('החסימה נכשלה. נסו שוב.', 'error');
      return;
    }
    setHiddenAuthorIds((prev) => new Set([...prev, authorId]));
    showToast('המשתמש נחסם. התוכן שלו לא יוצג לכם.', 'success');
  }, []);

  const handleUserBlockedFromComments = useCallback((authorId: string) => {
    setHiddenAuthorIds((prev) => new Set([...prev, authorId]));
  }, []);

  // ── Comment sheet ─────────────────────────────────────────────────────────
  const [openCommentPostId, setOpenCommentPostId] = useState<string | null>(null);

  const handleCommentOpen = useCallback((postId: string) => {
    setOpenCommentPostId(postId);
  }, []);

  // Keep the post's comment count fresh after a successful comment add/delete.
  const handleCommentAdded = useCallback((postId: string) => {
    setPosts((prev) =>
      prev.map((p) => (p.id === postId ? { ...p, commentCount: p.commentCount + 1 } : p))
    );
  }, []);

  const handleCommentDeleted = useCallback((postId: string) => {
    setPosts((prev) =>
      prev.map((p) =>
        p.id === postId ? { ...p, commentCount: Math.max(0, p.commentCount - 1) } : p
      )
    );
  }, []);

  // Comment composer hit the hourly limit — same friendly toast as posts.
  const handleCommentRateLimited = useCallback(() => {
    showToast(RATE_LIMIT_TOAST, 'info');
  }, []);

  // ── Filtered feed (client-side block complement to RLS) ───────────────────
  const visiblePosts = useMemo(
    () => posts.filter((p) => !hiddenAuthorIds.has(p.authorId)),
    [posts, hiddenAuthorIds]
  );

  const pullArmed = pullDistance > threshold;

  return (
    <div
      dir="rtl"
      {...handlers}
      style={{
        background: 'var(--fs-bg)',
        minHeight: '100dvh',
        paddingBottom: 'max(7rem, calc(4rem + env(safe-area-inset-bottom)))',
      }}
    >
      {/* Sticky header */}
      <PageHeader title="קהילה" size="large" />

      {/* Content — <div> rather than nested <main> (AppShell owns the single <main> landmark) */}
      <div
        className="page-shell page-shell--reading"
        style={{
          paddingTop: 16,
          display: 'flex',
          flexDirection: 'column',
          gap: 12,
        }}
      >
        {/* Pull-to-refresh indicator */}
        {(isPulling || isRefreshing) && (
          <div
            role="status"
            aria-live="polite"
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 8,
              padding: '6px 0',
              fontFamily: 'var(--font-body)',
              fontSize: 12,
              fontWeight: 600,
              color: isRefreshing || pullArmed ? 'var(--fs-accent-text)' : 'var(--fs-muted)',
            }}
          >
            {isRefreshing ? (
              <Loader2
                size={15}
                aria-hidden="true"
                className="animate-spin motion-reduce:animate-none"
              />
            ) : (
              <RefreshCw size={15} aria-hidden="true" />
            )}
            <span>
              {isRefreshing ? 'מרענן פיד…' : pullArmed ? 'שחררו לרענון' : 'משכו למטה לרענון'}
            </span>
          </div>
        )}

        {/* Composer — always visible */}
        <PostComposer onSubmit={handleCreate} />

        {/* Topic filter strip */}
        <div
          role="group"
          aria-label="סינון פוסטים לפי נושא"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            overflowX: 'auto',
            paddingBottom: 2,
          }}
        >
          {TOPIC_FILTERS.map((topic) => {
            const active = activeTopic === topic.id;
            return (
              <button
                key={topic.label}
                type="button"
                aria-pressed={active}
                onClick={() => setActiveTopic(topic.id)}
                className="focus-ring active:scale-[0.98]"
                style={{
                  flexShrink: 0,
                  minHeight: 44,
                  padding: '0 14px',
                  borderRadius: 999,
                  border: active ? '2px solid var(--fs-accent)' : '1px solid var(--fs-surface-2)',
                  background: active ? 'var(--nav-pill-bg)' : 'var(--fs-surface)',
                  color: active ? 'var(--nav-pill-text)' : 'var(--fs-ink)',
                  fontFamily: 'var(--font-body)',
                  fontSize: 13,
                  fontWeight: active ? 700 : 500,
                  cursor: 'pointer',
                  whiteSpace: 'nowrap',
                }}
              >
                {topic.label}
              </button>
            );
          })}
        </div>

        {/* Feed states */}
        {loading ? (
          <section
            aria-label="טוען פוסטים"
            style={{ display: 'flex', flexDirection: 'column', gap: 12 }}
          >
            <PostSkeleton />
            <PostSkeleton />
            <PostSkeleton />
          </section>
        ) : error ? (
          <ErrorState onRetry={() => void load(activeTopic)} />
        ) : visiblePosts.length === 0 ? (
          <div role="status">
            <EmptyState
              illustration="feed"
              title={activeTopic ? `אין עדיין פוסטים בנושא "${activeTopic}"` : 'עדיין אין פוסטים'}
              description={
                activeTopic
                  ? 'אפשר לפרסם את הפוסט הראשון בנושא הזה או לעבור להכל.'
                  : 'היו הראשונים לשתף — כתבו פוסט למעלה והתחילו את השיחה.'
              }
              action={
                activeTopic
                  ? { label: 'הצגת כל הפוסטים', onClick: () => setActiveTopic(null) }
                  : undefined
              }
            />
          </div>
        ) : (
          <section
            aria-label="פוסטים בקהילה"
            style={{ display: 'flex', flexDirection: 'column', gap: 12 }}
          >
            {visiblePosts.map((post) => (
              // content-visibility:auto lets the browser skip layout/paint for
              // offscreen cards (cheap virtualization, no new dependency).
              // contain-intrinsic-size reserves an estimated height so the
              // scrollbar stays stable. RTL-safe and a11y-neutral.
              <div
                key={post.id}
                style={{
                  contentVisibility: 'auto',
                  containIntrinsicSize: '0 320px',
                }}
              >
                <PostCard
                  post={post}
                  currentUserId={currentUserId}
                  onLike={handleLike}
                  onReport={handleReport}
                  onBlock={handleBlock}
                  onDelete={handleDeletePost}
                  onCommentOpen={handleCommentOpen}
                />
              </div>
            ))}

            {/* Load-more: IntersectionObserver sentinel + accessible button fallback */}
            {hasMore && (
              <>
                <div ref={sentinelRef} aria-hidden="true" style={{ height: 1 }} />
                <button
                  type="button"
                  onClick={() => void loadMore()}
                  disabled={loadingMore}
                  className="focus-ring"
                  style={{
                    alignSelf: 'center',
                    padding: '10px 20px',
                    background: 'var(--fs-surface)',
                    color: 'var(--fs-ink)',
                    border: '1px solid var(--fs-surface-2)',
                    borderRadius: 10,
                    fontFamily: 'var(--font-body)',
                    fontSize: 14,
                    fontWeight: 700,
                    cursor: loadingMore ? 'wait' : 'pointer',
                    minHeight: 44,
                  }}
                >
                  {loadingMore ? 'טוען…' : 'הצגת עוד'}
                </button>
              </>
            )}
          </section>
        )}
      </div>

      {/* Comment sheet */}
      <CommentSheet
        postId={openCommentPostId}
        isOpen={openCommentPostId !== null}
        onClose={() => setOpenCommentPostId(null)}
        currentUserId={currentUserId}
        onCommentAdded={handleCommentAdded}
        onCommentDeleted={handleCommentDeleted}
        onUserBlocked={handleUserBlockedFromComments}
        onRateLimited={handleCommentRateLimited}
      />
    </div>
  );
}
