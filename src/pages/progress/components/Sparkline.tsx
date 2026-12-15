// ============================================================================
// Sparkline — a tiny, decorative trend glyph for master-list rows.
// ============================================================================
// Deliberately minimal: no axes, no interaction, no animation (the row already
// states the current value + delta in text, so this is aria-hidden). Draws
// oldest → newest left-to-right to match GlowAreaChart's convention across the
// app. Color is passed in from the row's zone grading (mint / warn / muted —
// never lime). Sub-two-point series render as a flat baseline so rows stay
// vertically aligned.

import { memo } from 'react';
import { useHighContrast } from '../../../components/charts/useHighContrast';

interface SparklineProps {
  /** Series values, oldest → newest. */
  values: number[];
  width?: number;
  height?: number;
  /** Stroke + fill color (a tokenized `var(--fs-*)` string). */
  color?: string;
  strokeWidth?: number;
}

export const Sparkline = memo(function Sparkline({
  values,
  width = 60,
  height = 24,
  color = 'var(--fs-muted)',
  strokeWidth = 1.5,
}: SparklineProps) {
  const highContrast = useHighContrast();
  const padY = strokeWidth + 1;

  if (values.length < 2) {
    // Flat baseline dash — keeps row rhythm when there's not enough to draw.
    const midY = height / 2;
    return (
      <svg
        width={width}
        height={height}
        viewBox={`0 0 ${width} ${height}`}
        aria-hidden="true"
        style={{ display: 'block', overflow: 'visible' }}
      >
        <line
          x1={0}
          y1={midY}
          x2={width}
          y2={midY}
          stroke={color}
          strokeOpacity={0.4}
          strokeWidth={strokeWidth}
          strokeDasharray="2 3"
          strokeLinecap="round"
        />
      </svg>
    );
  }

  const min = Math.min(...values);
  const max = Math.max(...values);
  const range = max - min || 1;
  const innerH = height - padY * 2;
  const stepX = width / (values.length - 1);

  const pts = values.map((v, i) => ({
    x: i * stepX,
    y: padY + (1 - (v - min) / range) * innerH,
  }));

  const clampY = (y: number) => Math.min(height - padY, Math.max(padY, y));
  let line = `M ${pts[0]!.x.toFixed(1)} ${pts[0]!.y.toFixed(1)}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i === 0 ? 0 : i - 1]!;
    const p1 = pts[i]!;
    const p2 = pts[i + 1]!;
    const p3 = pts[i + 2 < pts.length ? i + 2 : i + 1]!;
    const cp1x = p1.x + (p2.x - p0.x) / 6;
    const cp1y = clampY(p1.y + (p2.y - p0.y) / 6);
    const cp2x = p2.x - (p3.x - p1.x) / 6;
    const cp2y = clampY(p2.y - (p3.y - p1.y) / 6);
    line += ` C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(1)} ${cp2y.toFixed(1)}, ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;
  }
  const last = pts[pts.length - 1]!;
  const first = pts[0]!;
  const area = `${line} L ${last.x.toFixed(1)} ${height} L ${first.x.toFixed(1)} ${height} Z`;

  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      aria-hidden="true"
      style={{ display: 'block', overflow: 'visible' }}
    >
      {!highContrast && <path d={area} fill={color} fillOpacity={0.14} />}
      <path
        d={line}
        fill="none"
        stroke={color}
        strokeWidth={highContrast ? strokeWidth + 0.5 : strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle
        cx={last.x}
        cy={last.y}
        r={strokeWidth + 0.7}
        fill={color}
        stroke="var(--fs-surface)"
        strokeWidth={1}
      />
    </svg>
  );
});

export default Sparkline;
