// ============================================================================
// CommentSheet — bottom-sheet that renders threaded comments for a given post.
//
// Props: postId (null = closed), isOpen, onClose.
// When open, fetches listComments(postId) — all 4 UI states (loading skeleton,
// empty, error + retry, success list). Composer at bottom: label-above textarea,
// char counter dir=ltr, submit via addComment, optimistic append on success.
// FAIL-SAFE-INERT: service errors never throw to UI. RTL Hebrew-first.
// Fresh Steel / Obsidian design system.
// ============================================================================

import { Flag, MessageCircle, MoreHorizontal, Send, Trash2, UserX } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  addComment,
  blockUser,
  deleteComment,
  listComments,
  reportContent,
} from '../../services/community/communityService';
import type { PostComment } from '../../services/community/types';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { showToast } from '../ui/GlobalToast';
import { Sheet } from '../ui/Sheet';
import { SkeletonBox } from '../ui/SkeletonLoader';
import { ReportReasonSheet } from './ReportReasonSheet';

// ── Constants ─────────────────────────────────────────────────────────────────

const MAX_CHARS = 500;
const SCROLL_TO_BOTTOM_DELAY_MS = 50;

// ── Relative time formatter ───────────────────────────────────────────────────

function relativeTime(isoString: string): string {
  try {
    const diffMs = Date.now() - new Date(isoString).getTime();
    const diffMin = Math.floor(diffMs / 60_000);
    if (diffMin < 1) return 'עכשיו';
    if (diffMin < 60) return `לפני ${diffMin} דק׳`;
    const diffHr = Math.floor(diffMin / 60);
    if (diffHr < 24) return `לפני ${diffHr} שע׳`;
    const diffDay = Math.floor(diffHr / 24);
    // Hebrew day pluralization: 1 → יום, 2 → יומיים, n → ${n} ימים.
    if (diffDay === 1) return 'לפני יום';
    if (diffDay === 2) return 'לפני יומיים';
    return `לפני ${diffDay} ימים`;
  } catch {
    return '';
  }
}

// ── Skeleton row ──────────────────────────────────────────────────────────────

function CommentSkeleton() {
  return (
    <div
      aria-hidden="true"
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 6,
        padding: '10px 0',
      }}
    >
      <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
        <SkeletonBox width={72} height={11} borderRadius="sm" />
        <SkeletonBox width={44} height={10} borderRadius="sm" />
      </div>
      <SkeletonBox width="90%" height={13} borderRadius="sm" />
      <SkeletonBox width="60%" height={13} borderRadius="sm" />
    </div>
  );
}

// ── Single comment row ────────────────────────────────────────────────────────

interface CommentRowProps {
  comment: PostComment;
  isOwn: boolean;
  onNavigateProfile: () => void;
  onRequestReport: (comment: PostComment) => void;
  onRequestBlock: (comment: PostComment) => void;
  onRequestDelete: (comment: PostComment) => void;
}

function CommentRow({
  comment,
  isOwn,
  onNavigateProfile,
  onRequestReport,
  onRequestBlock,
  onRequestDelete,
}: CommentRowProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuItemsRef = useRef<Array<HTMLButtonElement | null>>([]);
  const displayName = comment.authorName ?? 'משתמש';
  const isPersisted = !comment.id.startsWith('opt-');
  const canModerate = isPersisted && Boolean(comment.authorId);

  const handleMenuBlur = useCallback((e: React.FocusEvent<HTMLDivElement>) => {
    if (!menuRef.current?.contains(e.relatedTarget as Node)) {
      setMenuOpen(false);
    }
  }, []);

  const closeMenu = useCallback(() => {
    setMenuOpen(false);
    triggerRef.current?.focus();
  }, []);

  const handleMenuKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLDivElement>) => {
      const items = menuItemsRef.current.filter((el): el is HTMLButtonElement => el !== null);
      if (items.length === 0) return;
      const currentIndex = items.indexOf(document.activeElement as HTMLButtonElement);
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        const next = currentIndex < 0 ? 0 : (currentIndex + 1) % items.length;
        items[next]?.focus();
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        const prev =
          currentIndex < 0 ? items.length - 1 : (currentIndex - 1 + items.length) % items.length;
        items[prev]?.focus();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        closeMenu();
      }
    },
    [closeMenu]
  );

  useEffect(() => {
    if (menuOpen) menuItemsRef.current[0]?.focus();
  }, [menuOpen]);

  return (
    <article
      aria-label={`תגובה מאת ${displayName}`}
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 4,
        padding: '10px 0',
        borderBottom: '1px solid var(--fs-surface-2)',
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 8,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, minWidth: 0 }}>
          {comment.authorId ? (
            <Link
              to={`/u/${comment.authorId}`}
              onClick={onNavigateProfile}
              aria-label={`צפייה בפרופיל של ${displayName}`}
              className="focus-ring"
              style={{
                fontFamily: 'var(--font-body)',
                fontWeight: 700,
                fontSize: 13,
                color: 'var(--fs-ink)',
                textDecoration: 'none',
                borderRadius: 4,
              }}
            >
              <bdi>{displayName}</bdi>
            </Link>
          ) : (
            <span
              style={{
                fontFamily: 'var(--font-body)',
                fontWeight: 700,
                fontSize: 13,
                color: 'var(--fs-ink)',
              }}
            >
              <bdi>{displayName}</bdi>
            </span>
          )}
          <time
            dateTime={comment.createdAt}
            style={{
              fontFamily: 'var(--font-body)',
              fontSize: 11,
              color: 'var(--fs-muted)',
              whiteSpace: 'nowrap',
            }}
          >
            {relativeTime(comment.createdAt)}
          </time>
        </div>

        {/* Per-comment moderation menu (44×44 touch target, Apple Guideline 1.2) */}
        {canModerate && (
          <div
            ref={menuRef}
            style={{ position: 'relative', flexShrink: 0 }}
            onBlur={handleMenuBlur}
            onKeyDown={menuOpen ? handleMenuKeyDown : undefined}
          >
            <button
              type="button"
              ref={triggerRef}
              aria-label={`אפשרויות לתגובה מאת ${displayName}`}
              aria-haspopup="menu"
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen((o) => !o)}
              className="focus-ring active:scale-[0.92]"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                width: 44,
                height: 44,
                borderRadius: 10,
                border: 'none',
                background: 'none',
                cursor: 'pointer',
                color: 'var(--fs-muted)',
              }}
            >
              <MoreHorizontal size={16} aria-hidden="true" />
            </button>

            {menuOpen && (
              <div
                role="menu"
                aria-label="אפשרויות תגובה"
                style={{
                  position: 'absolute',
                  top: '100%',
                  insetInlineEnd: 0,
                  zIndex: 50,
                  background: 'var(--fs-surface)',
                  border: '1px solid var(--fs-surface-2)',
                  borderRadius: 12,
                  boxShadow: 'var(--shadow-elevated)',
                  minWidth: 152,
                  overflow: 'hidden',
                }}
              >
                {isOwn ? (
                  <button
                    type="button"
                    role="menuitem"
                    tabIndex={-1}
                    ref={(el) => {
                      menuItemsRef.current[0] = el;
                      menuItemsRef.current[1] = null;
                    }}
                    onClick={() => {
                      setMenuOpen(false);
                      onRequestDelete(comment);
                    }}
                    className="focus-ring"
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 8,
                      width: '100%',
                      padding: '10px 14px',
                      background: 'none',
                      border: 'none',
                      cursor: 'pointer',
                      fontFamily: 'var(--font-body)',
                      fontSize: 14,
                      fontWeight: 600,
                      color: 'var(--color-error-fg)',
                      textAlign: 'start',
                      minHeight: 44,
                    }}
                  >
                    <Trash2 size={15} aria-hidden="true" />
                    מחיקה
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      role="menuitem"
                      tabIndex={-1}
                      ref={(el) => {
                        menuItemsRef.current[0] = el;
                      }}
                      onClick={() => {
                        setMenuOpen(false);
                        onRequestReport(comment);
                      }}
                      className="focus-ring"
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 8,
                        width: '100%',
                        padding: '10px 14px',
                        background: 'none',
                        border: 'none',
                        cursor: 'pointer',
                        fontFamily: 'var(--font-body)',
                        fontSize: 14,
                        color: 'var(--fs-warn)',
                        textAlign: 'start',
                        minHeight: 44,
                      }}
                    >
                      <Flag size={15} aria-hidden="true" />
                      דיווח
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      tabIndex={-1}
                      ref={(el) => {
                        menuItemsRef.current[1] = el;
                      }}
                      onClick={() => {
                        setMenuOpen(false);
                        onRequestBlock(comment);
                      }}
                      className="focus-ring"
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 8,
                        width: '100%',
                        padding: '10px 14px',
                        background: 'none',
                        border: 'none',
                        borderTop: '1px solid var(--fs-surface-2)',
                        cursor: 'pointer',
                        fontFamily: 'var(--font-body)',
                        fontSize: 14,
                        color: 'var(--fs-warn)',
                        textAlign: 'start',
                        minHeight: 44,
                      }}
                    >
                      <UserX size={15} aria-hidden="true" />
                      חסימה
                    </button>
                  </>
                )}
              </div>
            )}
          </div>
        )}
      </div>
      <p
        dir="auto"
        style={{
          margin: 0,
          fontFamily: 'var(--font-body)',
          fontSize: 14,
          lineHeight: 1.55,
          color: 'var(--fs-ink)',
          whiteSpace: 'pre-wrap',
          wordBreak: 'break-word',
          textAlign: 'start',
        }}
      >
        {comment.body}
      </p>
    </article>
  );
}

// ── Composer ──────────────────────────────────────────────────────────────────

interface ComposerProps {
  postId: string;
  currentUserId?: string | null;
  onOptimisticAppend: (comment: PostComment) => void;
  onReconcileOptimistic: (optimisticId: string, saved: PostComment) => void;
  onRemoveOptimistic: (commentId: string) => void;
  onCommentAdded: (postId: string) => void;
  /** Surfaced as a toast by the host when the hourly comment limit is hit. */
  onRateLimited: () => void;
  textareaRef: React.RefObject<HTMLTextAreaElement | null>;
}

function CommentComposer({
  postId,
  currentUserId,
  onOptimisticAppend,
  onReconcileOptimistic,
  onRemoveOptimistic,
  onCommentAdded,
  onRateLimited,
  textareaRef,
}: ComposerProps) {
  const [text, setText] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const charCount = text.length;
  const overLimit = charCount > MAX_CHARS;
  const canSubmit = charCount > 0 && !overLimit && !submitting;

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
          // Friendly limit message goes to a toast at the host, not inline.
          onRateLimited();
        } else if (error === 'blocked') {
          // The RPC refuses when either side has blocked the other.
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
        handleSubmit();
      }
    },
    [handleSubmit]
  );

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 6,
      }}
    >
      {/* Label above input */}
      <label
        htmlFor="comment-input"
        style={{
          fontFamily: 'var(--font-body)',
          fontSize: 13,
          fontWeight: 600,
          color: 'var(--fs-ink)',
        }}
      >
        הוספת תגובה
      </label>

      <div style={{ display: 'flex', gap: 8, alignItems: 'flex-end' }}>
        <textarea
          id="comment-input"
          ref={textareaRef}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={handleKeyDown}
          dir="rtl"
          placeholder="כתבו תגובה…"
          rows={2}
          aria-describedby="comment-counter comment-error"
          style={{
            flex: 1,
            resize: 'none',
            fontFamily: 'var(--font-body)',
            fontSize: 14,
            lineHeight: 1.5,
            color: 'var(--fs-ink)',
            background: 'var(--fs-surface-2)',
            border: `1.5px solid ${overLimit ? 'var(--fs-warn)' : 'var(--fs-surface-2)'}`,
            borderRadius: 10,
            padding: '8px 12px',
            outline: 'none',
            transition: 'border-color 0.15s',
          }}
          onFocus={(e) => {
            if (!overLimit) {
              e.currentTarget.style.borderColor = 'var(--fs-accent)';
            }
          }}
          onBlur={(e) => {
            e.currentTarget.style.borderColor = overLimit
              ? 'var(--fs-warn)'
              : 'var(--fs-surface-2)';
          }}
        />

        <button
          type="button"
          onClick={handleSubmit}
          disabled={!canSubmit}
          aria-label="שליחת תגובה"
          className="focus-ring active:scale-[0.93]"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            width: 44,
            height: 44,
            borderRadius: 10,
            border: 'none',
            background: canSubmit ? 'var(--fs-accent)' : 'var(--fs-surface-2)',
            color: canSubmit ? 'var(--color-ink-on-accent)' : 'var(--fs-muted)',
            cursor: canSubmit ? 'pointer' : 'not-allowed',
            transition: 'background 0.15s, color 0.15s, transform 0.1s',
            flexShrink: 0,
          }}
        >
          <Send size={18} aria-hidden="true" className="rtl:-scale-x-100" />
        </button>
      </div>

      {/* Char counter — dir=ltr per rule (numbers), aligned logically to inline-end */}
      <div
        id="comment-counter"
        aria-live="polite"
        style={{
          fontFamily: 'var(--font-mono)',
          fontSize: 11,
          color: overLimit ? 'var(--color-error-fg)' : 'var(--fs-muted)',
          textAlign: 'end',
        }}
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
          style={{
            margin: 0,
            fontFamily: 'var(--font-body)',
            fontSize: 13,
            color: 'var(--color-error-fg)',
          }}
        >
          {submitError}
        </p>
      )}
    </div>
  );
}

// ── Empty state ───────────────────────────────────────────────────────────────

function CommentsEmpty() {
  return (
    <div
      role="status"
      aria-label="אין תגובות עדיין"
      style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        gap: 10,
        padding: '32px 0 16px',
        textAlign: 'center',
      }}
    >
      <MessageCircle
        size={36}
        aria-hidden="true"
        style={{ color: 'var(--fs-muted)', opacity: 0.4 }}
      />
      <p
        style={{
          margin: 0,
          fontFamily: 'var(--font-display)',
          fontWeight: 700,
          fontSize: 16,
          color: 'var(--fs-ink)',
        }}
      >
        היו הראשונים להגיב
      </p>
      <p
        style={{
          margin: 0,
          fontFamily: 'var(--font-body)',
          fontSize: 13,
          color: 'var(--fs-muted)',
          maxWidth: 220,
          lineHeight: 1.5,
        }}
      >
        שתפו מחשבה, שאלה או עידוד למטה.
      </p>
    </div>
  );
}

// ── Error state ───────────────────────────────────────────────────────────────

function CommentsError({ onRetry }: { onRetry: () => void }) {
  return (
    <div
      role="alert"
      style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        gap: 10,
        padding: '32px 0 16px',
        textAlign: 'center',
      }}
    >
      <p
        style={{
          margin: 0,
          fontFamily: 'var(--font-body)',
          fontSize: 14,
          color: 'var(--color-error-fg)',
        }}
      >
        לא ניתן לטעון תגובות כרגע.
      </p>
      <button
        type="button"
        onClick={onRetry}
        className="focus-ring"
        style={{
          padding: '8px 18px',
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

// ── Main component ────────────────────────────────────────────────────────────

interface CommentSheetProps {
  postId: string | null;
  isOpen: boolean;
  onClose: () => void;
  /** Signed-in viewer's id so own comments offer delete instead of report/block. */
  currentUserId?: string | null;
  /** Notifies the parent feed to increment the post's comment count. */
  onCommentAdded?: (postId: string) => void;
  /** Notifies the parent feed to decrement the post's comment count. */
  onCommentDeleted?: (postId: string) => void;
  /** Notifies the parent feed when a commenter is blocked so their posts also hide. */
  onUserBlocked?: (authorId: string) => void;
  /** Lets the host show the friendly hourly-limit toast for comments. */
  onRateLimited?: () => void;
}

export function CommentSheet({
  postId,
  isOpen,
  onClose,
  currentUserId,
  onCommentAdded,
  onCommentDeleted,
  onUserBlocked,
  onRateLimited,
}: CommentSheetProps) {
  const [comments, setComments] = useState<PostComment[]>([]);
  const [loading, setLoading] = useState(false);
  const [fetchError, setFetchError] = useState(false);
  const [hiddenAuthorIds, setHiddenAuthorIds] = useState<Set<string>>(new Set());
  const [reportingComment, setReportingComment] = useState<PostComment | null>(null);
  const [blockingComment, setBlockingComment] = useState<PostComment | null>(null);
  const [deletingComment, setDeletingComment] = useState<PostComment | null>(null);
  const [actionPending, setActionPending] = useState(false);
  const listEndRef = useRef<HTMLDivElement>(null);
  const composerTextareaRef = useRef<HTMLTextAreaElement>(null);
  const scrollTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Fetch comments whenever the sheet opens for a specific post
  const fetchComments = useCallback(async (id: string) => {
    setFetchError(false);
    setLoading(true);
    try {
      const result = await listComments(id, { throwOnError: true });
      setComments(result);
    } catch {
      setFetchError(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (isOpen && postId) {
      setComments([]);
      fetchComments(postId);
    }
  }, [isOpen, postId, fetchComments]);

  // Focus the composer textarea when the sheet opens (not the close button).
  useEffect(() => {
    if (isOpen && postId) {
      const focusId = setTimeout(() => composerTextareaRef.current?.focus(), 0);
      return () => clearTimeout(focusId);
    }
  }, [isOpen, postId]);

  // Clear any pending scroll timeout on unmount.
  useEffect(() => {
    return () => {
      if (scrollTimeoutRef.current) clearTimeout(scrollTimeoutRef.current);
    };
  }, []);

  const handleRetry = useCallback(() => {
    if (postId) fetchComments(postId);
  }, [postId, fetchComments]);

  const handleOptimisticAppend = useCallback((comment: PostComment) => {
    setComments((prev) => [...prev, comment]);
    // Scroll to bottom after append — tracked so it can be cleared on unmount.
    if (scrollTimeoutRef.current) clearTimeout(scrollTimeoutRef.current);
    scrollTimeoutRef.current = setTimeout(() => {
      listEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }, SCROLL_TO_BOTTOM_DELAY_MS);
  }, []);

  const handleReconcileOptimistic = useCallback((optimisticId: string, saved: PostComment) => {
    setComments((prev) => prev.map((c) => (c.id === optimisticId ? saved : c)));
  }, []);

  const handleRemoveOptimistic = useCallback((commentId: string) => {
    setComments((prev) => prev.filter((c) => c.id !== commentId));
  }, []);

  const handleCommentAdded = useCallback(
    (id: string) => {
      onCommentAdded?.(id);
    },
    [onCommentAdded]
  );

  const handleRateLimited = useCallback(() => {
    onRateLimited?.();
  }, [onRateLimited]);

  const handleReportPick = useCallback(
    async (reason: string) => {
      if (!reportingComment) return;
      const { error } = await reportContent({ commentId: reportingComment.id, reason });
      if (error) {
        showToast('הדיווח נכשל. נסו שוב.', 'error');
        return;
      }
      showToast('הדיווח התקבל', 'success');
    },
    [reportingComment]
  );

  const handleBlockConfirm = useCallback(async () => {
    if (!blockingComment || actionPending) return;
    setActionPending(true);
    try {
      const { error } = await blockUser(blockingComment.authorId);
      if (error) {
        showToast('החסימה נכשלה. נסו שוב.', 'error');
        return;
      }
      setHiddenAuthorIds((prev) => new Set([...prev, blockingComment.authorId]));
      onUserBlocked?.(blockingComment.authorId);
      setBlockingComment(null);
      showToast('המשתמש נחסם. התוכן שלו לא יוצג לכם.', 'success');
    } finally {
      setActionPending(false);
    }
  }, [actionPending, blockingComment, onUserBlocked]);

  const handleDeleteConfirm = useCallback(async () => {
    if (!deletingComment || actionPending) return;
    setActionPending(true);
    try {
      const { error } = await deleteComment(deletingComment.id);
      if (error) {
        showToast('מחיקת התגובה נכשלה. נסו שוב.', 'error');
        return;
      }
      setComments((prev) => prev.filter((c) => c.id !== deletingComment.id));
      if (postId) onCommentDeleted?.(postId);
      setDeletingComment(null);
      showToast('התגובה נמחקה', 'success');
    } finally {
      setActionPending(false);
    }
  }, [actionPending, deletingComment, onCommentDeleted, postId]);

  const visibleComments = useMemo(
    () => comments.filter((c) => !hiddenAuthorIds.has(c.authorId)),
    [comments, hiddenAuthorIds]
  );

  // Composer footer — only when postId is present
  const composerFooter = postId ? (
    <CommentComposer
      postId={postId}
      currentUserId={currentUserId}
      onOptimisticAppend={handleOptimisticAppend}
      onReconcileOptimistic={handleReconcileOptimistic}
      onRemoveOptimistic={handleRemoveOptimistic}
      onCommentAdded={handleCommentAdded}
      onRateLimited={handleRateLimited}
      textareaRef={composerTextareaRef}
    />
  ) : null;

  return (
    <>
      <Sheet isOpen={isOpen} onClose={onClose} title="תגובות" footer={composerFooter ?? undefined}>
        <div dir="rtl" style={{ display: 'flex', flexDirection: 'column', minHeight: 180 }}>
          {loading ? (
            <section aria-label="טוען תגובות" style={{ display: 'flex', flexDirection: 'column' }}>
              <CommentSkeleton />
              <CommentSkeleton />
              <CommentSkeleton />
            </section>
          ) : fetchError ? (
            <CommentsError onRetry={handleRetry} />
          ) : visibleComments.length === 0 ? (
            <CommentsEmpty />
          ) : (
            <section aria-label="רשימת תגובות" style={{ display: 'flex', flexDirection: 'column' }}>
              {visibleComments.map((comment) => (
                <CommentRow
                  key={comment.id}
                  comment={comment}
                  isOwn={Boolean(currentUserId && comment.authorId === currentUserId)}
                  onNavigateProfile={onClose}
                  onRequestReport={setReportingComment}
                  onRequestBlock={setBlockingComment}
                  onRequestDelete={setDeletingComment}
                />
              ))}
              <div ref={listEndRef} aria-hidden="true" />
            </section>
          )}
        </div>
      </Sheet>

      <ReportReasonSheet
        isOpen={reportingComment !== null}
        onClose={() => setReportingComment(null)}
        onPick={handleReportPick}
      />

      <ConfirmDialog
        isOpen={blockingComment !== null}
        variant="danger"
        title="חסימת משתמש"
        description={`לחסום את ${blockingComment?.authorName ?? 'המשתמש'}? התוכן שלו לא יוצג לכם.`}
        confirmLabel="חסימה"
        isPending={actionPending}
        pendingLabel="חוסם…"
        onConfirm={() => void handleBlockConfirm()}
        onCancel={() => setBlockingComment(null)}
      />

      <ConfirmDialog
        isOpen={deletingComment !== null}
        variant="danger"
        title="מחיקת תגובה"
        description="למחוק את התגובה הזו? פעולה זו אינה ניתנת לביטול."
        confirmLabel="מחיקה"
        isPending={actionPending}
        pendingLabel="מוחק…"
        onConfirm={() => void handleDeleteConfirm()}
        onCancel={() => setDeletingComment(null)}
      />
    </>
  );
}

export default CommentSheet;
