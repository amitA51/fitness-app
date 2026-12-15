// CoachMark — a single, dismissible contextual hint chip shown on a screen's
// first visit. NON-modal by design: it does not trap focus or lock scroll, it
// just teaches inline and gets out of the way. Tracked per-screen by a
// guidanceService hint flag, so once dismissed it never returns (until a
// Settings re-launch clears the flags).
//
// A11y: lives on Z_INDEX.overlay so it never covers the welcome sheet; uses an
// HTML <output> (implicit role="status") with aria-live="polite" so screen
// readers announce it; the visible "הבנתי" dismiss button doubles as the
// keyboard/Esc affordance.

import { Lightbulb, X } from 'lucide-react';
import { useCallback, useEffect, useEffectEvent, useRef, useState } from 'react';
import { Z_INDEX } from '../../constants/zIndex';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { type GuidanceHintKey, dismissHint, isHintDismissed } from '../../services/guidanceService';
import './guidance.css';

interface CoachMarkProps {
  /** Which contextual hint flag this chip is tracked by. */
  hintKey: GuidanceHintKey;
  /** The Hebrew hint text. */
  children: string;
  /**
   * Optional visible Hebrew text on the dismiss button (e.g. "הבנתי"). When
   * omitted the chip uses a compact icon-only ✕ dismiss instead.
   */
  dismissLabel?: string;
  /** Accessible label for the dismiss button; defaults to a sensible Hebrew label. */
  dismissAriaLabel?: string;
}

export function CoachMark({
  hintKey,
  children,
  dismissLabel,
  dismissAriaLabel = 'הבנתי, סגירה',
}: CoachMarkProps) {
  const reduceMotion = useReducedMotion();
  // Lazy init: don't render at all if already dismissed (or storage unavailable
  // returns "not dismissed" → we show it, which is the safe default).
  const [visible, setVisible] = useState<boolean>(() => !isHintDismissed(hintKey));
  const rootRef = useRef<HTMLOutputElement>(null);

  const dismissCoachMark = useCallback(() => {
    dismissHint(hintKey);
    setVisible(false);
  }, [hintKey]);

  const onEscapeDismiss = useEffectEvent(() => {
    dismissCoachMark();
  });

  // Esc dismisses while focus is inside the chip (non-modal — only when focused).
  // biome-ignore lint/correctness/useExhaustiveDependencies: onEscapeDismiss is a React 19 useEffectEvent callback and must not be in effect deps
  useEffect(() => {
    if (!visible) return;
    const node = rootRef.current;
    if (!node) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onEscapeDismiss();
    };
    node.addEventListener('keydown', onKeyDown);
    return () => node.removeEventListener('keydown', onKeyDown);
  }, [visible]);

  if (!visible) return null;

  return (
    <output
      ref={rootRef}
      aria-live="polite"
      className={reduceMotion ? 'coach-mark' : 'coach-mark fade-rise-in'}
      style={{ zIndex: Z_INDEX.overlay }}
    >
      <span aria-hidden="true" className="coach-mark__icon">
        <Lightbulb size={16} strokeWidth={2.2} aria-hidden="true" />
      </span>

      <p className="coach-mark__text">{children}</p>

      {dismissLabel ? (
        <button
          type="button"
          onClick={dismissCoachMark}
          aria-label={dismissAriaLabel}
          className="coach-mark__dismiss-pill focus-ring"
        >
          {dismissLabel}
        </button>
      ) : (
        <button
          type="button"
          onClick={dismissCoachMark}
          aria-label={dismissAriaLabel}
          className="coach-mark__dismiss-icon focus-ring"
        >
          <X size={18} aria-hidden="true" />
        </button>
      )}
    </output>
  );
}

export default CoachMark;
