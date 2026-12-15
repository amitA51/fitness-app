// ============================================================================
// PlateauAlertSummary — Deterministic alert summary + 3-tile KPI strip
// ============================================================================

import { AlertTriangle, TrendingDown } from 'lucide-react';
import { memo } from 'react';
import type { StalledExercise } from '../../../services/intelligence/plateauDetector';
import type { PlateauAlert } from '../../../services/intelligence/plateauDetector';
import type { TrainingLoadResult } from '../../../services/trainingLoadService';

interface PlateauAlertSummaryProps {
  alert: PlateauAlert;
  stalledExercise: StalledExercise | null;
  trainingLoad: TrainingLoadResult;
}

export const PlateauAlertSummary = memo(function PlateauAlertSummary({
  alert,
  stalledExercise,
  trainingLoad,
}: PlateauAlertSummaryProps) {
  return (
    <div className="ai-card--inset grid gap-2.5">
      <div className="flex items-start gap-2.5">
        <span
          aria-hidden="true"
          className={
            alert.severity === 'high'
              ? 'ai-plateau-badge ai-plateau-badge--high'
              : 'ai-plateau-badge'
          }
        >
          {alert.kind === 'deload' ? <AlertTriangle size={17} /> : <TrendingDown size={17} />}
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="ai-heading-sm">{alert.title}</h3>
          <p className="ai-body-muted mt-1">{alert.summary}</p>
        </div>
      </div>

      {/* 3-tile deterministic KPI strip */}
      {stalledExercise ? (
        <div className="grid grid-cols-3 gap-2">
          <div className="ai-plateau-kpi">
            <div className="ai-plateau-kpi__value kinetic-number" dir="ltr">
              {stalledExercise.latestE1RM}
            </div>
            <div className="ai-plateau-kpi__label">1RM נוכחי (ק״ג)</div>
          </div>
          <div className="ai-plateau-kpi">
            <div
              className={
                stalledExercise.e1rmChangePct < 0
                  ? 'ai-plateau-kpi__value ai-plateau-kpi__value--danger kinetic-number'
                  : 'ai-plateau-kpi__value kinetic-number'
              }
              dir="ltr"
            >
              {stalledExercise.e1rmChangePct > 0 ? '+' : ''}
              {stalledExercise.e1rmChangePct}%
            </div>
            <div className="ai-plateau-kpi__label">שינוי ב-{stalledExercise.spanDays} ימים</div>
          </div>
          <div className="ai-plateau-kpi">
            <div className="ai-plateau-kpi__value kinetic-number" dir="ltr">
              {stalledExercise.recentAvgRpe !== null
                ? stalledExercise.recentAvgRpe.toFixed(1)
                : stalledExercise.sessionCount}
            </div>
            <div className="ai-plateau-kpi__label">
              {stalledExercise.recentAvgRpe !== null ? 'RPE ממוצע' : 'אימונים'}
            </div>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-3 gap-2">
          <div className="ai-plateau-kpi">
            <div className="ai-plateau-kpi__value kinetic-number" dir="ltr">
              {trainingLoad.readinessScore}/100
            </div>
            <div className="ai-plateau-kpi__label">מוכנות</div>
          </div>
          <div className="ai-plateau-kpi">
            <div
              className={
                trainingLoad.fatigueScore >= 55
                  ? 'ai-plateau-kpi__value ai-plateau-kpi__value--danger kinetic-number'
                  : 'ai-plateau-kpi__value kinetic-number'
              }
              dir="ltr"
            >
              {trainingLoad.fatigueScore}/100
            </div>
            <div className="ai-plateau-kpi__label">עייפות</div>
          </div>
          <div className="ai-plateau-kpi">
            <div
              className={
                trainingLoad.acuteChronicRatio > 1.45
                  ? 'ai-plateau-kpi__value ai-plateau-kpi__value--danger kinetic-number'
                  : 'ai-plateau-kpi__value kinetic-number'
              }
              dir="ltr"
            >
              {trainingLoad.acuteChronicRatio.toFixed(2)}
            </div>
            <div className="ai-plateau-kpi__label">יחס עומס (ACWR)</div>
          </div>
        </div>
      )}

      {alert.reasons.length > 1 && (
        <ul className="ai-plateau-reasons">
          {alert.reasons.map((reason) => (
            <li key={reason}>{reason}</li>
          ))}
        </ul>
      )}
    </div>
  );
});
