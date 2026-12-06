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
import { memo, useMemo, useState } from 'react';
import { PlateauActionSheet } from '../../../components/ai/PlateauActionSheet';
import {
  GlowAreaChart,
  type GlowAreaMarker,
  type GlowAreaPoint,
} from '../../../components/charts/GlowAreaChart';
import ForecastChart from '../../../components/workout/ForecastChart';
import { parseLocalDate } from '../../../services/analytics/shared';
import {
  type PlateauAlert,
  detectPlateausAndDeload,
} from '../../../services/intelligence/plateauDetector';
import { calculateTrainingLoad } from '../../../services/trainingLoadService';
import type { WorkoutSession } from '../../../types';
import { zoneColor } from '../../../utils/zoneColor';
import { STRENGTH_STATUS_LABEL, STRENGTH_STATUS_ZONE } from '../progressMetrics';
import { exerciseLabel, formatDaysAgo } from '../strengthFormat';
import type { ExerciseProgress, StrengthSessionPoint } from '../types';
import { AdvancedSection, SectionCard } from './SectionCard';

/** Most-recent history rows to spell out under the chart. */
const HISTORY_ROWS = 12;
/** Trailing points to plot (keeps the curve legible on a phone). */
const CHART_POINTS = 20;

const kicker: React.CSSProperties = {
  fontFamily: 'var(--font-mono)',
  fontSize: 10,
  letterSpacing: '-0.01em',
  color: 'var(--fs-muted)',
};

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

export const ExerciseDetail = memo(function ExerciseDetail({
  progress,
  sessions,
  onBack,
  hideBackButton = false,
}: {
  progress: ExerciseProgress;
  sessions: WorkoutSession[];
  onBack: () => void;
  /** True inside desktop Master-Detail split where the master list stays visible beside detail. */
  hideBackButton?: boolean;
}) {
  const label = exerciseLabel(progress.exerciseName);
  const statusColor = zoneColor(STRENGTH_STATUS_ZONE[progress.status]);
  const [plateauSheetOpen, setPlateauSheetOpen] = useState(false);
  const trainingLoad = useMemo(() => calculateTrainingLoad(sessions, []), [sessions]);
  const plateauAlert = useMemo<PlateauAlert | null>(() => {
    const detected = detectPlateausAndDeload(sessions, trainingLoad);
    const key = progress.exerciseName.trim().toLowerCase();
    const match = detected.stalledExercises.find(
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
    sessions,
    trainingLoad,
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
          className="active:scale-[0.98] motion-reduce:active:scale-100"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
            minHeight: 44,
            paddingInline: 4,
            background: 'transparent',
            border: 'none',
            cursor: 'pointer',
            color: 'var(--fs-accent-text)',
            fontFamily: 'var(--font-hebrew)',
            fontSize: 13,
            fontWeight: 600,
          }}
        >
          <ArrowRight size={16} aria-hidden="true" />
          כל התרגילים
        </button>
      )}

      {/* Hero — the honest current strength number + how it moved */}
      <SectionCard rail={false} style={{ padding: '16px 20px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <h2
            style={{
              fontFamily: 'var(--font-display)',
              fontWeight: 600,
              fontSize: 20,
              letterSpacing: '-0.01em',
              color: 'var(--fs-ink)',
              margin: 0,
            }}
          >
            {label}
          </h2>
          <span
            style={{
              fontFamily: 'var(--font-hebrew)',
              fontSize: 11,
              fontWeight: 600,
              color: statusColor,
              background: `color-mix(in srgb, ${statusColor} 14%, var(--fs-surface))`,
              padding: '2px 8px',
              borderRadius: 999,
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
            marginTop: 12,
          }}
        >
          <div
            className="kinetic-number"
            dir="ltr"
            style={{
              fontFamily: 'var(--font-display)',
              fontWeight: 600,
              fontSize: 44,
              lineHeight: 0.9,
              color: 'var(--fs-ink)',
            }}
          >
            {progress.currentE1RM}
            <span
              style={{
                fontFamily: 'var(--font-mono)',
                fontSize: 12,
                color: 'var(--fs-muted)',
                marginInlineStart: 6,
              }}
            >
              KG · 1RM
            </span>
          </div>
          {showDelta && (
            <div
              className="inline-flex items-center gap-1.5"
              dir="ltr"
              style={{
                fontFamily: 'var(--font-mono)',
                fontSize: 12,
                fontWeight: 700,
                background: `color-mix(in srgb, ${statusColor} 16%, var(--fs-surface))`,
                color: statusColor,
                padding: '4px 10px',
                borderRadius: 8,
              }}
            >
              {up ? (
                <TrendingUp size={12} aria-hidden="true" />
              ) : (
                <TrendingDown size={12} aria-hidden="true" />
              )}
              {up ? '+' : '−'}
              {Math.abs(progress.deltaE1RM)} KG ({progress.deltaPct > 0 ? '+' : ''}
              {progress.deltaPct}%)
            </div>
          )}
        </div>

        <p style={{ ...kicker, margin: '10px 0 0' }}>
          הכי כבד לאחרונה:{' '}
          <span
            className="kinetic-number"
            dir="ltr"
            style={{ color: 'var(--fs-ink)', fontWeight: 700 }}
          >
            {progress.latestTopWeight}×{progress.latestTopReps}
          </span>{' '}
          · תורגל {formatDaysAgo(progress.daysSinceLast)}
        </p>

        {/* The user's core question, answered in plain Hebrew. */}
        <p
          style={{
            fontFamily: 'var(--font-hebrew)',
            fontSize: 12,
            lineHeight: 1.5,
            color: 'var(--fs-muted)',
            margin: '12px 0 0',
            paddingTop: 12,
            borderTop: '1px solid var(--fs-surface-2)',
          }}
        >
          המספר מחושב לפי הסט החזק ביותר בכל אימון — משקל וחזרות יחד (1RM משוער), בלי סטים של חימום.
        </p>

        {plateauAlert && (
          <div style={{ marginTop: 12 }}>
            <button
              type="button"
              onClick={() => setPlateauSheetOpen(true)}
              className="focus-ring inline-flex items-center gap-2 active:scale-[0.98] motion-reduce:active:scale-100"
              style={{
                minHeight: 44,
                padding: '8px 14px',
                borderRadius: 'var(--radius-full)',
                border: '1px solid color-mix(in srgb, var(--fs-accent) 40%, var(--color-border))',
                background: 'color-mix(in srgb, var(--fs-accent) 10%, var(--fs-surface))',
                color: 'var(--fs-accent-text)',
                fontFamily: 'var(--font-body)',
                fontSize: 13,
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              <Sparkles size={14} aria-hidden="true" />
              איך לשבור את הפלאטו? (AI)
            </button>
          </div>
        )}
      </SectionCard>

      {/* Trend curve */}
      <SectionCard rail={false} style={{ padding: '16px 20px' }}>
        <h3 style={{ ...kicker, marginBottom: 12 }}>עקומת כוח · 1RM משוער</h3>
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
          <p style={{ ...kicker, textAlign: 'center', padding: '20px 0' }}>
            צריך לפחות שני אימונים עם התרגיל כדי להראות עקומה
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
      <SectionCard rail={false} style={{ padding: '16px 20px' }}>
        <h3 style={{ ...kicker, marginBottom: 12 }}>היסטוריית אימונים</h3>
        <div className="space-y-4">
          {historyMonths.map((month) => (
            <div key={month.label}>
              <div style={{ ...kicker, fontSize: 9, marginBottom: 6 }}>{month.label}</div>
              <div style={{ display: 'grid', gap: 4 }}>
                {month.rows.map(({ point, diff }) => (
                  <div
                    key={point.date}
                    style={{
                      background: 'var(--fs-surface-2)',
                      borderRadius: 10,
                      padding: '10px 12px',
                    }}
                  >
                    <div className="flex items-baseline justify-between gap-3">
                      <span
                        style={{
                          fontFamily: 'var(--font-mono)',
                          fontSize: 11,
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
                            dir="ltr"
                            style={{
                              fontFamily: 'var(--font-mono)',
                              fontSize: 11,
                              fontWeight: 700,
                              color: zoneColor(diff > 0 ? 'good' : 'attention'),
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
                            fontWeight: 600,
                            fontSize: 18,
                            color: 'var(--fs-ink)',
                          }}
                        >
                          {point.e1RM}
                        </span>
                        <span
                          style={{
                            fontFamily: 'var(--font-mono)',
                            fontSize: 9,
                            fontWeight: 700,
                            color: 'var(--fs-muted)',
                          }}
                        >
                          1RM
                        </span>
                      </span>
                    </div>
                    <div style={{ ...kicker, fontSize: 10, marginTop: 4 }} dir="rtl">
                      הכי כבד{' '}
                      <span className="kinetic-number" dir="ltr" style={{ color: 'var(--fs-ink)' }}>
                        {point.topWeight}×{point.topReps}
                      </span>{' '}
                      ·{' '}
                      <span className="kinetic-number" dir="ltr" style={{ color: 'var(--fs-ink)' }}>
                        {point.workingSets}
                      </span>{' '}
                      {point.workingSets === 1 ? 'סט' : 'סטים'} · נפח{' '}
                      <span className="kinetic-number" dir="ltr" style={{ color: 'var(--fs-ink)' }}>
                        {point.volume.toLocaleString('en-US')}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </SectionCard>

      {plateauSheetOpen && plateauAlert && (
        <PlateauActionSheet
          isOpen={plateauSheetOpen}
          onClose={() => setPlateauSheetOpen(false)}
          alert={plateauAlert}
          sessions={sessions}
          trainingLoad={trainingLoad}
        />
      )}
    </div>
  );
});

export default ExerciseDetail;
