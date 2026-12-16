import { Activity, ChevronLeft, Heart, SlidersHorizontal } from 'lucide-react';
import { memo } from 'react';
import { Link } from 'react-router-dom';
import type { RecoveryLog } from '../../services/bodyStatsService';
import type { TrainingLoadResult } from '../../services/trainingLoadService';
import { SegmentedArcGauge } from '../atmospheric/SegmentedArcGauge';
import { SegmentedMiniTicks } from '../atmospheric/SegmentedMiniTicks';
import {
  HIGH_LOAD_CONTEXT_LABEL,
  RECOMMENDATION_SHORT_HE,
  type TopReadySummary,
  isHighLoadLowReadiness,
} from './readinessCardData';
import { TACTILE_PRESS } from './surfaceStyles';

interface ReadinessTelemetryBlockProps {
  showReadinessBadge: boolean;
  trainingLoad: TrainingLoadResult | null;
  todayRecoveryLog: RecoveryLog | null;
  topReadySummary: TopReadySummary | null;
  showLogRecoveryPrompt: boolean;
  onLogRecovery?: () => void;
}

export const ReadinessTelemetryBlock = memo(function ReadinessTelemetryBlock({
  showReadinessBadge,
  trainingLoad,
  todayRecoveryLog,
  topReadySummary,
  showLogRecoveryPrompt,
  onLogRecovery,
}: ReadinessTelemetryBlockProps) {
  const showLoadContextChip = Boolean(trainingLoad && isHighLoadLowReadiness(trainingLoad));

  return (
    <div className="space-y-3">
      {showReadinessBadge && trainingLoad && (
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="atmo-pill px-2.5 py-1 text-xs">
              <Activity size={12} aria-hidden="true" />
              מוכנות
            </span>
            <span className="db-readiness-rec">
              {RECOMMENDATION_SHORT_HE[trainingLoad.recommendation]}
            </span>
          </div>

          <SegmentedArcGauge
            progress={trainingLoad.readinessScore}
            compact
            ariaLabel={`מוכנות ${trainingLoad.readinessScore} מתוך 100, ${RECOMMENDATION_SHORT_HE[trainingLoad.recommendation]}${showLoadContextChip ? `, ${HIGH_LOAD_CONTEXT_LABEL}` : ''}`}
            value={trainingLoad.readinessScore}
            sublabel={todayRecoveryLog ? 'מבוסס על דיווח היום' : 'מבוסס על הדיווח האחרון'}
          />

          {showLoadContextChip && (
            <div className="flex justify-center -mt-1">
              <span className="db-readiness-load-chip">{HIGH_LOAD_CONTEXT_LABEL}</span>
            </div>
          )}

          {todayRecoveryLog && (
            <fieldset className="atmo-kpi-tray border-0 m-0 p-0">
              <legend className="sr-only">מדדי התאוששות היום</legend>
              <div className="atmo-kpi-cell db-readiness-kpi-cell">
                <span className="db-readiness-kpi-label">שינה</span>
                <span className="db-readiness-kpi-value">
                  {todayRecoveryLog.sleepHours ? (
                    <>
                      <span dir="ltr" className="kinetic-number">
                        {todayRecoveryLog.sleepHours}
                      </span>
                      <span className="db-readiness-kpi-unit">שע׳</span>
                    </>
                  ) : (
                    <span dir="ltr" className="kinetic-number">
                      {todayRecoveryLog.sleepQuality}/5
                    </span>
                  )}
                </span>
                <SegmentedMiniTicks
                  count={10}
                  percent={
                    todayRecoveryLog.sleepHours
                      ? Math.min(100, Math.round((todayRecoveryLog.sleepHours / 8) * 100))
                      : Math.round(((todayRecoveryLog.sleepQuality - 1) / 4) * 100)
                  }
                  color="var(--atmo-water-accent)"
                />
              </div>

              <div className="atmo-kpi-cell db-readiness-kpi-cell">
                <span className="db-readiness-kpi-label">אנרגיה</span>
                <span dir="ltr" className="kinetic-number db-readiness-kpi-value">
                  {todayRecoveryLog.energyLevel}/5
                </span>
                <SegmentedMiniTicks
                  count={10}
                  percent={Math.round(((todayRecoveryLog.energyLevel - 1) / 4) * 100)}
                  color="var(--atmo-readiness-accent)"
                  delayMs={60}
                />
              </div>

              <div className="atmo-kpi-cell db-readiness-kpi-cell">
                <span className="db-readiness-kpi-label">רעננות</span>
                <span dir="ltr" className="kinetic-number db-readiness-kpi-value">
                  {todayRecoveryLog.sorenessLevel}/5
                </span>
                <SegmentedMiniTicks
                  count={10}
                  percent={Math.round(((todayRecoveryLog.sorenessLevel - 1) / 4) * 100)}
                  color="var(--atmo-rose-accent)"
                  delayMs={120}
                />
              </div>
            </fieldset>
          )}

          {todayRecoveryLog && onLogRecovery && (
            <button
              type="button"
              onClick={onLogRecovery}
              className={`db-readiness-update-btn w-full inline-flex items-center justify-center gap-1.5 px-3 rounded-full focus-ring ${TACTILE_PRESS} [@media(hover:hover)]:hover:border-[var(--color-border-strong)]`}
            >
              <SlidersHorizontal
                size={14}
                aria-hidden="true"
                className="shrink-0"
                style={{ color: 'var(--fs-accent-text)' }}
              />
              <span>עדכון מוכנות</span>
            </button>
          )}
        </div>
      )}

      {/* Glanceable Per-Muscle Readiness Summary Strip -> 1-tap to /progress?tab=recovery */}
      {topReadySummary && (
        <Link
          to="/progress?tab=recovery"
          aria-label={`התאוששות שרירים ${topReadySummary.score}%. ${topReadySummary.label}. למפת ההתאוששות`}
          className={`db-readiness-strip w-full flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-2xl focus-ring ${TACTILE_PRESS} [@media(hover:hover)]:hover:border-[var(--color-border-strong)]`}
        >
          <span className="inline-flex items-center gap-2 min-w-0 flex-1">
            <span
              aria-hidden="true"
              className={`db-readiness-strip-dot ${topReadySummary.low ? 'db-readiness-strip-dot--low' : ''}`}
            />
            <span className="truncate db-readiness-strip-label">{topReadySummary.label}</span>
          </span>
          <span className="inline-flex items-center gap-1 shrink-0">
            <span
              dir="ltr"
              className={`kinetic-number db-readiness-strip-score ${topReadySummary.low ? 'db-readiness-strip-score--low' : ''}`}
            >
              {topReadySummary.score}%
            </span>
            <ChevronLeft
              size={15}
              aria-hidden="true"
              className="ltr:rotate-180 shrink-0"
              style={{ color: 'var(--fs-muted)' }}
            />
          </span>
        </Link>
      )}

      {!showReadinessBadge && todayRecoveryLog && onLogRecovery && (
        <button
          type="button"
          onClick={onLogRecovery}
          className={`db-readiness-update-btn w-full inline-flex items-center justify-center gap-1.5 px-3 rounded-full focus-ring ${TACTILE_PRESS} [@media(hover:hover)]:hover:border-[var(--color-border-strong)]`}
        >
          <SlidersHorizontal
            size={14}
            aria-hidden="true"
            className="shrink-0"
            style={{ color: 'var(--fs-accent-text)' }}
          />
          <span>עדכון מוכנות</span>
        </button>
      )}

      {showLogRecoveryPrompt && onLogRecovery && (
        <button
          type="button"
          onClick={onLogRecovery}
          className={`db-readiness-log-btn w-full inline-flex items-center justify-between gap-2 px-3 py-2.5 rounded-2xl focus-ring ${TACTILE_PRESS} [@media(hover:hover)]:hover:border-[var(--color-border-strong)]`}
        >
          <span className="inline-flex items-center gap-2 min-w-0">
            <Heart
              size={15}
              aria-hidden="true"
              className="shrink-0"
              style={{ color: 'var(--fs-accent-text)' }}
            />
            <span className="truncate">דיווח מוכנות היום</span>
          </span>
          <ChevronLeft
            size={15}
            aria-hidden="true"
            className="ltr:rotate-180 shrink-0"
            style={{ color: 'var(--fs-muted)' }}
          />
        </button>
      )}
    </div>
  );
});
