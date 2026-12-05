// useNumberSnap — reusable "snap" micro-interaction for committed numbers.
// ----------------------------------------------------------------------------
// When a number changes (an increment/commit moment — set count, weight, reps),
// the element holding it gives a quick tactile pop: scale 1 → 1.08 → 1 on a
// back-out curve over ~DUR.micro. Driven by WAAPI (zero GSAP dependency).
//
// Behavior:
//   - Fires ONLY on change, never on initial mount.
//   - Guards prefers-reduced-motion via useReducedMotion(): when reduced, the
//     hook is a no-op (no scale, no transform written).

import { useEffect, useRef } from 'react';
import type { RefObject } from 'react';
import { DUR, FRAMER_EASE } from '../lib/motionTokens';
import { useReducedMotion } from './useReducedMotion';

/**
 * Returns a ref to attach to the element wrapping the number. Plays a brief
 * scale pop whenever `value` changes (not on mount). Respects reduced motion.
 */
export function useNumberSnap(value: number): RefObject<HTMLElement | null> {
  const ref = useRef<HTMLElement>(null);
  const prefersReducedMotion = useReducedMotion();
  const prevValueRef = useRef<number | null>(null);

  useEffect(() => {
    if (prevValueRef.current === null) {
      prevValueRef.current = value;
      return;
    }
    if (prevValueRef.current === value) return;
    prevValueRef.current = value;

    if (prefersReducedMotion) return;
    const el = ref.current;
    if (!el || typeof el.animate !== 'function') return;

    const anim = el.animate(
      [
        { transform: 'scale(1)', offset: 0 },
        { transform: 'scale(1.08)', offset: 0.35 },
        { transform: 'scale(1)', offset: 1 },
      ],
      {
        duration: DUR.micro * 1.5 * 1000,
        easing: `cubic-bezier(${FRAMER_EASE.pop.join(', ')})`,
        fill: 'none',
      }
    );

    return () => {
      anim.cancel();
    };
  }, [value, prefersReducedMotion]);

  return ref;
}
