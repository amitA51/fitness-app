// ============================================================================
// Pure state reducer for CommunityFeed — consolidates feed items, topic filter,
// loading/error/pagination flags, hidden authors, and open comment sheet id.
// ============================================================================

import type { CommunityTopic } from '../../components/community/communityTopics';
import type { FeedItem } from '../../services/community/types';

export type FeedStatus = 'loading' | 'ready' | 'error';

export interface CommunityFeedState {
  posts: FeedItem[];
  activeTopic: CommunityTopic | null;
  status: FeedStatus;
  manualRefreshing: boolean;
  loadingMore: boolean;
  hasMore: boolean;
  hiddenAuthorIds: ReadonlySet<string>;
  openCommentPostId: string | null;
}

export type CommunityFeedAction =
  | { type: 'LOAD_START'; silent: boolean }
  | { type: 'LOAD_SUCCESS'; posts: FeedItem[]; hasMore: boolean }
  | { type: 'LOAD_ERROR' }
  | { type: 'SET_TOPIC'; topic: CommunityTopic | null }
  | { type: 'SET_MANUAL_REFRESHING'; refreshing: boolean }
  | { type: 'LOAD_MORE_START' }
  | { type: 'LOAD_MORE_SUCCESS'; page: FeedItem[]; hasMore: boolean }
  | { type: 'LOAD_MORE_END' }
  | { type: 'PREPEND_POST'; post: FeedItem }
  | { type: 'REMOVE_POST'; postId: string }
  | { type: 'TOGGLE_LIKE_OPTIMISTIC'; postId: string }
  | { type: 'RESTORE_POST'; post: FeedItem }
  | { type: 'HIDE_AUTHOR'; authorId: string }
  | { type: 'SET_OPEN_COMMENT_POST'; postId: string | null }
  | { type: 'ADJUST_COMMENT_COUNT'; postId: string; delta: 1 | -1 };

export const INITIAL_COMMUNITY_FEED_STATE: CommunityFeedState = {
  posts: [],
  activeTopic: null,
  status: 'loading',
  manualRefreshing: false,
  loadingMore: false,
  hasMore: false,
  hiddenAuthorIds: new Set<string>(),
  openCommentPostId: null,
};

export function communityFeedReducer(
  state: CommunityFeedState,
  action: CommunityFeedAction
): CommunityFeedState {
  switch (action.type) {
    case 'LOAD_START':
      return action.silent ? state : { ...state, status: 'loading' };
    case 'LOAD_SUCCESS':
      return {
        ...state,
        posts: action.posts,
        hasMore: action.hasMore,
        status: 'ready',
      };
    case 'LOAD_ERROR':
      return { ...state, status: 'error' };
    case 'SET_TOPIC':
      return state.activeTopic === action.topic ? state : { ...state, activeTopic: action.topic };
    case 'SET_MANUAL_REFRESHING':
      return state.manualRefreshing === action.refreshing
        ? state
        : { ...state, manualRefreshing: action.refreshing };
    case 'LOAD_MORE_START':
      return { ...state, loadingMore: true };
    case 'LOAD_MORE_SUCCESS':
      return {
        ...state,
        posts: [...state.posts, ...action.page],
        hasMore: action.hasMore,
      };
    case 'LOAD_MORE_END':
      return { ...state, loadingMore: false };
    case 'PREPEND_POST':
      return { ...state, posts: [action.post, ...state.posts] };
    case 'REMOVE_POST':
      return {
        ...state,
        posts: state.posts.filter((p) => p.id !== action.postId),
      };
    case 'TOGGLE_LIKE_OPTIMISTIC':
      return {
        ...state,
        posts: state.posts.map((p) =>
          p.id === action.postId
            ? {
                ...p,
                likedByMe: !p.likedByMe,
                likeCount: p.likedByMe ? Math.max(0, p.likeCount - 1) : p.likeCount + 1,
              }
            : p
        ),
      };
    case 'RESTORE_POST':
      return {
        ...state,
        posts: state.posts.map((p) => (p.id === action.post.id ? action.post : p)),
      };
    case 'HIDE_AUTHOR': {
      const next = new Set(state.hiddenAuthorIds);
      next.add(action.authorId);
      return { ...state, hiddenAuthorIds: next };
    }
    case 'SET_OPEN_COMMENT_POST':
      return { ...state, openCommentPostId: action.postId };
    case 'ADJUST_COMMENT_COUNT':
      return {
        ...state,
        posts: state.posts.map((p) =>
          p.id === action.postId
            ? { ...p, commentCount: Math.max(0, p.commentCount + action.delta) }
            : p
        ),
      };
  }
}
