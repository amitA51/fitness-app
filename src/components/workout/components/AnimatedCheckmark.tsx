// AnimatedCheckmark — crisp SVG stroke-draw checkmark + optional mint pulse
// for tactile set completion feedback (180-240ms ease-out, zero logging delay,
// strictly honors prefers-reduced-motion).

import { memo } from 'react';
import { useReducedMotion } from '../../../hooks/useReducedMotion';
import './workout-micro.css';

export interface AnimatedCheckmarkProps {
  size?: number;
  strokeWidth?: number;
  /** Play the 210ms stroke-draw entrance (true for newly completed sets / confirm pill). */
  animate?: boolean;
  /** Optional subtle mint ring pulse around a circular badge. */
  pulse?: boolean;
  className?: string;
}

export const AnimatedCheckmark = memo<AnimatedCheckmarkProps>(
  ({ size = 16, strokeWidth = 2.8, animate = false, pulse = false, className }) => {
    const reduced = useReducedMotion();
    const shouldAnimate = animate && !reduced;

    return (
      <span
        aria-hidden="true"
        className={className}
        style={{
          position: 'relative',
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          width: size,
          height: size,
          flexShrink: 0,
        }}
      >
        {pulse && shouldAnimate && <span className="workout-mint-pulse-ring" aria-hidden="true" />}
        <svg
          width={size}
          height={size}
          viewBox="0 0 24 24"
          fill="none"
          aria-hidden="true"
          style={{ display: 'block', overflow: 'visible' }}
        >
          <path
            d="M5 12.5L9.8 17.3L19.2 7.5"
            stroke="currentColor"
            strokeWidth={strokeWidth}
            strokeLinecap="round"
            strokeLinejoin="round"
            className={shouldAnimate ? 'workout-check-path--draw' : undefined}
          />
        </svg>
      </span>
    );
  }
);

AnimatedCheckmark.displayName = 'AnimatedCheckmark';

export default AnimatedCheckmark;
