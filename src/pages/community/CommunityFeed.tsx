// ============================================================================
// CommunityFeed — /community (authed)
// Composer at top, paginated PostCard list. All 4 UI states.
// Fresh Steel / Obsidian. RTL Hebrew-first.
// ============================================================================

import { CloudOff, Loader2, RefreshCw } from 'lucide-react';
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
import { useReducedMotion } from '../../hooks/useReducedMotion';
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

// ── Skeleton card — mirrors PostCard's athletic hierarchy ─────────────────────
function PostSkeleton() {
  return (
    <div
      aria-hidden="true"
      style={{
        background: 'var(--fs-surface)',
        borderRadius: 'var(--radius-asymmetric)',
        border: '1px solid var(--color-border)',
        boxShadow: 'var(--shadow-card)',
        paddingBlock: 14,
        paddingInline: 16,
        display: 'flex',
        flexDirection: 'column',
        gap: 10,
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <SkeletonBox width={96} height={13} borderRadius="sm" />
          <SkeletonBox width={58} height={10} borderRadius="sm" />
        </div>
        <SkeletonBox width={28} height={28} borderRadius="full" />
      </div>
      <SkeletonBox width={58} height={20} borderRadius="full" />
      <SkeletonBox width="100%" height={14} borderRadius="sm" />
      <SkeletonBox width="78%" height={14} borderRadius="sm" />
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 12,
          borderBlockStart: '1px solid var(--color-border)',
          paddingBlockStart: 10,
          marginBlockStart: 2,
        }}
      >
        <SkeletonBox width={46} height={20} borderRadius="sm" />
        <SkeletonBox width={46} height={20} borderRadius="sm" />
      </div>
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
        paddingBlock: 36,
        paddingInline: 24,
        textAlign: 'center',
        background: 'var(--fs-surface)',
        borderRadius: 'var(--radius-asymmetric)',
        border: '1px solid var(--color-border)',
        boxShadow: 'var(--shadow-card)',
      }}
    >
      <div
        aria-hidden="true"
        style={{
          width: 52,
          height: 52,
          borderRadius: 'var(--radius-full)',
          background: 'var(--color-error-muted)',
          color: 'var(--color-error-fg)',
          display: 'grid',
          placeItems: 'center',
        }}
      >
        <CloudOff size={24} strokeWidth={1.85} />
      </div>
      <div style={{ display: 'grid', gap: 4, maxWidth: 280 }}>
        <h2
          style={{
            margin: 0,
            fontFamily: 'var(--font-display)',
            fontSize: 18,
            fontWeight: 600,
            letterSpacing: '-0.02em',
            color: 'var(--fs-ink)',
          }}
        >
          לא ניתן לטעון את הפיד כרגע
        </h2>
        <p
          style={{
            margin: 0,
            fontFamily: 'var(--font-body)',
            fontSize: 14,
            lineHeight: 1.5,
            color: 'var(--fs-muted)',
          }}
        >
          בדקו את החיבור לאינטרנט ונסו שוב.
        </p>
      </div>
      <button
        type="button"
        onClick={onRetry}
        className="focus-ring inline-flex items-center justify-center gap-2 transition-[transform,opacity] duration-150 active:scale-[0.98] motion-reduce:active:scale-100 [@media(hover:hover)_and_(pointer:fine)]:hover:opacity-90"
        style={{
          minHeight: 44,
          minWidth: 128,
          paddingBlock: 10,
          paddingInline: 22,
          background: 'var(--btn-primary-bg)',
          color: 'var(--btn-primary-text)',
          border: '1px solid transparent',
          borderRadius: 'var(--radius-full)',
          fontFamily: 'var(--font-body)',
          fontSize: 14,
          fontWeight: 700,
          whiteSpace: 'nowrap',
          cursor: 'pointer',
        }}
      >
        <RefreshCw size={15} aria-hidden="true" />
        נסו שוב
      </button>
    </div>
  );
}

// ── Main page ─────────────────────────────────────────────────────────────────
export default function CommunityFeed() {
  const { user } = useAuth();
  const reducedMotion = useReducedMotion();
  const currentUserId = user?.id ?? null;

  const [posts, setPosts] = useState<FeedItem[]>([]);
  const [activeTopic, setActiveTopic] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [manualRefreshing, setManualRefreshing] = useState(false);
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

  const handleManualRefresh = useCallback(async () => {
    if (manualRefreshing || loading) return;
    setManualRefreshing(true);
    try {
      await load(activeTopic, { silent: true });
    } finally {
      setManualRefreshing(false);
    }
  }, [activeTopic, load, loading, manualRefreshing]);

  const { isPulling, isRefreshing, pullDistance, threshold, handlers } = usePullToRefresh({
    onRefresh: handleRefresh,
  });

  // ── Load more (cursor pagination) ──────────────────────────────────────────
  const loadMore = useCallback(async () => {
    if (loadingMoreRef.current) return;
    const last = posts[posts.length - 1];
    if (!last) return;
    const reqId = requestIdRef.current;
    loadingMoreRef.current = true;
    setLoadingMore(true);
    try {
      const page = await listFeedPosts({
        limit: PAGE_LIMIT,
        before: last.createdAt,
        topic: activeTopic ?? undefined,
        throwOnError: true,
      });
      if (reqId !== requestIdRef.current) return;
      setPosts((prev) => [...prev, ...page]);
      setHasMore(page.length === PAGE_LIMIT);
    } catch {
      if (reqId !== requestIdRef.current) return;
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

  const totalComments = useMemo(
    () => visiblePosts.reduce((sum, p) => sum + p.commentCount, 0),
    [visiblePosts]
  );

  const focusComposer = useCallback(() => {
    const el = document.getElementById('community-post-body');
    el?.focus();
    el?.scrollIntoView?.({ block: 'center', behavior: reducedMotion ? 'auto' : 'smooth' });
  }, [reducedMotion]);

  const pullArmed = pullDistance > threshold;

  const headerEyebrow =
    !loading && !error && visiblePosts.length > 0 ? (
      <>
        {visiblePosts.length === 1 && !hasMore ? (
          <>
            פוסט{' '}
            <span dir="ltr" className="kinetic-number">
              1
            </span>
          </>
        ) : (
          <>
            <span dir="ltr" className="kinetic-number">
              {visiblePosts.length}
              {hasMore ? '+' : ''}
            </span>{' '}
            פוסטים
          </>
        )}
        {totalComments > 0 && (
          <>
            {' · '}
            {totalComments === 1 ? (
              <>
                תגובה{' '}
                <span dir="ltr" className="kinetic-number">
                  1
                </span>
              </>
            ) : (
              <>
                <span dir="ltr" className="kinetic-number">
                  {totalComments}
                </span>{' '}
                תגובות
              </>
            )}
          </>
        )}
        {activeTopic ? ` · ${activeTopic}` : ''}
      </>
    ) : activeTopic ? (
      `נושא: ${activeTopic}`
    ) : (
      'שיתופים, שיאים ושאלות'
    );

  return (
    <div
      dir="rtl"
      lang="he"
      className="min-h-screen min-h-[100dvh]"
      {...handlers}
      style={{
        background: 'var(--fs-bg)',
        paddingBlockEnd: 'max(7rem, calc(4rem + var(--safe-block-end)))',
      }}
    >
      {/* Sticky header */}
      <PageHeader
        title="קהילה"
        size="large"
        eyebrow={headerEyebrow}
        action={
          <button
            type="button"
            onClick={() => void handleManualRefresh()}
            disabled={manualRefreshing || loading}
            aria-label="רענון פיד"
            title="רענון פיד"
            className="focus-ring inline-flex items-center justify-center rounded-full transition-[background-color,border-color,transform] duration-150 active:scale-[0.98] motion-reduce:active:scale-100 disabled:active:scale-100 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-[var(--color-surface-hover)]"
            style={{
              width: 44,
              height: 44,
              minWidth: 44,
              minHeight: 44,
              background: 'var(--fs-surface)',
              border: '1px solid var(--color-border-strong)',
              color: 'var(--fs-ink)',
              cursor: manualRefreshing || loading ? 'wait' : 'pointer',
              opacity: loading ? 0.55 : 1,
            }}
          >
            <RefreshCw
              size={17}
              strokeWidth={2}
              aria-hidden="true"
              className={manualRefreshing ? 'animate-spin motion-reduce:animate-none' : undefined}
            />
          </button>
        }
      />

      {/* Content — <div> rather than nested <main> (AppShell owns the single <main> landmark) */}
      <div
        className="page-shell page-shell--reading"
        style={{
          paddingBlockStart: 16,
          display: 'flex',
          flexDirection: 'column',
          gap: 14,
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
              paddingBlock: 6,
              paddingInline: 0,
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
              <RefreshCw
                size={15}
                aria-hidden="true"
                style={
                  reducedMotion
                    ? undefined
                    : {
                        transform: `rotate(${Math.min(180, Math.round((pullDistance / Math.max(threshold, 1)) * 180))}deg)`,
                      }
                }
              />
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
            scrollbarWidth: 'none',
            paddingBlock: 4,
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
                className={`focus-ring active:scale-[0.98] motion-reduce:active:scale-100 ${active ? '' : '[@media(hover:hover)_and_(pointer:fine)]:hover:bg-[var(--color-surface-hover)]'}`}
                style={{
                  flexShrink: 0,
                  minWidth: 44,
                  minHeight: 44,
                  paddingBlock: 0,
                  paddingInline: 16,
                  borderRadius: 'var(--radius-full)',
                  border: active
                    ? '2px solid var(--fs-accent)'
                    : '1px solid var(--color-border-strong)',
                  background: active ? 'var(--nav-pill-bg)' : 'var(--fs-surface)',
                  color: active ? 'var(--nav-pill-text)' : 'var(--fs-ink)',
                  fontFamily: 'var(--font-body)',
                  fontSize: 13,
                  fontWeight: active ? 700 : 600,
                  cursor: 'pointer',
                  whiteSpace: 'nowrap',
                  transition:
                    'background-color 150ms ease, color 150ms ease, border-color 150ms ease, transform 120ms var(--ease-out)',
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
            role="status"
            aria-busy="true"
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
          <div
            role="status"
            style={{
              background: 'var(--fs-surface)',
              borderRadius: 'var(--radius-asymmetric)',
              border: '1px solid var(--color-border)',
              boxShadow: 'var(--shadow-card)',
            }}
          >
            <EmptyState
              illustration="feed"
              title={activeTopic ? `אין עדיין פוסטים בנושא "${activeTopic}"` : 'עדיין אין פוסטים'}
              description={
                activeTopic
                  ? 'אפשר לפרסם את הפוסט הראשון בנושא הזה או לעבור לכל הפוסטים.'
                  : 'היו הראשונים לשתף — כתבו פוסט למעלה והתחילו את השיחה.'
              }
              action={
                activeTopic
                  ? { label: 'הצגת כל הפוסטים', onClick: () => setActiveTopic(null) }
                  : { label: 'כתיבת פוסט ראשון', onClick: focusComposer }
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
                  className="focus-ring inline-flex items-center justify-center gap-2 transition-[background-color,border-color,transform] duration-150 active:scale-[0.98] motion-reduce:active:scale-100 disabled:active:scale-100 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-[var(--color-surface-hover)]"
                  style={{
                    alignSelf: 'center',
                    minWidth: 128,
                    minHeight: 44,
                    paddingBlock: 10,
                    paddingInline: 24,
                    background: 'var(--fs-surface)',
                    color: 'var(--fs-ink)',
                    border: '1px solid var(--color-border-strong)',
                    borderRadius: 'var(--radius-full)',
                    boxShadow: 'var(--shadow-card)',
                    fontFamily: 'var(--font-body)',
                    fontSize: 14,
                    fontWeight: 700,
                    whiteSpace: 'nowrap',
                    cursor: loadingMore ? 'wait' : 'pointer',
                  }}
                >
                  {loadingMore && (
                    <Loader2
                      size={15}
                      aria-hidden="true"
                      className="animate-spin motion-reduce:animate-none"
                    />
                  )}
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
