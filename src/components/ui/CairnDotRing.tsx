// ============================================================================
// CairnDotRing — 24-dot illuminated glass ring inspired by Scrolltide's "Cairn".
// Dots light sequentially up to the target percentage with a luminous leading
// dot, and draw a crisp check in the center once 100% is reached.
// ============================================================================

import { m } from 'framer-motion';
import { Check } from 'lucide-react';
import { memo, useMemo } from 'react';
import { useReducedMotion } from '../../hooks/useReducedMotion';

export interface CairnDotRingProps {
  /** Completion percentage from 0 to 100. */
  percent: number;
  /** Ring diameter in px (default 72). */
  size?: number;
  /** Optional accessible label (defaults to decorative aria-hidden when paired with sr-only copy). */
  ariaLabel?: string;
}

const DOT_COUNT = 24;

export const CairnDotRing = memo(function CairnDotRing({
  percent,
  size = 72,
  ariaLabel,
}: CairnDotRingProps) {
  const reduced = useReducedMotion();
  const clamped = Math.min(100, Math.max(0, Math.round(percent)));
  const litDots = Math.round((clamped / 100) * DOT_COUNT);
  const complete = clamped >= 100;

  const dots = useMemo(() => {
    const cx = size / 2;
    const cy = size / 2;
    const radius = size * 0.4;
    return Array.from({ length: DOT_COUNT }, (_, i) => {
      const angle = (i / DOT_COUNT) * Math.PI * 2 - Math.PI / 2;
      return {
        index: i,
        x: cx + Math.cos(angle) * radius,
        y: cy + Math.sin(angle) * radius,
      };
    });
  }, [size]);

  return (
    <div
      className="liquid-glass-rail"
      role={ariaLabel ? 'img' : undefined}
      aria-label={ariaLabel}
      aria-hidden={ariaLabel ? undefined : true}
      style={{
        position: 'relative',
        width: size,
        height: size,
        borderRadius: 9999,
        display: 'grid',
        placeItems: 'center',
        flexShrink: 0,
      }}
    >
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        aria-hidden="true"
        style={{ position: 'absolute', inset: 0 }}
      >
        {dots.map((d) => {
          const isLit = d.index < litDots;
          const isHead = !complete && litDots > 0 && d.index === litDots - 1;
          return (
            <circle
              key={d.index}
              cx={d.x}
              cy={d.y}
              r={isHead ? 2.5 : isLit ? 2 : 1.45}
              fill={isLit ? 'var(--fs-accent)' : 'var(--fs-muted)'}
              opacity={isLit ? (isHead ? 1 : 0.88) : 0.25}
              style={{
                transition: reduced ? 'none' : 'opacity 220ms ease, r 220ms ease',
              }}
            />
          );
        })}
      </svg>

      {complete ? (
        <m.span
          initial={reduced ? { opacity: 1 } : { scale: 0.94, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={reduced ? { duration: 0 } : { type: 'spring', stiffness: 420, damping: 24 }}
          style={{
            display: 'inline-grid',
            placeItems: 'center',
            color: 'var(--fs-accent-text)',
          }}
        >
          <Check size={Math.round(size * 0.34)} strokeWidth={2.8} aria-hidden="true" />
        </m.span>
      ) : (
        <span
          dir="ltr"
          className="kinetic-number"
          style={{
            fontFamily: 'var(--font-mono)',
            fontSize: Math.round(size * 0.2),
            fontWeight: 700,
            color: 'var(--fs-ink)',
            fontVariantNumeric: 'tabular-nums',
            letterSpacing: '-0.03em',
          }}
        >
          {clamped}%
        </span>
      )}
    </div>
  );
});

export default CairnDotRing;
