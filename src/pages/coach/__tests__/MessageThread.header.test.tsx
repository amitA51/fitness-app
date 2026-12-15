// ============================================================================
// MessageThread — the header stays on screen (T-162 finding 3, T-167)
// ============================================================================
// The window scrolls the thread and jumps to the newest message, which carried
// the shell header (name + back button) out of view even with 4 messages. The
// header is CoachPage's (./_shared); the thread pins it with a sticky rule that
// matches only the header whose page holds a thread. The real scroll behaviour
// is checked in a browser (visual-qa/b50/T-167); here we pin the rule and its
// scope for both viewers.
// ============================================================================

import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Message } from '../../../types/coach';

const ME = 'user-me';
const OTHER = 'user-other';

const thread = vi.hoisted(() => ({ messages: [] as Message[] }));

vi.mock('../../../services/coach/messageService', () => ({
  getThreadPage: vi.fn(async () => ({ messages: thread.messages, hasMore: false })),
  markThreadRead: vi.fn(async () => undefined),
  sendMessage: vi.fn(async () => ({ error: null })),
}));
vi.mock('../../../services/coach/realtime', () => ({
  subscribeToThread: vi.fn(() => () => undefined),
}));
vi.mock('../../../services/coach/profileService', () => ({
  getProfilesByIds: vi.fn(async () => new Map([[OTHER, { displayName: 'נועה לוי' }]])),
}));
vi.mock('../../../contexts/AuthContext', () => ({
  useAuth: () => ({ user: { id: ME } }),
}));
vi.mock('../../../components/ui/GlobalToast', () => ({ showToast: vi.fn() }));

import MessageThread from '../MessageThread';

const message = (i: number): Message => ({
  id: `m-${i}`,
  coachId: OTHER,
  clientId: ME,
  senderId: i % 2 ? ME : OTHER,
  body: `הודעה מספר ${i}`,
  attachments: [],
  readAt: null,
  createdAt: new Date(Date.UTC(2026, 9, 29, 8, i)).toISOString(),
});

const renderThread = (viewer: 'coach' | 'trainee') => {
  const base = viewer === 'coach' ? '/coach/messages' : '/my-coach/messages';
  return render(
    <MemoryRouter initialEntries={[`${base}/${OTHER}`]}>
      <Routes>
        <Route path={`${base}/:otherId`} element={<MessageThread viewer={viewer} />} />
      </Routes>
    </MemoryRouter>
  );
};

beforeAll(() => {
  // jsdom has no layout; the thread calls this on every new message.
  Element.prototype.scrollIntoView = vi.fn();
});

beforeEach(() => {
  thread.messages = Array.from({ length: 12 }, (_, i) => message(i + 1));
});

describe.each(['coach', 'trainee'] as const)('MessageThread (%s view) header', (viewer) => {
  it('is the sticky, opaque layer above the bubbles', async () => {
    renderThread(viewer);
    await screen.findByText('הודעה מספר 12');

    const header = screen.getByRole('banner');
    expect(header).toHaveTextContent('נועה לוי');
    expect(screen.getByRole('button', { name: 'חזרה' })).toBeInTheDocument();

    const style = getComputedStyle(header);
    expect(style.position).toBe('sticky');
    expect(style.top).toBe('0px');
    expect(style.zIndex).toBe('100');
    expect(style.background || style.backgroundColor).toContain('var(--fs-bg)');
  });

  it('the rule reaches only the header of a page that holds the thread', async () => {
    const { container } = renderThread(viewer);
    await waitFor(() => expect(container.querySelector('[data-message-thread]')).not.toBeNull());

    // Any other header (another screen's shell, a dialog) does not match.
    const elsewhere = document.createElement('header');
    document.body.appendChild(elsewhere);
    expect(getComputedStyle(elsewhere).position).not.toBe('sticky');
    elsewhere.remove();
  });
});
