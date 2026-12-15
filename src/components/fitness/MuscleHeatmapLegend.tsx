// ============================================================================
// MuscleHeatmapLegend — color + high-contrast pattern recovery status legend.
// ============================================================================

import { memo } from 'react';
import './muscle-heatmap.css';
import { LEGEND_ITEMS, regionFillColor, statusSwatchColor } from './muscleHeatmapData';

interface MuscleHeatmapLegendProps {
  highContrast: boolean;
}

export const MuscleHeatmapLegend = memo(function MuscleHeatmapLegend({
  highContrast,
}: MuscleHeatmapLegendProps) {
  return (
    <div
      className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5"
      aria-label="מקרא צבעי התאוששות"
    >
      {LEGEND_ITEMS.map((entry) => {
        const swatchClass = [
          'size-3 rounded-full shrink-0',
          highContrast ? 'mrh-swatch--hc' : 'mrh-swatch',
          highContrast && entry.status === 'fatigued' ? 'mrh-swatch--hc-fatigued' : '',
          highContrast && entry.status === 'recovering' ? 'mrh-swatch--hc-recovering' : '',
        ]
          .filter(Boolean)
          .join(' ');
        const bgColor =
          highContrast && entry.status !== 'untrained'
            ? statusSwatchColor(entry.status)
            : regionFillColor(entry.status);

        return (
          <div key={entry.status} className="inline-flex items-center gap-1.5">
            <span aria-hidden="true" className={swatchClass} style={{ backgroundColor: bgColor }} />
            <span className="mrh-legend-label">{entry.label}</span>
            {entry.range && (
              <bdo dir="ltr" className="kinetic-number mrh-legend-range">
                {entry.range}
              </bdo>
            )}
          </div>
        );
      })}
    </div>
  );
});
