import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PushRationaleCard } from '../PushRationaleCard';

const push = vi.hoisted(() => ({
  shouldOfferPushRationale: vi.fn(),
  acceptPushRationale: vi.fn(),
  declinePushRationale: vi.fn(),
  refreshPushRegistration: vi.fn(),
}));

vi.mock('../../../services/push/nativePush', () => push);

beforeEach(() => {
  push.shouldOfferPushRationale.mockReset();
  push.acceptPushRationale.mockReset().mockResolvedValue({ ok: true });
  push.declinePushRationale.mockReset();
  push.refreshPushRegistration.mockReset().mockResolvedValue({ ok: false, error: 'not_accepted' });
});

describe('PushRationaleCard', () => {
  it('renders nothing when there is nothing to offer (web, Android, signed out, answered)', async () => {
    push.shouldOfferPushRationale.mockResolvedValue(false);
    const { container } = render(<PushRationaleCard audience="trainee" />);
    await waitFor(() => expect(push.shouldOfferPushRationale).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
    // A user who already said yes is re-registered quietly on these screens.
    expect(push.refreshPushRegistration).toHaveBeenCalledTimes(1);
  });

  it('explains first, and asks iOS only after "enable" is tapped', async () => {
    push.shouldOfferPushRationale.mockResolvedValue(true);
    render(<PushRationaleCard audience="trainee" />);
    expect(await screen.findByText('רוצים לדעת מיד כשהמאמן כותב לכם?')).toBeInTheDocument();
    expect(push.acceptPushRationale).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'הפעלת התראות' }));
    await waitFor(() => expect(push.acceptPushRationale).toHaveBeenCalledTimes(1));
    await waitFor(() =>
      expect(screen.queryByText('רוצים לדעת מיד כשהמאמן כותב לכם?')).not.toBeInTheDocument()
    );
  });

  it('"not now" records the answer and hides the card', async () => {
    push.shouldOfferPushRationale.mockResolvedValue(true);
    render(<PushRationaleCard audience="coach" />);
    expect(await screen.findByText('רוצים לדעת מיד כשמתאמן כותב לכם?')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'לא עכשיו' }));
    expect(push.declinePushRationale).toHaveBeenCalledTimes(1);
    expect(push.acceptPushRationale).not.toHaveBeenCalled();
    expect(screen.queryByText('רוצים לדעת מיד כשמתאמן כותב לכם?')).not.toBeInTheDocument();
  });
});
