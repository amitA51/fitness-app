import { useReducedMotion } from '@/hooks/useReducedMotion';
import { DUR, FRAMER_EASE } from '@/lib/motionTokens';
import type React from 'react';
import { memo, useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import './charts.css';
import { GlowAreaHtmlAxisLabels, GlowAreaInspectOverlay } from './GlowAreaOverlays';
import {
  type GlowAreaMarker,
  type GlowAreaPoint,
  PAD_TOP,
  PAD_X,
  VIEW_WIDTH,
  buildAreaPath,
  buildPolylinePath,
  buildSmoothPath,
  computePoints,
  findNearestPointIndex,
  formatMetricValue,
  mapToPlotXY,
  pickXLabels,
  resolveActivePoint,
} from './glowAreaMath';
import { useHighContrast } from './useHighContrast';
import { useMeasuredViewWidth } from './useMeasuredViewWidth';

export type { GlowAreaMarker, GlowAreaPoint };

interface GlowAreaChartProps {
  data: GlowAreaPoint[];
  height?: number;
  accent?: string;
  accent2?: string;
  xAxis?: boolean;
  yAxis?: boolean;
  ariaLabel?: string;
  /**
   * Tap / scrub to inspect: on pointer move, hit-test to the nearest data point
   * and surface a vertical guide + dot + a tokenized callout (x label + y value).
   * The animated guide is skipped under reduced motion. Default false so every
   * existing static caller is unchanged.
   */
  interactive?: boolean;
  /** Optional unit suffix appended to the inspected y value in the callout (e.g. "kg"). */
  valueUnit?: string | undefined;
  /** Number of decimal places shown in scrub callouts & y-axis labels (default 0). */
  valueDecimals?: number | undefined;
  /** Optional raw/unsmoothed companion points rendered as subtle dots + thin dashed line behind `data`. */
  rawPoints?: GlowAreaPoint[] | undefined;
  /** Label for the primary series when `rawPoints` is shown in the scrub callout (default "מגמה"). */
  seriesLabel?: string | undefined;
  /** Label for the raw companion series in the scrub callout (default "שקילה"). */
  rawLabel?: string | undefined;
  /** Points of achievement (running-maximum e1RM etc.) drawn as ringed dots. */
  markers?: GlowAreaMarker[];
  /**
   * Draw the x labels as HTML over the plot instead of SVG text. The SVG uses
   * preserveAspectRatio="none", so on a phone its text is squeezed to about
   * half its width, and at 60% ink it read as faint smudges in light mode.
   * HTML labels keep their real shape and use the muted token at full
   * strength. Opt-in (default false) so existing charts are unchanged.
   */
  htmlAxisLabels?: boolean;
}

const GRID_LEVELS = [0.25, 0.5, 0.75] as const;

export const GlowAreaChart = memo(function GlowAreaChart({
  data,
  height = 180,
  accent = 'var(--fs-accent)',
  accent2 = 'var(--fs-accent-2)',
  xAxis = false,
  yAxis = false,
  ariaLabel,
  interactive = false,
  valueUnit,
  valueDecimals = 0,
  rawPoints,
  seriesLabel = 'מגמה',
  rawLabel = 'שקילה',
  markers,
  htmlAxisLabels = false,
}: GlowAreaChartProps) {
  const reactId = useId();
  const gradientId = `glow-grad-${reactId}`;
  const lineGradId = `glow-line-${reactId}`;
  const highContrast = useHighContrast();
  const reduced = useReducedMotion();

  // Observe container width so the SVG viewBox matches real rendered pixels on
  // wide desktop cards — preventing preserveAspectRatio="none" from distorting
  // PR marker circles and SVG labels on wide viewports. Falls back to VIEW_WIDTH
  // (600) in SSR / jsdom where clientWidth is 0.
  const { ref: rootRef, viewWidth } = useMeasuredViewWidth(VIEW_WIDTH);
  const svgRef = useRef<SVGSVGElement>(null);

  const { points, bottomY, domain } = useMemo(
    () =>
      computePoints(
        data,
        height,
        xAxis,
        viewWidth,
        rawPoints && rawPoints.length > 0 ? rawPoints.map((p) => p.y) : []
      ),
    [data, height, xAxis, viewWidth, rawPoints]
  );
  const rawPlotPoints = useMemo(
    () =>
      rawPoints && rawPoints.length > 0 ? mapToPlotXY(rawPoints, domain, bottomY, viewWidth) : [],
    [rawPoints, domain, bottomY, viewWidth]
  );
  const rawLinePath = useMemo(() => buildPolylinePath(rawPlotPoints), [rawPlotPoints]);
  const linePath = useMemo(() => buildSmoothPath(points, PAD_TOP, bottomY), [points, bottomY]);
  const areaPath = useMemo(
    () => buildAreaPath(linePath, points, bottomY),
    [linePath, points, bottomY]
  );

  const xLabels = useMemo(() => (xAxis ? pickXLabels(data) : []), [data, xAxis]);
  const yMin = domain.min;
  const yMax = domain.max;
  const lastPoint = points.length > 0 ? points[points.length - 1]! : null;

  // Scrub-to-inspect: index of the data point under the pointer (null = idle).
  const [activeIdx, setActiveIdx] = useState<number | null>(null);

  const hitTest = useCallback(
    (clientX: number) => {
      const el = svgRef.current;
      if (!el || data.length === 0) return;
      const rect = el.getBoundingClientRect();
      if (rect.width === 0) return;
      const fracView = ((clientX - rect.left) / rect.width) * viewWidth;
      setActiveIdx(findNearestPointIndex(points, fracView));
    },
    [data.length, points, viewWidth]
  );

  const clearHit = useCallback(() => setActiveIdx(null), []);

  const active = useMemo(
    () => resolveActivePoint(activeIdx, points, data, rawPoints, viewWidth, height),
    [activeIdx, points, data, rawPoints, viewWidth, height]
  );

  const linePathRef = useRef<SVGPathElement>(null);
  const areaPathRef = useRef<SVGPathElement>(null);
  const gridRef = useRef<SVGGElement>(null);
  const axisRef = useRef<SVGGElement>(null);
  const tailRef = useRef<SVGCircleElement>(null);

  // biome-ignore lint/correctness/useExhaustiveDependencies: re-run stroke draw when SVG path geometry changes
  useEffect(() => {
    const lineEl = linePathRef.current;
    if (!lineEl) return;

    const areaEl = areaPathRef.current;
    const gridLines = gridRef.current ? (Array.from(gridRef.current.children) as SVGElement[]) : [];
    const axisLabels = axisRef.current ? Array.from(axisRef.current.querySelectorAll('text')) : [];
    const tailEl = tailRef.current;

    if (reduced) {
      lineEl.style.strokeDasharray = 'none';
      lineEl.style.strokeDashoffset = '0';
      lineEl.style.opacity = '1';
      if (areaEl) areaEl.style.opacity = '1';
      for (const gl of gridLines) gl.style.opacity = '1';
      for (const lbl of axisLabels) lbl.style.opacity = '1';
      if (tailEl) {
        tailEl.style.opacity = '1';
        tailEl.style.transform = 'scale(1)';
      }
      return;
    }

    if (typeof lineEl.getTotalLength !== 'function' || typeof lineEl.animate !== 'function') {
      return;
    }

    const anims: Animation[] = [];
    const easeOut = `cubic-bezier(${FRAMER_EASE.out.join(', ')})`;
    const easeReveal = `cubic-bezier(${FRAMER_EASE.reveal.join(', ')})`;
    const easePop = `cubic-bezier(${FRAMER_EASE.pop.join(', ')})`;

    const length = lineEl.getTotalLength();
    lineEl.style.strokeDasharray = String(length);
    lineEl.style.strokeDashoffset = String(length);
    lineEl.style.opacity = '1';

    gridLines.forEach((gl, i) => {
      if (typeof gl.animate === 'function') {
        anims.push(
          gl.animate([{ opacity: 0 }, { opacity: 1 }], {
            delay: i * 80,
            duration: DUR.fast * 1000,
            easing: easeOut,
            fill: 'both',
          })
        );
      }
    });

    anims.push(
      lineEl.animate([{ strokeDashoffset: length }, { strokeDashoffset: 0 }], {
        delay: 50,
        duration: DUR.count * 1000,
        easing: easeReveal,
        fill: 'forwards',
      })
    );

    if (areaEl && typeof areaEl.animate === 'function') {
      anims.push(
        areaEl.animate([{ opacity: 0 }, { opacity: 1 }], {
          delay: 350,
          duration: DUR.base * 1000,
          easing: easeOut,
          fill: 'both',
        })
      );
    }

    axisLabels.forEach((lbl, i) => {
      if (typeof lbl.animate === 'function') {
        anims.push(
          lbl.animate([{ opacity: 0 }, { opacity: 1 }], {
            delay: 700 + i * 50,
            duration: DUR.fast * 1000,
            easing: easeOut,
            fill: 'both',
          })
        );
      }
    });

    if (tailEl && typeof tailEl.animate === 'function') {
      tailEl.style.transformOrigin = '50% 50%';
      tailEl.style.transformBox = 'fill-box';
      anims.push(
        tailEl.animate(
          [
            { opacity: 0, transform: 'scale(0.75)' },
            { opacity: 1, transform: 'scale(1)' },
          ],
          {
            delay: 640,
            duration: DUR.fast * 1000,
            easing: easePop,
            fill: 'both',
          }
        )
      );
    }

    return () => {
      for (const a of anims) a.cancel();
    };
  }, [linePath, reduced]);

  const pointerHandlers = interactive
    ? {
        onPointerDown: (e: React.PointerEvent) => hitTest(e.clientX),
        onPointerMove: (e: React.PointerEvent) => {
          if (e.buttons > 0 || e.pointerType === 'mouse') hitTest(e.clientX);
        },
        onPointerLeave: clearHit,
        onPointerUp: clearHit,
        onPointerCancel: clearHit,
      }
    : {};

  const rootClassName = [
    'glow-area-root',
    interactive ? 'glow-area-root--interactive' : '',
    highContrast ? 'glow-area-root--hc' : '',
  ]
    .filter(Boolean)
    .join(' ');

  const activePointX = activeIdx !== null ? points[activeIdx]?.x : undefined;

  return (
    <div ref={rootRef} className={rootClassName} {...pointerHandlers}>
      <svg
        ref={svgRef}
        width="100%"
        height={height}
        viewBox={`0 0 ${viewWidth} ${height}`}
        preserveAspectRatio="none"
        role="img"
        aria-label={ariaLabel ?? `גרף מגמה של ${data.length} נקודות`}
        className="chart-svg"
      >
        <defs>
          <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={accent} stopOpacity={0.28} />
            <stop offset="48%" stopColor={accent} stopOpacity={0.1} />
            <stop offset="100%" stopColor={accent2} stopOpacity={0} />
          </linearGradient>
          <linearGradient id={lineGradId} x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor={accent2} />
            <stop offset="100%" stopColor={accent} />
          </linearGradient>
        </defs>
        <g ref={gridRef}>
          {GRID_LEVELS.map((lvl) => {
            const y = PAD_TOP + lvl * (bottomY - PAD_TOP);
            return (
              <line
                key={lvl}
                x1={PAD_X}
                y1={y}
                x2={viewWidth - PAD_X}
                y2={y}
                stroke={highContrast ? 'var(--color-border)' : 'var(--color-border-strong)'}
                strokeOpacity={highContrast ? 0.5 : 0.34}
                strokeWidth={1}
                strokeDasharray="3 5"
              />
            );
          })}
        </g>
        {!highContrast && areaPath && (
          <path ref={areaPathRef} d={areaPath} fill={`url(#${gradientId})`} />
        )}
        {rawPlotPoints.length > 0 && (
          <g>
            {rawLinePath && (
              <path
                d={rawLinePath}
                fill="none"
                stroke="var(--fs-muted)"
                strokeOpacity={highContrast ? 0.7 : 0.42}
                strokeWidth={1.25}
                strokeDasharray="3 3"
                strokeLinejoin="round"
              />
            )}
            {rawPlotPoints.map((pt, idx) => (
              <circle
                key={`raw-${rawPoints?.[idx]?.x ?? idx}-${idx}`}
                cx={pt.x}
                cy={pt.y}
                r={2.5}
                fill="var(--fs-muted)"
                fillOpacity={highContrast ? 0.85 : 0.55}
              />
            ))}
          </g>
        )}
        {linePath && (
          <path
            ref={linePathRef}
            d={linePath}
            fill="none"
            stroke={highContrast ? accent : `url(#${lineGradId})`}
            strokeWidth={highContrast ? 2.75 : 2.4}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}
        {lastPoint && (
          <g>
            {!highContrast && (
              <circle
                cx={lastPoint.x}
                cy={lastPoint.y}
                r={7.5}
                fill={accent}
                fillOpacity={0.18}
                pointerEvents="none"
              />
            )}
            <circle
              ref={tailRef}
              cx={lastPoint.x}
              cy={lastPoint.y}
              r={3.75}
              fill={accent}
              stroke="var(--fs-surface)"
              strokeWidth={1.75}
            />
          </g>
        )}
        {(markers ?? []).map((marker) => {
          const pt = points[marker.index];
          const datum = data[marker.index];
          if (!pt || !datum) return null;
          const labelY = pt.y + 18 <= bottomY ? pt.y + 17 : Math.max(PAD_TOP + 9, pt.y - 11);
          return (
            <g key={`marker-${marker.index}`}>
              <circle
                cx={pt.x}
                cy={pt.y}
                r={5}
                fill="var(--fs-surface)"
                stroke={accent2}
                strokeWidth={2.2}
                style={
                  highContrast
                    ? undefined
                    : {
                        filter: `drop-shadow(0 0 4px color-mix(in srgb, ${accent2} 45%, transparent))`,
                      }
                }
              />
              {marker.label && (
                <text
                  x={pt.x}
                  y={labelY}
                  textAnchor="middle"
                  fontFamily="var(--font-mono)"
                  fontSize={9}
                  fontWeight={700}
                  fill={accent2}
                  stroke="var(--fs-surface)"
                  strokeWidth={3}
                  strokeLinejoin="round"
                  className="glow-area-marker-label"
                >
                  {marker.label}
                </text>
              )}
            </g>
          );
        })}
        {active && activePointX !== undefined && (
          <line
            x1={activePointX}
            x2={activePointX}
            y1={PAD_TOP}
            y2={bottomY}
            stroke={accent}
            strokeWidth={1.25}
            strokeOpacity={highContrast ? 0.9 : 0.6}
            strokeDasharray="2 3"
            className={reduced ? 'glow-area-guide glow-area-guide--reduced' : 'glow-area-guide'}
          />
        )}
        <g ref={axisRef}>
          {yAxis && data.length > 0 && (
            <g>
              <text
                x={viewWidth - PAD_X}
                y={PAD_TOP + 8}
                textAnchor="end"
                fontFamily="var(--font-mono)"
                fontSize={10}
                fontWeight={600}
                fill="var(--fs-muted)"
                fillOpacity={highContrast ? 1 : 0.92}
                stroke="var(--fs-surface)"
                strokeWidth={3}
                strokeLinejoin="round"
                className="glow-area-svg-label"
              >
                {formatMetricValue(yMax, valueDecimals)}
              </text>
              <text
                x={viewWidth - PAD_X}
                y={bottomY - 3}
                textAnchor="end"
                fontFamily="var(--font-mono)"
                fontSize={10}
                fontWeight={600}
                fill="var(--fs-muted)"
                fillOpacity={highContrast ? 1 : 0.92}
                stroke="var(--fs-surface)"
                strokeWidth={3}
                strokeLinejoin="round"
                className="glow-area-svg-label"
              >
                {formatMetricValue(yMin, valueDecimals)}
              </text>
            </g>
          )}
          {xAxis &&
            !htmlAxisLabels &&
            xLabels.map((entry, idx) => {
              const pt = points[entry.index];
              if (!pt) return null;
              const anchor =
                xLabels.length > 1 && idx === 0
                  ? 'start'
                  : xLabels.length > 1 && idx === xLabels.length - 1
                    ? 'end'
                    : 'middle';
              return (
                <text
                  key={`${entry.label}-${entry.index}`}
                  x={pt.x}
                  y={height - 5}
                  textAnchor={anchor}
                  fontFamily="var(--font-body)"
                  fontSize={10.5}
                  fontWeight={500}
                  fill="var(--fs-muted)"
                  fillOpacity={highContrast ? 1 : 0.92}
                >
                  {entry.label}
                </text>
              );
            })}
        </g>
      </svg>
      {xAxis && htmlAxisLabels && (
        <GlowAreaHtmlAxisLabels xLabels={xLabels} points={points} viewWidth={viewWidth} />
      )}
      {interactive && active && (
        <GlowAreaInspectOverlay
          active={active}
          accent={accent}
          highContrast={highContrast}
          seriesLabel={seriesLabel}
          rawLabel={rawLabel}
          valueUnit={valueUnit}
          valueDecimals={valueDecimals}
        />
      )}
    </div>
  );
});
