// ============================================================================
// Pure state reducer for PostCard interactive state (like pending + moderation
// / delete dialog lifecycle). Consolidates related UI flags and makes mutually
// exclusive dialogs impossible to overlap.
// ============================================================================

export type PostDialogKind = 'report' | 'block' | 'delete';

export interface PostCardState {
  activeDialog: PostDialogKind | null;
  likePending: boolean;
  actionPending: boolean;
}

export type PostCardAction =
  | { type: 'OPEN_DIALOG'; dialog: PostDialogKind }
  | { type: 'CLOSE_DIALOG' }
  | { type: 'SET_LIKE_PENDING'; pending: boolean }
  | { type: 'SET_ACTION_PENDING'; pending: boolean };

export const INITIAL_POST_CARD_STATE: PostCardState = {
  activeDialog: null,
  likePending: false,
  actionPending: false,
};

export function postCardReducer(state: PostCardState, action: PostCardAction): PostCardState {
  switch (action.type) {
    case 'OPEN_DIALOG':
      return { ...state, activeDialog: action.dialog };
    case 'CLOSE_DIALOG':
      return { ...state, activeDialog: null };
    case 'SET_LIKE_PENDING':
      return state.likePending === action.pending
        ? state
        : { ...state, likePending: action.pending };
    case 'SET_ACTION_PENDING':
      return state.actionPending === action.pending
        ? state
        : { ...state, actionPending: action.pending };
  }
}
