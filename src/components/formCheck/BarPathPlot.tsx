// BarPathPlot — crisp SVG trajectory plot comparing Rep 1 vs Final Rep bar/joint
// path, with a vertical plumb reference, horizontal drift (% of torso height),
// and 0–100 straightness score. Safe in Light, Obsidian Dark, and High Contrast.
import { memo, useMemo } from 'react';
import {
  type BarPathPoint,
  type RepBarPathSummary,
  type SetBarPathSummary,
  summarizeSetBarPath,
} from '../../services/formCheck/barPath';
import type { RecordedRep } from '../../services/formCheck/session';
import './formCheck.css';

export interface BarPathPlotProps {
  /** Pre-computed set summary (from FormCheckEntry.barPath or VideoResult.barPath). */
  summary?: SetBarPathSummary | null;
  /** Optional recorded reps (automatically extracts Rep 1 vs Final Rep trajectories). */
  reps?: readonly RecordedRep[];
  /** 'stage' for dark replay sheets; 'card' for workout summary / history cards. */
  variant?: 'stage' | 'card';
  className?: string;
}

const VIEW_W = 200;
const VIEW_H = 120;
const PAD_X = 22;
const PAD_Y = 12;
const INNER_W = VIEW_W - PAD_X * 2;
const INNER_H = VIEW_H - PAD_Y * 2;

function toPathD(
  pts: readonly BarPathPoint[],
  mapX: (x: number) => number,
  mapY: (y: number) => number
): string {
  return pts
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${mapX(p.x).toFixed(1)} ${mapY(p.y).toFixed(1)}`)
    .join(' ');
}

function resolveSummary(
  summary: SetBarPathSummary | null | undefined,
  reps: readonly RecordedRep[] | undefined
): SetBarPathSummary | null {
  if (summary && summary.firstRep.points.length >= 2) return summary;
  if (!reps || reps.length === 0) return null;
  const repPaths: RepBarPathSummary[] = [];
  for (const r of reps) {
    if (r.barPath && r.barPath.points.length >= 2) repPaths.push(r.barPath);
  }
  return summarizeSetBarPath(repPaths, 'torso');
}

export const BarPathPlot = memo<BarPathPlotProps>(
  ({ summary = null, reps, variant = 'card', className }) => {
    const resolved = useMemo(() => resolveSummary(summary, reps), [summary, reps]);

    const geometry = useMemo(() => {
      if (!resolved) return null;
      const firstPts = resolved.firstRep.points;
      const lastPts = resolved.lastRep?.points ?? null;
      if (firstPts.length < 2) return null;

      let minX = Number.POSITIVE_INFINITY;
      let maxX = Number.NEGATIVE_INFINITY;
      let minY = Number.POSITIVE_INFINITY;
      let maxY = Number.NEGATIVE_INFINITY;

      const scan = (pts: readonly BarPathPoint[]) => {
        for (const p of pts) {
          if (p.x < minX) minX = p.x;
          if (p.x > maxX) maxX = p.x;
          if (p.y < minY) minY = p.y;
          if (p.y > maxY) maxY = p.y;
        }
      };
      scan(firstPts);
      if (lastPts && lastPts.length >= 2) scan(lastPts);

      const spanX = Math.max(maxX - minX, 0.08);
      const spanY = Math.max(maxY - minY, 0.12);
      const scale = Math.min(INNER_W / spanX, INNER_H / spanY);
      const midX = (minX + maxX) * 0.5;
      const midY = (minY + maxY) * 0.5;

      const mapX = (x: number) => VIEW_W * 0.5 + (x - midX) * scale;
      const mapY = (y: number) => VIEW_H * 0.5 + (y - midY) * scale;

      const firstStart = firstPts[0] as BarPathPoint;
      const firstEnd = firstPts[firstPts.length - 1] as BarPathPoint;
      const lastEnd =
        lastPts && lastPts.length >= 2 ? (lastPts[lastPts.length - 1] as BarPathPoint) : null;

      return {
        plumbX: mapX(firstStart.x),
        firstD: toPathD(firstPts, mapX, mapY),
        lastD: lastPts && lastPts.length >= 2 ? toPathD(lastPts, mapX, mapY) : null,
        firstStartPt: { x: mapX(firstStart.x), y: mapY(firstStart.y) },
        firstEndPt: { x: mapX(firstEnd.x), y: mapY(firstEnd.y) },
        lastEndPt: lastEnd ? { x: mapX(lastEnd.x), y: mapY(lastEnd.y) } : null,
      };
    }, [resolved]);

    if (!resolved || !geometry) return null;

    const { firstRep, lastRep, avgHorizontalDriftPct, avgStraightnessScore, anchor } = resolved;
    const isStage = variant === 'stage';
    const hasComparison = Boolean(lastRep && geometry.lastD);
    const degraded =
      lastRep != null &&
      (lastRep.straightnessScore <= firstRep.straightnessScore - 8 ||
        lastRep.horizontalDriftPct >= firstRep.horizontalDriftPct + 6);
    const isLowStraightness = avgStraightnessScore < 70;

    const lastStroke = degraded
      ? 'var(--fs-warn)'
      : isStage
        ? 'rgba(244, 247, 246, 0.8)'
        : 'var(--fs-accent-2)';
    const anchorLabel = anchor === 'wrist' ? 'מסלול מוט / ידיים' : 'מסלול מרכז גוף';
    const ariaSummary = hasComparison
      ? `גרף מסלול תנועה המשווה חזרה 1 מול חזרה אחרונה: ישרות ${avgStraightnessScore} אחוז, סטייה אופקית ${avgHorizontalDriftPct} אחוז מגובה הגו`
      : `גרף מסלול תנועה: ישרות ${avgStraightnessScore} אחוז, סטייה אופקית ${avgHorizontalDriftPct} אחוז מגובה הגו`;

    const rootCls = [
      'fc-barpath-box',
      isStage ? 'fc-barpath-box--stage' : 'fc-barpath-box--card',
      className ?? '',
    ]
      .filter(Boolean)
      .join(' ');

    return (
      <div dir="rtl" className={rootCls}>
        <div className="fc-barpath-header">
          <div className="fc-barpath-title-col">
            <span className="fc-barpath-title">{anchorLabel}</span>
            <div className="fc-barpath-legend">
              <span className="fc-barpath-legend-item">
                <span aria-hidden className="fc-barpath-swatch fc-barpath-swatch--first" />
                <span>חזרה 1</span>
              </span>
              {hasComparison && (
                <span className="fc-barpath-legend-item">
                  <span
                    aria-hidden
                    className={`fc-barpath-swatch fc-barpath-swatch--last ${degraded ? 'fc-barpath-swatch--warn' : ''}`.trim()}
                  />
                  <span>חזרה אחרונה</span>
                </span>
              )}
            </div>
          </div>

          <div className="fc-barpath-kpis">
            <div className="fc-barpath-kpi">
              <span
                dir="ltr"
                className="kinetic-number fc-barpath-kpi-val"
                style={{
                  color: isLowStraightness
                    ? 'var(--fs-warn)'
                    : isStage
                      ? 'var(--fs-accent)'
                      : 'var(--fs-accent-text)',
                }}
              >
                {avgStraightnessScore}%
              </span>
              <span className="fc-barpath-kpi-lbl">ישרות</span>
            </div>
            <div className="fc-barpath-kpi">
              <span dir="ltr" className="kinetic-number fc-barpath-kpi-val">
                {avgHorizontalDriftPct}%
              </span>
              <span className="fc-barpath-kpi-lbl">סטייה</span>
            </div>
          </div>
        </div>

        <div dir="ltr" className="fc-barpath-svg-wrap">
          <svg
            viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
            width="100%"
            height={112}
            role="img"
            aria-label={ariaSummary}
            style={{ display: 'block' }}
          >
            {/* Subtle vertical plumb line at Rep 1 starting X */}
            <line
              x1={geometry.plumbX}
              x2={geometry.plumbX}
              y1={8}
              y2={VIEW_H - 8}
              stroke={isStage ? 'rgba(255, 255, 255, 0.2)' : 'var(--color-border-strong)'}
              strokeWidth={1.1}
              strokeDasharray="3 3"
            />

            {/* Rep 1 soft glow + crisp mint trajectory */}
            <path
              d={geometry.firstD}
              fill="none"
              stroke="var(--fs-accent)"
              strokeWidth={6}
              strokeLinecap="round"
              strokeLinejoin="round"
              opacity={0.22}
            />
            <path
              d={geometry.firstD}
              fill="none"
              stroke="var(--fs-accent)"
              strokeWidth={2.4}
              strokeLinecap="round"
              strokeLinejoin="round"
            />

            {/* Final rep dashed trajectory for direct fatigue/drift comparison */}
            {geometry.lastD && (
              <path
                d={geometry.lastD}
                fill="none"
                stroke={lastStroke}
                strokeWidth={2.2}
                strokeDasharray="5 3.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            )}

            {/* Anchor start/end markers */}
            <circle
              cx={geometry.firstStartPt.x}
              cy={geometry.firstStartPt.y}
              r={3.5}
              fill={isStage ? '#0b1012' : 'var(--fs-surface)'}
              stroke="var(--fs-accent)"
              strokeWidth={2}
            />
            <circle
              cx={geometry.firstEndPt.x}
              cy={geometry.firstEndPt.y}
              r={3.2}
              fill="var(--fs-accent)"
            />
            {geometry.lastEndPt && (
              <circle
                cx={geometry.lastEndPt.x}
                cy={geometry.lastEndPt.y}
                r={3.4}
                fill={lastStroke}
              />
            )}
          </svg>
        </div>
      </div>
    );
  }
);

BarPathPlot.displayName = 'BarPathPlot';
