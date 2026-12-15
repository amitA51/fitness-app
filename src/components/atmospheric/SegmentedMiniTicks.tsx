import { memo, useEffect, useState } from 'react';
import { useReducedMotion } from '../../hooks/useReducedMotion';

export interface SegmentedMiniTicksProps {
  /** Completion percentage (0 to 100). */
  percent: number;
  /** Number of vertical tick pills (default 14). */
  count?: number;
  /** Tokenized CSS color for active ticks (e.g. `var(--atmo-water-accent)`). */
  color: string;
  /** Stagger reveal delay in ms (default 0). */
  delayMs?: number;
  /** Accessible label for screen readers. */
  ariaLabel?: string;
}

/**
 * Mini vertical segmented tick-bar meter used inside the recessed 3-col KPI tray.
 * Respects RTL reading direction automatically via flex row. The leading active
 * tick stands taller with a soft glow.
 */
export const SegmentedMiniTicks = memo(function SegmentedMiniTicks({
  percent,
  count = 14,
  color,
  delayMs = 0,
  ariaLabel,
}: SegmentedMiniTicksProps) {
  const reduced = useReducedMotion();
  const [revealed, setRevealed] = useState(reduced);

  useEffect(() => {
    if (reduced) {
      setRevealed(true);
      return;
    }
    const id = window.setTimeout(() => setRevealed(true), delayMs + 40);
    return () => window.clearTimeout(id);
  }, [delayMs, reduced]);

  const clamped = Number.isFinite(percent) ? Math.min(100, Math.max(0, percent)) : 0;
  const activeCount = revealed ? Math.round((clamped / 100) * count) : 0;

  return (
    <div
      role={ariaLabel ? 'progressbar' : undefined}
      aria-label={ariaLabel}
      aria-valuenow={ariaLabel ? Math.round(clamped) : undefined}
      aria-valuemin={ariaLabel ? 0 : undefined}
      aria-valuemax={ariaLabel ? 100 : undefined}
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 2.5,
        height: 16,
        width: '100%',
      }}
    >
      {Array.from({ length: count }, (_, i) => {
        const isActive = i < activeCount;
        const isHead = activeCount > 0 && i === activeCount - 1;
        const opacity = isActive ? 0.42 + (i / Math.max(1, activeCount)) * 0.58 : 1;

        return (
          <span
            // biome-ignore lint/suspicious/noArrayIndexKey: fixed bar count geometry
            key={i}
            aria-hidden="true"
            style={{
              flex: isHead ? '0 0 3.5px' : '1 1 0',
              maxWidth: isHead ? 4 : 3,
              minWidth: 2,
              height: isHead ? 15 : 10,
              borderRadius: 9999,
              background: isActive ? color : 'var(--atmo-tick-inactive)',
              opacity,
              boxShadow: isHead ? `0 0 8px ${color}` : 'none',
              transition: reduced
                ? 'none'
                : `background-color 220ms ease ${i * 18}ms, height 220ms var(--ease-out) ${i * 18}ms, opacity 220ms ease ${i * 18}ms`,
            }}
          />
        );
      })}
    </div>
  );
});

export default SegmentedMiniTicks;
