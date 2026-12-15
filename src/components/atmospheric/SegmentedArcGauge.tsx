import { memo, useEffect, useId, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import type { AtmoTone } from './types';

export interface SegmentedArcGaugeProps {
  /** Progress from 0 to 100. Clamped visually to [0, 100]. */
  progress: number;
  /** Semantic atmospheric color scope (inherits if parent already sets data-atmo). */
  tone?: AtmoTone;
  /** Number of radial tick marks along the arc (default 36). */
  tickCount?: number;
  /** Center primary readout (number or timer). */
  value: ReactNode;
  /** Small caption directly beneath the primary readout. */
  sublabel?: ReactNode;
  /** Optional circular button flanking the left side of the arc (e.g. `-` or `-15`). */
  leftControl?: ReactNode;
  /** Optional circular button flanking the right side of the arc (e.g. `+` or `+15`). */
  rightControl?: ReactNode;
  /** Accessible description for screen readers. */
  ariaLabel: string;
  /** Compact height variant for tighter panels (e.g. inline rest timer). */
  compact?: boolean;
  /** Whether to show the glowing leading orb on the tip of the active arc. */
  showOrb?: boolean;
}

const START_DEG = 178; // Slightly below horizontal left (9 o'clock)
const END_DEG = 362; // Slightly below horizontal right (3 o'clock) -> 184° clockwise sweep
const SWEEP_DEG = END_DEG - START_DEG;

function degToRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

/**
 * Signature Segmented Radial Arc Gauge.
 * Sweeps clockwise (universal dial convention) with ~36 radial ticks,
 * progressive luminance toward the active tip, and a glowing leading orb.
 * Smoothly animates between progress values and snaps cleanly under reduced motion.
 */
export const SegmentedArcGauge = memo(function SegmentedArcGauge({
  progress,
  tone,
  tickCount = 36,
  value,
  sublabel,
  leftControl,
  rightControl,
  ariaLabel,
  compact = false,
  showOrb = true,
}: SegmentedArcGaugeProps) {
  const reduced = useReducedMotion();
  const filterId = useId();
  const clampedTarget = Number.isFinite(progress) ? Math.min(100, Math.max(0, progress)) : 0;

  // Start at 0 on initial mount (when motion is allowed) so the arc sweeps in gracefully.
  const [animatedProgress, setAnimatedProgress] = useState<number>(() =>
    reduced ? clampedTarget : 0
  );
  const displayProgress = reduced ? clampedTarget : animatedProgress;
  const currentRef = useRef(displayProgress);
  currentRef.current = displayProgress;

  useEffect(() => {
    if (reduced) return;

    const from = currentRef.current;
    const to = clampedTarget;
    let rafId = 0;

    if (Math.abs(to - from) < 0.05) {
      rafId = requestAnimationFrame(() => setAnimatedProgress(to));
      return () => cancelAnimationFrame(rafId);
    }

    const duration = 520;
    const startTime = performance.now();

    const step = (now: number) => {
      const elapsed = now - startTime;
      const t = Math.min(1, elapsed / duration);
      // Cubic ease-out for crisp responsive settling
      const eased = 1 - (1 - t) ** 3;
      const next = from + (to - from) * eased;
      setAnimatedProgress(next);
      if (t < 1) {
        rafId = requestAnimationFrame(step);
      }
    };

    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [clampedTarget, reduced]);

  const width = 264;
  const height = compact ? 136 : 150;
  const cx = width / 2;
  const cy = compact ? 116 : 126;
  const innerR = compact ? 70 : 78;
  const outerR = compact ? 92 : 102;
  const midR = (innerR + outerR) / 2;

  const exactLit = (displayProgress / 100) * tickCount;
  const orbAngle = START_DEG + (displayProgress / 100) * SWEEP_DEG;
  const orbRad = degToRad(orbAngle);
  const orbX = cx + Math.cos(orbRad) * midR;
  const orbY = cy + Math.sin(orbRad) * midR;

  return (
    <div
      data-atmo={tone}
      className="relative flex flex-col items-center justify-center select-none"
      style={{ width: '100%', paddingBlock: compact ? 2 : 4 }}
    >
      <div
        className="relative flex items-center justify-center w-full"
        style={{ maxWidth: 320, minHeight: compact ? 136 : 152 }}
      >
        {/* Flanking interactive controls stay siblings OUTSIDE role="img" so screen
            readers and keyboard users can reach every button cleanly. Visual left/right
            matches the universal clockwise dial sweep regardless of RTL. */}
        {leftControl && (
          <div
            style={{
              position: 'absolute',
              left: 2,
              bottom: compact ? 10 : 12,
              zIndex: 3,
            }}
          >
            {leftControl}
          </div>
        )}

        {/* Non-interactive visual gauge container carries the accessible label while
            the raw SVG stays strictly decorative. */}
        <figure
          role={ariaLabel ? 'img' : undefined}
          aria-label={ariaLabel || undefined}
          aria-hidden={ariaLabel ? undefined : true}
          style={{ width: '100%', maxWidth: width, display: 'block', margin: 0 }}
        >
          <svg
            width="100%"
            height={height}
            viewBox={`0 0 ${width} ${height}`}
            aria-hidden="true"
            focusable="false"
            style={{ maxWidth: width, overflow: 'visible', display: 'block' }}
          >
            <defs>
              <filter id={filterId} x="-60%" y="-60%" width="220%" height="220%">
                <feGaussianBlur stdDeviation="5.5" result="blur" />
                <feMerge>
                  <feMergeNode in="blur" />
                  <feMergeNode in="SourceGraphic" />
                </feMerge>
              </filter>
            </defs>

            {Array.from({ length: tickCount }, (_, i) => {
              const frac = tickCount > 1 ? i / (tickCount - 1) : 0;
              const deg = START_DEG + frac * SWEEP_DEG;
              const rad = degToRad(deg);
              const x1 = cx + Math.cos(rad) * innerR;
              const y1 = cy + Math.sin(rad) * innerR;
              const x2 = cx + Math.cos(rad) * outerR;
              const y2 = cy + Math.sin(rad) * outerR;

              const isLit = i + 0.35 <= exactLit;
              // Leading ticks brighten smoothly toward the glowing orb
              const litPos = exactLit > 0 ? Math.min(1, i / Math.max(1, exactLit)) : 0;
              const litOpacity = 0.42 + litPos * 0.58;

              return (
                <line
                  // biome-ignore lint/suspicious/noArrayIndexKey: fixed angular geometry index
                  key={i}
                  x1={x1}
                  y1={y1}
                  x2={x2}
                  y2={y2}
                  stroke={isLit ? 'var(--atmo-accent)' : 'var(--atmo-tick-inactive)'}
                  strokeWidth={compact ? 3.5 : 3.9}
                  strokeLinecap="round"
                  opacity={isLit ? litOpacity : 1}
                />
              );
            })}

            {showOrb && displayProgress > 1 && (
              <g filter={`url(#${filterId})`}>
                <circle cx={orbX} cy={orbY} r={11} fill="var(--atmo-accent)" opacity={0.42} />
                <circle cx={orbX} cy={orbY} r={5.8} fill="var(--atmo-orb-core)" />
              </g>
            )}
          </svg>
        </figure>

        {rightControl && (
          <div
            style={{
              position: 'absolute',
              right: 2,
              bottom: compact ? 10 : 12,
              zIndex: 3,
            }}
          >
            {rightControl}
          </div>
        )}

        {/* Center primary readout positioned neatly inside the horseshoe */}
        <div
          className="absolute inset-x-[46px] flex flex-col items-center justify-end text-center pointer-events-none"
          style={{ bottom: compact ? 10 : 12 }}
        >
          <div
            dir="ltr"
            className="kinetic-number"
            style={{
              fontFamily: 'var(--font-display)',
              fontWeight: 700,
              fontSize: compact ? 40 : 46,
              lineHeight: 0.96,
              letterSpacing: '-0.035em',
              color: 'var(--fs-ink)',
              fontVariantNumeric: 'tabular-nums',
            }}
          >
            {value}
          </div>
          {sublabel && (
            <div
              style={{
                marginTop: 5,
                fontFamily: 'var(--font-body)',
                fontSize: 12.5,
                fontWeight: 500,
                color: 'var(--fs-muted)',
                lineHeight: 1.25,
                maxWidth: 164,
              }}
            >
              {sublabel}
            </div>
          )}
        </div>
      </div>
    </div>
  );
});

export default SegmentedArcGauge;
