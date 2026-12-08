// ============================================================================
// SplitFlapDigits — mechanical split-flap rolling digits inspired by
// Scrolltide's "Split-Flap Gallery". Only the changing character flips in 3D
// while stationary digits stay rock-steady. Screen-reader safe & reduced-motion aware.
// ============================================================================

import { AnimatePresence, m } from 'framer-motion';
import { memo } from 'react';
import { useReducedMotion } from '../../hooks/useReducedMotion';

export interface SplitFlapDigitsProps {
  /** Formatted numeric string such as "01:30" or "42". */
  value: string;
}

const FLIP_EASE = [0.16, 1, 0.3, 1] as const;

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
        perspective: 320,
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
            style={{
              position: 'relative',
              display: 'inline-flex',
              justifyContent: 'center',
              width: '0.64em',
              height: '1.12em',
              overflow: 'hidden',
              lineHeight: 1.12,
            }}
          >
            <AnimatePresence mode="popLayout" initial={false}>
              <m.span
                key={char}
                initial={{ y: '-68%', opacity: 0, rotateX: 52 }}
                animate={{ y: '0%', opacity: 1, rotateX: 0 }}
                exit={{ y: '68%', opacity: 0, rotateX: -52 }}
                transition={{ duration: 0.19, ease: FLIP_EASE }}
                style={{
                  display: 'inline-block',
                  transformOrigin: '50% 50%',
                  backfaceVisibility: 'hidden',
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
