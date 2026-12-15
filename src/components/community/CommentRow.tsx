// ============================================================================
// CommentRow — single comment item inside CommentSheet.
// Fresh Steel / Obsidian design system. RTL Hebrew-first.
// ============================================================================

import { Link } from 'react-router-dom';
import type { PostComment } from '../../services/community/types';
import { CommunityActionMenu } from './CommunityActionMenu';
import { formatRelativeTime } from './communityTime';

export interface CommentRowProps {
  comment: PostComment;
  isOwn: boolean;
  onNavigateProfile: () => void;
  onRequestReport: (comment: PostComment) => void;
  onRequestBlock: (comment: PostComment) => void;
  onRequestDelete: (comment: PostComment) => void;
}

export function CommentRow({
  comment,
  isOwn,
  onNavigateProfile,
  onRequestReport,
  onRequestBlock,
  onRequestDelete,
}: CommentRowProps) {
  const displayName = comment.authorName ?? 'משתמש';
  const isPersisted = !comment.id.startsWith('opt-');
  const canModerate = isPersisted && Boolean(comment.authorId);
  const timeLabel = formatRelativeTime(comment.createdAt);

  return (
    <article
      aria-label={`תגובה מאת ${displayName}`}
      className="flex flex-col gap-1 border-b border-[var(--color-border)] py-2.5"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-baseline gap-2">
          {comment.authorId ? (
            <Link
              to={`/u/${comment.authorId}`}
              onClick={onNavigateProfile}
              aria-label={`צפייה בפרופיל של ${displayName}`}
              className="focus-ring truncate rounded-[4px] font-sans text-sm font-bold text-fs-ink no-underline"
            >
              <bdi>{displayName}</bdi>
            </Link>
          ) : (
            <span className="truncate font-sans text-sm font-bold text-fs-ink">
              <bdi>{displayName}</bdi>
            </span>
          )}

          {timeLabel && (
            <time
              dateTime={comment.createdAt}
              className="whitespace-nowrap font-sans text-xs tabular-nums text-fs-muted"
            >
              {timeLabel}
            </time>
          )}
        </div>

        {/* Per-comment moderation menu (44x44 touch target, Apple Guideline 1.2) */}
        {canModerate && (
          <CommunityActionMenu
            isOwn={isOwn}
            triggerAriaLabel={`אפשרויות לתגובה מאת ${displayName}`}
            menuAriaLabel="אפשרויות תגובה"
            iconSize={16}
            onReport={() => onRequestReport(comment)}
            onBlock={() => onRequestBlock(comment)}
            onDelete={() => onRequestDelete(comment)}
          />
        )}
      </div>

      <p
        dir="auto"
        className="m-0 whitespace-pre-wrap break-words text-start font-sans text-[14px] leading-[1.55] text-fs-ink"
      >
        {comment.body}
      </p>
    </article>
  );
}
