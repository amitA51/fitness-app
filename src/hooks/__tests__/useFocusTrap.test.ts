import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { createElement, useRef } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useFocusTrap } from '../useFocusTrap';

function ModalFixture({
  isOpen,
  onClose,
  lockScroll = true,
  autoFocus = true,
  label = 'modal',
}: {
  isOpen: boolean;
  onClose?: () => void;
  lockScroll?: boolean;
  autoFocus?: boolean;
  label?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useFocusTrap(ref, { isOpen, onClose, lockScroll, autoFocus, closeOnEscape: true });
  return createElement(
    'div',
    { ref, 'data-testid': label },
    createElement('button', { type: 'button', 'data-testid': `${label}-first` }, 'First'),
    createElement('input', { 'data-testid': `${label}-input`, 'aria-label': `${label} input` }),
    createElement('button', { type: 'button', 'data-testid': `${label}-last` }, 'Last')
  );
}

describe('useFocusTrap', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    document.body.style.overflow = 'auto';
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    document.body.style.overflow = '';
  });

  it('does not steal focus or re-run autoFocus when parent passes a fresh onClose callback', () => {
    const firstOnClose = vi.fn();
    const secondOnClose = vi.fn();

    const { getByTestId, rerender } = render(
      createElement(ModalFixture, { isOpen: true, onClose: firstOnClose })
    );

    act(() => {
      vi.advanceTimersByTime(60);
    });
    expect(document.activeElement).toBe(getByTestId('modal-first'));

    // User focuses the input field inside the modal.
    const input = getByTestId('modal-input');
    input.focus();
    expect(document.activeElement).toBe(input);

    // Parent re-renders with a new inline onClose identity.
    rerender(createElement(ModalFixture, { isOpen: true, onClose: secondOnClose }));
    act(() => {
      vi.advanceTimersByTime(100);
    });

    // Focus must stay on the user's input, not snap back to the first button.
    expect(document.activeElement).toBe(input);

    // Pressing Escape must invoke the LATEST onClose callback.
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(firstOnClose).not.toHaveBeenCalled();
    expect(secondOnClose).toHaveBeenCalledTimes(1);
  });

  it('keeps body scroll locked across stacked modals until the last one closes', () => {
    const outerClose = vi.fn();
    const innerClose = vi.fn();

    const outer = render(
      createElement(ModalFixture, { isOpen: true, onClose: outerClose, label: 'outer' })
    );
    expect(document.body.style.overflow).toBe('hidden');

    const inner = render(
      createElement(ModalFixture, { isOpen: true, onClose: innerClose, label: 'inner' })
    );
    expect(document.body.style.overflow).toBe('hidden');

    // Escape should only notify the topmost modal.
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(innerClose).toHaveBeenCalledTimes(1);
    expect(outerClose).not.toHaveBeenCalled();

    // Closing the inner modal keeps scroll locked for the outer modal.
    inner.unmount();
    expect(document.body.style.overflow).toBe('hidden');

    // Closing the outer modal restores the original body overflow.
    outer.unmount();
    expect(document.body.style.overflow).toBe('auto');
  });

  it('wraps Tab and Shift+Tab within the trap and restores prior focus on close', () => {
    const trigger = document.createElement('button');
    document.body.appendChild(trigger);
    trigger.focus();
    expect(document.activeElement).toBe(trigger);

    const { getByTestId, unmount } = render(
      createElement(ModalFixture, { isOpen: true, autoFocus: false })
    );

    const first = getByTestId('modal-first');
    const last = getByTestId('modal-last');

    last.focus();
    fireEvent.keyDown(document, { key: 'Tab' });
    expect(document.activeElement).toBe(first);

    fireEvent.keyDown(document, { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(last);

    unmount();
    expect(document.activeElement).toBe(trigger);
    trigger.remove();
  });
});
