// ============================================================================
// Exercise Progression Math & SVG Sparkline Geometry
// ============================================================================
// Pure calculations extracted from ExerciseProgressionChart.tsx to keep React
// Fast Refresh clean (component-only exports in TSX) and enable fast unit tests.

import { type ExerciseProgressionPoint, formatWeight } from './catalogIndex';

export interface SparklinePointXY {
  readonly x: number;
  readonly y: number;
  readonly value: number;
  readonly date: string;
  readonly sessionId: string;
}

export interface SparklineGeometry {
  readonly width: number;
  readonly height: number;
  readonly points: readonly SparklinePointXY[];
  readonly linePath: string;
  readonly areaPath: string;
  readonly minVal: number;
  readonly maxVal: number;
}

export interface ProgressionDelta {
  readonly deltaKg: number;
  readonly direction: 'up' | 'down' | 'flat';
  readonly signedText: string;
  readonly first: ExerciseProgressionPoint;
  readonly latest: ExerciseProgressionPoint;
}

export const SPARKLINE_SVG_WIDTH = 320;
export const SPARKLINE_SVG_HEIGHT = 96;
export const SPARKLINE_PAD_X = 12;
export const SPARKLINE_PAD_Y = 14;

/** Formats a signed kg progression delta (e.g. "+7.5", "-2.5", "0"). */
export function formatSignedKgDelta(delta: number): string {
  const rounded = Math.round(delta * 10) / 10;
  if (rounded > 0) return `+${formatWeight(rounded)}`;
  if (rounded < 0) return `-${formatWeight(Math.abs(rounded))}`;
  return '0';
}

/** Computes start→latest e1RM progression delta across chronological sessions. */
export function computeProgressionDelta(
  progression: readonly ExerciseProgressionPoint[]
): ProgressionDelta | null {
  if (progression.length < 2) return null;
  const first = progression[0];
  const latest = progression[progression.length - 1];
  if (!first || !latest) return null;
  const deltaKg = Math.round((latest.e1RM - first.e1RM) * 10) / 10;
  const direction: 'up' | 'down' | 'flat' = deltaKg > 0 ? 'up' : deltaKg < 0 ? 'down' : 'flat';
  return {
    deltaKg,
    direction,
    signedText: formatSignedKgDelta(deltaKg),
    first,
    latest,
  };
}

/** Builds smooth cubic-bezier sparkline geometry clamped inside SVG bounds. */
export function buildSparklineGeometry(
  progression: readonly ExerciseProgressionPoint[],
  width = SPARKLINE_SVG_WIDTH,
  height = SPARKLINE_SVG_HEIGHT
): SparklineGeometry {
  if (progression.length === 0) {
    return {
      width,
      height,
      points: [],
      linePath: '',
      areaPath: '',
      minVal: 0,
      maxVal: 0,
    };
  }

  let minVal = progression[0]!.e1RM;
  let maxVal = progression[0]!.e1RM;
  for (const pt of progression) {
    if (pt.e1RM < minVal) minVal = pt.e1RM;
    if (pt.e1RM > maxVal) maxVal = pt.e1RM;
  }

  const range = maxVal - minVal;
  const innerW = width - SPARKLINE_PAD_X * 2;
  const innerH = height - SPARKLINE_PAD_Y * 2;
  const stepX = progression.length > 1 ? innerW / (progression.length - 1) : 0;

  const points: SparklinePointXY[] = progression.map((pt, idx) => {
    const normalized = range > 0 ? (pt.e1RM - minVal) / range : 0.5;
    return {
      x: Math.round((SPARKLINE_PAD_X + idx * stepX) * 10) / 10,
      y: Math.round((SPARKLINE_PAD_Y + (1 - normalized) * innerH) * 10) / 10,
      value: pt.e1RM,
      date: pt.date,
      sessionId: pt.sessionId,
    };
  });

  if (points.length === 1) {
    const single = points[0]!;
    return {
      width,
      height,
      points,
      linePath: `M ${single.x} ${single.y}`,
      areaPath: '',
      minVal,
      maxVal,
    };
  }

  const clampY = (y: number) => Math.min(height - SPARKLINE_PAD_Y, Math.max(SPARKLINE_PAD_Y, y));
  let linePath = `M ${points[0]!.x} ${points[0]!.y}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i === 0 ? 0 : i - 1]!;
    const p1 = points[i]!;
    const p2 = points[i + 1]!;
    const p3 = points[i + 2 < points.length ? i + 2 : i + 1]!;
    const cp1x = Math.round((p1.x + (p2.x - p0.x) / 6) * 10) / 10;
    const cp1y = Math.round(clampY(p1.y + (p2.y - p0.y) / 6) * 10) / 10;
    const cp2x = Math.round((p2.x - (p3.x - p1.x) / 6) * 10) / 10;
    const cp2y = Math.round(clampY(p2.y - (p3.y - p1.y) / 6) * 10) / 10;
    linePath += ` C ${cp1x} ${cp1y}, ${cp2x} ${cp2y}, ${p2.x} ${p2.y}`;
  }

  const firstPt = points[0]!;
  const lastPt = points[points.length - 1]!;
  const bottomY = height - SPARKLINE_PAD_Y + 4;
  const areaPath = `${linePath} L ${lastPt.x} ${bottomY} L ${firstPt.x} ${bottomY} Z`;

  return {
    width,
    height,
    points,
    linePath,
    areaPath,
    minVal,
    maxVal,
  };
}
