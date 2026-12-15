// ============================================================================
// glowAreaMath — pure geometry, scaling, path, and hit-test helpers for
// GlowAreaChart. Zero DOM/React dependencies.
// ============================================================================

export interface GlowAreaPoint {
  x: string | number;
  y: number;
}

/** A highlighted data index (e.g. a personal-record point on a strength curve). */
export interface GlowAreaMarker {
  /** Index into `data` of the point to mark. */
  index: number;
  /** Short caption rendered under the marker (kept to 2-3 chars: "PR"). */
  label?: string;
}

export interface XY {
  x: number;
  y: number;
}

export interface YDomain {
  min: number;
  max: number;
}

export interface XAxisLabelEntry {
  label: string;
  index: number;
}

export interface ActivePointOverlay {
  leftPct: number;
  topPct: number;
  label: string;
  value: number;
  rawValue?: number;
}

export const VIEW_WIDTH = 600;
export const PAD_X = 16;
export const PAD_TOP = 14;
export const PAD_BOTTOM_AXIS = 22;
export const PAD_BOTTOM_NOAXIS = 10;

/**
 * Smallest y-span the chart will draw, as a fraction of the series' own typical
 * value. Pure min-max normalization made every series fill the card, so
 * 80.0 -> 80.2 kg climbed exactly as steeply as 80 -> 95 kg. Flooring the span at
 * 10% of the mean value makes the drawn slope proportional to the real change in
 * the series' own unit: a 0.25% move now occupies ~2.5% of the card height and
 * reads flat, while a 19% move still fills it.
 */
const MIN_SPAN_FRACTION = 0.1;

/** Drawn y-range for a series: the data range, widened to the minimum span. */
export function computeYDomain(ys: readonly number[]): YDomain {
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

export function formatMetricValue(value: number, decimals: number): string {
  if (decimals <= 0) return String(Math.round(value));
  return value.toFixed(decimals);
}

export function computePoints(
  data: readonly GlowAreaPoint[],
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

export function mapToPlotXY(
  series: readonly GlowAreaPoint[],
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

export function buildPolylinePath(points: readonly XY[]): string {
  if (points.length === 0) return '';
  return points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ');
}

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

export function buildSmoothPath(
  points: readonly XY[],
  minY = PAD_TOP,
  maxY = Number.POSITIVE_INFINITY
): string {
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

export function buildAreaPath(linePath: string, points: readonly XY[], bottomY: number): string {
  if (points.length < 2) return '';
  const last = points[points.length - 1]!;
  const first = points[0]!;
  return `${linePath} L ${last.x} ${bottomY} L ${first.x} ${bottomY} Z`;
}

export function pickXLabels(data: readonly GlowAreaPoint[]): XAxisLabelEntry[] {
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

export function findNearestPointIndex(points: readonly XY[], targetX: number): number {
  let nearest = 0;
  let best = Number.POSITIVE_INFINITY;
  for (let i = 0; i < points.length; i++) {
    const dx = Math.abs(points[i]!.x - targetX);
    if (dx < best) {
      best = dx;
      nearest = i;
    }
  }
  return nearest;
}

export function resolveActivePoint(
  activeIdx: number | null,
  points: readonly XY[],
  data: readonly GlowAreaPoint[],
  rawPoints: readonly GlowAreaPoint[] | undefined,
  viewWidth: number,
  height: number
): ActivePointOverlay | null {
  if (activeIdx === null) return null;
  const pt = points[activeIdx];
  const datum = data[activeIdx];
  if (!pt || !datum) return null;
  const rawDatum = rawPoints && rawPoints.length === data.length ? rawPoints[activeIdx] : undefined;
  const overlay: ActivePointOverlay = {
    leftPct: (pt.x / viewWidth) * 100,
    topPct: (pt.y / height) * 100,
    label: String(datum.x),
    value: datum.y,
  };
  if (rawDatum !== undefined) overlay.rawValue = rawDatum.y;
  return overlay;
}
