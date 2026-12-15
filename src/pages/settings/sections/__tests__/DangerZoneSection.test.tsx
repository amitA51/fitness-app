// ============================================================================
// T-142 — DangerZoneSection: guest vs signed-in.
// ============================================================================
// A guest has no account and no cloud copy. The account-deletion card used to
// render for them with nothing in it but "unavailable as a guest", and the
// training-data copy promised deletion "from the device and the cloud" when
// deleteAllUserData skips the cloud purge without a user.
// ============================================================================

import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const auth = vi.hoisted(() => ({ user: null as { email: string } | null }));
vi.mock('../../../../contexts/AuthContext', () => ({
  useAuth: () => ({ user: auth.user }),
}));

vi.mock('../../../../services/accountService', () => ({
  deleteAccount: vi.fn(async () => ({ ok: true })),
  deleteAccountErrorMessage: () => 'error',
}));

// Plain node: the assertion is on the copy and the decision, not the modal.
vi.mock('../../../../components/ui/ConfirmDialog', () => ({
  ConfirmDialog: ({
    isOpen,
    title,
    description,
    onConfirm,
  }: {
    isOpen: boolean;
    title: string;
    description: string;
    onConfirm: () => void;
  }) =>
    isOpen ? (
      <dialog open role="alertdialog" aria-label={title}>
        {description}
        <button type="button" onClick={onConfirm}>
          אישור
        </button>
      </dialog>
    ) : null,
}));

import { DangerZoneSection } from '../DangerZoneSection';

beforeEach(() => {
  auth.user = null;
});

describe('DangerZoneSection · guest', () => {
  it('does not render the account-deletion card', () => {
    render(<DangerZoneSection onDeleteAll={vi.fn()} />);

    expect(screen.queryByRole('button', { name: /מחיקת החשבון/ })).toBeNull();
    expect(screen.queryByText(/מחיקת חשבון זמינה רק/)).toBeNull();
  });

  it('describes a device-only deletion, without promising the cloud', async () => {
    const onDeleteAll = vi.fn();
    render(<DangerZoneSection onDeleteAll={onDeleteAll} />);

    expect(screen.getByText(/תסיר מהמכשיר את האימונים/)).toBeInTheDocument();
    expect(screen.queryByText(/ומהענן/)).toBeNull();

    await userEvent.click(screen.getByRole('button', { name: 'מחיקת נתוני האימון' }));
    const dialog = screen.getByRole('alertdialog', { name: 'מחיקת נתוני האימון' });
    expect(dialog.textContent).not.toContain('ענן');

    await userEvent.click(screen.getByRole('button', { name: 'אישור' }));
    expect(onDeleteAll).toHaveBeenCalledTimes(1);
  });
});

describe('DangerZoneSection · signed in', () => {
  beforeEach(() => {
    auth.user = { email: 'lifter@example.com' };
  });

  it('keeps account deletion reachable, gated on typing the email', async () => {
    render(<DangerZoneSection onDeleteAll={vi.fn()} />);

    const del = screen.getByRole('button', { name: 'מחיקת החשבון לצמיתות' });
    expect(del).toBeDisabled();

    await userEvent.type(screen.getByLabelText('כתובת הדוא״ל של החשבון'), 'lifter@example.com');
    expect(del).not.toBeDisabled();
  });

  it('says the training-data deletion reaches the cloud too', () => {
    render(<DangerZoneSection onDeleteAll={vi.fn()} />);

    expect(screen.getByText(/מהמכשיר ומהענן/)).toBeInTheDocument();
  });
});
