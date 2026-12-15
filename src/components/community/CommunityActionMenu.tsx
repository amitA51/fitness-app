// ============================================================================
// CommunityActionMenu — accessible RTL overflow menu shared by PostCard and
// CommentRow (Apple Guideline 1.2 moderation + own-content delete).
// Uses roving keyboard navigation, callback-ref initial focus (zero useEffect),
// 44x44 touch targets, and 4-state Fresh Steel / Obsidian / HC token parity.
// ============================================================================

import { Flag, MoreHorizontal, Trash2, UserX } from 'lucide-react';
import { useCallback, useRef, useState } from 'react';

export interface CommunityActionMenuProps {
  /** Own post/comment renders delete; others render report + block. */
  isOwn: boolean;
  /** Accessible Hebrew label for the trigger button. */
  triggerAriaLabel: string;
  /** Accessible Hebrew label for the popup menu. */
  menuAriaLabel: string;
  /** Icon size inside the 44x44 trigger button. */
  iconSize?: number;
  onReport?: () => void;
  onBlock?: () => void;
  onDelete?: () => void;
}

export function CommunityActionMenu({
  isOwn,
  triggerAriaLabel,
  menuAriaLabel,
  iconSize = 18,
  onReport,
  onBlock,
  onDelete,
}: CommunityActionMenuProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuItemsRef = useRef<Array<HTMLButtonElement | null>>([]);

  // Focus the first menuitem on mount via stable callback ref (no useEffect).
  const firstItemRef = useCallback((el: HTMLButtonElement | null) => {
    menuItemsRef.current[0] = el;
    if (el) el.focus();
  }, []);

  const secondItemRef = useCallback((el: HTMLButtonElement | null) => {
    menuItemsRef.current[1] = el;
  }, []);

  const closeAndReturnFocus = useCallback(() => {
    setOpen(false);
    triggerRef.current?.focus();
  }, []);

  const handleFocusOut = useCallback((e: React.FocusEvent<HTMLElement>) => {
    const nextTarget = e.relatedTarget as Node | null;
    if (!nextTarget || !containerRef.current?.contains(nextTarget)) {
      setOpen(false);
    }
  }, []);

  const handleTriggerKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLButtonElement>) => {
      if (e.key === 'ArrowDown' && !open) {
        e.preventDefault();
        setOpen(true);
      } else if (e.key === 'Escape' && open) {
        e.preventDefault();
        closeAndReturnFocus();
      }
    },
    [closeAndReturnFocus, open]
  );

  // Roving keyboard navigation inside the ARIA menu widget.
  const handleMenuKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLDivElement>) => {
      const items = menuItemsRef.current.filter((el): el is HTMLButtonElement => el !== null);
      if (items.length === 0) return;
      const currentIndex = items.indexOf(document.activeElement as HTMLButtonElement);
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        const next = currentIndex < 0 ? 0 : (currentIndex + 1) % items.length;
        items[next]?.focus();
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        const prev =
          currentIndex < 0 ? items.length - 1 : (currentIndex - 1 + items.length) % items.length;
        items[prev]?.focus();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        closeAndReturnFocus();
      }
    },
    [closeAndReturnFocus]
  );

  return (
    <div ref={containerRef} className="relative shrink-0">
      <button
        type="button"
        ref={triggerRef}
        aria-label={triggerAriaLabel}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
        onBlur={handleFocusOut}
        onKeyDown={handleTriggerKeyDown}
        className="focus-ring inline-flex size-11 min-h-[44px] min-w-[44px] items-center justify-center rounded-md border-0 bg-transparent text-fs-muted cursor-pointer transition-[background-color,transform] duration-100 active:scale-[0.92] motion-reduce:active:scale-100 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-fs-surface-2"
      >
        <MoreHorizontal size={iconSize} aria-hidden="true" />
      </button>

      {open && (
        <div
          role="menu"
          tabIndex={-1}
          aria-label={menuAriaLabel}
          onKeyDown={handleMenuKeyDown}
          onBlur={handleFocusOut}
          className="absolute top-full end-0 z-50 min-w-[160px] overflow-hidden rounded-[12px] border border-[var(--color-border)] bg-fs-surface shadow-elevated"
        >
          {isOwn ? (
            <button
              type="button"
              role="menuitem"
              tabIndex={-1}
              ref={firstItemRef}
              onClick={() => {
                setOpen(false);
                onDelete?.();
              }}
              className="focus-ring flex min-h-[44px] w-full items-center gap-2 border-0 bg-transparent px-3.5 py-2.5 text-start font-sans text-[14px] font-semibold text-[var(--color-error-fg)] cursor-pointer transition-colors duration-100 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-surface-hover"
            >
              <Trash2 size={15} aria-hidden="true" />
              <span>מחיקה</span>
            </button>
          ) : (
            <>
              <button
                type="button"
                role="menuitem"
                tabIndex={-1}
                ref={firstItemRef}
                onClick={() => {
                  setOpen(false);
                  onReport?.();
                }}
                className="focus-ring flex min-h-[44px] w-full items-center gap-2 border-0 bg-transparent px-3.5 py-2.5 text-start font-sans text-[14px] font-semibold text-[var(--atmo-strength-text)] cursor-pointer transition-colors duration-100 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-surface-hover"
              >
                <Flag size={15} aria-hidden="true" />
                <span>דיווח</span>
              </button>

              <button
                type="button"
                role="menuitem"
                tabIndex={-1}
                ref={secondItemRef}
                onClick={() => {
                  setOpen(false);
                  onBlock?.();
                }}
                className="focus-ring flex min-h-[44px] w-full items-center gap-2 border-0 border-t border-[var(--color-border)] bg-transparent px-3.5 py-2.5 text-start font-sans text-[14px] font-semibold text-[var(--color-error-fg)] cursor-pointer transition-colors duration-100 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-surface-hover"
              >
                <UserX size={15} aria-hidden="true" />
                <span>חסימה</span>
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
