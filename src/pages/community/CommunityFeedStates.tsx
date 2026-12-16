// ============================================================================
// CommunityFeedStates — presentational building blocks for CommunityFeed:
// header eyebrow & refresh action, pull-to-refresh indicator, topic filter
// strip, skeleton card, error state, and empty state.
// Fresh Steel / Obsidian / HC 4-state parity. RTL Hebrew-first.
// ============================================================================

import { CloudOff, Loader2, RefreshCw } from 'lucide-react';
import { useId } from 'react';
import {
  COMMUNITY_TOPIC_FILTERS,
  type CommunityTopic,
} from '../../components/community/communityTopics';
import { SkeletonBox } from '../../components/ui/SkeletonLoader';

// ── Header eyebrow ────────────────────────────────────────────────────────────

interface FeedHeaderEyebrowProps {
  loading: boolean;
  error: boolean;
  postCount: number;
  hasMore: boolean;
  totalComments: number;
  activeTopic: CommunityTopic | null;
}

export function FeedHeaderEyebrow({
  loading,
  error,
  postCount,
  hasMore,
  totalComments,
  activeTopic,
}: FeedHeaderEyebrowProps) {
  if (!loading && !error && postCount > 0) {
    return (
      <>
        {postCount === 1 && !hasMore ? (
          <>
            פוסט{' '}
            <span dir="ltr" className="kinetic-number">
              1
            </span>
          </>
        ) : (
          <>
            <span dir="ltr" className="kinetic-number">
              {postCount}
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
    );
  }

  if (activeTopic) {
    return <>נושא: {activeTopic}</>;
  }

  return <>שיתופים, שיאים ושאלות</>;
}

// ── Header refresh button ─────────────────────────────────────────────────────

interface FeedRefreshButtonProps {
  loading: boolean;
  manualRefreshing: boolean;
  onRefresh: () => void;
}

export function FeedRefreshButton({
  loading,
  manualRefreshing,
  onRefresh,
}: FeedRefreshButtonProps) {
  const isBusy = manualRefreshing || loading;
  return (
    <button
      type="button"
      onClick={onRefresh}
      disabled={isBusy}
      aria-label="רענון פיד"
      aria-busy={manualRefreshing}
      title="רענון פיד"
      className={[
        'focus-ring inline-flex size-11 min-h-[44px] min-w-[44px] items-center justify-center rounded-full border border-[var(--color-border-strong)] bg-fs-surface text-fs-ink transition-[background-color,border-color,transform] duration-150 active:scale-[0.98] motion-reduce:active:scale-100 disabled:active:scale-100 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-surface-hover',
        isBusy ? 'cursor-wait' : 'cursor-pointer',
        loading ? 'opacity-55' : 'opacity-100',
      ].join(' ')}
    >
      <RefreshCw
        size={17}
        strokeWidth={2}
        aria-hidden="true"
        className={manualRefreshing ? 'animate-spin motion-reduce:animate-none' : undefined}
      />
    </button>
  );
}

// ── Pull-to-refresh indicator ─────────────────────────────────────────────────

interface PullToRefreshIndicatorProps {
  isRefreshing: boolean;
  pullDistance: number;
  threshold: number;
  reducedMotion: boolean;
}

export function PullToRefreshIndicator({
  isRefreshing,
  pullDistance,
  threshold,
  reducedMotion,
}: PullToRefreshIndicatorProps) {
  const pullArmed = pullDistance > threshold;
  const rotationDeg = Math.min(180, Math.round((pullDistance / Math.max(threshold, 1)) * 180));

  return (
    <output
      aria-live="polite"
      className={[
        'flex items-center justify-center gap-2 py-1.5 font-sans text-xs font-semibold',
        isRefreshing || pullArmed ? 'text-fs-accent-text' : 'text-fs-muted',
      ].join(' ')}
    >
      {isRefreshing ? (
        <Loader2 size={15} aria-hidden="true" className="animate-spin motion-reduce:animate-none" />
      ) : (
        <RefreshCw
          size={15}
          aria-hidden="true"
          style={reducedMotion ? undefined : { transform: `rotate(${rotationDeg}deg)` }}
        />
      )}
      <span>{isRefreshing ? 'מרענן פיד…' : pullArmed ? 'שחררו לרענון' : 'משכו למטה לרענון'}</span>
    </output>
  );
}

// ── Topic filter strip ────────────────────────────────────────────────────────

interface TopicFilterStripProps {
  activeTopic: CommunityTopic | null;
  onSelectTopic: (topic: CommunityTopic | null) => void;
}

export function TopicFilterStrip({ activeTopic, onSelectTopic }: TopicFilterStripProps) {
  return (
    <fieldset className="m-0 min-w-0 border-0 p-0">
      <legend className="sr-only">סינון פוסטים לפי נושא</legend>
      <div className="no-scrollbar flex items-center gap-2 overflow-x-auto py-1">
        {COMMUNITY_TOPIC_FILTERS.map((topic) => {
          const active = activeTopic === topic.id;
          return (
            <button
              key={topic.label}
              type="button"
              aria-pressed={active}
              onClick={() => onSelectTopic(topic.id)}
              className={[
                'focus-ring shrink-0 min-h-[44px] min-w-[44px] cursor-pointer rounded-full px-4 font-sans text-sm whitespace-nowrap transition-[background-color,color,border-color,transform] duration-150 active:scale-[0.98] motion-reduce:active:scale-100',
                active
                  ? 'border-2 border-fs-accent bg-[var(--nav-pill-bg)] font-bold text-[var(--nav-pill-text)]'
                  : 'border border-[var(--color-border-strong)] bg-fs-surface font-semibold text-fs-ink [@media(hover:hover)_and_(pointer:fine)]:hover:bg-surface-hover',
              ].join(' ')}
            >
              {topic.label}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}

// ── Skeleton card — mirrors PostCard's athletic hierarchy ─────────────────────

export function PostSkeleton() {
  return (
    <div
      aria-hidden="true"
      className="flex flex-col gap-2.5 rounded-[var(--radius-asymmetric)] border border-[var(--color-border)] bg-fs-surface px-4 py-3.5 shadow-card"
    >
      <div className="flex items-center justify-between">
        <div className="flex flex-col gap-1.5">
          <SkeletonBox width={96} height={13} borderRadius="sm" />
          <SkeletonBox width={58} height={10} borderRadius="sm" />
        </div>
        <SkeletonBox width={28} height={28} borderRadius="full" />
      </div>
      <SkeletonBox width={58} height={20} borderRadius="full" />
      <SkeletonBox width="100%" height={14} borderRadius="sm" />
      <SkeletonBox width="78%" height={14} borderRadius="sm" />
      <div className="mt-0.5 flex items-center gap-3 border-t border-[var(--color-border)] pt-2.5">
        <SkeletonBox width={46} height={20} borderRadius="sm" />
        <SkeletonBox width={46} height={20} borderRadius="sm" />
      </div>
    </div>
  );
}

// ── Error state ───────────────────────────────────────────────────────────────

export function FeedErrorState({ onRetry }: { onRetry: () => void }) {
  return (
    <div
      role="alert"
      className="flex flex-col items-center gap-3 rounded-[var(--radius-asymmetric)] border border-[var(--color-border)] bg-fs-surface px-6 py-9 text-center shadow-card"
    >
      <div
        aria-hidden="true"
        className="grid size-13 place-items-center rounded-full bg-error-muted text-[var(--color-error-fg)]"
      >
        <CloudOff size={24} strokeWidth={1.85} />
      </div>
      <div className="grid max-w-[280px] gap-1">
        <h2 className="m-0 font-display text-headline font-semibold tracking-tight text-fs-ink">
          לא ניתן לטעון את הפיד כרגע
        </h2>
        <p className="m-0 font-sans text-[14px] leading-normal text-fs-muted">
          בדקו את החיבור לאינטרנט ונסו שוב.
        </p>
      </div>
      <button
        type="button"
        onClick={onRetry}
        className="focus-ring inline-flex min-h-[44px] min-w-[128px] cursor-pointer items-center justify-center gap-2 rounded-full border border-transparent bg-[var(--btn-primary-bg)] px-[22px] py-2.5 font-sans text-[14px] font-bold whitespace-nowrap text-[var(--btn-primary-text)] transition-[transform,opacity] duration-150 active:scale-[0.98] motion-reduce:active:scale-100 [@media(hover:hover)_and_(pointer:fine)]:hover:opacity-90"
      >
        <RefreshCw size={15} aria-hidden="true" />
        <span>נסו שוב</span>
      </button>
    </div>
  );
}

// ── Empty state ───────────────────────────────────────────────────────────────

interface FeedEmptyStateProps {
  activeTopic: CommunityTopic | null;
  onResetTopic: () => void;
  onFocusComposer: () => void;
}

function FeedEmptyGraphic() {
  const uid = useId();
  return (
    <div
      aria-hidden="true"
      className="grid size-24 place-items-center rounded-2xl border border-[var(--color-border)] bg-[color-mix(in_srgb,var(--fs-accent)_8%,var(--fs-surface-2))] p-3"
    >
      <svg viewBox="0 0 120 120" fill="none" className="size-full" aria-hidden="true">
        <defs>
          <linearGradient id={`${uid}-accent`} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="var(--fs-accent)" />
            <stop offset="100%" stopColor="var(--fs-accent-2)" />
          </linearGradient>
        </defs>
        {/* Top card preview */}
        <rect
          x="10"
          y="14"
          width="42"
          height="42"
          rx="10"
          fill="var(--fs-surface)"
          stroke={`url(#${uid}-accent)`}
          strokeWidth="2"
        />
        <circle cx="31" cy="35" r="11" fill={`url(#${uid}-accent)`} />
        <path
          d="M27.5 35l2.5 2.5 5-5"
          stroke="var(--color-ink-on-accent)"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <rect x="60" y="18" width="50" height="14" rx="5" fill="var(--fs-surface)" opacity="0.9" />
        <rect x="60" y="38" width="36" height="14" rx="5" fill="var(--fs-surface)" opacity="0.65" />
        {/* Bottom post card silhouette — uses surface-2 tint, never solid black */}
        <rect
          x="10"
          y="66"
          width="100"
          height="40"
          rx="10"
          fill="var(--fs-surface)"
          stroke="var(--color-border)"
          strokeWidth="1.5"
        />
        <rect x="20" y="77" width="64" height="7" rx="3.5" fill="var(--fs-surface-2)" />
        <rect x="20" y="90" width="44" height="7" rx="3.5" fill="var(--fs-surface-2)" />
      </svg>
    </div>
  );
}

export function FeedEmptyState({
  activeTopic,
  onResetTopic,
  onFocusComposer,
}: FeedEmptyStateProps) {
  const title = activeTopic ? `אין עדיין פוסטים בנושא ״${activeTopic}״` : 'עדיין אין פוסטים';
  const description = activeTopic
    ? 'אפשר לפרסם את הפוסט הראשון בנושא הזה או לעבור לכל הפוסטים.'
    : 'היו הראשונים לשתף — כתבו פוסט למעלה והתחילו את השיחה.';
  const actionLabel = activeTopic ? 'הצגת כל הפוסטים' : 'כתיבת פוסט ראשון';
  const actionHandler = activeTopic ? onResetTopic : onFocusComposer;

  return (
    <output className="flex flex-col items-center gap-3.5 rounded-[var(--radius-asymmetric)] border border-[var(--color-border)] bg-fs-surface px-6 py-7 text-center shadow-card">
      <FeedEmptyGraphic />
      <div className="grid max-w-[280px] gap-1.5">
        <h2 className="m-0 font-display text-lg font-semibold tracking-tight text-fs-ink">
          {title}
        </h2>
        <p className="m-0 font-sans text-[14.5px] leading-relaxed text-fs-muted">{description}</p>
      </div>
      <button
        type="button"
        onClick={actionHandler}
        className="start-workout-btn focus-ring mt-1 min-h-[48px] w-full max-w-[280px]"
      >
        {actionLabel}
      </button>
    </output>
  );
}
