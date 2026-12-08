// ============================================================================
// HoloSlabCard — faithful Fresh Steel / Obsidian replication of Scrolltide's
// "Holo Card": an acrylic collector slab that tilts in 3D toward the pointer,
// with a dynamic holographic foil sheen and moving specular glare.
// Zero React re-renders during drag/hover (CSS custom properties only).
// ============================================================================

import type React from 'react';
import { memo, useCallback, useRef } from 'react';
import { useReducedMotion } from '../../hooks/useReducedMotion';

export interface HoloSlabCardProps extends React.HTMLAttributes<HTMLDivElement> {
  children: React.ReactNode;
  /** `prism` uses mint + teal + lime celebration foil (Level/PRs); `glass` is quiet mint/steel glare. */
  foil?: 'prism' | 'glass';
  /** Maximum 3D tilt angle in degrees (default 6). */
  maxTilt?: number;
}

export const HoloSlabCard = memo(function HoloSlabCard({
  children,
  foil = 'prism',
  maxTilt = 6,
  className = '',
  style,
  ...rest
}: HoloSlabCardProps) {
  const reduced = useReducedMotion();
  const cardRef = useRef<HTMLDivElement>(null);

  const handlePointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (reduced) return;
      const el = cardRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;

      const px = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
      const py = Math.min(1, Math.max(0, (e.clientY - rect.top) / rect.height));
      const rx = (0.5 - py) * maxTilt * 2;
      const ry = (px - 0.5) * maxTilt * 2;

      el.style.setProperty('--holo-rx', `${rx.toFixed(2)}deg`);
      el.style.setProperty('--holo-ry', `${ry.toFixed(2)}deg`);
      el.style.setProperty('--holo-x', `${(px * 100).toFixed(1)}%`);
      el.style.setProperty('--holo-y', `${(py * 100).toFixed(1)}%`);
      el.style.setProperty('--holo-active', '1');
    },
    [reduced, maxTilt]
  );

  const handlePointerLeave = useCallback(() => {
    const el = cardRef.current;
    if (!el) return;
    el.style.setProperty('--holo-rx', '0deg');
    el.style.setProperty('--holo-ry', '0deg');
    el.style.setProperty('--holo-x', '50%');
    el.style.setProperty('--holo-y', '50%');
    el.style.setProperty('--holo-active', '0');
  }, []);

  return (
    <div
      ref={cardRef}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      onPointerUp={handlePointerLeave}
      onPointerCancel={handlePointerLeave}
      data-foil={foil}
      className={`holo-slab-card ${className}`}
      style={style}
      {...rest}
    >
      {/* Dynamic holographic foil & specular light glare */}
      <span className="holo-slab-foil" aria-hidden="true" />
      <span className="holo-slab-glare" aria-hidden="true" />
      <div className="holo-slab-content">{children}</div>
    </div>
  );
});

export default HoloSlabCard;
