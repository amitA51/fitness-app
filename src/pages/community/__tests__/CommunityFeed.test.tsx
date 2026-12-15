import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { FeedItem } from '../../../services/community/types';
import CommunityFeed from '../CommunityFeed';

const listFeedPostsMock = vi.fn();
const createPostMock = vi.fn();
const deletePostMock = vi.fn();
const toggleLikeMock = vi.fn();
const reportContentMock = vi.fn();
const blockUserMock = vi.fn();
const listCommentsMock = vi.fn();

vi.mock('../../../contexts/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'user-1' } }),
}));

vi.mock('../../../services/community/communityService', () => ({
  listFeedPosts: (...args: unknown[]) => listFeedPostsMock(...args),
  createPost: (...args: unknown[]) => createPostMock(...args),
  deletePost: (...args: unknown[]) => deletePostMock(...args),
  toggleLike: (...args: unknown[]) => toggleLikeMock(...args),
  reportContent: (...args: unknown[]) => reportContentMock(...args),
  blockUser: (...args: unknown[]) => blockUserMock(...args),
  listComments: (...args: unknown[]) => listCommentsMock(...args),
  addComment: vi.fn(async () => ({ comment: null, error: null })),
  deleteComment: vi.fn(async () => ({ error: null })),
}));

const SAMPLE_POST: FeedItem = {
  id: 'post-1',
  authorId: 'user-2',
  authorName: 'נועה',
  body: 'שיא חדש בדדליפט היום!',
  topic: 'שיא אישי',
  imageUrl: null,
  createdAt: '2026-05-10T10:00:00.000Z',
  likeCount: 5,
  commentCount: 2,
  likedByMe: false,
};

function renderFeed() {
  return render(
    <MemoryRouter>
      <CommunityFeed />
    </MemoryRouter>
  );
}

describe('CommunityFeed', () => {
  beforeEach(() => {
    listFeedPostsMock.mockReset();
    createPostMock.mockReset();
    deletePostMock.mockReset();
    toggleLikeMock.mockReset();
    reportContentMock.mockReset();
    blockUserMock.mockReset();
    listCommentsMock.mockReset();

    createPostMock.mockResolvedValue({ post: null, error: null });
    deletePostMock.mockResolvedValue({ error: null });
    toggleLikeMock.mockResolvedValue(true);
    reportContentMock.mockResolvedValue({ error: null });
    blockUserMock.mockResolvedValue({ error: null });
    listCommentsMock.mockResolvedValue([]);
  });

  it('pairs min-h-screen with min-h-[100dvh] and renders loading -> populated feed with LTR kinetic stats', async () => {
    listFeedPostsMock.mockResolvedValueOnce([SAMPLE_POST]);
    const { container } = renderFeed();

    const root = container.firstElementChild as HTMLElement;
    expect(root.className).toContain('min-h-screen');
    expect(root.className).toContain('min-h-[100dvh]');
    expect(screen.getByRole('status', { name: 'טוען פוסטים' })).toBeInTheDocument();

    expect(await screen.findByText('שיא חדש בדדליפט היום!')).toBeInTheDocument();

    const refreshBtn = screen.getByRole('button', { name: 'רענון פיד' });
    expect(refreshBtn.className).toContain('min-w-[44px]');
    expect(refreshBtn.className).toContain('min-h-[44px]');
    expect(refreshBtn.className).toContain('motion-reduce:active:scale-100');

    const allFilter = screen.getByRole('button', { name: 'הכל' });
    expect(allFilter.className).toContain('min-h-[44px]');
    expect(allFilter.className).toContain('active:scale-[0.98]');
    expect(allFilter.className).toContain('motion-reduce:active:scale-100');
  });

  it('renders a composed error state with a >= 44px retry CTA that reloads the feed', async () => {
    listFeedPostsMock.mockRejectedValueOnce(new Error('offline'));
    listFeedPostsMock.mockResolvedValueOnce([SAMPLE_POST]);

    renderFeed();

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('לא ניתן לטעון את הפיד כרגע');

    const retryBtn = screen.getByRole('button', { name: 'נסו שוב' });
    expect(retryBtn.className).toContain('min-h-[44px]');
    expect(retryBtn.className).toContain('active:scale-[0.98]');

    fireEvent.click(retryBtn);
    await waitFor(() => expect(screen.getByText('שיא חדש בדדליפט היום!')).toBeInTheDocument());
  });

  it('renders a composed empty state with an actionable CTA', async () => {
    listFeedPostsMock.mockResolvedValueOnce([]);
    renderFeed();

    expect(await screen.findByText('עדיין אין פוסטים')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'כתיבת פוסט ראשון' })).toBeInTheDocument();
  });

  it('toggles like optimistically and rolls back cleanly when toggleLike fails', async () => {
    listFeedPostsMock.mockResolvedValueOnce([SAMPLE_POST]);
    toggleLikeMock.mockResolvedValueOnce(null);

    renderFeed();
    await screen.findByText('שיא חדש בדדליפט היום!');

    const likeBtn = screen.getByRole('button', { name: 'לייק' });
    expect(likeBtn).toHaveTextContent('5');

    fireEvent.click(likeBtn);
    await waitFor(() => expect(toggleLikeMock).toHaveBeenCalledWith('post-1'));
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'לייק' })).toHaveTextContent('5')
    );
  });

  it('filters posts by topic and supports creating a new post', async () => {
    const newPost: FeedItem = {
      ...SAMPLE_POST,
      id: 'post-2',
      authorId: 'user-1',
      authorName: 'עמית',
      body: 'אימון בוקר מצוין!',
      topic: 'אימון',
      likeCount: 0,
      commentCount: 0,
    };

    listFeedPostsMock.mockResolvedValueOnce([SAMPLE_POST]);
    listFeedPostsMock.mockResolvedValueOnce([]);
    createPostMock.mockResolvedValueOnce({ post: newPost, error: null });

    renderFeed();
    await screen.findByText('שיא חדש בדדליפט היום!');

    const filterButtons = screen.getAllByRole('button', { name: 'אימון' });
    const feedFilterBtn = filterButtons[filterButtons.length - 1];
    expect(feedFilterBtn).toBeDefined();
    fireEvent.click(feedFilterBtn!);

    await waitFor(() =>
      expect(listFeedPostsMock).toHaveBeenLastCalledWith({
        limit: 30,
        topic: 'אימון',
        throwOnError: true,
      })
    );

    const textarea = screen.getByLabelText('שתפו עם הקהילה');
    fireEvent.change(textarea, { target: { value: 'אימון בוקר מצוין!' } });
    fireEvent.click(screen.getByRole('button', { name: 'שליחת פוסט' }));

    expect(await screen.findByText('אימון בוקר מצוין!')).toBeInTheDocument();
  });
});
