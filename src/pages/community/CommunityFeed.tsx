// ============================================================================
// CommunityFeed — /community (authed)
// Composer at top, paginated PostCard list. All 4 UI states.
// Fresh Steel / Obsidian. RTL Hebrew-first.
// ============================================================================

import { Loader2 } from 'lucide-react';
import { useCallback, useMemo } from 'react';
import { CommentSheet } from '../../components/community/CommentSheet';
import { PostCard } from '../../components/community/PostCard';
import { PostComposer } from '../../components/community/PostComposer';
import PageHeader from '../../components/ui/PageHeader';
import { useAuth } from '../../contexts/AuthContext';
import { usePullToRefresh } from '../../hooks/usePullToRefresh';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import {
  FeedEmptyState,
  FeedErrorState,
  FeedHeaderEyebrow,
  FeedRefreshButton,
  PostSkeleton,
  PullToRefreshIndicator,
  TopicFilterStrip,
} from './CommunityFeedStates';
import { useCommunityFeed } from './useCommunityFeed';

export default function CommunityFeed() {
  const { user } = useAuth();
  const reducedMotion = useReducedMotion();
  const currentUserId = user?.id ?? null;

  const {
    activeTopic,
    loading,
    error,
    manualRefreshing,
    loadingMore,
    hasMore,
    openCommentPostId,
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
  } = useCommunityFeed();

  const { isPulling, isRefreshing, pullDistance, threshold, handlers } = usePullToRefresh({
    onRefresh: handleRefresh,
  });

  const focusComposer = useCallback(() => {
    const el = document.getElementById('community-post-body');
    el?.focus();
    el?.scrollIntoView?.({ block: 'center', behavior: reducedMotion ? 'auto' : 'smooth' });
  }, [reducedMotion]);

  const resetTopic = useCallback(() => {
    setActiveTopic(null);
  }, [setActiveTopic]);

  const onRefreshClick = useCallback(() => {
    void handleManualRefresh();
  }, [handleManualRefresh]);

  const headerEyebrow = useMemo(
    () => (
      <FeedHeaderEyebrow
        loading={loading}
        error={error}
        postCount={visiblePosts.length}
        hasMore={hasMore}
        totalComments={totalComments}
        activeTopic={activeTopic}
      />
    ),
    [activeTopic, error, hasMore, loading, totalComments, visiblePosts.length]
  );

  const headerAction = useMemo(
    () => (
      <FeedRefreshButton
        loading={loading}
        manualRefreshing={manualRefreshing}
        onRefresh={onRefreshClick}
      />
    ),
    [loading, manualRefreshing, onRefreshClick]
  );

  return (
    <div
      dir="rtl"
      lang="he"
      className="min-h-screen min-h-[100dvh] bg-fs-bg pb-[max(7rem,calc(4rem+var(--safe-block-end)))]"
      {...handlers}
    >
      {/* Sticky header */}
      <PageHeader title="קהילה" size="large" eyebrow={headerEyebrow} action={headerAction} />

      {/* Content — <div> rather than nested <main> (AppShell owns the single <main> landmark) */}
      <div className="page-shell page-shell--reading flex flex-col gap-3.5 pt-4 pb-24">
        {(isPulling || isRefreshing) && (
          <PullToRefreshIndicator
            isRefreshing={isRefreshing}
            pullDistance={pullDistance}
            threshold={threshold}
            reducedMotion={reducedMotion}
          />
        )}

        {/* Composer — always visible */}
        <PostComposer onSubmit={handleCreate} />

        {/* Topic filter strip */}
        <TopicFilterStrip activeTopic={activeTopic} onSelectTopic={setActiveTopic} />

        {/* Feed states */}
        {loading ? (
          <output aria-busy="true" aria-label="טוען פוסטים" className="flex flex-col gap-3">
            <PostSkeleton />
            <PostSkeleton />
            <PostSkeleton />
          </output>
        ) : error ? (
          <FeedErrorState onRetry={retryLoad} />
        ) : visiblePosts.length === 0 ? (
          <FeedEmptyState
            activeTopic={activeTopic}
            onResetTopic={resetTopic}
            onFocusComposer={focusComposer}
          />
        ) : (
          <section aria-label="פוסטים בקהילה" className="flex flex-col gap-3">
            {visiblePosts.map((post) => (
              // content-visibility:auto lets the browser skip layout/paint for
              // offscreen cards (cheap virtualization, no new dependency).
              // contain-intrinsic-size reserves an estimated height so the
              // scrollbar stays stable. RTL-safe and a11y-neutral.
              <div
                key={post.id}
                className="[content-visibility:auto] [contain-intrinsic-size:0_320px]"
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
                <div ref={sentinelRef} aria-hidden="true" className="h-px" />
                <button
                  type="button"
                  onClick={() => void loadMore()}
                  disabled={loadingMore}
                  aria-busy={loadingMore}
                  className={[
                    'focus-ring self-center inline-flex min-h-[44px] min-w-[128px] items-center justify-center gap-2 rounded-full border border-[var(--color-border-strong)] bg-fs-surface px-6 py-2.5 font-sans text-[14px] font-bold whitespace-nowrap text-fs-ink shadow-card transition-[background-color,border-color,transform] duration-150 active:scale-[0.98] motion-reduce:active:scale-100 disabled:active:scale-100 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-surface-hover',
                    loadingMore ? 'cursor-wait' : 'cursor-pointer',
                  ].join(' ')}
                >
                  {loadingMore && (
                    <Loader2
                      size={15}
                      aria-hidden="true"
                      className="animate-spin motion-reduce:animate-none"
                    />
                  )}
                  <span>{loadingMore ? 'טוען…' : 'הצגת עוד'}</span>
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
        onClose={handleCommentClose}
        currentUserId={currentUserId}
        onCommentAdded={handleCommentAdded}
        onCommentDeleted={handleCommentDeleted}
        onUserBlocked={handleUserBlockedFromComments}
        onRateLimited={handleCommentRateLimited}
      />
    </div>
  );
}
