// ============================================================================
// SPARKOS FITNESS - useFocusTrap Hook
// ============================================================================

import { useEffect, useRef } from 'react';

export interface FocusTrapOptions {
  isOpen?: boolean;
  onClose?: () => void;
  closeOnEscape?: boolean;
  closeOnClickOutside?: boolean;
  lockScroll?: boolean;
  autoFocus?: boolean;
  restoreFocus?: boolean;
  initialFocus?: string;
}

const FOCUSABLE_SELECTOR =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

// Tracks active focus-trap containers so stacked modals never fight over Tab/Escape.
const activeTrapStack: HTMLElement[] = [];

// Reference-counted body scroll lock so stacked modals never unlock scroll prematurely.
let scrollLockCount = 0;
let savedBodyOverflow = '';

function acquireScrollLock(): void {
  if (scrollLockCount === 0) {
    savedBodyOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
  }
  scrollLockCount++;
}

function releaseScrollLock(): void {
  if (scrollLockCount === 0) return;
  scrollLockCount--;
  if (scrollLockCount === 0) {
    document.body.style.overflow = savedBodyOverflow;
  }
}

function isElementHiddenOrDisabled(
  el: HTMLElement,
  container: HTMLElement,
  allowNegativeTabIndex = false
): boolean {
  if (el.hasAttribute('disabled')) return true;
  if (!allowNegativeTabIndex && el.getAttribute('tabindex') === '-1') return true;
  if (el.hasAttribute('hidden') || el.getAttribute('aria-hidden') === 'true') return true;

  // Walk ancestors up to container (inclusive) to catch hidden/aria-hidden/inert subtrees.
  let node: HTMLElement | null = el;
  while (node) {
    if (
      node.hasAttribute('hidden') ||
      node.getAttribute('aria-hidden') === 'true' ||
      node.hasAttribute('inert')
    ) {
      return true;
    }
    if (typeof window !== 'undefined' && typeof window.getComputedStyle === 'function') {
      const style = window.getComputedStyle(node);
      if (style.display === 'none' || style.visibility === 'hidden') {
        return true;
      }
    }
    if (node === container) break;
    node = node.parentElement;
  }

  return false;
}

function hasNonZeroRect(el: HTMLElement): boolean {
  const rect = el.getBoundingClientRect();
  return rect.width > 0 || rect.height > 0;
}

function getFocusableElements(container: HTMLElement): HTMLElement[] {
  const candidates = Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
    (el) => !isElementHiddenOrDisabled(el, container)
  );

  // Only enforce zero-rect filtering when layout geometry is active (real
  // browsers or tests that mock bounding rects). jsdom reports 0x0 for every
  // element by default because it has no layout engine.
  const hasLayout = hasNonZeroRect(container) || candidates.some((el) => hasNonZeroRect(el));
  if (!hasLayout) {
    return candidates;
  }

  return candidates.filter((el) => hasNonZeroRect(el));
}

// Overload: called with (ref, options) or just (isActive: boolean)
export function useFocusTrap(
  containerRef: React.RefObject<HTMLElement | null>,
  options?: FocusTrapOptions
): void;
export function useFocusTrap(isActive?: boolean): {
  containerRef: React.RefObject<HTMLDivElement | null>;
};
export function useFocusTrap(
  refOrActive?: React.RefObject<HTMLElement | null> | boolean,
  options?: FocusTrapOptions
): undefined | { containerRef: React.RefObject<HTMLDivElement | null> } {
  const isLegacyMode = typeof refOrActive === 'boolean' || refOrActive === undefined;

  // Always allocate the internal ref (unconditional hook call).
  const internalRef = useRef<HTMLDivElement>(null);

  // Derive the effective container ref and active state regardless of mode.
  const containerRef = isLegacyMode ? internalRef : refOrActive;
  const isActive = isLegacyMode ? (refOrActive ?? true) : (options?.isOpen ?? true);

  const {
    onClose,
    closeOnEscape = true,
    lockScroll = !isLegacyMode,
    autoFocus = !isLegacyMode,
    restoreFocus = !isLegacyMode,
    initialFocus,
  } = isLegacyMode ? {} : options || {};

  const autoFocusTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!isActive || !containerRef.current) return;

    let cancelled = false;
    const container = containerRef.current;
    const previouslyFocusedElement = document.activeElement as HTMLElement | null;

    activeTrapStack.push(container);

    // Lock scroll when modal opens (new mode only)
    if (lockScroll) {
      acquireScrollLock();
    }

    const getFocusable = () => getFocusableElements(container);

    const handleKeyDown = (e: KeyboardEvent) => {
      // Only the topmost active focus trap handles Tab/Escape so stacked modals don't fight.
      if (activeTrapStack[activeTrapStack.length - 1] !== container) return;

      if (e.key === 'Escape' && closeOnEscape && onCloseRef.current) {
        e.preventDefault();
        onCloseRef.current();
        return;
      }

      if (e.key !== 'Tab') return;

      const focusable = getFocusable();
      if (focusable.length === 0) {
        e.preventDefault();
        return;
      }

      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const activeEl = document.activeElement;
      const isInside = activeEl !== null && container.contains(activeEl);

      // Pull focus back into the trap whenever Tab/Shift+Tab fires while focus
      // is outside the container (e.g. before autoFocus settles or after clicking chrome).
      if (!isInside) {
        e.preventDefault();
        if (e.shiftKey) {
          last?.focus();
        } else {
          first?.focus();
        }
        return;
      }

      if (e.shiftKey) {
        const beforeFirst =
          first !== undefined &&
          activeEl !== first &&
          !focusable.includes(activeEl as HTMLElement) &&
          (activeEl.compareDocumentPosition(first) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;

        if (activeEl === first || activeEl === container || beforeFirst) {
          e.preventDefault();
          last?.focus();
        }
      } else {
        const afterLast =
          last !== undefined &&
          activeEl !== last &&
          !focusable.includes(activeEl as HTMLElement) &&
          (last.compareDocumentPosition(activeEl) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;

        if (activeEl === last || afterLast) {
          e.preventDefault();
          first?.focus();
        }
      }
    };

    document.addEventListener('keydown', handleKeyDown);

    // Auto-focus the initialFocus selector when provided (e.g. the safe action
    // in a destructive confirm), otherwise the first focusable element.
    if (autoFocus) {
      autoFocusTimerRef.current = setTimeout(() => {
        autoFocusTimerRef.current = undefined;
        if (cancelled) return;
        const preferred = initialFocus ? container.querySelector<HTMLElement>(initialFocus) : null;
        const validPreferred =
          preferred && !isElementHiddenOrDisabled(preferred, container, true) ? preferred : null;
        (validPreferred ?? getFocusable()[0])?.focus();
      }, 50);
    } else if (isLegacyMode) {
      // Legacy mode: immediate focus without delay
      const initialFocusable = getFocusable();
      if (initialFocusable.length > 0) {
        initialFocusable[0]?.focus();
      }
    }

    return () => {
      cancelled = true;
      document.removeEventListener('keydown', handleKeyDown);
      const stackIdx = activeTrapStack.lastIndexOf(container);
      if (stackIdx !== -1) {
        activeTrapStack.splice(stackIdx, 1);
      }
      if (autoFocusTimerRef.current !== undefined) {
        clearTimeout(autoFocusTimerRef.current);
        autoFocusTimerRef.current = undefined;
      }
      if (lockScroll) {
        releaseScrollLock();
      }
      if (restoreFocus && previouslyFocusedElement?.isConnected) {
        previouslyFocusedElement.focus?.();
      }
    };
  }, [
    isActive,
    containerRef,
    closeOnEscape,
    lockScroll,
    autoFocus,
    restoreFocus,
    initialFocus,
    isLegacyMode,
  ]);

  if (isLegacyMode) {
    return { containerRef: internalRef };
  }
}
