import { Activity, Battery, Dumbbell, Heart, Moon, Plus, Wind } from 'lucide-react';
import { memo, useMemo, useRef } from 'react';
import { SegmentedArcGauge, SegmentedMiniTicks } from '../../../components/atmospheric';
import { MuscleRecoveryHeatmap } from '../../../components/fitness/MuscleRecoveryHeatmap';
import { VerdictLine, VerdictNumber } from '../../../components/insights/VerdictLine';
import { useCountUp } from '../../../hooks/useCountUp';
import { parseLocalDate } from '../../../services/analytics/shared';
import { getLegacyRecoveryScore } from '../../../services/bodyStatsService';
import type { RecoveryLog } from '../../../services/bodyStatsService';
import type { TrainingLoadResult } from '../../../services/trainingLoadService';
import type { WorkoutSession } from '../../../types';
import { type Zone, zoneColor } from '../../../utils/zoneColor';
import { ReadinessReadingCard } from '../components/ReadinessReadingCard';
import { SectionCard } from '../components/SectionCard';
import type { WeeklyRecoveryAverage } from '../types';

// Count-up for the recovery score, synced to the SVG ring draw (1.2s ease-out).
// Style-less: inherits the surrounding number treatment; snaps under reduced motion.
function ScoreCountUp({ value, color }: { value: number; color: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useCountUp(ref, value, { duration: 1.2 });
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

// 0–100 recovery score → zone for a plain-Hebrew, gender-safe takeaway.
const recoveryZone = (score: number): Zone =>
  score >= 70 ? 'good' : score >= 45 ? 'neutral' : 'attention';

const recoveryTakeaway = (score: number): string => {
  if (score >= 70) return ' — הגוף מוכן לאימון אינטנסיבי.';
  if (score >= 45) return ' — אפשר להתאמן, אך כדאי לשמור על עומס מתון.';
  return ' — שווה לתת לגוף עוד יום מנוחה לפני אימון כבד.';
};

/** Newest recovery log first: by calendar date, then by most recent write timestamp. */
export function compareRecoveryNewestFirst(a: RecoveryLog, b: RecoveryLog): number {
  return (
    b.date.slice(0, 10).localeCompare(a.date.slice(0, 10)) ||
    (b.updatedAt ?? b.createdAt ?? '').localeCompare(a.updatedAt ?? a.createdAt ?? '')
  );
}

/** Pick the single newest log regardless of input sort order (`history` arrives ascending). */
export function pickLatestRecoveryLog(history: readonly RecoveryLog[]): RecoveryLog | null {
  if (history.length === 0) return null;
  let newest = history[0]!;
  for (let i = 1; i < history.length; i++) {
    const candidate = history[i]!;
    if (compareRecoveryNewestFirst(candidate, newest) < 0) {
      newest = candidate;
    }
  }
  return newest;
}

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
  // Recovery history is loaded once by the parent's single data source and passed
  // down — the tab no longer fetches its own logs.
  history: RecoveryLog[];
  /** Deterministic engine reading over the same sessions + logs (see useProgressData). */
  trainingLoad: TrainingLoadResult;
  /** Optional completed sessions used to power the AI deload prescription sheet. */
  sessions?: WorkoutSession[];
  onAdd: () => void;
}) {
  const scorePct = recoveryScore ? recoveryScore.score : 0;
  const sortedHistory = useMemo(() => [...history].sort(compareRecoveryNewestFirst), [history]);
  const latestRecovery = todayRecovery ?? pickLatestRecoveryLog(history);

  return (
    <div className="space-y-4 lg:space-y-6">
      {/* Verdict line — recovery readiness leads, score tinted by its zone. */}
      {recoveryScore && (
        <VerdictLine kicker="מצב היום">
          ציון ההתאוששות שלכם עומד על{' '}
          <VerdictNumber value={recoveryScore.score} zone={recoveryZone(recoveryScore.score)} />
          {recoveryTakeaway(recoveryScore.score)}
        </VerdictLine>
      )}

      {/* Row 1: Recovery score + Readiness engine side-by-side on desktop */}
      <div className="space-y-4 lg:space-y-0 lg:grid lg:grid-cols-2 lg:gap-5 lg:items-start">
        {/* Recovery score — Atmospheric Deep-Teal Segmented Arc Hero Card */}
        <section data-atmo="readiness" className="atmo-hero-card" aria-label="ציון התאוששות">
          <div className="flex items-center justify-between gap-2 mb-2">
            <span className="atmo-pill">ציון התאוששות</span>
            <button
              type="button"
              onClick={onAdd}
              className="chip focus-ring active:scale-[0.98] motion-reduce:active:scale-100"
              style={{
                background: 'var(--atmo-control-bg)',
                border: '1px solid var(--atmo-control-border)',
                color: 'var(--fs-ink)',
                minHeight: 44,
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
                value={<ScoreCountUp value={recoveryScore.score} color="var(--fs-ink)" />}
                sublabel={recoveryScore.label}
              />

              <div
                className="atmo-kpi-tray atmo-kpi-tray--2x2 mt-3"
                role="group"
                aria-label="פירוט התאוששות"
              >
                <div className="atmo-kpi-cell">
                  <span style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--fs-muted)' }}>
                    שינה
                  </span>
                  <span
                    dir="ltr"
                    className="kinetic-number"
                    style={{
                      fontFamily: 'var(--font-display)',
                      fontWeight: 700,
                      fontSize: 16,
                      color: 'var(--fs-ink)',
                    }}
                  >
                    {todayRecovery?.sleepHours
                      ? `${todayRecovery.sleepHours}h`
                      : `${recoveryScore.sleepScore}%`}
                  </span>
                  <SegmentedMiniTicks
                    percent={recoveryScore.sleepScore}
                    color="var(--atmo-water-accent)"
                    delayMs={0}
                  />
                </div>
                <div className="atmo-kpi-cell">
                  <span style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--fs-muted)' }}>
                    אנרגיה
                  </span>
                  <span
                    dir="ltr"
                    className="kinetic-number"
                    style={{
                      fontFamily: 'var(--font-display)',
                      fontWeight: 700,
                      fontSize: 16,
                      color: 'var(--fs-ink)',
                    }}
                  >
                    {recoveryScore.energyScore}%
                  </span>
                  <SegmentedMiniTicks
                    percent={recoveryScore.energyScore}
                    color="var(--atmo-nutrition-accent)"
                    delayMs={70}
                  />
                </div>
                <div className="atmo-kpi-cell">
                  <span style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--fs-muted)' }}>
                    כאב שרירים
                  </span>
                  <span
                    dir="ltr"
                    className="kinetic-number"
                    style={{
                      fontFamily: 'var(--font-display)',
                      fontWeight: 700,
                      fontSize: 16,
                      color: 'var(--fs-ink)',
                    }}
                  >
                    {recoveryScore.sorenessScore}%
                  </span>
                  <SegmentedMiniTicks
                    percent={recoveryScore.sorenessScore}
                    color="var(--atmo-strength-accent)"
                    delayMs={140}
                  />
                </div>
                <div className="atmo-kpi-cell">
                  <span style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--fs-muted)' }}>
                    לחץ
                  </span>
                  <span
                    dir="ltr"
                    className="kinetic-number"
                    style={{
                      fontFamily: 'var(--font-display)',
                      fontWeight: 700,
                      fontSize: 16,
                      color: 'var(--fs-ink)',
                    }}
                  >
                    {recoveryScore.stressScore}%
                  </span>
                  <SegmentedMiniTicks
                    percent={recoveryScore.stressScore}
                    color="var(--atmo-readiness-accent)"
                    delayMs={210}
                  />
                </div>
              </div>

              {todayRecovery?.tightAreas && todayRecovery.tightAreas.length > 0 && (
                <div
                  className="pt-4 mt-3"
                  style={{ borderTop: '1px solid var(--atmo-tray-divider)' }}
                >
                  <p className="text-[11px]" style={{ color: 'var(--fs-muted)', marginBottom: 8 }}>
                    אזורים תפוסים
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {todayRecovery.tightAreas.map((area) => (
                      <span
                        key={area}
                        style={{
                          padding: '4px 10px',
                          borderRadius: '9999px',
                          fontSize: 11,
                          fontWeight: 600,
                          background: 'var(--atmo-control-bg)',
                          color: 'var(--fs-ink)',
                          border: '1px solid var(--atmo-control-border)',
                        }}
                      >
                        {area}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="flex flex-col items-center py-8 text-center gap-3">
              <Heart size={30} style={{ color: 'var(--atmo-text)' }} aria-hidden="true" />
              <p style={{ fontSize: 13, color: 'var(--fs-muted)' }}>
                עדיין לא דיווחתם על ההתאוששות שלכם
              </p>
              <button
                type="button"
                onClick={onAdd}
                className="atmo-primary-cta focus-ring"
                style={{ maxWidth: 220, minHeight: 44, fontSize: 14 }}
              >
                התחלת דיווח
              </button>
            </div>
          )}
        </section>

        {/* What the recovery log actually changed — the deterministic engine
          reading (trainingLoadService), rendered directly and hedged by its own
          data-sufficiency flags. Sits right BELOW the log it is derived from. */}
        <ReadinessReadingCard
          load={trainingLoad}
          sessions={sessions}
          latestRecovery={latestRecovery}
        />
      </div>

      {/* Per-muscle anatomical recovery & fatigue heatmap */}
      <MuscleRecoveryHeatmap sessions={sessions} />

      {/* Row 2: Weekly avg + History side-by-side on desktop */}
      <div className="space-y-4 lg:space-y-0 lg:grid lg:grid-cols-2 lg:gap-5 lg:items-start">
        {/* Weekly avg */}
        {weeklyRecovery.avgScore > 0 && (
          <SectionCard style={{ padding: 20 }}>
            <h3
              className="section-title mb-4 flex items-center gap-2"
              style={{
                fontFamily: 'var(--font-mono)',
                fontSize: 10,
                letterSpacing: '-0.01em',
                color: 'var(--fs-muted)',
              }}
            >
              <Activity size={14} aria-hidden="true" />
              ממוצע שבועי
            </h3>
            {/* 2×2 strip (CSS .data-strip), value-as-anchor. Icon colors are
              semantic: sleep=accent, soreness=warn, energy/stress=neutral —
              never lime (--fs-signal is PR-celebration only). On very narrow
              screens it collapses to a single readable column. */}
            <div
              className="data-strip"
              style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(132px, 1fr))' }}
            >
              <div>
                <div className="flex items-center gap-2 mb-1">
                  <Moon size={12} style={{ color: 'var(--fs-accent-text)' }} aria-hidden="true" />
                  <span className="eyebrow">שינה</span>
                </div>
                <div className="val">
                  {weeklyRecovery.avgSleep}
                  <em>שע׳</em>
                </div>
                <div className="lbl">שינה ממוצעת</div>
              </div>
              <div>
                <div className="flex items-center gap-2 mb-1">
                  <Battery size={12} style={{ color: zoneColor('neutral') }} aria-hidden="true" />
                  <span className="eyebrow">אנרגיה</span>
                </div>
                <div className="val">
                  {weeklyRecovery.avgEnergy}
                  <em>/5</em>
                </div>
                <div className="lbl">אנרגיה ממוצעת</div>
              </div>
              <div>
                <div className="flex items-center gap-2 mb-1">
                  <Dumbbell size={12} style={{ color: 'var(--fs-warn)' }} aria-hidden="true" />
                  <span className="eyebrow">כאבי שרירים</span>
                </div>
                <div className="val">
                  {weeklyRecovery.avgSoreness}
                  <em>/5</em>
                </div>
                <div className="lbl">תחושת כאב</div>
              </div>
              <div>
                <div className="flex items-center gap-2 mb-1">
                  <Wind size={12} style={{ color: zoneColor('neutral') }} aria-hidden="true" />
                  <span className="eyebrow">לחץ</span>
                </div>
                <div className="val">
                  {weeklyRecovery.avgStress}
                  <em>/5</em>
                </div>
                <div className="lbl">רמת לחץ</div>
              </div>
            </div>
          </SectionCard>
        )}

        {/* History */}
        {history.length > 0 && (
          <SectionCard style={{ padding: 20 }}>
            <h3
              className="section-title mb-3"
              style={{
                fontFamily: 'var(--font-mono)',
                fontSize: 10,
                letterSpacing: '-0.01em',
                color: 'var(--fs-muted)',
              }}
            >
              היסטוריית התאוששות
            </h3>
            <div className="space-y-1">
              {sortedHistory.slice(0, 7).map((log) => {
                const score = getLegacyRecoveryScore(log);
                return (
                  <div
                    key={log.id}
                    className="flex items-center justify-between py-2.5"
                    style={{ borderBottom: '1px solid var(--fs-surface-2)' }}
                  >
                    <span style={{ color: 'var(--fs-muted)', fontSize: 13 }}>
                      {parseLocalDate(log.date.slice(0, 10)).toLocaleDateString('he-IL', {
                        day: 'numeric',
                        month: 'short',
                      })}
                    </span>
                    <div className="flex items-center gap-2">
                      <span style={{ fontSize: 11, fontWeight: 500, color: score.color }}>
                        {score.label}
                      </span>
                      <div
                        className="w-8 h-8 rounded-full flex items-center justify-center font-bold text-[13px] kinetic-number"
                        dir="ltr"
                        style={{
                          backgroundColor: `color-mix(in srgb, ${score.color} 12%, transparent)`,
                          color: score.color,
                        }}
                      >
                        {score.score}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </SectionCard>
        )}
      </div>
    </div>
  );
});
