import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { KeyboardShortcutsModal } from '../KeyboardShortcutsModal';

describe('KeyboardShortcutsModal', () => {
  it('renders all shortcut groups when open and closes via close button', () => {
    const onClose = vi.fn();
    const onOpen = vi.fn();
    render(<KeyboardShortcutsModal isOpen onClose={onClose} onOpen={onOpen} />);

    expect(screen.getByRole('dialog', { name: 'קיצורי מקלדת' })).toBeInTheDocument();
    expect(screen.getByText('ניווט וחיפוש כללי')).toBeInTheDocument();
    expect(screen.getByText('סטודיו אימון פעיל (מחשב)')).toBeInTheDocument();
    expect(screen.getByText('טיימר מנוחה והזנת מספרים')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'סגירת קיצורי מקלדת' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('toggles via ? and Shift+Slash unless typing in an editable element or disabled', () => {
    const onClose = vi.fn();
    const onOpen = vi.fn();
    const { rerender } = render(
      <div>
        <input aria-label="שדה טקסט" />
        <KeyboardShortcutsModal isOpen={false} onClose={onClose} onOpen={onOpen} />
      </div>
    );

    // Typing ? inside an input must not open the modal.
    const input = screen.getByLabelText('שדה טקסט');
    fireEvent.keyDown(input, { key: '?' });
    expect(onOpen).not.toHaveBeenCalled();

    // Pressing ? on window opens it.
    fireEvent.keyDown(window, { key: '?' });
    expect(onOpen).toHaveBeenCalledTimes(1);

    // Pressing Shift+Slash while open closes it.
    rerender(
      <div>
        <input aria-label="שדה טקסט" />
        <KeyboardShortcutsModal isOpen onClose={onClose} onOpen={onOpen} />
      </div>
    );
    fireEvent.keyDown(window, { key: '/', code: 'Slash', shiftKey: true });
    expect(onClose).toHaveBeenCalledTimes(1);

    // When listenToShortcut=false, key presses are ignored.
    onOpen.mockClear();
    rerender(
      <KeyboardShortcutsModal
        isOpen={false}
        onClose={onClose}
        onOpen={onOpen}
        listenToShortcut={false}
      />
    );
    fireEvent.keyDown(window, { key: '?' });
    expect(onOpen).not.toHaveBeenCalled();
  });
});
