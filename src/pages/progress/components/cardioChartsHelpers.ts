// ============================================================================
// Pure geometry, filtering & formatting helpers for CardioCharts.
// ============================================================================

import type { RunType } from '../../../types';
import { UNIT_KM, formatKm } from '../../../utils/cardio/format';
import type { CardioWeekPoint, PacePoint } from '../../../utils/cardio/stats';

export const WEEKLY_BAR_AREA = 120;
export const PACE_DEFAULT_W = 320;
export const PACE_CHART_H = 140;
export const PACE_CHART_PAD = 14;

export interface PaceTrendPoint extends PacePoint {
  sessionId?: string;
  runType?: RunType | null;
  avgHr?: number | null;
}

export type PaceFilter = 'all' | 'easy' | 'fast';

export const PACE_FILTER_OPTIONS: readonly { key: PaceFilter; label: string }[] = [
  { key: 'all', label: 'הכל' },
  { key: 'easy', label: 'קלות' },
  { key: 'fast', label: 'מהירות' },
];

export const WEEKLY_GUIDE_LEVELS: readonly number[] = [0.33, 0.67];
export const PACE_GUIDE_LEVELS: readonly number[] = [0.25, 0.5, 0.75];

export function weekValue(w: CardioWeekPoint, measure: 'km' | 'min'): number {
  return measure === 'km' ? w.distanceKm : Math.round(w.durationSec / 60);
}

export function formatWeekValue(v: number, measure: 'km' | 'min'): string {
  return measure === 'km' ? `${formatKm(v)} ${UNIT_KM}` : `${v} דקות`;
}

export function isEasyRunType(rt: RunType | null | undefined): boolean {
  return rt === 'easy' || rt === 'recovery' || rt === 'long';
}

export function isFastRunType(rt: RunType | null | undefined): boolean {
  return rt === 'tempo' || rt === 'intervals' || rt === 'race';
}

export function filterPacePoints(
  points: readonly PaceTrendPoint[],
  filter: PaceFilter
): readonly PaceTrendPoint[] {
  if (filter === 'all') return points;
  if (filter === 'easy') return points.filter((p) => isEasyRunType(p.runType));
  return points.filter((p) => isFastRunType(p.runType));
}

export function dotColorOf(point: PaceTrendPoint, isSelected: boolean): string {
  if (isSelected) return 'var(--fs-accent)';
  if (isFastRunType(point.runType)) return 'var(--fs-warn)';
  return 'var(--fs-accent-2)';
}

export function pointKey(point: PaceTrendPoint, idx: number): string {
  return `${point.sessionId ?? point.at}-${idx}`;
}

export interface ChartXY {
  x: number;
  y: number;
}

export interface PaceGeometry {
  xy: ChartXY[];
  fastest: number;
  slowest: number;
}

export function computePaceGeometry(
  filtered: readonly PaceTrendPoint[],
  viewWidth: number
): PaceGeometry {
  if (filtered.length === 0) return { xy: [], fastest: 0, slowest: 0 };
  let fastest = Number.POSITIVE_INFINITY;
  let slowest = Number.NEGATIVE_INFINITY;
  for (const p of filtered) {
    if (p.secPerKm < fastest) fastest = p.secPerKm;
    if (p.secPerKm > slowest) slowest = p.secPerKm;
  }
  // Floor the span at 30 s/km so near-identical runs read as flat.
  const span = Math.max(30, slowest - fastest);
  const mid = (fastest + slowest) / 2;
  const top = mid - span / 2;
  const xy = filtered.map((p, i) => ({
    x:
      filtered.length === 1
        ? viewWidth / 2
        : PACE_CHART_PAD + (i * (viewWidth - 2 * PACE_CHART_PAD)) / (filtered.length - 1),
    // faster (smaller) pace → smaller y → higher on screen
    y: PACE_CHART_PAD + ((p.secPerKm - top) / span) * (PACE_CHART_H - 2 * PACE_CHART_PAD),
  }));
  return { xy, fastest, slowest };
}

export function buildSmoothPacePath(pts: readonly ChartXY[]): string {
  if (pts.length === 0) return '';
  if (pts.length === 1) return `M ${pts[0]!.x.toFixed(1)} ${pts[0]!.y.toFixed(1)}`;
  const clampY = (y: number) =>
    Math.min(PACE_CHART_H - PACE_CHART_PAD, Math.max(PACE_CHART_PAD, y));
  let d = `M ${pts[0]!.x.toFixed(1)} ${pts[0]!.y.toFixed(1)}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i === 0 ? 0 : i - 1]!;
    const p1 = pts[i]!;
    const p2 = pts[i + 1]!;
    const p3 = pts[i + 2 < pts.length ? i + 2 : i + 1]!;
    const cp1x = p1.x + (p2.x - p0.x) / 6;
    const cp1y = clampY(p1.y + (p2.y - p0.y) / 6);
    const cp2x = p2.x - (p3.x - p1.x) / 6;
    const cp2y = clampY(p2.y - (p3.y - p1.y) / 6);
    d += ` C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(1)} ${cp2y.toFixed(1)}, ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;
  }
  return d;
}

export function buildSmoothAreaPath(pts: readonly ChartXY[], smoothLinePath: string): string {
  if (pts.length < 2 || !smoothLinePath) return '';
  const first = pts[0]!;
  const last = pts[pts.length - 1]!;
  const baselineY = PACE_CHART_H - PACE_CHART_PAD;
  return `${smoothLinePath} L ${last.x.toFixed(1)} ${baselineY} L ${first.x.toFixed(1)} ${baselineY} Z`;
}
