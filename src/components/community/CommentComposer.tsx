// ============================================================================
// CommentComposer — sticky footer composer inside CommentSheet.
// Label above textarea, dir=ltr counter, inline error, optimistic append.
// Fresh Steel / Obsidian design system. RTL Hebrew-first.
// ============================================================================

import { Send } from 'lucide-react';
import { useCallback, useState } from 'react';
import { addComment } from '../../services/community/communityService';
import type { PostComment } from '../../services/community/types';

const MAX_CHARS = 500;

export interface CommentComposerProps {
  postId: string;
  currentUserId?: string | null;
  onOptimisticAppend: (comment: PostComment) => void;
  onReconcileOptimistic: (optimisticId: string, saved: PostComment) => void;
  onRemoveOptimistic: (commentId: string) => void;
  onCommentAdded: (postId: string) => void;
  /** Surfaced as a toast by the host when the hourly comment limit is hit. */
  onRateLimited: () => void;
}

export function CommentComposer({
  postId,
  currentUserId,
  onOptimisticAppend,
  onReconcileOptimistic,
  onRemoveOptimistic,
  onCommentAdded,
  onRateLimited,
}: CommentComposerProps) {
  const [text, setText] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const charCount = text.length;
  const overLimit = charCount > MAX_CHARS;
  const canSubmit = text.trim().length > 0 && !overLimit && !submitting;

  const handleSubmit = useCallback(async () => {
    if (!canSubmit) return;
    const trimmed = text.trim();
    if (!trimmed) return;

    setSubmitting(true);
    setSubmitError(null);

    // Optimistic append with a temporary id — replaced with the server row on success.
    const optimisticId = `opt-${Date.now()}`;
    const optimisticComment: PostComment = {
      id: optimisticId,
      postId,
      authorId: currentUserId ?? '',
      authorName: undefined,
      body: trimmed,
      createdAt: new Date().toISOString(),
    };
    onOptimisticAppend(optimisticComment);
    setText('');

    try {
      const { comment: saved, error } = await addComment(postId, trimmed);
      if (error) {
        // Roll back the optimistic row and restore the draft text.
        onRemoveOptimistic(optimisticId);
        setText(trimmed);
        if (error === 'rate_limited') {
          onRateLimited();
        } else if (error === 'blocked') {
          setSubmitError('לא ניתן להגיב לפוסט הזה.');
        } else {
          setSubmitError('שליחת התגובה נכשלה. נסו שוב.');
        }
      } else {
        if (saved) onReconcileOptimistic(optimisticId, saved);
        onCommentAdded(postId);
      }
    } catch {
      onRemoveOptimistic(optimisticId);
      setText(trimmed);
      setSubmitError('שגיאה בלתי צפויה. נסו שוב.');
    } finally {
      setSubmitting(false);
    }
  }, [
    canSubmit,
    text,
    postId,
    currentUserId,
    onOptimisticAppend,
    onReconcileOptimistic,
    onRemoveOptimistic,
    onCommentAdded,
    onRateLimited,
  ]);

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        void handleSubmit();
      }
    },
    [handleSubmit]
  );

  const describedBy = submitError ? 'comment-counter comment-error' : 'comment-counter';

  return (
    <div dir="rtl" className="flex flex-col gap-1.5">
      <label htmlFor="comment-input" className="font-sans text-sm font-semibold text-fs-ink">
        הוספת תגובה
      </label>

      <div className="flex items-end gap-2">
        <textarea
          id="comment-input"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={handleKeyDown}
          dir="rtl"
          placeholder="כתבו תגובה…"
          rows={2}
          aria-describedby={describedBy}
          aria-invalid={overLimit || Boolean(submitError)}
          className={[
            'focus-ring flex-1 resize-none rounded-md border-[1.5px] bg-fs-surface-2 px-3 py-2 font-sans text-[14px] leading-normal text-fs-ink placeholder:text-fs-muted transition-colors duration-150',
            overLimit
              ? 'border-[var(--color-error-fg)] focus:border-[var(--color-error-fg)]'
              : 'border-[var(--color-border)] focus:border-fs-accent',
          ].join(' ')}
        />

        <button
          type="button"
          onClick={() => void handleSubmit()}
          disabled={!canSubmit}
          aria-label="שליחת תגובה"
          aria-busy={submitting}
          className={[
            'focus-ring inline-flex size-11 min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-md border-0 transition-[background-color,color,transform] duration-150 active:scale-[0.93] motion-reduce:active:scale-100 disabled:active:scale-100',
            canSubmit
              ? 'cursor-pointer bg-fs-accent text-[var(--color-ink-on-accent)]'
              : 'cursor-not-allowed bg-fs-surface-2 text-fs-muted',
          ].join(' ')}
        >
          <Send size={18} aria-hidden="true" className="rtl:-scale-x-100" />
        </button>
      </div>

      {/* Char counter — dir=ltr per rule (numbers), aligned logically to inline-end */}
      <div
        id="comment-counter"
        aria-live="polite"
        className={[
          'text-end font-mono text-xs tabular-nums',
          overLimit ? 'text-[var(--color-error-fg)]' : 'text-fs-muted',
        ].join(' ')}
      >
        <bdi dir="ltr">
          {charCount} / {MAX_CHARS}
        </bdi>
      </div>

      {/* Inline error below input */}
      {submitError && (
        <p
          id="comment-error"
          role="alert"
          className="m-0 font-sans text-sm text-[var(--color-error-fg)]"
        >
          {submitError}
        </p>
      )}
    </div>
  );
}
