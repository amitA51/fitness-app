// ============================================================================
// DeloadAdvisorCard — Smart Deload & Fatigue Advisor for RecoveryTab
// ============================================================================

import { AlertTriangle, CheckCircle2, Clock, ShieldAlert } from 'lucide-react';
import { memo, useMemo } from 'react';
import {
  type DeloadAdvisorStatus,
  computeDeloadAdvisor,
} from '../../../services/analytics/deloadAdvisor';
import type { RecoveryLog } from '../../../services/recoveryScoring';
import type { TrainingLoadResult } from '../../../services/trainingLoadService';
import type { WorkoutSession } from '../../../types';
import { SectionCard } from './SectionCard';
import '../progress.css';

function StatusIcon({ status }: { status: DeloadAdvisorStatus }) {
  switch (status) {
    case 'deload_recommended':
      return (
        <ShieldAlert size={18} className="pg-dl-icon" data-status={status} aria-hidden="true" />
      );
    case 'peak_watch':
      return (
        <AlertTriangle size={18} className="pg-dl-icon" data-status={status} aria-hidden="true" />
      );
    case 'optimal_build':
      return (
        <CheckCircle2 size={18} className="pg-dl-icon" data-status={status} aria-hidden="true" />
      );
    case 'insufficient_history':
      return <Clock size={18} className="pg-dl-icon" data-status={status} aria-hidden="true" />;
  }
}

const BIDI_RANGE_RE = /(\d+%?–\d+%?)/g;

/** Wrap numeric ranges in Unicode LRI/PDI isolates so RTL text never flips 35%–40%. */
function isolateBidiRanges(text: string): string {
  return text.replace(BIDI_RANGE_RE, '\u2066$1\u2069');
}

export const DeloadAdvisorCard = memo(function DeloadAdvisorCard({
  sessions,
  trainingLoad,
  recoveryHistory = [],
  now,
}: {
  sessions: WorkoutSession[];
  trainingLoad: TrainingLoadResult;
  recoveryHistory?: RecoveryLog[];
  now?: Date;
}) {
  const advisor = useMemo(
    () =>
      computeDeloadAdvisor(
        sessions,
        trainingLoad,
        recoveryHistory,
        now !== undefined ? { now } : {}
      ),
    [sessions, trainingLoad, recoveryHistory, now]
  );

  return (
    <SectionCard rail={false} className="pg-dl-card">
      <div aria-hidden="true" className="pg-dl-rail" data-status={advisor.status} />

      <section aria-labelledby="deload-advisor-heading" className="pg-dl-root">
        {/* Header */}
        <div className="pg-dl-header">
          <div className="pg-dl-title-group">
            <StatusIcon status={advisor.status} />
            <h3 id="deload-advisor-heading" className="pg-dl-kicker">
              יועץ דילואד ועומס
            </h3>
          </div>
          <span className="pg-dl-badge" data-status={advisor.status}>
            {advisor.badgeHe}
          </span>
        </div>

        {advisor.status === 'insufficient_history' ? (
          <div className="pg-dl-empty">
            <p className="pg-dl-empty-headline">{advisor.headlineHe}</p>
            <p className="pg-dl-empty-sub">{advisor.summaryHe}</p>
            <div className="pg-dl-progress-chip">
              <span>היסטוריית שבועות פעילים:</span>
              <span dir="ltr" className="kinetic-number pg-dl-progress-num">
                {advisor.activeWeeksCount}/2
              </span>
            </div>
          </div>
        ) : (
          <>
            {/* Coaching verdict */}
            <div className="pg-dl-verdict">
              <p className="pg-dl-headline" data-status={advisor.status}>
                {advisor.headlineHe}
              </p>
              <p className="pg-dl-summary">{advisor.summaryHe}</p>
            </div>

            {/* 3-signal telemetry strip */}
            <dl className="pg-dl-signals" aria-label="מדדי עומס והתאוששות לדילואד">
              <div className="pg-dl-signal-cell">
                <dt className="pg-dl-signal-label">שבועות עצימים ברצף</dt>
                <dd
                  className="pg-dl-signal-value"
                  data-elevated={advisor.consecutiveHardWeeks >= 3 ? 'true' : undefined}
                >
                  <span dir="ltr" className="kinetic-number">
                    {advisor.consecutiveHardWeeks}
                  </span>
                </dd>
              </div>

              <div className="pg-dl-signal-cell">
                <dt className="pg-dl-signal-label">
                  יחס עומס (<span dir="ltr">ACWR</span>)
                </dt>
                <dd
                  className="pg-dl-signal-value"
                  data-elevated={advisor.acwr !== null && advisor.acwr >= 1.25 ? 'true' : undefined}
                >
                  {advisor.acwr !== null ? (
                    <span dir="ltr" className="kinetic-number">
                      {advisor.acwr.toFixed(2)}
                    </span>
                  ) : (
                    <span className="pg-dl-signal-muted">ממתין</span>
                  )}
                </dd>
              </div>

              <div className="pg-dl-signal-cell">
                <dt className="pg-dl-signal-label">מוכנות 7 ימים</dt>
                <dd
                  className="pg-dl-signal-value"
                  data-elevated={
                    advisor.avgReadiness7d !== null && advisor.avgReadiness7d < 65
                      ? 'true'
                      : undefined
                  }
                >
                  {advisor.avgReadiness7d !== null ? (
                    <span dir="ltr" className="kinetic-number">
                      {advisor.avgReadiness7d}
                    </span>
                  ) : (
                    <span className="pg-dl-signal-muted">ללא דיווח</span>
                  )}
                </dd>
              </div>
            </dl>

            {/* Concrete 3-bullet deload protocol */}
            {advisor.protocol.length > 0 && (
              <div className="pg-dl-protocol">
                <p className="pg-dl-protocol-title">פרוטוקול דילואד מומלץ לשבוע הקרוב</p>
                <ul className="pg-dl-protocol-list">
                  {advisor.protocol.map((step, index) => (
                    <li key={step.id} className="pg-dl-protocol-item">
                      <span dir="ltr" className="pg-dl-step-num kinetic-number" aria-hidden="true">
                        {index + 1}
                      </span>
                      <div className="pg-dl-step-body">
                        <span className="pg-dl-step-title">{isolateBidiRanges(step.titleHe)}</span>
                        <span className="pg-dl-step-detail">
                          {isolateBidiRanges(step.detailHe)}
                        </span>
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </>
        )}
      </section>
    </SectionCard>
  );
});

export default DeloadAdvisorCard;
