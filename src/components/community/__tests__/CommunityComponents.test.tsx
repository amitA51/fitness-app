import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Post, PostComment } from '../../../services/community/types';
import { CommentSheet } from '../CommentSheet';
import { PostCard } from '../PostCard';
import { PostComposer } from '../PostComposer';
import { ReportReasonSheet } from '../ReportReasonSheet';

const listCommentsMock = vi.fn();
const addCommentMock = vi.fn();
const deleteCommentMock = vi.fn();
const reportContentMock = vi.fn();
const blockUserMock = vi.fn();

vi.mock('../../../services/community/communityService', () => ({
  listComments: (...args: unknown[]) => listCommentsMock(...args),
  addComment: (...args: unknown[]) => addCommentMock(...args),
  deleteComment: (...args: unknown[]) => deleteCommentMock(...args),
  reportContent: (...args: unknown[]) => reportContentMock(...args),
  blockUser: (...args: unknown[]) => blockUserMock(...args),
}));

const SAMPLE_POST: Post = {
  id: 'post-1',
  authorId: 'user-2',
  authorName: 'נועה',
  body: 'סט אחרון של סקוואט 100 ק״ג!',
  topic: 'שיא אישי',
  imageUrl: null,
  likeCount: 3,
  commentCount: 1,
  createdAt: '2026-05-10T10:00:00.000Z',
  likedByMe: false,
};

const SAMPLE_COMMENT: PostComment = {
  id: 'comment-1',
  postId: 'post-1',
  authorId: 'user-3',
  authorName: 'דניאל',
  body: 'אלופה!',
  createdAt: new Date().toISOString(),
};

describe('Community components', () => {
  beforeEach(() => {
    listCommentsMock.mockReset();
    addCommentMock.mockReset();
    deleteCommentMock.mockReset();
    reportContentMock.mockReset();
    blockUserMock.mockReset();
  });

  it('PostComposer hides resize grip, keeps char counter quiet at rest, shows remaining while typing, and submits trimmed body + topic', async () => {
    const onSubmit = vi.fn(async () => ({ ok: true }));
    render(<PostComposer onSubmit={onSubmit} />);

    const textarea = screen.getByLabelText('שתפו עם הקהילה');
    expect(textarea.className).toContain('resize-none');
    expect(textarea.className).not.toContain('resize-y');
    expect(screen.getByText('נושא:')).toBeInTheDocument();
    expect(screen.queryByText(/תווים נותרו/)).not.toBeInTheDocument();

    fireEvent.change(textarea, { target: { value: '  אימון כוח מצוין  ' } });
    expect(screen.getByText(/תווים נותרו/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'אימון' }));
    fireEvent.click(screen.getByRole('button', { name: 'שליחת פוסט' }));

    await waitFor(() => expect(onSubmit).toHaveBeenCalledWith('אימון כוח מצוין', 'אימון'));
    expect(textarea).toHaveValue('');
    expect(screen.queryByText(/תווים נותרו/)).not.toBeInTheDocument();
  });

  it('PostComposer shows inline error below input on generic submit failure', async () => {
    const onSubmit = vi.fn(async () => ({ ok: false }));
    render(<PostComposer onSubmit={onSubmit} />);

    fireEvent.change(screen.getByLabelText('שתפו עם הקהילה'), {
      target: { value: 'בדיקה' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'שליחת פוסט' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('שגיאה בשליחת הפוסט. נסו שוב.');
  });

  it('PostCard opens moderation menu for other authors and files report with chosen reason', async () => {
    const onReport = vi.fn(async () => {});
    const onBlock = vi.fn(async () => {});
    const onLike = vi.fn(async () => {});
    const onCommentOpen = vi.fn();

    render(
      <MemoryRouter>
        <PostCard
          post={SAMPLE_POST}
          currentUserId="user-1"
          onLike={onLike}
          onReport={onReport}
          onBlock={onBlock}
          onCommentOpen={onCommentOpen}
        />
      </MemoryRouter>
    );

    fireEvent.click(screen.getByRole('button', { name: 'אפשרויות נוספות' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'דיווח' }));

    expect(await screen.findByText('דיווח על תוכן')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'ספאם' }));

    await waitFor(() => expect(onReport).toHaveBeenCalledWith('post-1', 'spam'));
  });

  it('PostCard shows delete confirmation for own post', async () => {
    const onDelete = vi.fn(async () => {});

    render(
      <MemoryRouter>
        <PostCard
          post={{ ...SAMPLE_POST, authorId: 'user-1' }}
          currentUserId="user-1"
          onLike={vi.fn(async () => {})}
          onReport={vi.fn(async () => {})}
          onBlock={vi.fn(async () => {})}
          onDelete={onDelete}
          onCommentOpen={vi.fn()}
        />
      </MemoryRouter>
    );

    fireEvent.click(screen.getByRole('button', { name: 'אפשרויות נוספות' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'מחיקה' }));

    expect(await screen.findByText('מחיקת פוסט')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'מחיקה' }));

    await waitFor(() => expect(onDelete).toHaveBeenCalledWith('post-1'));
  });

  it('ReportReasonSheet picks a reason and closes cleanly', async () => {
    const onPick = vi.fn(async () => {});
    const onClose = vi.fn();

    render(<ReportReasonSheet isOpen={true} onClose={onClose} onPick={onPick} />);

    fireEvent.click(screen.getByRole('button', { name: 'הטרדה' }));
    await waitFor(() => expect(onPick).toHaveBeenCalledWith('harassment'));
    expect(onClose).toHaveBeenCalled();
  });

  it('CommentSheet loads comments, handles retry on error, and appends new comments optimistically', async () => {
    listCommentsMock.mockRejectedValueOnce(new Error('network'));
    listCommentsMock.mockResolvedValueOnce([SAMPLE_COMMENT]);
    addCommentMock.mockResolvedValueOnce({
      comment: {
        id: 'comment-2',
        postId: 'post-1',
        authorId: 'user-1',
        authorName: 'עמית',
        body: 'תודה רבה!',
        createdAt: new Date().toISOString(),
      },
      error: null,
    });
    const onCommentAdded = vi.fn();

    render(
      <MemoryRouter>
        <CommentSheet
          postId="post-1"
          isOpen={true}
          onClose={vi.fn()}
          currentUserId="user-1"
          onCommentAdded={onCommentAdded}
        />
      </MemoryRouter>
    );

    expect(await screen.findByText('לא ניתן לטעון תגובות כרגע.')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'נסו שוב' }));
    expect(await screen.findByText('אלופה!')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('הוספת תגובה'), { target: { value: 'תודה רבה!' } });
    fireEvent.click(screen.getByRole('button', { name: 'שליחת תגובה' }));

    await waitFor(() => expect(onCommentAdded).toHaveBeenCalledWith('post-1'));
    expect(screen.getByText('תודה רבה!')).toBeInTheDocument();
  });
});
