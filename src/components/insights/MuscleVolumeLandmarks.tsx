// ============================================================================
// MuscleVolumeLandmarks — Weekly MEV / MAV / MRV Volume Landmark Tracker
// ============================================================================
// Renders segmented horizontal zone tracks per canonical muscle group with
// MEV / MAV / MRV ticks, tabular `.kinetic-number` set counts, Sunday-week
// period selector (`השבוע` / `שבוע שעבר` / `ממוצע 4 שבועות`), fractional
// secondary-muscle credit toggle (`ישיר` / `כולל משניים`), and a one-line
// Hebrew coaching verdict. Uses GPU `transform: scaleX()` anchored to the
// RTL-safe logical `--progress-fill-origin-inline-start` token.

import { AlertTriangle, CheckCircle2, ChevronDown, Layers } from 'lucide-react';
import { memo, useMemo, useState } from 'react';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import {
  type VolumePeriod,
  computeVolumeLandmarks,
} from '../../services/analytics/volumeLandmarks';
import type { WorkoutSession } from '../../types';
import { Card } from '../ui/Card';
import { VolumeLandmarkLegend } from './VolumeLandmarkLegend';
import { VolumeLandmarkRow } from './VolumeLandmarkRow';
import './insights.css';
import { PERIOD_OPTIONS, formatSetCount } from './volumeLandmarkFormat';

export interface MuscleVolumeLandmarksProps {
  sessions: WorkoutSession[];
  /** Compact layout for secondary placement (e.g. StrengthSection): collapses untrained groups behind an expander. */
  compact?: boolean;
  className?: string;
}

export const MuscleVolumeLandmarks = memo(function MuscleVolumeLandmarks({
  sessions,
  compact = false,
  className,
}: MuscleVolumeLandmarksProps) {
  const reducedMotion = useReducedMotion();
  const [period, setPeriod] = useState<VolumePeriod>('this_week');
  const [includeSecondary, setIncludeSecondary] = useState(false);
  const [expandedCompact, setExpandedCompact] = useState(false);

  const summary = useMemo(
    () => computeVolumeLandmarks(sessions, { period, includeSecondary }),
    [sessions, period, includeSecondary]
  );

  const displayedMuscles = useMemo(() => {
    if (!compact || expandedCompact) return summary.muscles;
    const trained = summary.muscles.filter((m) => m.sets > 0);
    return trained.length > 0 ? trained : summary.muscles.slice(0, 4);
  }, [compact, expandedCompact, summary.muscles]);

  const hiddenCount = summary.muscles.length - displayedMuscles.length;

  return (
    <Card
      variant="elevated"
      asymmetric
      noPadding
      className={`magnetic-card glass-surface fs-accent-rail ins-card ins-card--landmarks ${className ?? ''}`}
    >
      {/* Header */}
      <div className="mvl-header">
        <div className="mvl-title-group">
          <Layers size={15} className="ins-icon-accent" aria-hidden="true" />
          <h3 className="mvl-heading">
            נפח שבועי מול יעדי <bdi dir="ltr">MEV / MAV / MRV</bdi>
          </h3>
        </div>
        <span className="mvl-total-badge">
          סה״כ{' '}
          <strong className="kinetic-number mvl-total-num" dir="ltr">
            {formatSetCount(summary.totalSets)}
          </strong>{' '}
          סטים
        </span>
      </div>

      {/* One-line Hebrew coaching verdict */}
      <div className="mvl-verdict" data-alert={summary.aboveMrvCount > 0 ? 'true' : undefined}>
        {summary.aboveMrvCount > 0 ? (
          <AlertTriangle size={15} className="mvl-verdict__icon-error" aria-hidden="true" />
        ) : (
          <CheckCircle2
            size={15}
            className={
              summary.optimalCount > 0 ? 'mvl-verdict__icon-ok' : 'mvl-verdict__icon-muted'
            }
            aria-hidden="true"
          />
        )}
        <p className="mvl-verdict__text">{summary.verdict}</p>
      </div>

      {/* Period selector + direct/secondary credit toggle */}
      <div className="mvl-controls">
        <fieldset className="mvl-period-fieldset">
          <legend className="sr-only">תקופת נפח שבועית</legend>
          {PERIOD_OPTIONS.map((opt) => {
            const active = period === opt.key;
            return (
              <button
                key={opt.key}
                type="button"
                aria-pressed={active}
                onClick={() => setPeriod(opt.key)}
                className="mvl-period-btn focus-ring"
              >
                {opt.label}
              </button>
            );
          })}
        </fieldset>

        <button
          type="button"
          aria-pressed={includeSecondary}
          onClick={() => setIncludeSecondary((v) => !v)}
          className="mvl-secondary-btn focus-ring"
        >
          {includeSecondary ? (
            <>
              כולל שרירים משניים (
              <span className="kinetic-number" dir="ltr">
                0.5
              </span>
              )
            </>
          ) : (
            'סטים ישירים בלבד'
          )}
        </button>
      </div>

      {/* Muscle zone bars */}
      <div className="mvl-rows">
        {displayedMuscles.map((entry) => (
          <VolumeLandmarkRow
            key={entry.muscle}
            entry={entry}
            includeSecondary={includeSecondary}
            reducedMotion={reducedMotion}
          />
        ))}
      </div>

      {/* Compact expand/collapse button */}
      {compact && (hiddenCount > 0 || expandedCompact) && (
        <button
          type="button"
          onClick={() => setExpandedCompact((v) => !v)}
          aria-expanded={expandedCompact}
          className="mvl-expand-btn focus-ring"
        >
          {expandedCompact ? (
            'הצגת פחות שרירים'
          ) : (
            <>
              הצגת כל קבוצות השרירים (
              <span className="kinetic-number" dir="ltr">
                +{hiddenCount}
              </span>
              )
            </>
          )}
          <ChevronDown
            size={14}
            aria-hidden="true"
            className="mvl-expand-chevron"
            data-expanded={expandedCompact ? 'true' : undefined}
          />
        </button>
      )}

      {/* Visual swatch legend for MEV / MAV / MRV zones */}
      <VolumeLandmarkLegend />
    </Card>
  );
});

export default MuscleVolumeLandmarks;
