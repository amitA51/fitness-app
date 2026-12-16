import { Heart, Plus } from 'lucide-react';
import { memo, useMemo, useRef } from 'react';
import { SegmentedArcGauge } from '../../../components/atmospheric/SegmentedArcGauge';
import { SegmentedMiniTicks } from '../../../components/atmospheric/SegmentedMiniTicks';
import { MuscleRecoveryHeatmap } from '../../../components/fitness/MuscleRecoveryHeatmap';
import { VerdictLine, VerdictNumber } from '../../../components/insights/VerdictLine';
import { useCountUp } from '../../../hooks/useCountUp';
import type { RecoveryLog, getLegacyRecoveryScore } from '../../../services/bodyStatsService';
import type { TrainingLoadResult } from '../../../services/trainingLoadService';
import type { WorkoutSession } from '../../../types';
import type { Zone } from '../../../utils/zoneColor';
import { DeloadAdvisorCard } from '../components/DeloadAdvisorCard';
import { ReadinessReadingCard } from '../components/ReadinessReadingCard';
import '../progress.css';
import type { WeeklyRecoveryAverage } from '../types';
import { RecoveryHistoryCard, RecoveryWeeklyAvgCard } from './RecoverySubCards';
import {
  compareRecoveryNewestFirst,
  pickLatestRecoveryLog,
  recoveryGaugeLabel,
} from './recoveryHelpers';

function ScoreCountUp({ value, color }: { value: number; color: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useCountUp(ref, value, { duration: 0.22 });
  return (
    <div
      ref={ref}
      className="text-3xl font-black leading-none kinetic-number"
      dir="ltr"
      style={{ color }}
    >
      {value}
    </div>
  );
}

const recoveryZone = (score: number): Zone =>
  score >= 70 ? 'good' : score >= 45 ? 'neutral' : 'attention';

const recoveryTakeaway = (score: number): string => {
  if (score >= 70) return ', הגוף מוכן לאימון אינטנסיבי.';
  if (score >= 45) return ', אפשר להתאמן, אך כדאי לשמור על עומס מתון.';
  return ', שווה לתת לגוף עוד יום מנוחה לפני אימון כבד.';
};

export const RecoveryTab = memo(function RecoveryTab({
  todayRecovery,
  recoveryScore,
  weeklyRecovery,
  history,
  trainingLoad,
  sessions,
  onAdd,
}: {
  todayRecovery: RecoveryLog | null;
  recoveryScore: ReturnType<typeof getLegacyRecoveryScore> | null;
  weeklyRecovery: WeeklyRecoveryAverage;
  history: RecoveryLog[];
  trainingLoad: TrainingLoadResult;
  sessions?: WorkoutSession[];
  onAdd: () => void;
}) {
  const scorePct = recoveryScore ? recoveryScore.score : 0;
  const sortedHistory = useMemo(() => history.slice().sort(compareRecoveryNewestFirst), [history]);
  const latestRecovery = todayRecovery ?? pickLatestRecoveryLog(history);

  const gaugeValue = useMemo(
    () =>
      recoveryScore ? <ScoreCountUp value={recoveryScore.score} color="var(--fs-ink)" /> : null,
    [recoveryScore]
  );

  return (
    <div className="flex flex-col gap-4 lg:gap-6">
      {recoveryScore && (
        <VerdictLine kicker="מצב היום">
          ציון ההתאוששות שלכם עומד על{' '}
          {recoveryZone(recoveryScore.score) === 'neutral' ? (
            <span dir="ltr" className="kinetic-number font-bold text-[var(--fs-ink)]">
              {recoveryScore.score}
            </span>
          ) : (
            <VerdictNumber value={recoveryScore.score} zone={recoveryZone(recoveryScore.score)} />
          )}
          {recoveryTakeaway(recoveryScore.score)}
        </VerdictLine>
      )}

      {/* Row 1: Recovery score + Readiness engine side-by-side on desktop */}
      <div className="flex flex-col gap-4 lg:grid lg:grid-cols-2 lg:gap-5 lg:items-start">
        <section data-atmo="readiness" className="atmo-hero-card" aria-label="ציון התאוששות">
          <div className="flex items-center justify-between gap-2 mb-2">
            <span className="atmo-pill">ציון התאוששות</span>
            <button
              type="button"
              onClick={onAdd}
              className="chip focus-ring min-h-[44px] active:scale-[0.98] motion-reduce:active:scale-100"
              style={{
                background: 'var(--atmo-control-bg)',
                border: '1px solid var(--atmo-control-border)',
                color: 'var(--fs-ink)',
              }}
            >
              <Plus size={13} aria-hidden="true" />
              עדכון
            </button>
          </div>

          {recoveryScore ? (
            <div>
              <SegmentedArcGauge
                progress={scorePct}
                ariaLabel={`ציון התאוששות: ${scorePct}%`}
                value={gaugeValue}
                sublabel={recoveryGaugeLabel(recoveryScore.score)}
              />

              <fieldset
                className="atmo-kpi-tray atmo-kpi-tray--2x2 mt-3 pg-fieldset-reset pg-recovery-tray"
                aria-label="פירוט התאוששות"
              >
                <div className="atmo-kpi-cell px-3.5">
                  <span className="pg-readiness-label">שינה</span>
                  {todayRecovery?.sleepHours ? (
                    <div dir="rtl" className="inline-flex items-baseline gap-1 self-start">
                      <span dir="ltr" className="kinetic-number pg-readiness-val">
                        {todayRecovery.sleepHours}
                      </span>
                      <span className="pg-readiness-unit"> שע׳</span>
                    </div>
                  ) : (
                    <span dir="ltr" className="kinetic-number self-start pg-readiness-val">
                      {recoveryScore.sleepScore}%
                    </span>
                  )}
                  <div className="pt-0.5 pg-tick-meter">
                    <SegmentedMiniTicks
                      percent={recoveryScore.sleepScore}
                      color="var(--pg-tick-sleep)"
                      delayMs={0}
                    />
                  </div>
                </div>
                <div className="atmo-kpi-cell px-3.5">
                  <span className="pg-readiness-label">אנרגיה</span>
                  <span dir="ltr" className="kinetic-number self-start pg-readiness-val">
                    {recoveryScore.energyScore}%
                  </span>
                  <div className="pt-0.5 pg-tick-meter">
                    <SegmentedMiniTicks
                      percent={recoveryScore.energyScore}
                      color="var(--pg-tick-energy)"
                      delayMs={0}
                    />
                  </div>
                </div>
                <div className="atmo-kpi-cell px-3.5">
                  <span className="pg-readiness-label">כאב שרירים</span>
                  <span dir="ltr" className="kinetic-number self-start pg-readiness-val">
                    {recoveryScore.sorenessScore}%
                  </span>
                  <div className="pt-0.5 pg-tick-meter">
                    <SegmentedMiniTicks
                      percent={recoveryScore.sorenessScore}
                      color="var(--pg-tick-soreness)"
                      delayMs={0}
                    />
                  </div>
                </div>
                <div className="atmo-kpi-cell px-3.5">
                  <span className="pg-readiness-label">לחץ</span>
                  <span dir="ltr" className="kinetic-number self-start pg-readiness-val">
                    {recoveryScore.stressScore}%
                  </span>
                  <div className="pt-0.5 pg-tick-meter">
                    <SegmentedMiniTicks
                      percent={recoveryScore.stressScore}
                      color="var(--pg-tick-stress)"
                      delayMs={0}
                    />
                  </div>
                </div>
              </fieldset>

              {todayRecovery?.tightAreas && todayRecovery.tightAreas.length > 0 && (
                <div className="pt-4 mt-3 border-t border-[var(--atmo-tray-divider)]">
                  <p className="text-xs text-[var(--fs-muted)] mb-2 mt-0">אזורים תפוסים</p>
                  <div className="flex flex-wrap gap-2">
                    {todayRecovery.tightAreas.map((area) => (
                      <span key={area} className="pg-tight-pill">
                        {area}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="flex flex-col items-center py-8 text-center gap-3">
              <Heart size={30} className="text-[var(--atmo-text)]" aria-hidden="true" />
              <p className="text-[13px] text-[var(--fs-muted)] m-0">
                עדיין לא דיווחתם על ההתאוששות שלכם
              </p>
              <button
                type="button"
                onClick={onAdd}
                className="atmo-primary-cta focus-ring max-w-[220px] min-h-[44px] text-sm"
              >
                התחלת דיווח
              </button>
            </div>
          )}
        </section>

        <ReadinessReadingCard
          load={trainingLoad}
          sessions={sessions}
          latestRecovery={latestRecovery}
        />
      </div>

      {/* Smart Deload & Fatigue Advisor */}
      <DeloadAdvisorCard
        sessions={sessions ?? []}
        trainingLoad={trainingLoad}
        recoveryHistory={history}
      />

      {/* Per-muscle anatomical recovery & fatigue heatmap */}
      <MuscleRecoveryHeatmap sessions={sessions} />

      {/* Row 2: Weekly avg + History side-by-side on desktop */}
      <div className="flex flex-col gap-4 lg:grid lg:grid-cols-2 lg:gap-5 lg:items-start">
        <RecoveryWeeklyAvgCard weeklyRecovery={weeklyRecovery} />
        <RecoveryHistoryCard sortedHistory={sortedHistory} />
      </div>
    </div>
  );
});
