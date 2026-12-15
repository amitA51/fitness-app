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
      {/* Verdict line — recovery readiness leads, score tinted by high-contrast zone. */}
      {recoveryScore && (
        <VerdictLine kicker="מצב היום">
          ציון ההתאוששות שלכם עומד על{' '}
          {recoveryZone(recoveryScore.score) === 'neutral' ? (
            <span
              dir="ltr"
              className="kinetic-number"
              style={{ fontWeight: 700, color: 'var(--fs-ink)' }}
            >
              {recoveryScore.score}
            </span>
          ) : (
            <VerdictNumber value={recoveryScore.score} zone={recoveryZone(recoveryScore.score)} />
          )}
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
                <div className="atmo-kpi-cell" style={{ paddingInline: 14 }}>
                  <span style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--fs-muted)' }}>
                    שינה
                  </span>
                  {todayRecovery?.sleepHours ? (
                    <div className="inline-flex items-baseline self-start" style={{ gap: 4 }}>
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
                        {todayRecovery.sleepHours}
                      </span>
                      <span style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--fs-muted)' }}>
                        {' '}
                        שע׳
                      </span>
                    </div>
                  ) : (
                    <span
                      dir="ltr"
                      className="kinetic-number self-start"
                      style={{
                        fontFamily: 'var(--font-display)',
                        fontWeight: 700,
                        fontSize: 16,
                        color: 'var(--fs-ink)',
                      }}
                    >
                      {recoveryScore.sleepScore}%
                    </span>
                  )}
                  <div className="pt-0.5">
                    <SegmentedMiniTicks
                      percent={recoveryScore.sleepScore}
                      color="var(--atmo-water-accent)"
                      delayMs={0}
                    />
                  </div>
                </div>
                <div className="atmo-kpi-cell" style={{ paddingInline: 14 }}>
                  <span style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--fs-muted)' }}>
                    אנרגיה
                  </span>
                  <span
                    dir="ltr"
                    className="kinetic-number self-start"
                    style={{
                      fontFamily: 'var(--font-display)',
                      fontWeight: 700,
                      fontSize: 16,
                      color: 'var(--fs-ink)',
                    }}
                  >
                    {recoveryScore.energyScore}%
                  </span>
                  <div className="pt-0.5">
                    <SegmentedMiniTicks
                      percent={recoveryScore.energyScore}
                      color="var(--atmo-nutrition-accent)"
                      delayMs={70}
                    />
                  </div>
                </div>
                <div className="atmo-kpi-cell" style={{ paddingInline: 14 }}>
                  <span style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--fs-muted)' }}>
                    כאב שרירים
                  </span>
                  <span
                    dir="ltr"
                    className="kinetic-number self-start"
                    style={{
                      fontFamily: 'var(--font-display)',
                      fontWeight: 700,
                      fontSize: 16,
                      color: 'var(--fs-ink)',
                    }}
                  >
                    {recoveryScore.sorenessScore}%
                  </span>
                  <div className="pt-0.5">
                    <SegmentedMiniTicks
                      percent={recoveryScore.sorenessScore}
                      color="var(--atmo-strength-accent)"
                      delayMs={140}
                    />
                  </div>
                </div>
                <div className="atmo-kpi-cell" style={{ paddingInline: 14 }}>
                  <span style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--fs-muted)' }}>
                    לחץ
                  </span>
                  <span
                    dir="ltr"
                    className="kinetic-number self-start"
                    style={{
                      fontFamily: 'var(--font-display)',
                      fontWeight: 700,
                      fontSize: 16,
                      color: 'var(--fs-ink)',
                    }}
                  >
                    {recoveryScore.stressScore}%
                  </span>
                  <div className="pt-0.5">
                    <SegmentedMiniTicks
                      percent={recoveryScore.stressScore}
                      color="var(--atmo-readiness-accent)"
                      delayMs={210}
                    />
                  </div>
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
                fontFamily: 'var(--font-body)',
                fontSize: 12,
                fontWeight: 700,
                color: 'var(--fs-muted)',
              }}
            >
              <Activity size={14} style={{ color: 'var(--fs-accent-text)' }} aria-hidden="true" />
              ממוצע שבועי
            </h3>
            {/* 2×2 strip (CSS .data-strip), value-as-anchor. Icon colors are
              semantic: sleep=accent, soreness=warn, energy/stress=neutral —
              never lime (--fs-signal is PR-celebration only). On very narrow
              screens it collapses to a single readable column. */}
            <div className="grid grid-cols-2 gap-2.5">
              <div
                className="min-w-0 rounded-xl p-3"
                style={{
                  background: 'var(--fs-surface-2)',
                  border: '1px solid var(--color-border)',
                }}
              >
                <div className="flex items-center gap-1.5 mb-1.5">
                  <Moon size={12} style={{ color: 'var(--fs-accent-text)' }} aria-hidden="true" />
                  <span style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--fs-muted)' }}>
                    שינה
                  </span>
                </div>
                <div className="flex items-baseline gap-1">
                  <span
                    dir="ltr"
                    className="kinetic-number"
                    style={{
                      fontFamily: 'var(--font-display)',
                      fontWeight: 700,
                      fontSize: 24,
                      lineHeight: 1.05,
                      color: 'var(--fs-ink)',
                    }}
                  >
                    {weeklyRecovery.avgSleep}
                  </span>
                  <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--fs-muted)' }}>
                    שע׳
                  </span>
                </div>
                <div style={{ fontSize: 11, color: 'var(--fs-muted)', marginTop: 2 }}>
                  שינה ממוצעת
                </div>
              </div>

              <div
                className="min-w-0 rounded-xl p-3"
                style={{
                  background: 'var(--fs-surface-2)',
                  border: '1px solid var(--color-border)',
                }}
              >
                <div className="flex items-center gap-1.5 mb-1.5">
                  <Battery size={12} style={{ color: zoneColor('neutral') }} aria-hidden="true" />
                  <span style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--fs-muted)' }}>
                    אנרגיה
                  </span>
                </div>
                <div dir="ltr" className="inline-flex items-baseline gap-0.5">
                  <span
                    className="kinetic-number"
                    style={{
                      fontFamily: 'var(--font-display)',
                      fontWeight: 700,
                      fontSize: 24,
                      lineHeight: 1.05,
                      color: 'var(--fs-ink)',
                    }}
                  >
                    {weeklyRecovery.avgEnergy}
                  </span>
                  <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--fs-muted)' }}>
                    /5
                  </span>
                </div>
                <div style={{ fontSize: 11, color: 'var(--fs-muted)', marginTop: 2 }}>
                  אנרגיה ממוצעת
                </div>
              </div>

              <div
                className="min-w-0 rounded-xl p-3"
                style={{
                  background: 'var(--fs-surface-2)',
                  border: '1px solid var(--color-border)',
                }}
              >
                <div className="flex items-center gap-1.5 mb-1.5">
                  <Dumbbell
                    size={12}
                    style={{ color: 'var(--atmo-strength-text)' }}
                    aria-hidden="true"
                  />
                  <span style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--fs-muted)' }}>
                    כאבי שרירים
                  </span>
                </div>
                <div dir="ltr" className="inline-flex items-baseline gap-0.5">
                  <span
                    className="kinetic-number"
                    style={{
                      fontFamily: 'var(--font-display)',
                      fontWeight: 700,
                      fontSize: 24,
                      lineHeight: 1.05,
                      color: 'var(--fs-ink)',
                    }}
                  >
                    {weeklyRecovery.avgSoreness}
                  </span>
                  <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--fs-muted)' }}>
                    /5
                  </span>
                </div>
                <div style={{ fontSize: 11, color: 'var(--fs-muted)', marginTop: 2 }}>
                  תחושת כאב
                </div>
              </div>

              <div
                className="min-w-0 rounded-xl p-3"
                style={{
                  background: 'var(--fs-surface-2)',
                  border: '1px solid var(--color-border)',
                }}
              >
                <div className="flex items-center gap-1.5 mb-1.5">
                  <Wind size={12} style={{ color: zoneColor('neutral') }} aria-hidden="true" />
                  <span style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--fs-muted)' }}>
                    לחץ
                  </span>
                </div>
                <div dir="ltr" className="inline-flex items-baseline gap-0.5">
                  <span
                    className="kinetic-number"
                    style={{
                      fontFamily: 'var(--font-display)',
                      fontWeight: 700,
                      fontSize: 24,
                      lineHeight: 1.05,
                      color: 'var(--fs-ink)',
                    }}
                  >
                    {weeklyRecovery.avgStress}
                  </span>
                  <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--fs-muted)' }}>
                    /5
                  </span>
                </div>
                <div style={{ fontSize: 11, color: 'var(--fs-muted)', marginTop: 2 }}>רמת לחץ</div>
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
                fontFamily: 'var(--font-body)',
                fontSize: 12,
                fontWeight: 700,
                color: 'var(--fs-muted)',
              }}
            >
              היסטוריית התאוששות
            </h3>
            <div className="space-y-2">
              {sortedHistory.slice(0, 7).map((log) => {
                const score = getLegacyRecoveryScore(log);
                return (
                  <div
                    key={log.id}
                    className="flex items-center justify-between px-3 py-2.5 rounded-xl"
                    style={{
                      background: 'var(--fs-surface-2)',
                      border: '1px solid var(--color-border)',
                    }}
                  >
                    <span style={{ color: 'var(--fs-ink)', fontSize: 13, fontWeight: 600 }}>
                      {parseLocalDate(log.date.slice(0, 10)).toLocaleDateString('he-IL', {
                        day: 'numeric',
                        month: 'short',
                      })}
                    </span>
                    <div className="flex items-center gap-2.5">
                      <span
                        style={{
                          fontSize: 11.5,
                          fontWeight: 600,
                          color: 'var(--fs-muted)',
                        }}
                      >
                        {score.label}
                      </span>
                      <div
                        className="w-8 h-8 rounded-full flex items-center justify-center font-bold text-[13px] kinetic-number"
                        dir="ltr"
                        style={{
                          backgroundColor: `color-mix(in srgb, ${score.color} 18%, var(--fs-surface))`,
                          border: `1.5px solid color-mix(in srgb, ${score.color} 55%, var(--color-border))`,
                          color: 'var(--fs-ink)',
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
