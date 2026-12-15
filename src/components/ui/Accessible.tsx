/**
 * Accessible UI Primitives
 *
 * Reusable accessibility helpers following WCAG 2.1 guidelines.
 * Only the genuinely shared primitives live here:
 * - VisuallyHidden: screen-reader-only content
 * - LiveRegion: polite/assertive dynamic announcements
 *
 * Heavier duplicates (Button/Input/Modal/Tabs/SkipLink/FocusTrap) were removed
 * as dead code — focus trapping is provided by the `useFocusTrap` hook and
 * overlays by `ModalOverlay`.
 */

import type React from 'react';
import { type ReactNode, useEffect, useState } from 'react';

// ============================================================================
// Visually Hidden (screen reader only)
// ============================================================================

interface VisuallyHiddenProps {
  children: ReactNode;
  /** Render as different element */
  as?: 'span' | 'div' | 'p' | 'label';
}

export const VisuallyHidden: React.FC<VisuallyHiddenProps> = ({ children, as = 'span' }) => {
  const Element = as;
  return <Element className="sr-only">{children}</Element>;
};

// ============================================================================
// Live Region (for dynamic announcements)
// ============================================================================

interface LiveRegionProps {
  /** Message to announce */
  message: string;
  /** Politeness level */
  politeness?: 'polite' | 'assertive';
  /** Clear message after timeout (ms) */
  clearAfter?: number;
}

export const LiveRegion: React.FC<LiveRegionProps> = ({
  message,
  politeness = 'polite',
  clearAfter,
}) => {
  const [clearedMessage, setClearedMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!clearAfter || !message) return undefined;
    const timer = setTimeout(() => setClearedMessage(message), clearAfter);
    return () => clearTimeout(timer);
  }, [message, clearAfter]);

  const currentMessage = clearAfter && clearedMessage === message ? '' : message;

  return (
    <output aria-live={politeness} aria-atomic="true" className="sr-only">
      {currentMessage}
    </output>
  );
};
