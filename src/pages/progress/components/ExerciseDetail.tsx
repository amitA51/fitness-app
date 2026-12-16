// ============================================================================
// ExerciseDetail — the drill-down for a single exercise (opened from the list).
// ============================================================================

import { ArrowRight, Sparkles, TrendingDown, TrendingUp } from 'lucide-react';
import { Suspense, lazy, memo, use, useMemo, useState } from 'react';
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
import '../progress.css';
import { ProgressAnalysisContext } from '../progressAnalysisContext';
import { STRENGTH_STATUS_LABEL, STRENGTH_STATUS_ZONE } from '../progressMetrics';
import { exerciseLabel, formatDaysAgo } from '../strengthFormat';
import type { ExerciseProgress } from '../types';
import { ExerciseHistorySection } from './ExerciseHistorySection';
import { AdvancedSection, SectionCard } from './SectionCard';

const LazyPlateauActionSheet = lazy(() =>
  import('../../../components/ai/PlateauActionSheet').then((mod) => ({
    default: mod.PlateauActionSheet,
  }))
);

/** Trailing points to plot (keeps the curve legible on a phone). */
const CHART_POINTS = 20;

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

  const analysisCtx = use(ProgressAnalysisContext);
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

  const prMarkers = useMemo(() => {
    const pts = progress.points.slice(-CHART_POINTS);
    const markers: GlowAreaMarker[] = [];
    let runningMax = Number.NEGATIVE_INFINITY;
    for (let i = 0; i < pts.length; i++) {
      const e = pts[i]!.e1RM;
      if (e > runningMax) {
        if (i > 0 && i < pts.length - 1) markers.push({ index: i, label: 'PR' });
        runningMax = e;
      }
    }
    return markers;
  }, [progress.points]);

  return (
    <div className="flex flex-col gap-4">
      {!hideBackButton && (
        <div>
          <button
            type="button"
            onClick={onBack}
            aria-label="חזרה לרשימת התרגילים"
            className="pg-back-btn focus-ring active:scale-[0.98] motion-reduce:active:scale-100"
          >
            <ArrowRight size={16} aria-hidden="true" className="ltr:rotate-180 shrink-0" />
            כל התרגילים
          </button>
        </div>
      )}

      {/* Hero — the honest current strength number + how it moved */}
      <SectionCard rail={false} style={{ padding: '18px 20px' }}>
        <div className="flex items-center justify-between gap-2.5 flex-wrap">
          <h2
            className="text-[22px] font-bold leading-tight tracking-[-0.02em] text-[var(--fs-heading)] m-0"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            {label}
          </h2>
          <span
            className="pg-detail-status-pill"
            style={{
              color: statusText,
              background: `color-mix(in srgb, ${statusAccent} 14%, var(--fs-surface))`,
              border: `1px solid color-mix(in srgb, ${statusAccent} 30%, var(--color-border))`,
            }}
          >
            {STRENGTH_STATUS_LABEL[progress.status]}
          </span>
        </div>

        <div className="flex items-baseline gap-2.5 flex-wrap mt-3.5">
          <div className="inline-flex items-baseline gap-1.5">
            <span
              className="kinetic-number text-[44px] font-bold leading-[0.92] tracking-[-0.03em] text-[var(--fs-ink)]"
              dir="ltr"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              {progress.currentE1RM}
            </span>
            <span
              className="text-xs font-semibold text-[var(--fs-muted)]"
              style={{ fontFamily: 'var(--font-mono)' }}
            >
              ק״ג · <span dir="ltr">1RM</span>
            </span>
          </div>
          {showDelta && (
            <div
              className="kinetic-number inline-flex items-center gap-1.5 pg-detail-delta-pill"
              dir="ltr"
              style={{
                background: `color-mix(in srgb, ${statusAccent} 15%, var(--fs-surface))`,
                border: `1px solid color-mix(in srgb, ${statusAccent} 30%, var(--color-border))`,
                color: statusText,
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

        {/* Quiet 3-metric context strip */}
        <div className="pg-detail-context-strip">
          <div className="min-w-0">
            <div className="pg-detail-metric-label">הכי כבד לאחרונה</div>
            <div className="mt-0.5">
              <span
                className="kinetic-number text-[15px] font-bold text-[var(--fs-ink)]"
                dir="ltr"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                {progress.latestTopWeight}×{progress.latestTopReps}
              </span>
            </div>
          </div>
          <div className="min-w-0">
            <div className="pg-detail-metric-label">תורגל לאחרונה</div>
            <div className="truncate text-[13.5px] font-bold text-[var(--fs-ink)] mt-0.5">
              {formatDaysAgo(progress.daysSinceLast)}
            </div>
          </div>
          <div className="min-w-0">
            <div className="pg-detail-metric-label">אימונים</div>
            <div className="mt-0.5">
              <span
                className="kinetic-number text-[15px] font-bold text-[var(--fs-ink)]"
                dir="ltr"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                {progress.sessionCount}
              </span>
            </div>
          </div>
        </div>

        <p className="text-[12.5px] leading-relaxed text-[var(--fs-muted)] mt-3 mb-0 pt-3 border-t border-[var(--color-border)]">
          המספר מחושב לפי הסט החזק ביותר בכל אימון: משקל וחזרות יחד (<span dir="ltr">1RM</span>{' '}
          משוער), בלי סטים של חימום.
        </p>

        {plateauAlert && (
          <div className="mt-3.5">
            <button
              type="button"
              onClick={() => setPlateauSheetOpen(true)}
              className="pg-pill-cta focus-ring active:scale-[0.98] motion-reduce:active:scale-100"
            >
              <Sparkles size={14} aria-hidden="true" />
              איך לשבור את הפלאטו? (AI)
            </button>
          </div>
        )}
      </SectionCard>

      {/* Trend curve */}
      <SectionCard rail={false} style={{ padding: '18px 20px' }}>
        <div className="flex items-baseline justify-between gap-2 mb-3">
          <h3 className="pg-kicker">
            עקומת כוח · <span dir="ltr">1RM</span> משוער
          </h3>
          {curvePoints.length >= 2 && (
            <span className="text-xs font-semibold text-[var(--fs-muted)]">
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
          <p className="text-[13px] text-[var(--fs-muted)] text-center py-5 m-0">
            צריך לפחות שני אימונים עם התרגיל כדי להציג עקומת התקדמות.
          </p>
        )}
      </SectionCard>

      <AdvancedSection id={`exercise-forecast-${progress.exerciseName}`} defaultOpenOnDesktop>
        <ForecastChart
          sessions={sessions}
          exerciseName={progress.exerciseName}
          exerciseLabel={label}
        />
      </AdvancedSection>

      <ExerciseHistorySection points={progress.points} />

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
