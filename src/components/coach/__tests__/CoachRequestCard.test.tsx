import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { MyCoachRequestState } from '../../../services/coach/coachRequestService';

// CoachRequestCard: a trainee asks for a coach account. The card must vanish
// (no toast, no error) whenever the request cannot be made, show the pending
// line once sent, and never render for a coach.

const getMyCoachRequest = vi.fn();
const submitCoachRequest = vi.fn();

vi.mock('../../../services/coach/coachRequestService', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('../../../services/coach/coachRequestService')>();
  return {
    ...actual,
    getMyCoachRequest: () => getMyCoachRequest(),
    submitCoachRequest: (input: unknown) => submitCoachRequest(input),
  };
});

const coach = { isCoach: false, loading: false, refresh: vi.fn(async () => {}) };
vi.mock('../../../contexts/CoachContext', () => ({
  useCoach: () => coach,
}));

import { CoachRequestCard } from '../CoachRequestCard';

const renderCard = (props: Parameters<typeof CoachRequestCard>[0] = {}) =>
  render(
    <MemoryRouter>
      <CoachRequestCard {...props} />
    </MemoryRouter>
  );

const PENDING: MyCoachRequestState = {
  kind: 'request',
  request: {
    userId: 'u1',
    businessName: 'סטודיו דנה',
    phone: null,
    message: null,
    status: 'pending',
    createdAt: null,
    decidedAt: null,
  },
};

beforeEach(() => {
  vi.clearAllMocks();
  coach.isCoach = false;
  coach.loading = false;
  getMyCoachRequest.mockResolvedValue({ kind: 'none' });
});

describe('CoachRequestCard', () => {
  it('renders nothing, heading included, while the backend is unavailable', async () => {
    getMyCoachRequest.mockResolvedValue({ kind: 'unavailable' });
    const { container } = renderCard({ sectionLabel: 'חשבון מאמן' });

    await waitFor(() => expect(getMyCoachRequest).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
    expect(screen.queryByText('חשבון מאמן')).not.toBeInTheDocument();
  });

  it('never renders or reads for a coach account', () => {
    coach.isCoach = true;
    const { container } = renderCard();

    expect(container).toBeEmptyDOMElement();
    expect(getMyCoachRequest).not.toHaveBeenCalled();
  });

  it('opens the form, refuses an empty name, then sends and shows the pending line', async () => {
    submitCoachRequest.mockResolvedValue({ ok: true, request: PENDING.request });
    renderCard({ sectionLabel: 'חשבון מאמן' });

    expect(await screen.findByText('אני מאמן/ת — בקשת חשבון מאמן')).toBeInTheDocument();
    expect(screen.getByText('חשבון מאמן')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'לבקשת חשבון מאמן' }));
    await userEvent.click(screen.getByRole('button', { name: 'שליחת הבקשה' }));
    expect(screen.getByText('כתבו את שם העסק או את השם המקצועי שלכם')).toBeInTheDocument();
    expect(submitCoachRequest).not.toHaveBeenCalled();

    await userEvent.type(screen.getByLabelText('שם העסק או השם המקצועי'), 'סטודיו דנה');
    await userEvent.type(screen.getByLabelText('טלפון לחזרה (לא חובה)'), '050-1234567');
    await userEvent.click(screen.getByRole('button', { name: 'שליחת הבקשה' }));

    await waitFor(() =>
      expect(submitCoachRequest).toHaveBeenCalledWith({
        businessName: 'סטודיו דנה',
        phone: '050-1234567',
        message: '',
      })
    );
    expect(await screen.findByRole('status')).toHaveTextContent('הבקשה נשלחה — נחזור אליכם');
  });

  it('shows the pending line straight away for a request already on file', async () => {
    getMyCoachRequest.mockResolvedValue(PENDING);
    renderCard();

    expect(await screen.findByRole('status')).toHaveTextContent('הבקשה נשלחה — נחזור אליכם');
    expect(screen.queryByRole('button', { name: 'לבקשת חשבון מאמן' })).not.toBeInTheDocument();
  });

  it('keeps the form open with a Hebrew message when the send is rate limited', async () => {
    submitCoachRequest.mockResolvedValue({ ok: false, error: 'rate_limited' });
    renderCard();

    await userEvent.click(await screen.findByRole('button', { name: 'לבקשת חשבון מאמן' }));
    await userEvent.type(screen.getByLabelText('שם העסק או השם המקצועי'), 'סטודיו');
    await userEvent.click(screen.getByRole('button', { name: 'שליחת הבקשה' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('יש כרגע עומס בקשות');
    expect(screen.getByLabelText('שם העסק או השם המקצועי')).toBeInTheDocument();
  });

  it('disappears quietly when the send finds the table missing', async () => {
    submitCoachRequest.mockResolvedValue({ ok: false, error: 'unavailable' });
    const { container } = renderCard();

    await userEvent.click(await screen.findByRole('button', { name: 'לבקשת חשבון מאמן' }));
    await userEvent.type(screen.getByLabelText('שם העסק או השם המקצועי'), 'סטודיו');
    await userEvent.click(screen.getByRole('button', { name: 'שליחת הבקשה' }));

    await waitFor(() => expect(container).toBeEmptyDOMElement());
  });
});
