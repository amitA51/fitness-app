// Sheet — canonical bottom-sheet built on <ModalOverlay variant="bottomSheet">.
//
// Replaces every ad-hoc bottom-sheet (the `variant="none"` + custom-motion
// pattern and raw `fixed motion.div` sheets). Provides the standard chrome:
// drag handle, header (title + 44px close button), scrollable body, optional
// sticky footer. RTL-correct via logical properties; honors prefers-reduced
// -motion through ModalOverlay. Focus trap, scroll lock, Esc-to-close, and
// backdrop-click-to-close all come from ModalOverlay.

import { X } from 'lucide-react';
import type React from 'react';
import { useId } from 'react';
import { useDismissible } from '../../platform/useDismissible';
import { type DesktopModalMode, type DesktopModalSize, ModalOverlay } from './ModalOverlay';

export interface SheetProps {
  /** Whether the sheet is open. */
  isOpen: boolean;
  /** Called when the user dismisses (close button, backdrop, or Esc). */
  onClose: () => void;
  /** Sheet title rendered in the header (Hebrew). */
  title: string;
  /** Sheet body content — scrolls when it overflows. */
  children: React.ReactNode;
  /** Optional sticky footer (e.g. action buttons) pinned to the bottom edge. */
  footer?: React.ReactNode;
  /** Accessibility label for the dialog; defaults to `title`. */
  ariaLabel?: string;
  /** CSS selector for the element to focus initially (e.g. the heading for read-only sheets). */
  initialFocusSelector?: string;
  /** Desktop presentation (>= 1024px): centered dialog (default) or inline-end side drawer. */
  desktopMode?: DesktopModalMode;
  /** Desktop max-width tier when rendered as a centered dialog or drawer. */
  desktopSize?: DesktopModalSize;
}

/**
 * Standard bottom sheet on mobile, adaptive centered dialog or side drawer on desktop.
 *
 * @example
 * <Sheet isOpen={open} onClose={close} title="בחירת תרגיל" footer={<Button fullWidth>שמירה</Button>}>
 *   <ExercisePicker />
 * </Sheet>
 */
export const Sheet: React.FC<SheetProps> = ({
  isOpen,
  onClose,
  title,
  children,
  footer,
  ariaLabel,
  initialFocusSelector,
  desktopMode = 'dialog',
  desktopSize = 'md',
}) => {
  const titleId = useId();
  // Android back closes this sheet before anything beneath it.
  const dismissKey = useDismissible(isOpen, onClose);

  return (
    <ModalOverlay
      isOpen={isOpen}
      onClose={onClose}
      variant="bottomSheet"
      desktopMode={desktopMode}
      desktopSize={desktopSize}
      ariaLabel={ariaLabel}
      ariaLabelledBy={ariaLabel ? undefined : titleId}
      initialFocusSelector={initialFocusSelector}
    >
      <div
        data-dismiss-key={dismissKey}
        className={`sheet-surface flex flex-col w-full rounded-t-[var(--radius-2xl)] ${
          desktopMode === 'drawer'
            ? 'lg:rounded-none lg:rounded-s-[var(--radius-2xl)] lg:h-[100dvh] lg:max-h-[100dvh]'
            : 'lg:rounded-[var(--radius-2xl)] lg:max-h-[86dvh]'
        } overflow-hidden`}
        style={{
          maxHeight: '85dvh',
        }}
      >
        {/* Drag handle — grab here (or the title) on mobile to drag the sheet down to
            dismiss. Hidden visually on desktop where the sheet presents as a dialog/drawer. */}
        <div
          data-sheet-drag-handle
          className="flex lg:hidden justify-center pt-3 pb-2 shrink-0"
          style={{ touchAction: 'none', cursor: 'grab' }}
          aria-hidden="true"
        >
          <div
            className="bottom-sheet-handle"
            style={{
              width: 36,
              height: 4,
              borderRadius: 'var(--radius-full)',
              background: 'var(--color-drag-handle)',
            }}
          />
        </div>

        {/* Header — title + circular close */}
        <div
          className="flex items-center justify-between gap-3 px-5 pb-3 lg:pt-5 lg:pb-4 shrink-0"
          style={{ borderBottom: '1px solid var(--color-separator)' }}
        >
          <h2
            id={titleId}
            data-sheet-drag-handle
            className="min-w-0 cursor-grab lg:cursor-default text-balance"
            style={{
              fontFamily: 'var(--font-display)',
              fontWeight: 600,
              fontSize: 20,
              letterSpacing: '-0.02em',
              color: 'var(--fs-heading)',
              textAlign: 'start',
              margin: 0,
              touchAction: 'none',
            }}
          >
            {title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="סגירה"
            className="sheet-close-btn focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fs-accent)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--fs-surface)]"
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        {/* Scrollable body */}
        <div
          className="overflow-y-auto px-5 py-4"
          style={{ flex: '1 1 auto', minHeight: 0, overscrollBehavior: 'contain' }}
        >
          {children}
        </div>

        {/* Optional sticky footer */}
        {footer && (
          <div
            className="px-5 pt-3 shrink-0"
            style={{
              borderTop: '1px solid var(--color-separator)',
              paddingBottom: 'calc(var(--space-4) + env(safe-area-inset-bottom, 0px))',
              background: 'var(--fs-surface)',
            }}
          >
            {footer}
          </div>
        )}
      </div>
    </ModalOverlay>
  );
};

export default Sheet;
