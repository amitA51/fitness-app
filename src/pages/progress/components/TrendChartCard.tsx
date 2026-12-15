// ============================================================================
// TrendChartCard — the ONE trend-chart surface for Progress.
// ============================================================================
// Progress previously mixed three chart styles: GlowAreaChart (workouts volume),
// a hand-rolled SVG line chart (strength curve), and a CSS bar chart (weight).
// We converge on GlowAreaChart everywhere. This card wraps it with the standard
// titled header (icon + title + optional meta) so every trend reads identically.

import { BarChart3 } from 'lucide-react';
import type React from 'react';
import { memo } from 'react';
import { GlowAreaChart, type GlowAreaPoint } from '../../../components/charts/GlowAreaChart';

interface TrendChartCardProps {
  title: string;
  data: GlowAreaPoint[];
  /** Optional right-aligned meta line (e.g. "12 נקודות מידע"). */
  meta?: string;
  icon?: React.ReactNode;
  height?: number;
  ariaLabel?: string;
  /** Unit suffix shown in the scrub callout (e.g. "kg"). */
  valueUnit?: string;
  /** Number of decimal places in scrub callouts & y-axis labels (default 0). */
  valueDecimals?: number;
  /** Optional raw/unsmoothed companion points drawn behind `data`. */
  rawPoints?: GlowAreaPoint[];
  /** Callout label for primary series when `rawPoints` is present. */
  seriesLabel?: string;
  /** Callout label for raw series when `rawPoints` is present. */
  rawLabel?: string;
  /** Readable HTML x labels (see GlowAreaChart). Opt-in; off keeps the old look. */
  htmlAxisLabels?: boolean;
}

export const TrendChartCard = memo(function TrendChartCard({
  title,
  data,
  meta,
  icon,
  height = 170,
  ariaLabel,
  valueUnit,
  valueDecimals,
  rawPoints,
  seriesLabel,
  rawLabel,
  htmlAxisLabels = false,
}: TrendChartCardProps) {
  return (
    <div
      className="magnetic-card glass-surface scrim-noise fs-accent-rail"
      style={{ padding: 16, borderRadius: 'var(--radius-2xl)' }}
    >
      <div className="flex items-center justify-between" style={{ marginBottom: 12, gap: 8 }}>
        <div
          className="flex items-center gap-2 min-w-0"
          style={{
            fontFamily: 'var(--font-display)',
            fontSize: 15,
            fontWeight: 700,
            color: 'var(--fs-heading)',
          }}
        >
          {icon ?? <BarChart3 size={15} style={{ color: 'var(--fs-accent-text)' }} />}
          <span className="truncate">{title}</span>
        </div>
        {meta && (
          <span
            className="shrink-0"
            style={{
              fontFamily: 'var(--font-body)',
              fontVariantNumeric: 'tabular-nums',
              fontSize: 11.5,
              fontWeight: 500,
              color: 'var(--fs-muted)',
            }}
          >
            {meta}
          </span>
        )}
      </div>
      <GlowAreaChart
        data={data}
        rawPoints={rawPoints}
        seriesLabel={seriesLabel}
        rawLabel={rawLabel}
        height={height}
        xAxis
        interactive
        valueUnit={valueUnit}
        valueDecimals={valueDecimals}
        htmlAxisLabels={htmlAxisLabels}
        ariaLabel={ariaLabel ?? title}
      />
    </div>
  );
});

export default TrendChartCard;
