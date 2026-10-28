// ============================================================================
// CoachRequestsPanel — the pending coach requests on /admin. The service is
// mocked; the point is that approve / reject send the right decision, that an
// approval refreshes the users list, and that the panel stays out of the way
// before the migration exists or when the queue is empty.
// ============================================================================

import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AdminCoachRequest } from '../../../services/coach/coachRequestService';

const listCoachRequests = vi.fn();
const decideCoachRequest = vi.fn();

vi.mock('../../../services/coach/coachRequestService', () => ({
  listCoachRequests: (status?: string) => listCoachRequests(status),
  decideCoachRequest: (userId: string, approve: boolean) => decideCoachRequest(userId, approve),
}));

import CoachRequestsPanel from '../CoachRequestsPanel';

const request: AdminCoachRequest = {
  userId: 'u1',
  email: 'dana@example.com',
  displayName: 'דנה לוי',
  businessName: 'סטודיו דנה',
  phone: '050-1234567',
  message: 'מאמנת כוח',
  status: 'pending',
  createdAt: '2026-10-28T10:00:00Z',
  decidedAt: null,
};

beforeEach(() => {
  vi.clearAllMocks();
  listCoachRequests.mockResolvedValue({ ok: true, data: [request] });
  decideCoachRequest.mockResolvedValue({ ok: true, data: null });
});

describe('CoachRequestsPanel', () => {
  it('lists a pending request with who asked and how to call back', async () => {
    render(<CoachRequestsPanel />);

    expect(await screen.findByText('סטודיו דנה')).toBeInTheDocument();
    expect(screen.getByText('דנה לוי')).toBeInTheDocument();
    expect(screen.getByText('מאמנת כוח')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '050-1234567' })).toHaveAttribute(
      'href',
      'tel:0501234567'
    );
    expect(listCoachRequests).toHaveBeenCalledWith('pending');
  });

  it('approves, tells the users list to reload, and drops the row', async () => {
    const onApproved = vi.fn();
    render(<CoachRequestsPanel onApproved={onApproved} />);

    listCoachRequests.mockResolvedValue({ ok: true, data: [] });
    await userEvent.click(await screen.findByRole('button', { name: 'אישור הבקשה של סטודיו דנה' }));

    await waitFor(() => expect(decideCoachRequest).toHaveBeenCalledWith('u1', true));
    expect(onApproved).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(screen.queryByText('סטודיו דנה')).not.toBeInTheDocument());
  });

  it('rejects without refreshing the users list', async () => {
    const onApproved = vi.fn();
    render(<CoachRequestsPanel onApproved={onApproved} />);

    await userEvent.click(await screen.findByRole('button', { name: 'דחיית הבקשה של סטודיו דנה' }));

    await waitFor(() => expect(decideCoachRequest).toHaveBeenCalledWith('u1', false));
    expect(onApproved).not.toHaveBeenCalled();
  });

  it('renders nothing before the migration exists, or with an empty queue', async () => {
    listCoachRequests.mockResolvedValue({ ok: false, error: 'missing' });
    const { container, unmount } = render(<CoachRequestsPanel />);
    await waitFor(() => expect(listCoachRequests).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
    unmount();

    listCoachRequests.mockResolvedValue({ ok: true, data: [] });
    const second = render(<CoachRequestsPanel />);
    await waitFor(() => expect(listCoachRequests).toHaveBeenCalledTimes(2));
    expect(second.container).toBeEmptyDOMElement();
  });

  it('offers a retry when the queue fails to load', async () => {
    listCoachRequests.mockResolvedValue({ ok: false, error: 'server' });
    render(<CoachRequestsPanel />);

    expect(await screen.findByRole('alert')).toHaveTextContent('טעינת הבקשות נכשלה');

    listCoachRequests.mockResolvedValue({ ok: true, data: [request] });
    await userEvent.click(screen.getByRole('button', { name: 'נסה שוב' }));
    expect(await screen.findByText('סטודיו דנה')).toBeInTheDocument();
  });
});
