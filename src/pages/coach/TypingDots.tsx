// ============================================================================
// TypingDots — three staggered, softly-pulsing dots used as a "delivering"
// indicator on an in-flight chat message. Shared by MessageThread and
// GroupThread so the motion is defined once.
// ============================================================================
// prefers-reduced-motion: the dots render static (no pulse) — the indicator
// still communicates "in progress" via its presence, just without animation.

import { m } from 'framer-motion';
import { useReducedMotion } from '../../hooks/useReducedMotion';

const DOTS = [
  { id: 'dot-a', delay: 0 },
  { id: 'dot-b', delay: 0.15 },
  { id: 'dot-c', delay: 0.3 },
] as const;

export function TypingDots({ label = 'שולח…' }: { label?: string }) {
  const reduced = useReducedMotion();

  return (
    <output
      aria-label={label}
      className="inline-flex items-center gap-1 px-3 py-2 rounded-full bg-[var(--fs-surface)] border border-[var(--color-border)]"
    >
      {DOTS.map((dot) =>
        reduced ? (
          <span
            key={dot.id}
            aria-hidden="true"
            className="size-1.5 rounded-full bg-[var(--fs-muted)]"
          />
        ) : (
          <m.span
            key={dot.id}
            aria-hidden="true"
            className="size-1.5 rounded-full bg-[var(--fs-muted)]"
            animate={{ opacity: [0.35, 1, 0.35], y: [0, -2, 0] }}
            transition={{
              duration: 0.9,
              repeat: Number.POSITIVE_INFINITY,
              ease: 'easeInOut',
              delay: dot.delay,
            }}
          />
        )
      )}
    </output>
  );
}
