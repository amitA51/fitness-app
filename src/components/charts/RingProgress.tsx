import { useReducedMotion } from '@/hooks/useReducedMotion';
import type { CSSProperties, ReactNode } from 'react';
import { memo } from 'react';
import './charts.css';
import { useHighContrast } from './useHighContrast';

export type RingVariant = 'accent' | 'signal' | 'warn';

interface RingProgressProps {
  value: number;
  size?: number;
  strokeWidth?: number;
  variant?: RingVariant;
  /**
   * Explicit stroke color override (any tokenized CSS color). When set it wins
   * over `variant` — used by graded surfaces (e.g. the recovery score) whose
   * color scale is finer than the accent/signal/warn variants. The variant still
   * supplies the companion CSS class for the dash transition.
   */
  color?: string;
  label?: string;
  centerContent?: ReactNode;
  ariaLabel?: string;
}

function clamp0to100(value: number): number {
  if (Number.isNaN(value)) return 0;
  return Math.min(100, Math.max(0, value));
}

function variantColor(variant: RingVariant): string {
  return variant === 'signal'
    ? 'var(--fs-signal)'
    : variant === 'warn'
      ? 'var(--fs-warn)'
      : 'var(--fs-accent)';
}

export const RingProgress = memo(function RingProgress({
  value,
  size = 120,
  strokeWidth = 10,
  variant = 'accent',
  color: colorOverride,
  label,
  centerContent,
  ariaLabel,
}: RingProgressProps) {
  const reduced = useReducedMotion();
  const highContrast = useHighContrast();
  const trueValue = Number.isNaN(value) ? 0 : Math.max(0, value);
  const basePct = clamp0to100(trueValue);
  // Over-achievement: anything past 100% renders as a second, inset arc rather
  // than silently capping — so a 140% week reads as earned overflow, not "done".
  const overPct = clamp0to100(trueValue - 100);

  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - basePct / 100);
  const cx = size / 2;
  const cy = size / 2;

  const insetRadius = radius - strokeWidth;
  const insetCircumference = 2 * Math.PI * insetRadius;
  const insetDashOffset = insetCircumference * (1 - overPct / 100);

  const progressClassName = variant === 'accent' ? 'ring-progress' : `ring-progress ${variant}`;
  const color = colorOverride ?? variantColor(variant);
  const strokeOverrideStyle: CSSProperties | undefined =
    colorOverride || reduced || highContrast
      ? {
          ...(colorOverride ? { stroke: colorOverride } : null),
          ...(highContrast
            ? { filter: 'none' }
            : colorOverride
              ? {
                  filter: `drop-shadow(0 0 6px color-mix(in srgb, ${colorOverride} 36%, transparent))`,
                }
              : null),
          ...(reduced ? { transition: 'none' } : null),
        }
      : undefined;

  const tipAngle = -90 + (basePct / 100) * 360;
  const showTip = basePct > 0;
  const defaultCenterFontSize = Math.max(14, Math.round(size * 0.22));
  const resolvedAriaLabel = ariaLabel ?? label ?? `${Math.round(trueValue)}%`;

  return (
    <div className="ring-progress-wrap" style={{ width: size, height: size }}>
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        role="img"
        aria-label={resolvedAriaLabel}
        className="chart-svg"
      >
        <title>{resolvedAriaLabel}</title>
        <circle
          className="ring-track"
          cx={cx}
          cy={cy}
          r={radius}
          fill="none"
          strokeWidth={strokeWidth}
        />
        <circle
          className={progressClassName}
          cx={cx}
          cy={cy}
          r={radius}
          fill="none"
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={dashOffset}
          transform={`rotate(-90 ${cx} ${cy})`}
          style={strokeOverrideStyle}
        />
        {overPct > 0 && insetRadius > 0 && (
          <circle
            className={progressClassName}
            cx={cx}
            cy={cy}
            r={insetRadius}
            fill="none"
            strokeWidth={Math.max(3, strokeWidth - 3)}
            strokeLinecap="round"
            strokeDasharray={insetCircumference}
            strokeDashoffset={insetDashOffset}
            transform={`rotate(-90 ${cx} ${cy})`}
            style={{
              ...(colorOverride ? { stroke: colorOverride } : null),
              filter: highContrast ? 'none' : `drop-shadow(0 0 6px ${color})`,
              ...(reduced ? { transition: 'none' } : null),
            }}
          />
        )}
        {showTip && (
          <g transform={`rotate(${tipAngle} ${cx} ${cy})`}>
            <circle
              cx={cx + radius}
              cy={cy}
              r={strokeWidth / 2}
              fill={color}
              style={highContrast ? undefined : { filter: `drop-shadow(0 0 5px ${color})` }}
            />
          </g>
        )}
      </svg>
      <div className="ring-progress-center">
        {centerContent !== undefined ? (
          centerContent
        ) : (
          <span
            dir="ltr"
            className="kinetic-number large ring-progress-value"
            style={{ fontSize: defaultCenterFontSize }}
          >
            {Math.round(trueValue)}%
          </span>
        )}
        {label && <span className="ring-progress-label">{label}</span>}
      </div>
    </div>
  );
});
