// ============================================================================
// MuscleBalanceCard — 28-day Push/Pull, Upper/Lower & Quad/Posterior analyzer
// ============================================================================

import { ChevronLeft, Scale } from 'lucide-react';
import { memo, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  BALANCE_STATUS_LABEL_HE,
  type MuscleBalanceAxis,
  OPTIMAL_RATIO_MAX,
  OPTIMAL_RATIO_MIN,
  computeMuscleBalance,
} from '../../../services/analytics/muscleBalance';
import type { WorkoutSession } from '../../../types';
import { SectionCard } from './SectionCard';
import '../progress.css';

function buildAxisMeterLabel(axis: MuscleBalanceAxis): string {
  if (axis.status === 'no_data') {
    return `${axis.titleHe}: ללא נתונים ב-28 הימים האחרונים`;
  }
  const statusLabel = BALANCE_STATUS_LABEL_HE[axis.status];
  return `${axis.titleHe}: ${axis.sideA.labelHe} ${axis.sideA.sets} סטים מול ${axis.sideB.labelHe} ${axis.sideB.sets} סטים, יחס ${axis.ratioLabel}, ${statusLabel}`;
}

function AxisBalanceRow({ axis }: { axis: MuscleBalanceAxis }) {
  const isNoData = axis.status === 'no_data';
  const statusLabel = BALANCE_STATUS_LABEL_HE[axis.status];

  return (
    <li className="pg-mb-axis">
      <div className="pg-mb-axis-head">
        <span className="pg-mb-axis-title">{axis.titleHe}</span>
        <div className="pg-mb-axis-badges">
          {!isNoData && (
            <span dir="ltr" className="pg-mb-ratio-pill kinetic-number">
              {axis.ratioLabel}
            </span>
          )}
          <span className="pg-mb-status-badge" data-status={axis.status}>
            {statusLabel}
          </span>
        </div>
      </div>

      {/* Opposing dual-fill meter with centered optimal zone (0.8–1.25 => 44.4%..55.6%) */}
      <figure
        className="pg-mb-meter"
        data-empty={isNoData ? 'true' : undefined}
        aria-label={buildAxisMeterLabel(axis)}
      >
        <figcaption className="sr-only">{buildAxisMeterLabel(axis)}</figcaption>
        {!isNoData && (
          <>
            <div
              aria-hidden="true"
              className="pg-mb-fill pg-mb-fill--a"
              data-status={axis.status}
              data-weak={axis.undertrainedSide === 'a' ? 'true' : undefined}
              style={{ width: `${axis.sideA.sharePct}%` }}
            />
            <div
              aria-hidden="true"
              className="pg-mb-fill pg-mb-fill--b"
              data-status={axis.status}
              data-weak={axis.undertrainedSide === 'b' ? 'true' : undefined}
              style={{ width: `${axis.sideB.sharePct}%` }}
            />
          </>
        )}
        <div aria-hidden="true" className="pg-mb-optimal-zone" />
        <div aria-hidden="true" className="pg-mb-center-tick" />
      </figure>

      {/* Opposing side labels + working-set counts */}
      <div className="pg-mb-sides">
        <span
          className="pg-mb-side-label"
          data-weak={axis.undertrainedSide === 'a' ? 'true' : undefined}
        >
          <span>{axis.sideA.labelHe}</span>
          <span dir="ltr" className="pg-mb-side-sets kinetic-number">
            {axis.sideA.sets}
          </span>
          <span className="pg-mb-side-unit">סטים</span>
        </span>

        <span
          className="pg-mb-side-label pg-mb-side-label--end"
          data-weak={axis.undertrainedSide === 'b' ? 'true' : undefined}
        >
          <span>{axis.sideB.labelHe}</span>
          <span dir="ltr" className="pg-mb-side-sets kinetic-number">
            {axis.sideB.sets}
          </span>
          <span className="pg-mb-side-unit">סטים</span>
        </span>
      </div>
    </li>
  );
}

export const MuscleBalanceCard = memo(function MuscleBalanceCard({
  sessions,
  now,
}: {
  sessions: WorkoutSession[];
  now?: Date;
}) {
  const navigate = useNavigate();

  const report = useMemo(
    () => computeMuscleBalance(sessions, now !== undefined ? { now } : {}),
    [sessions, now]
  );

  return (
    <SectionCard>
      <section aria-labelledby="muscle-balance-heading" className="pg-mb-root">
        {/* Header */}
        <div className="pg-mb-header">
          <div className="pg-mb-title-group">
            <Scale size={16} className="pg-mb-icon" aria-hidden="true" />
            <h3 id="muscle-balance-heading" className="pg-mb-heading">
              איזון שרירים ביומכני
            </h3>
          </div>
          <span className="pg-mb-window-pill">
            <span dir="ltr" className="kinetic-number">
              {report.windowDays}
            </span>{' '}
            ימים אחרונים
          </span>
        </div>

        {/* Optimal zone legend hint */}
        <div className="pg-mb-subbar">
          <span className="pg-mb-optimal-hint">
            <span className="pg-mb-optimal-swatch" aria-hidden="true" />
            טווח מאוזן:{' '}
            <span dir="ltr" className="kinetic-number">
              {OPTIMAL_RATIO_MIN}–{OPTIMAL_RATIO_MAX}
            </span>
          </span>
          {report.hasData && (
            <span className="pg-mb-total-sets">
              <span dir="ltr" className="kinetic-number">
                {report.totalWorkingSets}
              </span>{' '}
              סטי עבודה
            </span>
          )}
        </div>

        {report.hasData ? (
          <>
            <ul className="pg-mb-list">
              {report.axes.map((axis) => (
                <AxisBalanceRow key={axis.id} axis={axis} />
              ))}
            </ul>

            {/* Actionable Hebrew takeaway + 1-tap deep link to undertrained side */}
            <div
              className="pg-mb-takeaway"
              data-actionable={report.recommendedAction ? 'true' : undefined}
            >
              <p className="pg-mb-takeaway-text">{report.takeawayHe}</p>
              {report.recommendedAction && (
                <button
                  type="button"
                  onClick={() => navigate(report.recommendedAction!.route)}
                  className="pg-mb-action-btn focus-ring active:scale-[0.98] motion-reduce:active:scale-100"
                >
                  <span>{report.recommendedAction.ctaLabelHe}</span>
                  <ChevronLeft size={16} aria-hidden="true" className="ltr:rotate-180 shrink-0" />
                </button>
              )}
            </div>
          </>
        ) : (
          <div className="pg-mb-empty">
            <p className="pg-mb-empty-text">{report.takeawayHe}</p>
            <button
              type="button"
              onClick={() => navigate('/exercises')}
              className="pg-mb-action-btn focus-ring active:scale-[0.98] motion-reduce:active:scale-100"
            >
              <span>לספריית התרגילים</span>
              <ChevronLeft size={16} aria-hidden="true" className="ltr:rotate-180 shrink-0" />
            </button>
          </div>
        )}
      </section>
    </SectionCard>
  );
});

export default MuscleBalanceCard;
