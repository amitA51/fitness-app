import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { FeedItem } from '../../../services/community/types';
import CommunityFeed from '../CommunityFeed';

const listFeedPostsMock = vi.fn();

vi.mock('../../../contexts/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'user-1' } }),
}));

vi.mock('../../../services/community/communityService', () => ({
  listFeedPosts: (...args: unknown[]) => listFeedPostsMock(...args),
  createPost: vi.fn(async () => ({ post: null, error: null })),
  deletePost: vi.fn(async () => ({ error: null })),
  toggleLike: vi.fn(async () => true),
  reportContent: vi.fn(async () => ({ error: null })),
  blockUser: vi.fn(async () => ({ error: null })),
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
    expect(refreshBtn.style.minWidth).toBe('44px');
    expect(refreshBtn.style.minHeight).toBe('44px');
    expect(refreshBtn.className).toContain('motion-reduce:active:scale-100');

    const allFilter = screen.getByRole('button', { name: 'הכל' });
    expect(allFilter.style.minHeight).toBe('44px');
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
    expect(retryBtn.style.minHeight).toBe('44px');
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
});
