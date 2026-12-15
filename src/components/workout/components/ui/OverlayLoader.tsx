// OverlayLoader - Premium Suspense fallback for lazy-loaded overlays
// Pulsing dots animation with dark overlay background

import { m } from 'framer-motion';
import { memo } from 'react';
import { useReducedMotion } from '../../../../hooks/useReducedMotion';

const LOADER_DOTS = [
  { id: 'dot-1', delay: 0 },
  { id: 'dot-2', delay: 0.15 },
  { id: 'dot-3', delay: 0.3 },
] as const;

const DOT_TRANSITION = {
  duration: 0.6,
  repeat: Number.POSITIVE_INFINITY,
  repeatType: 'reverse' as const,
};

const OverlayLoader = memo(() => {
  const reduced = useReducedMotion();

  return (
    <output
      aria-label="טוען"
      className="fixed inset-0 z-overlay bg-black/80 backdrop-blur-sm flex items-center justify-center"
    >
      <div className="flex items-center gap-2" aria-hidden="true">
        {LOADER_DOTS.map((dot) => (
          <m.div
            key={dot.id}
            className="size-2.5 rounded-full bg-[var(--fs-accent)]"
            animate={
              reduced
                ? { opacity: 0.85 }
                : {
                    opacity: [0.3, 1, 0.3],
                    transform: ['scale(0.8)', 'scale(1.1)', 'scale(0.8)'],
                  }
            }
            transition={reduced ? { duration: 0 } : { ...DOT_TRANSITION, delay: dot.delay }}
          />
        ))}
      </div>
    </output>
  );
});

OverlayLoader.displayName = 'OverlayLoader';

export default OverlayLoader;
