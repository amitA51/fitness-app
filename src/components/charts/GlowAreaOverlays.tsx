// ============================================================================
// GlowAreaOverlays — HTML x-axis labels and interactive scrub inspect overlay
// rendered over GlowAreaChart's SVG plot box.
// ============================================================================

import { memo } from 'react';
import './charts.css';
import {
  type ActivePointOverlay,
  type XAxisLabelEntry,
  type XY,
  formatMetricValue,
} from './glowAreaMath';

interface GlowAreaHtmlAxisLabelsProps {
  xLabels: readonly XAxisLabelEntry[];
  points: readonly XY[];
  viewWidth: number;
}

export const GlowAreaHtmlAxisLabels = memo(function GlowAreaHtmlAxisLabels({
  xLabels,
  points,
  viewWidth,
}: GlowAreaHtmlAxisLabelsProps) {
  if (xLabels.length === 0) return null;
  return (
    <div aria-hidden="true" className="glow-area-overlay">
      {xLabels.map((entry, k) => {
        const pt = points[entry.index];
        if (!pt) return null;
        const shift =
          xLabels.length > 1 && k === 0
            ? '0%'
            : xLabels.length > 1 && k === xLabels.length - 1
              ? '-100%'
              : '-50%';
        return (
          <span
            key={`${entry.label}-${entry.index}`}
            dir="auto"
            className="glow-area-x-label"
            style={{
              left: `${(pt.x / viewWidth) * 100}%`,
              transform: `translateX(${shift})`,
              color: 'var(--fs-muted)',
            }}
          >
            {entry.label}
          </span>
        );
      })}
    </div>
  );
});

interface GlowAreaInspectOverlayProps {
  active: ActivePointOverlay;
  accent: string;
  highContrast: boolean;
  seriesLabel: string;
  rawLabel: string;
  valueUnit?: string | undefined;
  valueDecimals: number;
}

export const GlowAreaInspectOverlay = memo(function GlowAreaInspectOverlay({
  active,
  accent,
  highContrast,
  seriesLabel,
  rawLabel,
  valueUnit,
  valueDecimals,
}: GlowAreaInspectOverlayProps) {
  const calloutShift = active.leftPct > 65 ? '-100%' : active.leftPct < 35 ? '0%' : '-50%';

  return (
    <div aria-hidden="true" className="glow-area-overlay">
      {/* Active point dot with surface halo ring */}
      <span
        className="glow-area-dot"
        style={{
          left: `${active.leftPct}%`,
          top: `${active.topPct}%`,
          background: accent,
          boxShadow: highContrast
            ? 'none'
            : `0 0 0 3px color-mix(in srgb, ${accent} 24%, transparent)`,
        }}
      />
      {/* Callout pill — clamped horizontally so it never clips the card. */}
      <div
        dir={active.rawValue !== undefined ? 'rtl' : 'ltr'}
        className={highContrast ? 'glow-area-callout glow-area-callout--hc' : 'glow-area-callout'}
        style={{
          left: `clamp(0%, ${active.leftPct}%, 100%)`,
          transform: `translateX(${calloutShift})`,
        }}
      >
        <div className="glow-area-callout-date" dir="auto">
          {active.label}
        </div>
        {active.rawValue !== undefined ? (
          <div className="glow-area-callout-stack">
            <span className="glow-area-callout-row glow-area-callout-row--primary">
              <span className="glow-area-callout-dot" style={{ background: accent }} />
              {seriesLabel}:{' '}
              <span className="kinetic-number" dir="ltr">
                {formatMetricValue(active.value, valueDecimals)}
              </span>
              {valueUnit ? ` ${valueUnit}` : ''}
            </span>
            <span className="glow-area-callout-row glow-area-callout-row--secondary">
              <span className="glow-area-callout-dot glow-area-callout-dot--muted" />
              {rawLabel}:{' '}
              <span className="kinetic-number" dir="ltr">
                {formatMetricValue(active.rawValue, valueDecimals)}
              </span>
              {valueUnit ? ` ${valueUnit}` : ''}
            </span>
          </div>
        ) : (
          <div className="glow-area-callout-single">
            <span className="glow-area-callout-dot" style={{ background: accent }} />
            <span className="kinetic-number glow-area-callout-val" dir="ltr">
              {formatMetricValue(active.value, valueDecimals)}
            </span>
            {valueUnit && <span className="glow-area-callout-unit">{valueUnit}</span>}
          </div>
        )}
      </div>
    </div>
  );
});
