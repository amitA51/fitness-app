// ============================================================================
// VoltaRingChart — interactive segmented ring inspired by Scrolltide's Volta.
// Tapping or hovering a slice swells it outward on a spring, dims siblings,
// and swaps the center kinetic numeral smoothly. Strictly Fresh Steel tokens.
// ============================================================================

import { AnimatePresence, m } from 'framer-motion';
import { memo, useMemo, useState } from 'react';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { triggerHapticEffect } from '../../utils/haptics';
import { useHighContrast } from './useHighContrast';

export interface VoltaSlice {
  id: string;
  label: string;
  value: number;
  color: string;
}

interface VoltaRingChartProps {
  slices: readonly VoltaSlice[];
  totalLabel: string;
  unitLabel: string;
  activeId: string | null;
  onActiveChange: (id: string | null) => void;
  size?: number;
}

const SLICE_SPRING = { type: 'spring', stiffness: 360, damping: 24, mass: 0.9 } as const;

export const VoltaRingChart = memo(function VoltaRingChart({
  slices,
  totalLabel,
  unitLabel,
  activeId,
  onActiveChange,
  size = 152,
}: VoltaRingChartProps) {
  const reduced = useReducedMotion();
  const highContrast = useHighContrast();
  const [focusedId, setFocusedId] = useState<string | null>(null);
  const total = useMemo(() => slices.reduce((sum, s) => sum + s.value, 0), [slices]);

  const geometry = useMemo(() => {
    const radius = size * 0.37;
    const circumference = 2 * Math.PI * radius;
    // Small gap between segments when more than 1 slice exists
    const gapPx = slices.length > 1 ? 5 : 0;
    let offset = 0;

    return slices.map((slice) => {
      const fraction = total > 0 ? slice.value / total : 0;
      const rawLen = fraction * circumference;
      const visibleLen = Math.max(4, rawLen - gapPx);
      const midFraction = (offset + rawLen / 2) / circumference;
      // Angle starting from -90deg (12 o'clock)
      const midAngle = midFraction * 2 * Math.PI - Math.PI / 2;
      const item = {
        ...slice,
        pct: total > 0 ? Math.round(fraction * 100) : 0,
        dashArray: `${visibleLen} ${circumference}`,
        dashOffset: -offset,
        pushX: Math.cos(midAngle) * 4.5,
        pushY: Math.sin(midAngle) * 4.5,
      };
      offset += rawLen;
      return item;
    });
  }, [slices, total, size]);

  const activeSlice = useMemo(
    () => geometry.find((s) => s.id === activeId) ?? null,
    [geometry, activeId]
  );

  const cx = size / 2;
  const cy = size / 2;
  const radius = size * 0.37;

  return (
    <div
      style={{
        position: 'relative',
        width: size,
        height: size,
        marginInline: 'auto',
        flexShrink: 0,
      }}
      onMouseLeave={() => onActiveChange(null)}
    >
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        role="img"
        aria-label={`${totalLabel}: ${total} ${unitLabel}`}
        style={{ overflow: 'visible', display: 'block' }}
      >
        {/* Subtle base track */}
        <circle
          cx={cx}
          cy={cy}
          r={radius}
          fill="none"
          stroke={highContrast ? 'var(--color-border)' : 'var(--fs-surface-2)'}
          strokeOpacity={highContrast ? 0.35 : 1}
          strokeWidth={13}
        />

        {/* Interactive slices rotated so 0 starts at 12 o'clock */}
        <g transform={`rotate(-90 ${cx} ${cy})`}>
          {geometry.map((slice) => {
            const isSelected = activeId === slice.id;
            const isFocused = focusedId === slice.id;
            const isDimmed = activeId !== null && !isSelected;
            return (
              <m.circle
                key={slice.id}
                cx={cx}
                cy={cy}
                r={radius}
                fill="none"
                stroke={slice.color}
                strokeLinecap="round"
                strokeDasharray={slice.dashArray}
                strokeDashoffset={slice.dashOffset}
                initial={false}
                animate={{
                  strokeWidth: isSelected ? 17.5 : 13,
                  opacity: isDimmed ? (highContrast ? 0.45 : 0.32) : 1,
                  // Transform back into rotated group coords (y = -x, x = y)
                  translateX: isSelected && !reduced ? -slice.pushY : 0,
                  translateY: isSelected && !reduced ? slice.pushX : 0,
                }}
                transition={reduced ? { duration: 0 } : SLICE_SPRING}
                className="focus-ring"
                style={{
                  cursor: 'pointer',
                  filter:
                    isFocused && !highContrast
                      ? `drop-shadow(0 0 6px color-mix(in srgb, ${slice.color} 55%, transparent))`
                      : undefined,
                }}
                tabIndex={0}
                role="button"
                aria-pressed={isSelected}
                aria-label={`${slice.label}: ${slice.value} ${unitLabel} (${slice.pct}%)`}
                onMouseEnter={() => onActiveChange(slice.id)}
                onFocus={() => {
                  setFocusedId(slice.id);
                  onActiveChange(slice.id);
                }}
                onBlur={() => setFocusedId((prev) => (prev === slice.id ? null : prev))}
                onClick={() => {
                  triggerHapticEffect('selection', 'light');
                  onActiveChange(isSelected ? null : slice.id);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    triggerHapticEffect('selection', 'light');
                    onActiveChange(isSelected ? null : slice.id);
                  }
                }}
              />
            );
          })}
        </g>
      </svg>

      {/* Center hero kinetic readout — swaps smoothly between total and focused slice */}
      <div
        aria-live="polite"
        style={{
          position: 'absolute',
          inset: 0,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          pointerEvents: 'none',
          textAlign: 'center',
          paddingInline: 14,
        }}
      >
        <AnimatePresence mode="wait" initial={false}>
          <m.div
            key={activeSlice ? activeSlice.id : 'total'}
            initial={reduced ? { opacity: 1 } : { opacity: 0, y: 5, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={reduced ? { opacity: 0 } : { opacity: 0, y: -5, scale: 0.96 }}
            transition={reduced ? { duration: 0 } : { duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 1 }}
          >
            <span
              className="kinetic-number"
              dir="ltr"
              style={{
                fontFamily: 'var(--font-display)',
                fontWeight: 700,
                fontSize: Math.max(22, Math.round(size * 0.2)),
                lineHeight: 1,
                letterSpacing: '-0.03em',
                color: 'var(--fs-ink)',
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              {activeSlice ? activeSlice.value : total}
            </span>
            <span
              style={{
                fontFamily: 'var(--font-body)',
                fontSize: 11.5,
                fontWeight: 700,
                color: activeSlice ? 'var(--fs-accent-text)' : 'var(--fs-muted)',
                maxWidth: Math.round(size * 0.62),
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
            >
              {activeSlice ? activeSlice.label : totalLabel}
            </span>
            <span
              className="kinetic-number"
              dir="ltr"
              style={{
                fontFamily: activeSlice ? 'var(--font-mono)' : 'var(--font-body)',
                fontSize: 10.5,
                fontWeight: 600,
                color: 'var(--fs-muted)',
              }}
            >
              {activeSlice ? `${activeSlice.pct}%` : unitLabel}
            </span>
          </m.div>
        </AnimatePresence>
      </div>
    </div>
  );
});

export default VoltaRingChart;
