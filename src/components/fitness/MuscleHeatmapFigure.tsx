// ============================================================================
// MuscleHeatmapFigure — interactive front/back anatomical SVG figure for
// MuscleRecoveryHeatmap.
// ============================================================================

import type React from 'react';
import { memo, useCallback, useId, useMemo, useState } from 'react';
import type { MuscleRecoveryItem } from '../../services/analytics/muscleRecovery';
import './muscle-heatmap.css';
import {
  BACK_REGIONS,
  FRONT_REGIONS,
  REGION_HALOS,
  SILHOUETTE_BODY_OUTLINE,
  SILHOUETTE_FEET,
  SILHOUETTE_HANDS,
  SILHOUETTE_HEAD,
  SILHOUETTE_KNEES,
  SILHOUETTE_NECK,
  SILHOUETTE_PELVIS_FRONT,
  STATUS_LABEL_HE,
  type ViewSide,
  regionFillColor,
  statusSwatchColor,
} from './muscleHeatmapData';
import type { MuscleRegion } from './muscleMapData';

export interface MuscleHeatmapFigureProps {
  side: ViewSide;
  caption: string;
  byId: Record<MuscleRegion, MuscleRecoveryItem>;
  selectedRegion: MuscleRegion | null;
  onSelect: (region: MuscleRegion) => void;
  reduced: boolean;
  highContrast: boolean;
  decorativeOnly?: boolean;
}

export const MuscleHeatmapFigure = memo(function MuscleHeatmapFigure({
  side,
  caption,
  byId,
  selectedRegion,
  onSelect,
  reduced,
  highContrast,
  decorativeOnly = false,
}: MuscleHeatmapFigureProps) {
  const uid = useId();
  const regions = side === 'front' ? FRONT_REGIONS : BACK_REGIONS;
  const [focusedRegion, setFocusedRegion] = useState<MuscleRegion | null>(null);

  const haloGradId = `mrh-halo-${side}-${uid}`;
  const hcHatchId = `mrh-hatch-${side}-${uid}`;
  const hcDotsId = `mrh-dots-${side}-${uid}`;

  const selectedInThisSide = useMemo(
    () =>
      !decorativeOnly && selectedRegion && regions.some((r) => r.region === selectedRegion)
        ? selectedRegion
        : null,
    [decorativeOnly, selectedRegion, regions]
  );

  const selectedItem = selectedInThisSide ? byId[selectedInThisSide] : null;
  const haloAnchors = selectedInThisSide ? REGION_HALOS[selectedInThisSide] : [];

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent<SVGGElement>, region: MuscleRegion) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        onSelect(region);
      }
    },
    [onSelect]
  );

  return (
    <div
      className={
        reduced
          ? 'flex flex-col items-center gap-1.5 flex-1 min-w-0 mrh-reduced'
          : 'flex flex-col items-center gap-1.5 flex-1 min-w-0'
      }
    >
      <svg
        viewBox="0 0 140 276"
        aria-hidden={decorativeOnly || undefined}
        role={decorativeOnly ? undefined : 'group'}
        aria-label={decorativeOnly ? undefined : `מפת שרירים: ${caption}`}
        className="w-full max-w-[152px] sm:max-w-[166px] h-auto block select-none mrh-figure-svg"
      >
        <title>{caption}</title>

        <defs>
          {selectedItem && !highContrast && (
            <radialGradient id={haloGradId} cx="50%" cy="50%" r="50%">
              <stop
                offset="0%"
                stopColor={statusSwatchColor(selectedItem.status)}
                stopOpacity={0.38}
              />
              <stop
                offset="55%"
                stopColor={statusSwatchColor(selectedItem.status)}
                stopOpacity={0.14}
              />
              <stop
                offset="100%"
                stopColor={statusSwatchColor(selectedItem.status)}
                stopOpacity={0}
              />
            </radialGradient>
          )}
          <pattern
            id={hcHatchId}
            width="6"
            height="6"
            patternUnits="userSpaceOnUse"
            patternTransform="rotate(45)"
          >
            <line x1="0" y1="0" x2="0" y2="6" stroke="var(--fs-surface)" strokeWidth="1.9" />
          </pattern>
          <pattern id={hcDotsId} width="5.5" height="5.5" patternUnits="userSpaceOnUse">
            <circle cx="2.75" cy="2.75" r="1.2" fill="var(--fs-surface)" />
          </pattern>
        </defs>

        <path
          d={SILHOUETTE_BODY_OUTLINE}
          fill={highContrast ? 'none' : 'var(--fs-surface-2)'}
          fillOpacity={decorativeOnly ? 0.22 : 0.34}
          stroke={highContrast ? 'var(--color-border)' : 'var(--color-border-strong)'}
          strokeOpacity={highContrast ? 0.72 : 0.44}
          strokeWidth={highContrast ? 1.5 : 1.1}
          strokeLinejoin="round"
          pointerEvents="none"
        />

        <g
          fill="var(--fs-surface-2)"
          stroke={highContrast ? 'var(--color-border)' : 'var(--fs-surface)'}
          strokeWidth={highContrast ? 1.25 : 1.1}
          opacity={decorativeOnly ? 0.65 : highContrast ? 0.95 : 0.85}
          pointerEvents="none"
        >
          <path d={SILHOUETTE_HEAD} />
          <path d={SILHOUETTE_NECK} />
          {side === 'front' && <path d={SILHOUETTE_PELVIS_FRONT} />}
          {SILHOUETTE_HANDS.map((d) => (
            <path key={d} d={d} />
          ))}
          {SILHOUETTE_KNEES.map((d) => (
            <path key={d} d={d} />
          ))}
          {SILHOUETTE_FEET.map((d) => (
            <path key={d} d={d} />
          ))}
        </g>

        {!decorativeOnly && (
          <g
            stroke={highContrast ? 'var(--color-border)' : 'var(--color-border-strong)'}
            strokeOpacity={highContrast ? 0.35 : 0.24}
            strokeWidth={0.9}
            strokeLinecap="round"
            pointerEvents="none"
          >
            {side === 'front' ? (
              <path d="M 56 49 Q 70 52 84 49" fill="none" />
            ) : (
              <line x1={70} y1={48} x2={70} y2={125} strokeDasharray="2 3" />
            )}
          </g>
        )}

        {selectedItem && !highContrast && (
          <g pointerEvents="none">
            {haloAnchors.map((anchor) => (
              <circle
                key={`${anchor.cx}-${anchor.cy}`}
                cx={anchor.cx}
                cy={anchor.cy}
                r={anchor.r}
                fill={`url(#${haloGradId})`}
                className="mrh-halo-circle"
              />
            ))}
          </g>
        )}

        {regions.map(({ region, paths }) => {
          const item = byId[region];
          const isSelected = !decorativeOnly && selectedRegion === region;
          const isFocused = !decorativeOnly && focusedRegion === region;
          const isDimmed = !decorativeOnly && selectedRegion !== null && !isSelected && !isFocused;
          const fill = decorativeOnly
            ? 'var(--fs-surface-2)'
            : highContrast && item.status !== 'untrained'
              ? statusSwatchColor(item.status)
              : regionFillColor(item.status);
          const stroke =
            isSelected || isFocused
              ? 'var(--fs-ink)'
              : highContrast
                ? 'var(--color-border)'
                : 'var(--fs-surface)';
          const strokeWidth = isSelected || isFocused ? 2.4 : highContrast ? 1.5 : 1.25;
          const hcPatternOverlay =
            highContrast && !decorativeOnly
              ? item.status === 'fatigued'
                ? `url(#${hcHatchId})`
                : item.status === 'recovering'
                  ? `url(#${hcDotsId})`
                  : null
              : null;

          if (decorativeOnly) {
            return (
              <g
                key={region}
                fill={fill}
                stroke="var(--fs-surface)"
                strokeWidth={1.1}
                opacity={0.7}
              >
                {paths.map((d) => (
                  <path key={d} d={d} />
                ))}
              </g>
            );
          }

          return (
            <g
              key={region}
              role="button"
              tabIndex={0}
              aria-pressed={isSelected}
              aria-label={`${item.nameHe}: ${item.recoveryPct}% התאוששות (${STATUS_LABEL_HE[item.status]})`}
              data-muscle-region={region}
              data-status={item.status}
              onClick={() => onSelect(region)}
              onFocus={() => setFocusedRegion(region)}
              onBlur={() => setFocusedRegion((prev) => (prev === region ? null : prev))}
              onKeyDown={(e) => handleKeyDown(e, region)}
              className="cursor-pointer focus-ring mrh-region-group"
              style={{ opacity: isDimmed ? (highContrast ? 0.72 : 0.64) : 1 }}
            >
              {paths.map((d) => (
                <path
                  key={d}
                  d={d}
                  fill={fill}
                  stroke={stroke}
                  strokeWidth={strokeWidth}
                  strokeLinejoin="round"
                  className="mrh-region-path"
                />
              ))}
              {hcPatternOverlay &&
                paths.map((d) => (
                  <path key={`hc-${d}`} d={d} fill={hcPatternOverlay} pointerEvents="none" />
                ))}
              {region === 'abs' && (
                <g stroke="var(--fs-surface)" strokeWidth={1} opacity={0.55} pointerEvents="none">
                  <line x1={70} y1={82} x2={70} y2={123} />
                  <line x1={59} y1={95} x2={81} y2={95} />
                  <line x1={60} y1={110} x2={80} y2={110} />
                </g>
              )}
            </g>
          );
        })}
      </svg>

      <span className="mrh-figure-caption">{caption}</span>
    </div>
  );
});
