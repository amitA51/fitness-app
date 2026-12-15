// ============================================================================
// PostCard — one feed post: author, body, like, comments, and the MANDATORY
// overflow menu with "דיווח" (report) and "חסימה" (block) per Apple Guideline 1.2.
// Fresh Steel / Obsidian. RTL Hebrew-first.
// ============================================================================

import { Heart, MessageCircle } from 'lucide-react';
import React, { useCallback, useReducer, useRef } from 'react';
import { Link } from 'react-router-dom';
import type { Post } from '../../services/community/types';
import { CommunityActionMenu } from './CommunityActionMenu';
import { PostModerationDialogs } from './PostModerationDialogs';
import { formatPostDate } from './communityTime';
import { INITIAL_POST_CARD_STATE, postCardReducer } from './postCardReducer';

export interface PostCardProps {
  post: Post;
  /** Signed-in viewer's user id; own posts show "מחיקה" instead of report/block. */
  currentUserId?: string | null;
  onLike: (postId: string) => Promise<void>;
  /** Files a moderation report with the picked reason. */
  onReport: (postId: string, reason: string) => Promise<void>;
  onBlock: (authorId: string) => Promise<void>;
  /** Deletes the viewer's own post (confirmed via ConfirmDialog). */
  onDelete?: (postId: string) => Promise<void>;
  onCommentOpen: (postId: string) => void;
}

function PostCardComponent({
  post,
  currentUserId,
  onLike,
  onReport,
  onBlock,
  onDelete,
  onCommentOpen,
}: PostCardProps) {
  const [state, dispatch] = useReducer(postCardReducer, INITIAL_POST_CARD_STATE);
  // Sync guard against double-tap: set before await, cleared in finally.
  const likeInFlightRef = useRef(false);

  const isOwnPost = Boolean(currentUserId && post.authorId === currentUserId);
  const showMenu = !isOwnPost || Boolean(onDelete);
  const displayName = post.authorName ?? 'משתמש';
  const formattedDate = formatPostDate(post.createdAt);

  const closeDialog = useCallback(() => {
    dispatch({ type: 'CLOSE_DIALOG' });
  }, []);

  const handleLike = useCallback(async () => {
    if (likeInFlightRef.current || state.likePending) return;
    likeInFlightRef.current = true;
    dispatch({ type: 'SET_LIKE_PENDING', pending: true });
    try {
      await onLike(post.id);
    } finally {
      likeInFlightRef.current = false;
      dispatch({ type: 'SET_LIKE_PENDING', pending: false });
    }
  }, [onLike, post.id, state.likePending]);

  const handleReportPick = useCallback(
    async (reason: string) => {
      await onReport(post.id, reason);
    },
    [onReport, post.id]
  );

  const handleBlockConfirm = useCallback(async () => {
    if (state.actionPending) return;
    dispatch({ type: 'SET_ACTION_PENDING', pending: true });
    try {
      await onBlock(post.authorId);
      dispatch({ type: 'CLOSE_DIALOG' });
    } finally {
      dispatch({ type: 'SET_ACTION_PENDING', pending: false });
    }
  }, [onBlock, post.authorId, state.actionPending]);

  const handleDeleteConfirm = useCallback(async () => {
    if (state.actionPending || !onDelete) return;
    dispatch({ type: 'SET_ACTION_PENDING', pending: true });
    try {
      await onDelete(post.id);
      dispatch({ type: 'CLOSE_DIALOG' });
    } finally {
      dispatch({ type: 'SET_ACTION_PENDING', pending: false });
    }
  }, [onDelete, post.id, state.actionPending]);

  return (
    <article
      dir="rtl"
      aria-label={`פוסט מאת ${displayName}`}
      className="relative flex flex-col gap-2.5 rounded-[var(--radius-asymmetric)] border border-[var(--color-border)] bg-fs-surface px-4 py-3.5 shadow-card"
    >
      {/* Header: author + date + overflow menu */}
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 flex-col gap-0.5">
          <Link
            to={`/u/${post.authorId}`}
            aria-label={`צפייה בפרופיל של ${displayName}`}
            className="focus-ring block truncate rounded-[4px] font-sans text-[14px] font-bold text-fs-ink no-underline"
          >
            <bdi>{displayName}</bdi>
          </Link>
          {formattedDate && (
            <time
              dateTime={post.createdAt}
              className="font-sans text-xs tabular-nums text-fs-muted"
            >
              {formattedDate}
            </time>
          )}
        </div>

        {showMenu && (
          <CommunityActionMenu
            isOwn={isOwnPost}
            triggerAriaLabel="אפשרויות נוספות"
            menuAriaLabel="אפשרויות פוסט"
            onReport={() => dispatch({ type: 'OPEN_DIALOG', dialog: 'report' })}
            onBlock={() => dispatch({ type: 'OPEN_DIALOG', dialog: 'block' })}
            onDelete={() => dispatch({ type: 'OPEN_DIALOG', dialog: 'delete' })}
          />
        )}
      </div>

      {/* Optional topic pill */}
      {post.topic && (
        <span className="inline-flex self-start rounded-full bg-[color-mix(in_srgb,var(--fs-accent)_12%,var(--fs-surface-2))] px-2.5 py-0.5 font-sans text-xs font-bold text-fs-accent-text">
          {post.topic}
        </span>
      )}

      {/* Body */}
      <p
        dir="auto"
        className="m-0 whitespace-pre-wrap break-words text-start font-sans text-base leading-[1.6] text-fs-ink"
      >
        {post.body}
      </p>

      {/* Optional image — explicit dimensions + aspect ratio prevent CLS.
          alt is decorative (empty) only when the post body carries the meaning. */}
      {post.imageUrl && (
        <img
          src={post.imageUrl}
          alt={post.body.trim() ? '' : `תמונה מאת ${displayName}`}
          aria-hidden={post.body.trim() ? true : undefined}
          loading="lazy"
          width={640}
          height={320}
          className="aspect-[640/320] h-auto max-h-[320px] w-full rounded-md object-cover"
        />
      )}

      {/* Action row: like + comment */}
      <div className="mt-0.5 flex items-center gap-1 border-t border-[var(--color-border)] pt-2">
        <button
          type="button"
          onClick={() => void handleLike()}
          disabled={state.likePending}
          aria-label={post.likedByMe ? 'ביטול לייק' : 'לייק'}
          aria-pressed={post.likedByMe}
          className={[
            'focus-ring inline-flex min-h-[44px] items-center gap-1.5 rounded-[8px] border-0 bg-transparent px-2.5 py-1.5 transition-[color,transform] duration-150 active:scale-[0.93] motion-reduce:active:scale-100 disabled:active:scale-100',
            state.likePending ? 'cursor-wait' : 'cursor-pointer',
            post.likedByMe ? 'text-fs-accent-text' : 'text-fs-muted',
          ].join(' ')}
        >
          <Heart size={18} aria-hidden="true" fill={post.likedByMe ? 'var(--fs-accent)' : 'none'} />
          <span dir="ltr" className="kinetic-number font-mono text-xs tabular-nums">
            {post.likeCount}
          </span>
        </button>

        <button
          type="button"
          onClick={() => onCommentOpen(post.id)}
          aria-label={`תגובות (${post.commentCount})`}
          className="focus-ring inline-flex min-h-[44px] cursor-pointer items-center gap-1.5 rounded-[8px] border-0 bg-transparent px-2.5 py-1.5 text-fs-muted transition-transform duration-100 active:scale-[0.93] motion-reduce:active:scale-100"
        >
          <MessageCircle size={18} aria-hidden="true" />
          <span dir="ltr" className="kinetic-number font-mono text-xs tabular-nums">
            {post.commentCount}
          </span>
        </button>
      </div>

      <PostModerationDialogs
        activeDialog={state.activeDialog}
        displayName={displayName}
        actionPending={state.actionPending}
        onClose={closeDialog}
        onReportPick={handleReportPick}
        onBlockConfirm={handleBlockConfirm}
        onDeleteConfirm={handleDeleteConfirm}
      />
    </article>
  );
}

export const PostCard = React.memo(PostCardComponent);
