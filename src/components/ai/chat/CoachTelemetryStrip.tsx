// ============================================================================
// CoachTelemetryStrip — Compact live training-load & readiness strip
// ============================================================================

import { memo } from 'react';
import type { AIContext } from '../../../services/ai/contextBuilder';
import { LOAD_RECOMMENDATION_HE, formatVolumeNumber } from './coachHelpers';

interface CoachTelemetryStripProps {
  aiContext: AIContext;
}

export const CoachTelemetryStrip = memo(function CoachTelemetryStrip({
  aiContext,
}: CoachTelemetryStripProps) {
  const loadLabel = LOAD_RECOMMENDATION_HE[aiContext.trainingLoadRecommendation];
  const isLoadAttention =
    aiContext.trainingLoadRecommendation === 'deload' ||
    aiContext.trainingLoadRecommendation === 'rest';

  return (
    <section
      data-atmo={isLoadAttention ? 'strength' : 'readiness'}
      aria-label="תמונת מצב נוכחית למאמן"
      className="ai-card ai-coach-telemetry"
    >
      <div className="atmo-pill">
        <span
          aria-hidden="true"
          className={
            isLoadAttention
              ? 'ai-coach-telemetry__dot ai-coach-telemetry__dot--warn'
              : 'ai-coach-telemetry__dot'
          }
        />
        <span>{loadLabel}</span>
      </div>
      <div
        className="flex flex-wrap items-center gap-x-3.5 gap-y-1.5 text-[13px]"
        style={{ fontFamily: 'var(--font-body)', color: 'var(--fs-muted)' }}
      >
        <span>
          מוכנות:{' '}
          <strong
            className="kinetic-number tabular-nums"
            dir="ltr"
            style={{ color: 'var(--fs-ink)' }}
          >
            {aiContext.readinessScore}/100
          </strong>
        </span>
        {aiContext.streakDays > 0 && (
          <span>
            רצף:{' '}
            <strong
              className="kinetic-number tabular-nums"
              dir="ltr"
              style={{ color: 'var(--fs-ink)' }}
            >
              {aiContext.streakDays}
            </strong>{' '}
            ימים
          </span>
        )}
        {aiContext.weeklyVolume > 0 && (
          <span>
            נפח שבועי:{' '}
            <strong
              className="kinetic-number tabular-nums"
              dir="ltr"
              style={{ color: 'var(--fs-ink)' }}
            >
              {formatVolumeNumber(aiContext.weeklyVolume)}
            </strong>{' '}
            ק״ג
          </span>
        )}
      </div>
    </section>
  );
});
