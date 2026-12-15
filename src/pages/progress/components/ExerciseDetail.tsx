// ============================================================================
// ExerciseDetail — the drill-down for a single exercise (opened from the list).
// ============================================================================
// Everything that used to be stacked on the screen at once lives here now,
// revealed on demand: the honest e1RM hero, a plain-language note on HOW the
// number is derived (the user's core "which set?" question), the converged
// trend curve, the weekly-volume forecast, and a per-session history that spells
// out the top set, working-set count and volume behind each point.

import { ArrowRight, Sparkles, TrendingDown, TrendingUp } from 'lucide-react';
import type React from 'react';
import { Suspense, lazy, memo, useContext, useMemo, useState } from 'react';
import {
  GlowAreaChart,
  type GlowAreaMarker,
  type GlowAreaPoint,
} from '../../../components/charts/GlowAreaChart';
import ForecastChart from '../../../components/workout/ForecastChart';
import { useMountWhileOpen } from '../../../hooks/useMountWhileOpen';
import { parseLocalDate } from '../../../services/analytics/shared';
import {
  type PlateauAlert,
  type PlateauDetectionResult,
  detectPlateausAndDeload,
} from '../../../services/intelligence/plateauDetector';
import {
  type TrainingLoadResult,
  calculateTrainingLoad,
} from '../../../services/trainingLoadService';
import type { WorkoutSession } from '../../../types';
import { type Zone, zoneColor } from '../../../utils/zoneColor';
import { ProgressAnalysisContext } from '../../Progress';
import { STRENGTH_STATUS_LABEL, STRENGTH_STATUS_ZONE } from '../progressMetrics';
import { exerciseLabel, formatDaysAgo } from '../strengthFormat';
import type { ExerciseProgress, StrengthSessionPoint } from '../types';
import { AdvancedSection, SectionCard } from './SectionCard';

const LazyPlateauActionSheet = lazy(() =>
  import('../../../components/ai/PlateauActionSheet').then((mod) => ({
    default: mod.PlateauActionSheet,
  }))
);

/** Most-recent history rows to spell out under the chart. */
const HISTORY_ROWS = 12;
/** Trailing points to plot (keeps the curve legible on a phone). */
const CHART_POINTS = 20;

const sectionHeading: React.CSSProperties = {
  fontFamily: 'var(--font-body)',
  fontSize: 12,
  fontWeight: 700,
  letterSpacing: '-0.01em',
  color: 'var(--fs-muted)',
  margin: 0,
};

/**
 * WCAG AA+ text color for each semantic zone across Fresh Steel (light),
 * Obsidian (dark), and High Contrast. Raw `--fs-accent` / `--fs-warn` are fill
 * tokens (~2.1:1 / ~3.0:1 on light cards); their paired text tokens clear AA.
 */
function zoneTextColor(zone: Zone): string {
  switch (zone) {
    case 'good':
      return 'var(--fs-accent-text)';
    case 'neutral':
      return 'var(--fs-muted)';
    case 'attention':
      return 'var(--atmo-strength-text)';
  }
}

interface HistoryRow {
  point: StrengthSessionPoint;
  /** e1RM change vs the chronologically previous point, or null for the first. */
  diff: number | null;
}
interface HistoryMonth {
  label: string;
  rows: HistoryRow[];
}

/** Group the most-recent points into month buckets (newest first). */
function groupByMonth(points: StrengthSessionPoint[], limit: number): HistoryMonth[] {
  const newestFirst = [...points].reverse().slice(0, limit);
  const months: HistoryMonth[] = [];
  for (let i = 0; i < newestFirst.length; i++) {
    const point = newestFirst[i]!;
    const olderIdx = points.length - 1 - i - 1;
    const older = points[olderIdx];
    const diff = older ? point.e1RM - older.e1RM : null;
    const d = parseLocalDate(point.date.slice(0, 10));
    const label = Number.isNaN(d.getTime())
      ? '—'
      : d.toLocaleDateString('he-IL', { month: 'long', year: 'numeric' });
    const bucket = months[months.length - 1];
    if (bucket && bucket.label === label) bucket.rows.push({ point, diff });
    else months.push({ label, rows: [{ point, diff }] });
  }
  return months;
}

export interface ExerciseDetailProps {
  progress: ExerciseProgress;
  sessions: WorkoutSession[];
  onBack: () => void;
  /** True inside desktop Master-Detail split where the master list stays visible beside detail. */
  hideBackButton?: boolean;
  /** Optional precomputed training load from Progress.tsx (avoids rescanning sessions per tap). */
  trainingLoad?: TrainingLoadResult;
  /** Optional precomputed plateau report from Progress.tsx (avoids rescanning sessions per tap). */
  plateauReport?: PlateauDetectionResult;
}

export const ExerciseDetail = memo(function ExerciseDetail({
  progress,
  sessions,
  onBack,
  hideBackButton = false,
  trainingLoad: trainingLoadProp,
  plateauReport: plateauReportProp,
}: ExerciseDetailProps) {
  const label = exerciseLabel(progress.exerciseName);
  const statusZone = STRENGTH_STATUS_ZONE[progress.status];
  const statusAccent = zoneColor(statusZone);
  const statusText = zoneTextColor(statusZone);
  const [plateauSheetOpen, setPlateauSheetOpen] = useState(false);
  const plateauSheetMounted = useMountWhileOpen(plateauSheetOpen);

  // Consume ProgressPage's precomputed analysis when rendered inside Progress
  // (verifying the same sessions reference), while honoring explicit props and
  // preserving a safe standalone fallback for isolated tests or callers.
  const analysisCtx = useContext(ProgressAnalysisContext);
  const matchingCtx = analysisCtx && analysisCtx.sessions === sessions ? analysisCtx : null;

  const precomputedLoad = trainingLoadProp ?? matchingCtx?.trainingLoad;
  const precomputedPlateau = plateauReportProp ?? matchingCtx?.plateauReport;

  const trainingLoad = useMemo(
    () => precomputedLoad ?? calculateTrainingLoad(sessions, []),
    [precomputedLoad, sessions]
  );

  const detectedPlateaus = useMemo(
    () => precomputedPlateau ?? detectPlateausAndDeload(sessions, trainingLoad),
    [precomputedPlateau, sessions, trainingLoad]
  );

  const plateauAlert = useMemo<PlateauAlert | null>(() => {
    const key = progress.exerciseName.trim().toLowerCase();
    const match = detectedPlateaus.stalledExercises.find(
      (ex) => ex.exerciseName.trim().toLowerCase() === key
    );
    if (match) {
      return {
        kind: 'plateau',
        severity: match.severity,
        title:
          match.status === 'declining' ? `ירידה בביצועים ב-${label}` : `תקיעה מתמשכת ב-${label}`,
        summary: match.reason,
        exerciseName: match.exerciseName,
        reasons: [match.reason],
      };
    }
    if (
      (progress.status === 'stable' || progress.status === 'declining') &&
      progress.sessionCount >= 4
    ) {
      const reason =
        progress.status === 'declining'
          ? `ירידה של ${Math.abs(progress.deltaPct)}% ב-1RM משוער על פני ${progress.sessionCount} אימונים.`
          : `ללא שינוי מהותי ב-1RM משוער על פני ${progress.sessionCount} אימונים.`;
      return {
        kind: 'plateau',
        severity: progress.status === 'declining' ? 'high' : 'medium',
        title: progress.status === 'declining' ? `ירידה בביצועים ב-${label}` : `תקיעה ב-${label}`,
        summary: reason,
        exerciseName: progress.exerciseName,
        reasons: [reason],
      };
    }
    return null;
  }, [
    detectedPlateaus.stalledExercises,
    progress.exerciseName,
    progress.status,
    progress.sessionCount,
    progress.deltaPct,
    label,
  ]);

  const showDelta =
    (progress.status === 'improving' || progress.status === 'declining') &&
    progress.deltaE1RM !== 0;
  const up = progress.deltaE1RM > 0;

  const curvePoints = useMemo<GlowAreaPoint[]>(
    () =>
      progress.points.slice(-CHART_POINTS).map((p) => ({
        x: parseLocalDate(p.date.slice(0, 10)).toLocaleDateString('he-IL', {
          day: 'numeric',
          month: 'numeric',
        }),
        y: p.e1RM,
      })),
    [progress.points]
  );

  // PR markers: every point whose e1RM is a new running maximum (the record
  // sessions, visible ON the curve — the FitNotes/Strong pattern from the
  // design research). The final point only gets marked when it IS a record,
  // so the marker never collides with the chart's own tail pulse.
  const prMarkers = useMemo(() => {
    const pts = progress.points.slice(-CHART_POINTS);
    const markers: GlowAreaMarker[] = [];
    let runningMax = Number.NEGATIVE_INFINITY;
    for (let i = 0; i < pts.length; i++) {
      const e = pts[i]!.e1RM;
      if (e > runningMax) {
        // Skip index 0 (the first session isn't an "achievement") and skip
        // the last index when it's also the chart tail.
        if (i > 0 && i < pts.length - 1) markers.push({ index: i, label: 'PR' });
        runningMax = e;
      }
    }
    return markers;
  }, [progress.points]);

  const historyMonths = useMemo(
    () => groupByMonth(progress.points, HISTORY_ROWS),
    [progress.points]
  );

  return (
    <div className="space-y-4">
      {/* Back to the master list — hidden on desktop split view where the master list stays visible. */}
      {!hideBackButton && (
        <button
          type="button"
          onClick={onBack}
          aria-label="חזרה לרשימת התרגילים"
          className="focus-ring active:scale-[0.98] motion-reduce:active:scale-100"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
            minHeight: 44,
            paddingInline: 8,
            borderRadius: 'var(--radius-md)',
            background: 'transparent',
            border: 'none',
            cursor: 'pointer',
            color: 'var(--fs-accent-text)',
            fontFamily: 'var(--font-body)',
            fontSize: 13.5,
            fontWeight: 700,
          }}
        >
          <ArrowRight size={16} aria-hidden="true" />
          כל התרגילים
        </button>
      )}

      {/* Hero — the honest current strength number + how it moved */}
      <SectionCard rail={false} style={{ padding: '18px 20px' }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
            flexWrap: 'wrap',
          }}
        >
          <h2
            style={{
              fontFamily: 'var(--font-display)',
              fontWeight: 700,
              fontSize: 22,
              lineHeight: 1.2,
              letterSpacing: '-0.02em',
              color: 'var(--fs-heading)',
              margin: 0,
            }}
          >
            {label}
          </h2>
          <span
            style={{
              fontFamily: 'var(--font-body)',
              fontSize: 11.5,
              fontWeight: 700,
              color: statusText,
              background: `color-mix(in srgb, ${statusAccent} 14%, var(--fs-surface))`,
              border: `1px solid color-mix(in srgb, ${statusAccent} 30%, var(--color-border))`,
              padding: '3px 10px',
              borderRadius: 'var(--radius-full)',
              whiteSpace: 'nowrap',
            }}
          >
            {STRENGTH_STATUS_LABEL[progress.status]}
          </span>
        </div>

        <div
          style={{
            display: 'flex',
            alignItems: 'baseline',
            gap: 10,
            flexWrap: 'wrap',
            marginTop: 14,
          }}
        >
          <div style={{ display: 'inline-flex', alignItems: 'baseline', gap: 6 }}>
            <span
              className="kinetic-number"
              dir="ltr"
              style={{
                fontFamily: 'var(--font-display)',
                fontWeight: 700,
                fontSize: 44,
                lineHeight: 0.92,
                letterSpacing: '-0.03em',
                color: 'var(--fs-ink)',
              }}
            >
              {progress.currentE1RM}
            </span>
            <span
              style={{
                fontFamily: 'var(--font-mono)',
                fontSize: 11.5,
                fontWeight: 600,
                color: 'var(--fs-muted)',
              }}
            >
              ק״ג · <span dir="ltr">1RM</span>
            </span>
          </div>
          {showDelta && (
            <div
              className="kinetic-number inline-flex items-center gap-1.5"
              dir="ltr"
              style={{
                fontFamily: 'var(--font-mono)',
                fontSize: 12,
                fontWeight: 700,
                background: `color-mix(in srgb, ${statusAccent} 15%, var(--fs-surface))`,
                border: `1px solid color-mix(in srgb, ${statusAccent} 30%, var(--color-border))`,
                color: statusText,
                padding: '4px 10px',
                borderRadius: 'var(--radius-md)',
              }}
            >
              {up ? (
                <TrendingUp size={12} aria-hidden="true" />
              ) : (
                <TrendingDown size={12} aria-hidden="true" />
              )}
              {up ? '+' : '−'}
              {Math.abs(progress.deltaE1RM)} kg ({progress.deltaPct > 0 ? '+' : ''}
              {progress.deltaPct}%)
            </div>
          )}
        </div>

        {/* Quiet 3-metric context strip (level-2 inset inside SectionCard) */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
            gap: 8,
            marginTop: 14,
            padding: '10px 12px',
            borderRadius: 'var(--radius-md)',
            background: 'var(--fs-surface-2)',
            border: '1px solid var(--color-border)',
          }}
        >
          <div style={{ minWidth: 0 }}>
            <div
              style={{
                fontFamily: 'var(--font-body)',
                fontSize: 11,
                fontWeight: 600,
                color: 'var(--fs-muted)',
              }}
            >
              הכי כבד לאחרונה
            </div>
            <div style={{ marginTop: 2 }}>
              <span
                className="kinetic-number"
                dir="ltr"
                style={{
                  fontFamily: 'var(--font-display)',
                  fontSize: 15,
                  fontWeight: 700,
                  color: 'var(--fs-ink)',
                }}
              >
                {progress.latestTopWeight}×{progress.latestTopReps}
              </span>
            </div>
          </div>
          <div style={{ minWidth: 0 }}>
            <div
              style={{
                fontFamily: 'var(--font-body)',
                fontSize: 11,
                fontWeight: 600,
                color: 'var(--fs-muted)',
              }}
            >
              תורגל לאחרונה
            </div>
            <div
              className="truncate"
              style={{
                fontFamily: 'var(--font-body)',
                fontSize: 13.5,
                fontWeight: 700,
                color: 'var(--fs-ink)',
                marginTop: 2,
              }}
            >
              {formatDaysAgo(progress.daysSinceLast)}
            </div>
          </div>
          <div style={{ minWidth: 0 }}>
            <div
              style={{
                fontFamily: 'var(--font-body)',
                fontSize: 11,
                fontWeight: 600,
                color: 'var(--fs-muted)',
              }}
            >
              אימונים
            </div>
            <div style={{ marginTop: 2 }}>
              <span
                className="kinetic-number"
                dir="ltr"
                style={{
                  fontFamily: 'var(--font-display)',
                  fontSize: 15,
                  fontWeight: 700,
                  color: 'var(--fs-ink)',
                }}
              >
                {progress.sessionCount}
              </span>
            </div>
          </div>
        </div>

        {/* The user's core question, answered in plain Hebrew. */}
        <p
          style={{
            fontFamily: 'var(--font-body)',
            fontSize: 12.5,
            lineHeight: 1.55,
            color: 'var(--fs-muted)',
            margin: '12px 0 0',
            paddingTop: 12,
            borderTop: '1px solid var(--color-border)',
          }}
        >
          המספר מחושב לפי הסט החזק ביותר בכל אימון — משקל וחזרות יחד (<span dir="ltr">1RM</span>{' '}
          משוער), בלי סטים של חימום.
        </p>

        {plateauAlert && (
          <div style={{ marginTop: 14 }}>
            <button
              type="button"
              onClick={() => setPlateauSheetOpen(true)}
              className="focus-ring inline-flex items-center gap-2 active:scale-[0.98] motion-reduce:active:scale-100"
              style={{
                minHeight: 44,
                padding: '8px 16px',
                borderRadius: 'var(--radius-full)',
                border: '1px solid color-mix(in srgb, var(--fs-accent) 45%, var(--color-border))',
                background: 'color-mix(in srgb, var(--fs-accent) 12%, var(--fs-surface))',
                color: 'var(--fs-accent-text)',
                fontFamily: 'var(--font-body)',
                fontSize: 13,
                fontWeight: 700,
                cursor: 'pointer',
                whiteSpace: 'nowrap',
              }}
            >
              <Sparkles size={14} aria-hidden="true" />
              איך לשבור את הפלאטו? (AI)
            </button>
          </div>
        )}
      </SectionCard>

      {/* Trend curve */}
      <SectionCard rail={false} style={{ padding: '18px 20px' }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'baseline',
            justifyContent: 'space-between',
            gap: 8,
            marginBottom: 12,
          }}
        >
          <h3 style={sectionHeading}>
            עקומת כוח · <span dir="ltr">1RM</span> משוער
          </h3>
          {curvePoints.length >= 2 && (
            <span
              style={{
                fontFamily: 'var(--font-body)',
                fontSize: 11,
                fontWeight: 600,
                color: 'var(--fs-muted)',
              }}
            >
              <span className="kinetic-number" dir="ltr">
                {curvePoints.length}
              </span>{' '}
              נקודות
            </span>
          )}
        </div>
        {curvePoints.length >= 2 ? (
          <GlowAreaChart
            data={curvePoints}
            height={170}
            xAxis
            yAxis
            interactive
            valueUnit="kg"
            markers={prMarkers}
            ariaLabel={`עקומת 1RM משוער ל${label}`}
          />
        ) : (
          <p
            style={{
              fontFamily: 'var(--font-body)',
              fontSize: 13,
              color: 'var(--fs-muted)',
              textAlign: 'center',
              padding: '20px 0',
              margin: 0,
            }}
          >
            צריך לפחות שני אימונים עם התרגיל כדי להציג עקומת התקדמות.
          </p>
        )}
      </SectionCard>

      {/* מתקדם — a one-week linear extrapolation of a noisy weekly series.
          Auto-expanded on wide desktop monitors; collapsed on mobile. */}
      <AdvancedSection id={`exercise-forecast-${progress.exerciseName}`} defaultOpenOnDesktop>
        <ForecastChart
          sessions={sessions}
          exerciseName={progress.exerciseName}
          exerciseLabel={label}
        />
      </AdvancedSection>

      {/* Per-session history — the full detail, on demand */}
      <SectionCard rail={false} style={{ padding: '18px 20px' }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'baseline',
            justifyContent: 'space-between',
            gap: 8,
            marginBottom: 14,
          }}
        >
          <h3 style={sectionHeading}>היסטוריית אימונים</h3>
          <span
            style={{
              fontFamily: 'var(--font-body)',
              fontSize: 11,
              fontWeight: 600,
              color: 'var(--fs-muted)',
            }}
          >
            אחרונים:{' '}
            <span className="kinetic-number" dir="ltr">
              {Math.min(progress.points.length, HISTORY_ROWS)}
            </span>
          </span>
        </div>
        <div className="space-y-4">
          {historyMonths.map((month) => (
            <div key={month.label}>
              <div
                style={{
                  fontFamily: 'var(--font-body)',
                  fontSize: 12,
                  fontWeight: 700,
                  color: 'var(--fs-muted)',
                  marginBottom: 8,
                }}
              >
                {month.label}
              </div>
              <div style={{ display: 'grid', gap: 6 }}>
                {month.rows.map(({ point, diff }) => (
                  <div
                    key={point.date}
                    style={{
                      background: 'var(--fs-surface-2)',
                      border: '1px solid var(--color-border)',
                      borderRadius: 'var(--radius-md)',
                      padding: '10px 14px',
                    }}
                  >
                    <div className="flex items-baseline justify-between gap-3">
                      <span
                        style={{
                          fontFamily: 'var(--font-body)',
                          fontSize: 12.5,
                          fontWeight: 600,
                          color: 'var(--fs-muted)',
                        }}
                      >
                        {parseLocalDate(point.date.slice(0, 10)).toLocaleDateString('he-IL', {
                          day: 'numeric',
                          month: 'short',
                        })}
                      </span>
                      <span
                        style={{
                          display: 'inline-flex',
                          alignItems: 'baseline',
                          gap: 6,
                          flexShrink: 0,
                        }}
                      >
                        {diff !== null && diff !== 0 && (
                          <span
                            className="kinetic-number"
                            dir="ltr"
                            style={{
                              fontFamily: 'var(--font-mono)',
                              fontSize: 11.5,
                              fontWeight: 700,
                              color: zoneTextColor(diff > 0 ? 'good' : 'attention'),
                            }}
                          >
                            {diff > 0 ? '+' : '−'}
                            {Math.abs(diff)}
                          </span>
                        )}
                        <span
                          className="kinetic-number"
                          dir="ltr"
                          style={{
                            fontFamily: 'var(--font-display)',
                            fontWeight: 700,
                            fontSize: 19,
                            color: 'var(--fs-ink)',
                          }}
                        >
                          {point.e1RM}
                        </span>
                        <span
                          dir="ltr"
                          style={{
                            fontFamily: 'var(--font-mono)',
                            fontSize: 10,
                            fontWeight: 700,
                            color: 'var(--fs-muted)',
                          }}
                        >
                          1RM
                        </span>
                      </span>
                    </div>
                    <div
                      style={{
                        fontFamily: 'var(--font-body)',
                        fontSize: 12,
                        color: 'var(--fs-muted)',
                        marginTop: 5,
                      }}
                      dir="rtl"
                    >
                      הכי כבד{' '}
                      <span
                        className="kinetic-number"
                        dir="ltr"
                        style={{ color: 'var(--fs-ink)', fontWeight: 700 }}
                      >
                        {point.topWeight}×{point.topReps}
                      </span>{' '}
                      ·{' '}
                      <span
                        className="kinetic-number"
                        dir="ltr"
                        style={{ color: 'var(--fs-ink)', fontWeight: 700 }}
                      >
                        {point.workingSets}
                      </span>{' '}
                      {point.workingSets === 1 ? 'סט' : 'סטים'} · נפח{' '}
                      <span
                        className="kinetic-number"
                        dir="ltr"
                        style={{ color: 'var(--fs-ink)', fontWeight: 700 }}
                      >
                        {point.volume.toLocaleString('en-US')}
                      </span>{' '}
                      ק״ג
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </SectionCard>

      {plateauSheetMounted && plateauAlert && (
        <Suspense fallback={null}>
          <LazyPlateauActionSheet
            isOpen={plateauSheetOpen}
            onClose={() => setPlateauSheetOpen(false)}
            alert={plateauAlert}
            sessions={sessions}
            trainingLoad={trainingLoad}
          />
        </Suspense>
      )}
    </div>
  );
});

export default ExerciseDetail;
