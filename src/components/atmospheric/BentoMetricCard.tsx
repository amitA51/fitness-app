import { memo, useId } from 'react';
import type { ReactNode } from 'react';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import type { AtmoTone } from './types';

export interface BentoMetricCardProps {
  tone: AtmoTone;
  label: string;
  /** Top-end corner badge pill or action button (e.g. `+` button or status chip). */
  topEnd?: ReactNode;
  /** Hero numeric value. */
  value: ReactNode;
  /** Unit displayed beside the value (e.g. `ליטר`, `ג׳`, `מתוך 10k`). */
  unit?: ReactNode;
  /** Footer caption below the visual (e.g. `5 מתוך 10 כוסות`, `נותרו 28 ג׳ היום`). */
  footer?: ReactNode;
  /** Visual artwork slot rendered inside the lower half of the card. */
  visual?: ReactNode;
  /** Optional click handler making the whole card interactive. */
  onClick?: () => void;
  ariaLabel?: string;
  className?: string;
}

/**
 * Signature 2-column atmospheric bento stat card (Water / Protein / Volume / Consistency).
 */
export const BentoMetricCard = memo(function BentoMetricCard({
  tone,
  label,
  topEnd,
  value,
  unit,
  footer,
  visual,
  onClick,
  ariaLabel,
  className = '',
}: BentoMetricCardProps) {
  const content = (
    <>
      <div className="relative z-10 flex items-start justify-between gap-2">
        <span
          style={{
            fontFamily: 'var(--font-body)',
            fontSize: 13,
            fontWeight: 600,
            color: 'var(--atmo-text)',
            lineHeight: 1.25,
          }}
        >
          {label}
        </span>
        {topEnd && <div className="shrink-0">{topEnd}</div>}
      </div>

      <div className="relative z-10 mt-1 flex items-baseline gap-1.5 flex-wrap">
        <span
          dir="ltr"
          className="kinetic-number"
          style={{
            fontFamily: 'var(--font-display)',
            fontWeight: 700,
            fontSize: 30,
            lineHeight: 1,
            letterSpacing: '-0.03em',
            color: 'var(--fs-ink)',
            fontVariantNumeric: 'tabular-nums',
          }}
        >
          {value}
        </span>
        {unit && (
          <span
            style={{
              fontFamily: 'var(--font-body)',
              fontSize: 13,
              fontWeight: 600,
              color: 'var(--atmo-text)',
            }}
          >
            {unit}
          </span>
        )}
      </div>

      {visual && <div className="relative z-0 mt-auto pt-2">{visual}</div>}

      {footer && (
        <div
          className="relative z-10 mt-2"
          style={{
            fontFamily: 'var(--font-body)',
            fontSize: 12,
            fontWeight: 600,
            color: 'var(--atmo-text)',
            lineHeight: 1.3,
          }}
        >
          {footer}
        </div>
      )}
    </>
  );

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        data-atmo={tone}
        aria-label={ariaLabel ?? label}
        className={`atmo-bento-card focus-ring active:scale-[0.98] motion-reduce:active:scale-100 text-start w-full ${className}`}
        style={{ cursor: 'pointer', minHeight: 44 }}
      >
        {content}
      </button>
    );
  }

  return (
    <div
      data-atmo={tone}
      role="region"
      aria-label={ariaLabel ?? label}
      className={`atmo-bento-card ${className}`}
    >
      {content}
    </div>
  );
});

/* ── Visual 1: Gently curved progress arc with glowing orb (Protein / Goal card) ── */
export const BentoCurveVisual = memo(function BentoCurveVisual({
  percent,
}: {
  percent: number;
}) {
  const glowId = useId();
  const reduced = useReducedMotion();
  const clamped = Math.min(100, Math.max(0, Number.isFinite(percent) ? percent : 0));
  const t = clamped / 100;

  // Quadratic bezier from (10, 34) with control (80, 10) to (150, 34)
  const p0 = { x: 10, y: 34 };
  const p1 = { x: 80, y: 10 };
  const p2 = { x: 150, y: 34 };
  const orbX = (1 - t) ** 2 * p0.x + 2 * (1 - t) * t * p1.x + t ** 2 * p2.x;
  const orbY = (1 - t) ** 2 * p0.y + 2 * (1 - t) * t * p1.y + t ** 2 * p2.y;

  // Approximate path length ~144
  const approxLen = 144;
  const dashOffset = approxLen * (1 - t);

  return (
    <svg
      viewBox="0 0 160 44"
      width="100%"
      height={44}
      aria-hidden="true"
      focusable="false"
      style={{ overflow: 'visible', display: 'block' }}
    >
      <defs>
        <filter id={glowId} x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation="3.5" result="blur" />
          <feMerge>
            <feMergeNode in="blur" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>
      <path
        d="M 10 34 Q 80 10 150 34"
        fill="none"
        stroke="var(--atmo-tick-inactive)"
        strokeWidth={4}
        strokeLinecap="round"
      />
      {clamped > 0 && (
        <path
          d="M 10 34 Q 80 10 150 34"
          fill="none"
          stroke="var(--atmo-accent)"
          strokeWidth={4}
          strokeLinecap="round"
          strokeDasharray={approxLen}
          strokeDashoffset={dashOffset}
          style={{ transition: reduced ? 'none' : 'stroke-dashoffset 480ms var(--ease-out)' }}
        />
      )}
      {clamped > 1 && (
        <g filter={`url(#${glowId})`}>
          <circle cx={orbX} cy={orbY} r={8.5} fill="var(--atmo-accent)" opacity={0.44} />
          <circle cx={orbX} cy={orbY} r={4.4} fill="var(--atmo-orb-core)" />
        </g>
      )}
    </svg>
  );
});

/* ── Visual 2: Glowing smooth sparkline with soft area gradient (Volume / Activity) ── */
export const BentoSparklineVisual = memo(function BentoSparklineVisual({
  values,
}: {
  values: number[];
}) {
  const gradId = useId();
  const glowId = useId();
  const safe = values.length >= 2 ? values : [0, 0, 0, 0];
  const min = Math.min(...safe);
  const max = Math.max(...safe);
  const range = max - min || 1;

  const w = 160;
  const h = 52;
  const padX = 4;
  const padY = 8;

  const points = safe.map((v, i) => {
    const x = padX + (i / (safe.length - 1)) * (w - padX * 2);
    const norm = max === 0 ? 0.2 : (v - min) / range;
    const y = h - padY - norm * (h - padY * 2);
    return { x, y };
  });

  // Smooth Catmull-Rom-like quadratic path through midpoints
  let linePath = `M ${points[0]?.x.toFixed(1)} ${points[0]?.y.toFixed(1)}`;
  for (let i = 1; i < points.length; i++) {
    const prev = points[i - 1]!;
    const curr = points[i]!;
    const midX = (prev.x + curr.x) / 2;
    const midY = (prev.y + curr.y) / 2;
    linePath += ` Q ${prev.x.toFixed(1)} ${prev.y.toFixed(1)}, ${midX.toFixed(1)} ${midY.toFixed(1)}`;
  }
  const last = points[points.length - 1]!;
  linePath += ` L ${last.x.toFixed(1)} ${last.y.toFixed(1)}`;

  const areaPath = `${linePath} L ${last.x.toFixed(1)} ${h} L ${points[0]!.x.toFixed(1)} ${h} Z`;

  return (
    <svg
      viewBox={`0 0 ${w} ${h}`}
      width="100%"
      height={52}
      aria-hidden="true"
      focusable="false"
      style={{ overflow: 'visible', display: 'block', marginInline: -4 }}
    >
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="var(--atmo-accent)" stopOpacity="0.34" />
          <stop offset="100%" stopColor="var(--atmo-accent)" stopOpacity="0" />
        </linearGradient>
        <filter id={glowId} x="-20%" y="-40%" width="140%" height="180%">
          <feGaussianBlur stdDeviation="2.5" result="blur" />
          <feMerge>
            <feMergeNode in="blur" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>
      <path d={areaPath} fill={`url(#${gradId})`} />
      <path
        d={linePath}
        fill="none"
        stroke="var(--atmo-accent)"
        strokeWidth={2.6}
        strokeLinecap="round"
        strokeLinejoin="round"
        filter={`url(#${glowId})`}
      />
    </svg>
  );
});

/* ── Visual 3: Symmetric vertical glowing equalizer bars with dot caps (Consistency) ── */
export const BentoEqualizerVisual = memo(function BentoEqualizerVisual({
  values,
}: {
  /** Normalized 0..1 intensity values (12–16 slots). */
  values: number[];
}) {
  const glowId = useId();
  const safe = values.length > 0 ? values : Array.from({ length: 14 }, () => 0.15);
  const w = 160;
  const h = 52;
  const midY = h / 2;
  const step = w / safe.length;

  return (
    <svg
      viewBox={`0 0 ${w} ${h}`}
      width="100%"
      height={52}
      aria-hidden="true"
      focusable="false"
      style={{ overflow: 'visible', display: 'block' }}
    >
      <defs>
        <filter id={glowId} x="-30%" y="-30%" width="160%" height="160%">
          <feGaussianBlur stdDeviation="2.2" result="blur" />
          <feMerge>
            <feMergeNode in="blur" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>
      {safe.map((raw, i) => {
        const clamped = Math.min(1, Math.max(0.14, raw));
        const halfH = clamped * (h * 0.42);
        const x = i * step + step / 2;
        const isActive = raw > 0.22;

        return (
          // biome-ignore lint/suspicious/noArrayIndexKey: positional day/slot waveform
          <g key={i}>
            <line
              x1={x}
              y1={midY - halfH}
              x2={x}
              y2={midY + halfH}
              stroke="var(--atmo-accent)"
              strokeWidth={2.5}
              strokeLinecap="round"
              opacity={isActive ? 0.85 : 0.26}
            />
            {isActive && (
              <circle
                cx={x}
                cy={midY - halfH}
                r={2.2}
                fill="var(--atmo-orb-core)"
                filter={`url(#${glowId})`}
              />
            )}
          </g>
        );
      })}
    </svg>
  );
});
