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

import { useCallback, useEffect, useMemo, useReducer, useRef } from 'react';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import {
  blockUser,
  deleteComment,
  listComments,
  reportContent,
} from '../../services/community/communityService';
import type { PostComment } from '../../services/community/types';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { showToast } from '../ui/GlobalToast';
import { Sheet } from '../ui/Sheet';
import { CommentComposer } from './CommentComposer';
import { CommentThreadBody } from './CommentThreadBody';
import { ReportReasonSheet } from './ReportReasonSheet';
import { INITIAL_COMMENT_SHEET_STATE, commentSheetReducer } from './commentSheetReducer';

const SCROLL_TO_BOTTOM_DELAY_MS = 50;
const EMPTY_COMMENTS: PostComment[] = [];

export interface CommentSheetProps {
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
  const [state, dispatch] = useReducer(commentSheetReducer, INITIAL_COMMENT_SHEET_STATE);
  const reducedMotion = useReducedMotion();
  const listEndRef = useRef<HTMLDivElement>(null);

  const activePostId = isOpen ? postId : null;
  const loadKey = activePostId ? `${activePostId}:${state.reloadTick}` : null;

  // Fetch comments whenever the sheet opens for a post or the user retries.
  useEffect(() => {
    if (!loadKey || !activePostId) return;
    let cancelled = false;
    void listComments(activePostId, { throwOnError: true }).then(
      (result) => {
        if (!cancelled) {
          dispatch({ type: 'LOAD_SUCCESS', postId: activePostId, comments: result });
        }
      },
      () => {
        if (!cancelled) {
          dispatch({ type: 'LOAD_ERROR', postId: activePostId });
        }
      }
    );
    return () => {
      cancelled = true;
    };
  }, [activePostId, loadKey]);

  // Scroll to bottom after an optimistic append — cleaned up cleanly on unmount.
  useEffect(() => {
    if (state.scrollNonce === 0) return;
    const timerId = setTimeout(() => {
      listEndRef.current?.scrollIntoView?.({ behavior: reducedMotion ? 'auto' : 'smooth' });
    }, SCROLL_TO_BOTTOM_DELAY_MS);
    return () => clearTimeout(timerId);
  }, [state.scrollNonce, reducedMotion]);

  const handleRetry = useCallback(() => {
    dispatch({ type: 'RETRY' });
  }, []);

  const handleOptimisticAppend = useCallback(
    (comment: PostComment) => {
      if (!postId) return;
      dispatch({ type: 'OPTIMISTIC_APPEND', postId, comment });
    },
    [postId]
  );

  const handleReconcileOptimistic = useCallback((optimisticId: string, saved: PostComment) => {
    dispatch({ type: 'RECONCILE_OPTIMISTIC', optimisticId, saved });
  }, []);

  const handleRemoveOptimistic = useCallback((commentId: string) => {
    dispatch({ type: 'REMOVE_COMMENT', commentId });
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

  const handleRequestReport = useCallback((comment: PostComment) => {
    dispatch({ type: 'OPEN_MODERATION', kind: 'report', comment });
  }, []);

  const handleRequestBlock = useCallback((comment: PostComment) => {
    dispatch({ type: 'OPEN_MODERATION', kind: 'block', comment });
  }, []);

  const handleRequestDelete = useCallback((comment: PostComment) => {
    dispatch({ type: 'OPEN_MODERATION', kind: 'delete', comment });
  }, []);

  const closeModeration = useCallback(() => {
    dispatch({ type: 'CLOSE_MODERATION' });
  }, []);

  const reportingComment = state.moderation?.kind === 'report' ? state.moderation.comment : null;
  const blockingComment = state.moderation?.kind === 'block' ? state.moderation.comment : null;
  const deletingComment = state.moderation?.kind === 'delete' ? state.moderation.comment : null;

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
    if (!blockingComment || state.actionPending) return;
    dispatch({ type: 'SET_ACTION_PENDING', pending: true });
    try {
      const { error } = await blockUser(blockingComment.authorId);
      if (error) {
        showToast('החסימה נכשלה. נסו שוב.', 'error');
        return;
      }
      dispatch({ type: 'HIDE_AUTHOR', authorId: blockingComment.authorId });
      onUserBlocked?.(blockingComment.authorId);
      dispatch({ type: 'CLOSE_MODERATION' });
      showToast('המשתמש נחסם. התוכן שלו לא יוצג לכם.', 'success');
    } finally {
      dispatch({ type: 'SET_ACTION_PENDING', pending: false });
    }
  }, [blockingComment, onUserBlocked, state.actionPending]);

  const handleDeleteConfirm = useCallback(async () => {
    if (!deletingComment || state.actionPending) return;
    dispatch({ type: 'SET_ACTION_PENDING', pending: true });
    try {
      const { error } = await deleteComment(deletingComment.id);
      if (error) {
        showToast('מחיקת התגובה נכשלה. נסו שוב.', 'error');
        return;
      }
      dispatch({ type: 'REMOVE_COMMENT', commentId: deletingComment.id });
      if (postId) onCommentDeleted?.(postId);
      dispatch({ type: 'CLOSE_MODERATION' });
      showToast('התגובה נמחקה', 'success');
    } finally {
      dispatch({ type: 'SET_ACTION_PENDING', pending: false });
    }
  }, [deletingComment, onCommentDeleted, postId, state.actionPending]);

  const isLoadedForPost = activePostId !== null && state.loadedPostId === activePostId;
  const isErrorForPost = activePostId !== null && state.errorPostId === activePostId;
  const isLoading = activePostId !== null && !isLoadedForPost && !isErrorForPost;
  const currentComments = isLoadedForPost ? state.comments : EMPTY_COMMENTS;

  const visibleComments = useMemo(
    () => currentComments.filter((c) => !state.hiddenAuthorIds.has(c.authorId)),
    [currentComments, state.hiddenAuthorIds]
  );

  const composerFooter = useMemo(
    () =>
      postId ? (
        <CommentComposer
          key={postId}
          postId={postId}
          currentUserId={currentUserId}
          onOptimisticAppend={handleOptimisticAppend}
          onReconcileOptimistic={handleReconcileOptimistic}
          onRemoveOptimistic={handleRemoveOptimistic}
          onCommentAdded={handleCommentAdded}
          onRateLimited={handleRateLimited}
        />
      ) : undefined,
    [
      currentUserId,
      handleCommentAdded,
      handleOptimisticAppend,
      handleRateLimited,
      handleReconcileOptimistic,
      handleRemoveOptimistic,
      postId,
    ]
  );

  return (
    <>
      <Sheet
        isOpen={isOpen}
        onClose={onClose}
        title="תגובות"
        initialFocusSelector="#comment-input"
        footer={composerFooter}
      >
        <div dir="rtl" className="flex min-h-[180px] flex-col">
          <CommentThreadBody
            isLoading={isLoading}
            isError={isErrorForPost}
            comments={visibleComments}
            currentUserId={currentUserId}
            listEndRef={listEndRef}
            onRetry={handleRetry}
            onNavigateProfile={onClose}
            onRequestReport={handleRequestReport}
            onRequestBlock={handleRequestBlock}
            onRequestDelete={handleRequestDelete}
          />
        </div>
      </Sheet>

      <ReportReasonSheet
        isOpen={reportingComment !== null}
        onClose={closeModeration}
        onPick={handleReportPick}
      />

      <ConfirmDialog
        isOpen={blockingComment !== null}
        variant="danger"
        title="חסימת משתמש"
        description={`לחסום את ${blockingComment?.authorName ?? 'המשתמש'}? התוכן שלו לא יוצג לכם.`}
        confirmLabel="חסימה"
        isPending={state.actionPending}
        pendingLabel="חוסם…"
        onConfirm={() => void handleBlockConfirm()}
        onCancel={closeModeration}
      />

      <ConfirmDialog
        isOpen={deletingComment !== null}
        variant="danger"
        title="מחיקת תגובה"
        description="למחוק את התגובה הזו? פעולה זו אינה ניתנת לביטול."
        confirmLabel="מחיקה"
        isPending={state.actionPending}
        pendingLabel="מוחק…"
        onConfirm={() => void handleDeleteConfirm()}
        onCancel={closeModeration}
      />
    </>
  );
}

export default CommentSheet;
