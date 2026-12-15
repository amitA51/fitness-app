import { useReducedMotion } from '@/hooks/useReducedMotion';
import { DUR, FRAMER_EASE } from '@/lib/motionTokens';
import type React from 'react';
import { memo, useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { useHighContrast } from './useHighContrast';

export interface GlowAreaPoint {
  x: string | number;
  y: number;
}

/** A highlighted data index (e.g. a personal-record point on a strength curve). */
export interface GlowAreaMarker {
  /** Index into `data` of the point to mark. */
  index: number;
  /** Short caption rendered under the marker (kept to 2–3 chars: "PR"). */
  label?: string;
}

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
  valueUnit?: string;
  /** Number of decimal places shown in scrub callouts & y-axis labels (default 0). */
  valueDecimals?: number;
  /** Optional raw/unsmoothed companion points rendered as subtle dots + thin dashed line behind `data`. */
  rawPoints?: GlowAreaPoint[];
  /** Label for the primary series when `rawPoints` is shown in the scrub callout (default "מגמה"). */
  seriesLabel?: string;
  /** Label for the raw companion series in the scrub callout (default "שקילה"). */
  rawLabel?: string;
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

interface XY {
  x: number;
  y: number;
}

const VIEW_WIDTH = 600;
const PAD_X = 16;
const PAD_TOP = 14;
const PAD_BOTTOM_AXIS = 22;
const PAD_BOTTOM_NOAXIS = 10;

/**
 * Smallest y-span the chart will draw, as a fraction of the series' own typical
 * value. Pure min-max normalization made every series fill the card, so
 * 80.0 -> 80.2 kg climbed exactly as steeply as 80 -> 95 kg. Flooring the span at
 * 10% of the mean value makes the drawn slope proportional to the real change in
 * the series' own unit: a 0.25% move now occupies ~2.5% of the card height and
 * reads flat, while a 19% move still fills it. Scaling by the mean (rather than a
 * fixed number of kg) keeps the rule correct for bodyweight, volume and e1RM
 * alike, and it needs no axis or gridline to be honest.
 */
const MIN_SPAN_FRACTION = 0.1;

interface YDomain {
  min: number;
  max: number;
}

/** Drawn y-range for a series: the data range, widened to the minimum span. */
function computeYDomain(ys: number[]): YDomain {
  if (ys.length === 0) return { min: 0, max: 0 };
  const dataMin = Math.min(...ys);
  const dataMax = Math.max(...ys);
  const magnitude = Math.abs(ys.reduce((sum, y) => sum + y, 0) / ys.length);
  const minSpan = magnitude > 0 ? magnitude * MIN_SPAN_FRACTION : 1;
  if (dataMax - dataMin >= minSpan) return { min: dataMin, max: dataMax };
  // Centre the near-flat series in the floored span so it reads as a small
  // wiggle mid-card rather than being pinned to an edge.
  const mid = (dataMin + dataMax) / 2;
  return { min: mid - minSpan / 2, max: mid + minSpan / 2 };
}

function formatMetricValue(value: number, decimals: number): string {
  if (decimals <= 0) return String(Math.round(value));
  return value.toFixed(decimals);
}

function computePoints(
  data: GlowAreaPoint[],
  height: number,
  showXAxis: boolean,
  viewWidth: number = VIEW_WIDTH,
  extraYs: readonly number[] = []
): { points: XY[]; bottomY: number; domain: YDomain } {
  const padBottom = showXAxis ? PAD_BOTTOM_AXIS : PAD_BOTTOM_NOAXIS;
  const bottomY = height - padBottom;
  const domain = computeYDomain([...data.map((p) => p.y), ...extraYs]);
  if (data.length === 0) return { points: [], bottomY, domain };

  const range = domain.max - domain.min || 1;
  const innerW = viewWidth - PAD_X * 2;
  const innerH = bottomY - PAD_TOP;
  const stepX = data.length > 1 ? innerW / (data.length - 1) : 0;

  const points = data.map((p, i) => {
    const normalized = (p.y - domain.min) / range;
    return {
      x: PAD_X + i * stepX,
      y: PAD_TOP + (1 - normalized) * innerH,
    };
  });
  return { points, bottomY, domain };
}

function mapToPlotXY(
  series: GlowAreaPoint[],
  domain: YDomain,
  bottomY: number,
  viewWidth: number
): XY[] {
  if (series.length === 0) return [];
  const range = domain.max - domain.min || 1;
  const innerW = viewWidth - PAD_X * 2;
  const innerH = bottomY - PAD_TOP;
  const stepX = series.length > 1 ? innerW / (series.length - 1) : 0;
  return series.map((p, i) => ({
    x: PAD_X + i * stepX,
    y: PAD_TOP + (1 - (p.y - domain.min) / range) * innerH,
  }));
}

function buildPolylinePath(points: XY[]): string {
  if (points.length === 0) return '';
  return points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ');
}

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

function buildSmoothPath(points: XY[], minY = PAD_TOP, maxY = Number.POSITIVE_INFINITY): string {
  if (points.length === 0) return '';
  if (points.length === 1) {
    const p = points[0]!;
    return `M ${p.x} ${p.y}`;
  }
  const first = points[0]!;
  let path = `M ${first.x} ${first.y}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i === 0 ? 0 : i - 1]!;
    const p1 = points[i]!;
    const p2 = points[i + 1]!;
    const p3 = points[i + 2 < points.length ? i + 2 : i + 1]!;
    const cp1x = p1.x + (p2.x - p0.x) / 6;
    const cp1y = clamp(p1.y + (p2.y - p0.y) / 6, minY, maxY);
    const cp2x = p2.x - (p3.x - p1.x) / 6;
    const cp2y = clamp(p2.y - (p3.y - p1.y) / 6, minY, maxY);
    path += ` C ${cp1x} ${cp1y}, ${cp2x} ${cp2y}, ${p2.x} ${p2.y}`;
  }
  return path;
}

function pickXLabels(data: GlowAreaPoint[]): { label: string; index: number }[] {
  if (data.length === 0) return [];
  const targetCount = Math.min(5, data.length);
  if (data.length <= targetCount) {
    return data.map((p, i) => ({ label: String(p.x), index: i }));
  }
  const step = (data.length - 1) / (targetCount - 1);
  return Array.from({ length: targetCount }, (_, k) => {
    const idx = Math.round(k * step);
    return { label: String(data[idx]!.x), index: idx };
  });
}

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

  // Observe container width so the SVG viewBox matches real rendered pixels on
  // wide desktop cards — preventing preserveAspectRatio="none" from distorting
  // PR marker circles and SVG labels on wide viewports. Falls back to VIEW_WIDTH
  // (600) in SSR / jsdom where clientWidth is 0.
  const rootRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const [viewWidth, setViewWidth] = useState<number>(VIEW_WIDTH);

  useEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    const syncWidth = () => {
      const inner = Math.round(el.clientWidth - 24);
      if (inner >= 200) setViewWidth((prev) => (Math.abs(prev - inner) >= 2 ? inner : prev));
    };
    syncWidth();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(syncWidth);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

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
  const areaPath = useMemo(() => {
    if (points.length < 2) return '';
    const last = points[points.length - 1]!;
    const first = points[0]!;
    return `${linePath} L ${last.x} ${bottomY} L ${first.x} ${bottomY} Z`;
  }, [linePath, points, bottomY]);

  const xLabels = useMemo(() => (xAxis ? pickXLabels(data) : []), [data, xAxis]);
  // Axis labels describe the axis that was actually drawn, so they stay truthful
  // when a near-flat series is rendered inside the floored span.
  const yMin = domain.min;
  const yMax = domain.max;
  const lastPoint = points.length > 0 ? points[points.length - 1]! : null;

  // Scrub-to-inspect: index of the data point under the pointer (null = idle).
  const [activeIdx, setActiveIdx] = useState<number | null>(null);
  const reduced = useReducedMotion();

  // Map a clientX to the nearest data index using the SVG's own box.
  const hitTest = useCallback(
    (clientX: number) => {
      const el = svgRef.current;
      if (!el || data.length === 0) return;
      const rect = el.getBoundingClientRect();
      if (rect.width === 0) return;
      const fracView = ((clientX - rect.left) / rect.width) * viewWidth;
      let nearest = 0;
      let best = Number.POSITIVE_INFINITY;
      for (let i = 0; i < points.length; i++) {
        const dx = Math.abs(points[i]!.x - fracView);
        if (dx < best) {
          best = dx;
          nearest = i;
        }
      }
      setActiveIdx(nearest);
    },
    [data.length, points, viewWidth]
  );

  const clearHit = useCallback(() => setActiveIdx(null), []);

  // Resolve the active point's geometry + label into the values the overlay needs.
  const active = useMemo(() => {
    if (activeIdx === null) return null;
    const pt = points[activeIdx];
    const datum = data[activeIdx];
    if (!pt || !datum) return null;
    const rawDatum =
      rawPoints && rawPoints.length === data.length ? rawPoints[activeIdx] : undefined;
    return {
      leftPct: (pt.x / viewWidth) * 100,
      topPct: (pt.y / height) * 100,
      label: String(datum.x),
      value: datum.y,
      rawValue: rawDatum?.y,
    };
  }, [activeIdx, points, data, rawPoints, height, viewWidth]);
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

    // Hand-rolled stroke draw via getTotalLength + WAAPI strokeDashoffset.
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
      const pop = tailEl.animate(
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
      );
      anims.push(pop);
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

  return (
    <div
      ref={rootRef}
      style={{
        position: 'relative',
        width: '100%',
        padding: '12px 10px 8px',
        borderRadius: 'var(--radius-lg)',
        background: highContrast
          ? 'transparent'
          : 'color-mix(in srgb, var(--fs-surface-2) 28%, transparent)',
        border: highContrast ? '1.5px solid var(--color-border)' : '1px solid var(--color-border)',
        touchAction: interactive ? 'pan-y' : undefined,
      }}
      {...pointerHandlers}
    >
      <svg
        ref={svgRef}
        width="100%"
        height={height}
        viewBox={`0 0 ${viewWidth} ${height}`}
        preserveAspectRatio="none"
        role="img"
        aria-label={ariaLabel ?? `area chart of ${data.length} points`}
        style={{ display: 'block', overflow: 'visible' }}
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
          {[0.25, 0.5, 0.75].map((lvl) => {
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
        {/* PR markers — ringed dots on achievement points (FitNotes/Strong
            pattern: the record sessions are visible ON the curve). Static,
            reduced-motion-safe; the scrub overlay paints above them. */}
        {(markers ?? []).map((m) => {
          const pt = points[m.index];
          const datum = data[m.index];
          if (!pt || !datum) return null;
          const labelY = pt.y + 18 <= bottomY ? pt.y + 17 : Math.max(PAD_TOP + 9, pt.y - 11);
          return (
            <g key={`marker-${m.index}`}>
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
              {m.label && (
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
                  style={{ paintOrder: 'stroke' }}
                >
                  {m.label}
                </text>
              )}
            </g>
          );
        })}
        {/* Scrub guide — a vertical rule under the inspected point. The SVG x
            stretches with the container (preserveAspectRatio="none") so it tracks
            the HTML overlay dot. Only x1/x2 move between inspected points; keeping
            the transition scoped avoids watching unrelated SVG paint properties. */}
        {active && (
          <line
            x1={points[activeIdx as number]!.x}
            x2={points[activeIdx as number]!.x}
            y1={PAD_TOP}
            y2={bottomY}
            stroke={accent}
            strokeWidth={1.25}
            strokeOpacity={highContrast ? 0.9 : 0.6}
            strokeDasharray="2 3"
            style={
              reduced
                ? undefined
                : { transition: 'x1 0.12s var(--ease-out), x2 0.12s var(--ease-out)' }
            }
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
                style={{
                  fontVariantNumeric: 'tabular-nums',
                  direction: 'ltr',
                  paintOrder: 'stroke',
                }}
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
                style={{
                  fontVariantNumeric: 'tabular-nums',
                  direction: 'ltr',
                  paintOrder: 'stroke',
                }}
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
      {/* HTML x labels (opt-in). Same box as the SVG (the wrapper's padding),
          placed by each point's x share of the view width. The outer two are
          anchored inward so they never hang past the card edge. Static, so
          nothing to reduce under prefers-reduced-motion. */}
      {xAxis && htmlAxisLabels && xLabels.length > 0 && (
        <div
          aria-hidden="true"
          style={{ position: 'absolute', inset: '12px 10px 8px', pointerEvents: 'none' }}
        >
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
                style={{
                  position: 'absolute',
                  bottom: 1,
                  left: `${(pt.x / viewWidth) * 100}%`,
                  transform: `translateX(${shift})`,
                  fontFamily: 'var(--font-body)',
                  fontVariantNumeric: 'tabular-nums',
                  fontSize: 11,
                  fontWeight: 500,
                  lineHeight: 1,
                  color: 'var(--fs-muted)',
                  whiteSpace: 'nowrap',
                }}
              >
                {entry.label}
              </span>
            );
          })}
        </div>
      )}
      {/* Inspect overlay — HTML (not SVG) so the dot stays a true circle and the
          kinetic callout renders with correct dir="ltr" digits despite the non-
          uniform SVG stretch. Purely positional → reduced-motion-safe. */}
      {interactive && active && (
        <div
          aria-hidden="true"
          style={{ position: 'absolute', inset: '12px 10px 8px', pointerEvents: 'none' }}
        >
          {/* Active point dot with surface halo ring */}
          <span
            style={{
              position: 'absolute',
              left: `${active.leftPct}%`,
              top: `${active.topPct}%`,
              width: 11,
              height: 11,
              transform: 'translate(-50%, -50%)',
              borderRadius: '9999px',
              background: accent,
              border: '2px solid var(--fs-surface)',
              boxShadow: highContrast
                ? 'none'
                : `0 0 0 3px color-mix(in srgb, ${accent} 24%, transparent)`,
            }}
          />
          {/* Callout pill — clamped horizontally so it never clips the card. */}
          <div
            dir={active.rawValue !== undefined ? 'rtl' : 'ltr'}
            style={{
              position: 'absolute',
              left: `clamp(0%, ${active.leftPct}%, 100%)`,
              top: 2,
              transform: `translateX(${active.leftPct > 65 ? '-100%' : active.leftPct < 35 ? '0%' : '-50%'})`,
              background: 'var(--fs-surface)',
              border: highContrast
                ? '2px solid var(--color-border)'
                : '1px solid var(--color-border-strong)',
              borderRadius: 'var(--radius-md)',
              boxShadow: highContrast ? 'none' : 'var(--elevation-2)',
              padding: '6px 10px',
              fontFamily: 'var(--font-body)',
              fontSize: 11,
              lineHeight: 1.4,
              color: 'var(--fs-ink)',
              whiteSpace: 'nowrap',
              pointerEvents: 'none',
            }}
          >
            <div style={{ color: 'var(--fs-muted)', fontSize: 10.5, fontWeight: 500 }} dir="auto">
              {active.label}
            </div>
            {active.rawValue !== undefined ? (
              <div style={{ display: 'grid', gap: 2, marginTop: 2 }}>
                <span
                  className="inline-flex items-center gap-1.5"
                  style={{ fontWeight: 700, color: 'var(--fs-ink)' }}
                >
                  <span
                    style={{
                      width: 6,
                      height: 6,
                      borderRadius: '9999px',
                      background: accent,
                      flexShrink: 0,
                    }}
                  />
                  {seriesLabel}:{' '}
                  <span className="kinetic-number" dir="ltr">
                    {formatMetricValue(active.value, valueDecimals)}
                  </span>
                  {valueUnit ? ` ${valueUnit}` : ''}
                </span>
                <span
                  className="inline-flex items-center gap-1.5"
                  style={{ fontWeight: 500, color: 'var(--fs-muted)' }}
                >
                  <span
                    style={{
                      width: 6,
                      height: 6,
                      borderRadius: '9999px',
                      background: 'var(--fs-muted)',
                      flexShrink: 0,
                    }}
                  />
                  {rawLabel}:{' '}
                  <span className="kinetic-number" dir="ltr">
                    {formatMetricValue(active.rawValue, valueDecimals)}
                  </span>
                  {valueUnit ? ` ${valueUnit}` : ''}
                </span>
              </div>
            ) : (
              <div className="inline-flex items-center gap-1.5" style={{ marginTop: 1 }}>
                <span
                  style={{
                    width: 6,
                    height: 6,
                    borderRadius: '9999px',
                    background: accent,
                    flexShrink: 0,
                  }}
                />
                <span
                  className="kinetic-number"
                  style={{ fontWeight: 700, fontSize: 12.5, color: 'var(--fs-ink)' }}
                  dir="ltr"
                >
                  {formatMetricValue(active.value, valueDecimals)}
                </span>
                {valueUnit && (
                  <span style={{ fontSize: 11, color: 'var(--fs-muted)', fontWeight: 600 }}>
                    {valueUnit}
                  </span>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
});
