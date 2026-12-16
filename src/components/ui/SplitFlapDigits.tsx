// ============================================================================
// SplitFlapDigits — crisp slot-rolling digits for live timers and counters.
// Only the changing digit slides cleanly inside a clipped slot while
// stationary characters stay rock-steady and 100% legible on every frame.
// Screen-reader safe & reduced-motion aware.
// ============================================================================

import { AnimatePresence, m } from 'framer-motion';
import { memo } from 'react';
import { useReducedMotion } from '../../hooks/useReducedMotion';

export interface SplitFlapDigitsProps {
  /** Formatted numeric string such as "01:30" or "42". */
  value: string;
}

const SLIDE_EASE = [0.23, 1, 0.32, 1] as const;

export const SplitFlapDigits = memo(function SplitFlapDigits({ value }: SplitFlapDigitsProps) {
  const reduced = useReducedMotion();

  if (reduced) {
    return (
      <span dir="ltr" style={{ fontVariantNumeric: 'tabular-nums' }}>
        {value}
      </span>
    );
  }

  const chars = Array.from(value);

  return (
    <span
      dir="ltr"
      aria-label={value}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        fontVariantNumeric: 'tabular-nums',
      }}
    >
      {chars.map((char, idx) => {
        const isDigit = /\d/.test(char);
        // Key by slot position from the right so length shifts stay stable
        const slotKey = `${chars.length - idx}`;
        if (!isDigit) {
          return (
            <span key={`sep-${slotKey}`} aria-hidden="true" style={{ display: 'inline-block' }}>
              {char}
            </span>
          );
        }
        return (
          <span
            key={`slot-${slotKey}`}
            aria-hidden="true"
            className="relative inline-flex items-center justify-center overflow-hidden"
            style={{
              width: '0.64em',
              height: '1.15em',
              lineHeight: 1.15,
            }}
          >
            <AnimatePresence mode="sync" initial={false}>
              <m.span
                key={char}
                initial={{ y: '100%', opacity: 1 }}
                animate={{ y: '0%', opacity: 1 }}
                exit={{ y: '-100%', opacity: 0 }}
                transition={{ duration: 0.14, ease: SLIDE_EASE }}
                style={{
                  position: 'absolute',
                  inset: 0,
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                {char}
              </m.span>
            </AnimatePresence>
          </span>
        );
      })}
    </span>
  );
});

export default SplitFlapDigits;
