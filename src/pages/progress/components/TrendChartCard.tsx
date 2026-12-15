// ============================================================================
// TrendChartCard — the ONE trend-chart surface for Progress.
// ============================================================================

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
      className="magnetic-card glass-surface scrim-noise fs-accent-rail p-4"
      style={{ borderRadius: 'var(--radius-2xl)' }}
    >
      <div className="flex items-center justify-between gap-2 mb-3">
        <div
          className="flex items-center gap-2 min-w-0 text-[15px] font-bold text-[var(--fs-heading)]"
          style={{ fontFamily: 'var(--font-display)' }}
        >
          {icon ?? (
            <BarChart3 size={15} className="text-[var(--fs-accent-text)]" aria-hidden="true" />
          )}
          <span className="truncate">{title}</span>
        </div>
        {meta && (
          <span className="shrink-0 text-xs font-medium text-[var(--fs-muted)] kinetic-number">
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
