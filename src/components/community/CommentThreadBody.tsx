// ============================================================================
// CommentThreadBody — renders all 4 UI states for CommentSheet:
// loading skeleton, error + retry, empty state, and comment list.
// Fresh Steel / Obsidian design system. RTL Hebrew-first.
// ============================================================================

import { MessageCircle } from 'lucide-react';
import type React from 'react';
import type { PostComment } from '../../services/community/types';
import { SkeletonBox } from '../ui/SkeletonLoader';
import { CommentRow } from './CommentRow';

const SKELETON_KEYS = ['comment-sk-1', 'comment-sk-2', 'comment-sk-3'] as const;

export interface CommentThreadBodyProps {
  isLoading: boolean;
  isError: boolean;
  comments: PostComment[];
  currentUserId?: string | null;
  listEndRef: React.RefObject<HTMLDivElement | null>;
  onRetry: () => void;
  onNavigateProfile: () => void;
  onRequestReport: (comment: PostComment) => void;
  onRequestBlock: (comment: PostComment) => void;
  onRequestDelete: (comment: PostComment) => void;
}

export function CommentThreadBody({
  isLoading,
  isError,
  comments,
  currentUserId,
  listEndRef,
  onRetry,
  onNavigateProfile,
  onRequestReport,
  onRequestBlock,
  onRequestDelete,
}: CommentThreadBodyProps) {
  if (isLoading) {
    return (
      <output aria-busy="true" aria-label="טוען תגובות" className="flex flex-col">
        {SKELETON_KEYS.map((key) => (
          <div key={key} aria-hidden="true" className="flex flex-col gap-1.5 py-2.5">
            <div className="flex items-center gap-2">
              <SkeletonBox width={72} height={11} borderRadius="sm" />
              <SkeletonBox width={44} height={10} borderRadius="sm" />
            </div>
            <SkeletonBox width="90%" height={13} borderRadius="sm" />
            <SkeletonBox width="60%" height={13} borderRadius="sm" />
          </div>
        ))}
      </output>
    );
  }

  if (isError) {
    return (
      <div role="alert" className="flex flex-col items-center gap-2.5 pt-8 pb-4 text-center">
        <p className="m-0 font-sans text-[14px] text-[var(--color-error-fg)]">
          לא ניתן לטעון תגובות כרגע.
        </p>
        <button
          type="button"
          onClick={onRetry}
          className="focus-ring inline-flex min-h-[44px] cursor-pointer items-center justify-center rounded-md border-0 bg-fs-accent px-[18px] py-2 font-sans text-[14px] font-bold whitespace-nowrap text-[var(--color-ink-on-accent)] transition-[opacity,transform] duration-150 active:scale-[0.98] motion-reduce:active:scale-100"
        >
          נסו שוב
        </button>
      </div>
    );
  }

  if (comments.length === 0) {
    return (
      <output
        aria-label="אין תגובות עדיין"
        className="flex flex-col items-center gap-2.5 pt-8 pb-4 text-center"
      >
        <MessageCircle size={36} aria-hidden="true" className="text-fs-muted opacity-40" />
        <p className="m-0 font-display text-[16px] font-bold text-fs-ink">היו הראשונים להגיב</p>
        <p className="m-0 max-w-[220px] font-sans text-sm leading-normal text-fs-muted">
          שתפו מחשבה, שאלה או עידוד למטה.
        </p>
      </output>
    );
  }

  return (
    <section aria-label="רשימת תגובות" className="flex flex-col">
      {comments.map((comment) => (
        <CommentRow
          key={comment.id}
          comment={comment}
          isOwn={Boolean(currentUserId && comment.authorId === currentUserId)}
          onNavigateProfile={onNavigateProfile}
          onRequestReport={onRequestReport}
          onRequestBlock={onRequestBlock}
          onRequestDelete={onRequestDelete}
        />
      ))}
      <div ref={listEndRef} aria-hidden="true" />
    </section>
  );
}
