import { m } from 'framer-motion';
import React, { useId } from 'react';
import { useReducedMotion } from '../../hooks/useReducedMotion';

type SpinnerVariant = 'default' | 'dots' | 'pulse' | 'orbit' | 'gradient' | 'wave';
type SpinnerSize = 'xs' | 'sm' | 'md' | 'lg' | 'xl';

interface LoadingSpinnerProps {
  /** Size of the spinner */
  size?: SpinnerSize;
  /** Visual variant - if not provided, reads from settings */
  variant?: SpinnerVariant;
  /** Custom class name */
  className?: string;
  /** Optional loading text */
  text?: string;
  /** Whether to show the text */
  showText?: boolean;
  /** Ignore settings and use prop directly */
  ignoreSettings?: boolean;
}

const SIZE_MAP: Record<SpinnerSize, { container: string; text: string; px: number }> = {
  xs: { container: 'size-4', text: 'text-xs', px: 16 },
  sm: { container: 'size-5', text: 'text-xs', px: 20 },
  md: { container: 'size-8', text: 'text-sm', px: 32 },
  lg: { container: 'size-12', text: 'text-base', px: 48 },
  xl: { container: 'size-16', text: 'text-lg', px: 64 },
};

const DOTS_KEYS = ['dot-0', 'dot-1', 'dot-2'] as const;
const ORBIT_KEYS = ['orb-0', 'orb-1', 'orb-2', 'orb-3'] as const;
const WAVE_KEYS = ['wave-0', 'wave-1', 'wave-2'] as const;

function renderSpinnerVisual(
  variant: SpinnerVariant,
  size: SpinnerSize,
  gradientId: string
): React.ReactNode {
  const { container, px } = SIZE_MAP[size];

  switch (variant) {
    case 'dots': {
      const dotSize =
        size === 'xs'
          ? 'size-1'
          : size === 'sm'
            ? 'size-1.5'
            : size === 'md'
              ? 'size-2'
              : size === 'lg'
                ? 'size-3'
                : 'size-4';
      return (
        <div className="flex items-center gap-1" aria-hidden="true">
          {DOTS_KEYS.map((key, i) => (
            <m.div
              key={key}
              className={`${dotSize} rounded-full`}
              style={{ backgroundColor: 'var(--fs-heading)' }}
              animate={{ y: [-2, 2, -2], opacity: [0.5, 1, 0.5] }}
              transition={{
                duration: 0.6,
                repeat: Number.POSITIVE_INFINITY,
                delay: i * 0.15,
                ease: 'easeInOut',
              }}
            />
          ))}
        </div>
      );
    }

    case 'pulse':
      return (
        <div className="relative" aria-hidden="true">
          <m.div
            className={`${container} rounded-full`}
            style={{ backgroundColor: 'var(--fs-heading)' }}
            animate={{ scale: [1, 1.2, 1], opacity: [0.7, 0.3, 0.7] }}
            transition={{ duration: 1.2, repeat: Number.POSITIVE_INFINITY, ease: 'easeInOut' }}
          />
          <m.div
            className={`absolute inset-0 ${container} rounded-full`}
            style={{ backgroundColor: 'var(--fs-accent)' }}
            animate={{ scale: [1.2, 1, 1.2], opacity: [0.3, 0.7, 0.3] }}
            transition={{ duration: 1.2, repeat: Number.POSITIVE_INFINITY, ease: 'easeInOut' }}
          />
        </div>
      );

    case 'orbit': {
      const dotSize = size === 'xs' || size === 'sm' ? 'size-1' : 'size-1.5';
      return (
        <m.div
          className={`${container} relative`}
          aria-hidden="true"
          animate={{ rotate: 360 }}
          transition={{ duration: 1.5, repeat: Number.POSITIVE_INFINITY, ease: 'linear' }}
        >
          {ORBIT_KEYS.map((key, i) => (
            <m.div
              key={key}
              className={`absolute ${dotSize} rounded-full`}
              style={{
                backgroundColor: 'var(--fs-heading)',
                insetBlockStart: '50%',
                insetInlineStart: '50%',
                transform: `rotate(${i * 90}deg) translateY(-150%)`,
                transformOrigin: 'center center',
              }}
              animate={{ opacity: [0.3, 1, 0.3], scale: [0.8, 1.2, 0.8] }}
              transition={{ duration: 1, repeat: Number.POSITIVE_INFINITY, delay: i * 0.2 }}
            />
          ))}
        </m.div>
      );
    }

    case 'gradient': {
      const strokeWidth = size === 'xs' || size === 'sm' ? 2 : 3;
      const radius = (px - strokeWidth) / 2;
      const circumference = radius * 2 * Math.PI;
      return (
        <div className="relative" style={{ width: px, height: px }} aria-hidden="true">
          <m.div
            className="absolute inset-0 rounded-full blur-sm"
            style={{
              background: 'linear-gradient(135deg, var(--fs-heading), var(--fs-accent))',
              opacity: 0.3,
            }}
            animate={{ opacity: [0.3, 0.6, 0.3], scale: [0.95, 1.08, 0.95] }}
            transition={{ duration: 1.5, repeat: Number.POSITIVE_INFINITY, ease: 'easeInOut' }}
          />
          <m.svg
            className="relative z-10"
            width={px}
            height={px}
            viewBox={`0 0 ${px} ${px}`}
            aria-hidden="true"
            animate={{ rotate: 360 }}
            transition={{ duration: 1, repeat: Number.POSITIVE_INFINITY, ease: 'linear' }}
          >
            <defs>
              <linearGradient id={gradientId} x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="var(--fs-heading)" />
                <stop offset="100%" stopColor="var(--fs-accent)" />
              </linearGradient>
            </defs>
            <circle
              cx={px / 2}
              cy={px / 2}
              r={radius}
              stroke={`url(#${gradientId})`}
              strokeWidth={strokeWidth}
              fill="none"
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={circumference * 0.7}
            />
          </m.svg>
        </div>
      );
    }

    case 'wave':
      return (
        <div
          className="relative flex items-center justify-center"
          style={{ width: px, height: px }}
          aria-hidden="true"
        >
          {WAVE_KEYS.map((key, i) => (
            <m.div
              key={key}
              className="absolute size-full rounded-full"
              style={{ border: '2px solid var(--fs-heading)' }}
              animate={{ scale: [0.35, 1.2], opacity: [0.8, 0] }}
              transition={{
                duration: 1.5,
                repeat: Number.POSITIVE_INFINITY,
                delay: i * 0.4,
                ease: 'easeOut',
              }}
            />
          ))}
          <m.div
            className="absolute rounded-full"
            style={{
              width: px * 0.25,
              height: px * 0.25,
              backgroundColor: 'var(--fs-accent)',
            }}
            animate={{ scale: [0.85, 1.1, 0.85] }}
            transition={{ duration: 0.8, repeat: Number.POSITIVE_INFINITY, ease: 'easeInOut' }}
          />
        </div>
      );

    default:
      return (
        <m.div
          aria-hidden="true"
          className={`${container} rounded-full border-2`}
          style={{
            borderColor: 'var(--fs-surface-2)',
            borderBlockStartColor: 'var(--fs-heading)',
            borderInlineEndColor: 'var(--fs-heading)',
          }}
          animate={{ rotate: 360 }}
          transition={{ duration: 0.8, repeat: Number.POSITIVE_INFINITY, ease: 'linear' }}
        />
      );
  }
}

const LoadingSpinner: React.FC<LoadingSpinnerProps> = ({
  size = 'md',
  variant = 'default',
  className = '',
  text = 'טוען...',
  showText = false,
  ignoreSettings = false,
}) => {
  const prefersReducedMotion = useReducedMotion();
  const gradientId = `gradient-spinner-${useId()}`;
  const effectiveVariant = ignoreSettings || variant !== 'default' ? variant : 'default';

  return (
    <output
      aria-live="polite"
      aria-busy="true"
      className={`flex flex-col items-center justify-center gap-3 ${className}`}
    >
      {prefersReducedMotion ? (
        <div
          aria-hidden="true"
          className={`${SIZE_MAP[size].container} rounded-full border-2`}
          style={{
            borderColor: 'var(--fs-surface-2)',
            borderBlockStartColor: 'var(--fs-heading)',
            borderInlineEndColor: 'var(--fs-heading)',
            opacity: 0.6,
          }}
        />
      ) : (
        renderSpinnerVisual(effectiveVariant, size, gradientId)
      )}

      {showText && (
        <m.span
          initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0 }}
          animate={{ opacity: 1 }}
          className={`${SIZE_MAP[size].text} font-medium`}
          style={{
            fontFamily: 'var(--font-body)',
            letterSpacing: '-0.01em',
            color: 'var(--fs-muted)',
          }}
        >
          {text}
        </m.span>
      )}

      <span className="sr-only">{text}</span>
    </output>
  );
};

export default React.memo(LoadingSpinner);
