// ============================================================================
// Pure state reducer for CommentSheet: thread loading, optimistic comment
// lifecycle, client-side hidden authors, and mutually exclusive moderation
// modals (report / block / delete).
// ============================================================================

import type { PostComment } from '../../services/community/types';

export type CommentModerationKind = 'report' | 'block' | 'delete';

export interface CommentModerationModal {
  kind: CommentModerationKind;
  comment: PostComment;
}

export interface CommentSheetState {
  loadedPostId: string | null;
  errorPostId: string | null;
  reloadTick: number;
  comments: PostComment[];
  hiddenAuthorIds: ReadonlySet<string>;
  moderation: CommentModerationModal | null;
  actionPending: boolean;
  scrollNonce: number;
}

export type CommentSheetAction =
  | { type: 'LOAD_SUCCESS'; postId: string; comments: PostComment[] }
  | { type: 'LOAD_ERROR'; postId: string }
  | { type: 'RETRY' }
  | { type: 'OPTIMISTIC_APPEND'; postId: string; comment: PostComment }
  | { type: 'RECONCILE_OPTIMISTIC'; optimisticId: string; saved: PostComment }
  | { type: 'REMOVE_COMMENT'; commentId: string }
  | { type: 'HIDE_AUTHOR'; authorId: string }
  | { type: 'OPEN_MODERATION'; kind: CommentModerationKind; comment: PostComment }
  | { type: 'CLOSE_MODERATION' }
  | { type: 'SET_ACTION_PENDING'; pending: boolean };

export const INITIAL_COMMENT_SHEET_STATE: CommentSheetState = {
  loadedPostId: null,
  errorPostId: null,
  reloadTick: 0,
  comments: [],
  hiddenAuthorIds: new Set<string>(),
  moderation: null,
  actionPending: false,
  scrollNonce: 0,
};

export function commentSheetReducer(
  state: CommentSheetState,
  action: CommentSheetAction
): CommentSheetState {
  switch (action.type) {
    case 'LOAD_SUCCESS':
      return {
        ...state,
        loadedPostId: action.postId,
        errorPostId: null,
        comments: action.comments,
      };
    case 'LOAD_ERROR':
      return {
        ...state,
        loadedPostId: null,
        errorPostId: action.postId,
      };
    case 'RETRY':
      return {
        ...state,
        loadedPostId: null,
        errorPostId: null,
        reloadTick: state.reloadTick + 1,
      };
    case 'OPTIMISTIC_APPEND':
      return {
        ...state,
        loadedPostId: action.postId,
        errorPostId: null,
        comments: [...state.comments, action.comment],
        scrollNonce: state.scrollNonce + 1,
      };
    case 'RECONCILE_OPTIMISTIC':
      return {
        ...state,
        comments: state.comments.map((c) => (c.id === action.optimisticId ? action.saved : c)),
      };
    case 'REMOVE_COMMENT':
      return {
        ...state,
        comments: state.comments.filter((c) => c.id !== action.commentId),
      };
    case 'HIDE_AUTHOR': {
      const next = new Set(state.hiddenAuthorIds);
      next.add(action.authorId);
      return { ...state, hiddenAuthorIds: next };
    }
    case 'OPEN_MODERATION':
      return {
        ...state,
        moderation: { kind: action.kind, comment: action.comment },
      };
    case 'CLOSE_MODERATION':
      return { ...state, moderation: null };
    case 'SET_ACTION_PENDING':
      return state.actionPending === action.pending
        ? state
        : { ...state, actionPending: action.pending };
  }
}
