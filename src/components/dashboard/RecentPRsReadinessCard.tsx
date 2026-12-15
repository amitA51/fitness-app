import { Activity, ChevronLeft, Clock, Heart, ShieldCheck, Trophy } from 'lucide-react';
import { memo, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { translateMuscle } from '../../constants/muscleNames';
import type { MuscleGroupLastTrained } from '../../hooks/fitness/insightsAggregator';
import { computeMuscleRecovery } from '../../services/analytics/muscleRecovery';
import type { RecoveryLog } from '../../services/bodyStatsService';
import type {
  TrainingLoadRecommendation,
  TrainingLoadResult,
} from '../../services/trainingLoadService';
import type { PersonalRecord, WorkoutSession } from '../../types';
import { SegmentedArcGauge, SegmentedMiniTicks } from '../atmospheric';
import { displayExerciseName } from './homeStats';
import { DASHBOARD_SURFACE_CARD, TACTILE_PRESS } from './surfaceStyles';

const RECOMMENDATION_SHORT_HE: Record<TrainingLoadRecommendation, string> = {
  push: 'מוכנים להעלות עומס',
  maintain: 'מוכנים לשמור על הקצב',
  deload: 'מומלץ עומס קל יותר',
  rest: 'מומלץ יום מנוחה',
};

interface RecentPRsReadinessCardProps {
  allPRs: PersonalRecord[];
  muscleGroups: MuscleGroupLastTrained[];
  /** Completed workout sessions used to derive the live per-muscle recovery strip. */
  completedSessions?: WorkoutSession[];
  onOpenStrength: () => void;
  /** Deterministic training-load reading computed from local sessions + recovery logs. */
  trainingLoad?: TrainingLoadResult | null;
  /** Today's recovery log when already recorded. */
  todayRecoveryLog?: RecoveryLog | null;
  /** 1-tap trigger to open the recovery check-in modal directly from Home. */
  onLogRecovery?: () => void;
}

/**
 * Unified Dashboard card for daily readiness, glanceable per-muscle recovery
 * summary (1-tap jump to `/progress?tab=recovery`), genuine PR celebrations
 * (`--fs-signal` lime reserved strictly for real PR badges), and 1-tap muscle
 * template deep links (`/templates?muscle=...`).
 *
 * Container nesting stays <= 2 levels: the card shell itself carries the
 * atmospheric glow when readiness is active, with recessed trays/rows inside.
 */
export const RecentPRsReadinessCard = memo(function RecentPRsReadinessCard({
  allPRs,
  muscleGroups,
  completedSessions,
  onOpenStrength,
  trainingLoad = null,
  todayRecoveryLog = null,
  onLogRecovery,
}: RecentPRsReadinessCardProps) {
  const muscleRecovery = useMemo(
    () =>
      completedSessions && completedSessions.length > 0
        ? computeMuscleRecovery(completedSessions)
        : null,
    [completedSessions]
  );

  const topReadySummary = useMemo(() => {
    if (!muscleRecovery) return null;
    const names = muscleRecovery.readyToTrain.slice(0, 3).map((m) => m.nameHe);
    return {
      names,
      label:
        names.length > 0 ? `מוכנים היום: ${names.join(' · ')}` : 'מוכנות שרירים · יום התאוששות',
      score: muscleRecovery.overallScore,
      low: muscleRecovery.overallScore < 55,
    };
  }, [muscleRecovery]);

  const topPRs = useMemo(() => {
    const sorted = [...allPRs].sort((a, b) => {
      const timeDiff = new Date(b.date).getTime() - new Date(a.date).getTime();
      if (timeDiff !== 0) return timeDiff;
      return b.weight - a.weight;
    });
    const seen = new Set<string>();
    const unique: PersonalRecord[] = [];
    for (const pr of sorted) {
      const key = displayExerciseName(pr.exerciseName).toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      unique.push(pr);
      if (unique.length >= 2) break;
    }
    return unique;
  }, [allPRs]);

  const { readyMuscles, recoveringMuscles } = useMemo(() => {
    const seenReady = new Set<string>();
    const ready: { label: string; daysSince: number }[] = [];
    const sortedDesc = [...muscleGroups].sort((a, b) => b.daysSince - a.daysSince);
    for (const mg of sortedDesc) {
      if (mg.daysSince < 3) continue;
      const label = translateMuscle(mg.muscle);
      if (label === 'קרדיו' || label === 'אחר' || seenReady.has(label)) continue;
      seenReady.add(label);
      ready.push({ label, daysSince: mg.daysSince });
      if (ready.length >= 4) break;
    }

    const seenRecovering = new Set<string>();
    const recovering: { label: string; daysSince: number }[] = [];
    const sortedAsc = [...muscleGroups].sort((a, b) => a.daysSince - b.daysSince);
    for (const mg of sortedAsc) {
      if (mg.daysSince < 0 || mg.daysSince > 1) continue;
      const label = translateMuscle(mg.muscle);
      if (
        label === 'קרדיו' ||
        label === 'אחר' ||
        seenReady.has(label) ||
        seenRecovering.has(label)
      ) {
        continue;
      }
      seenRecovering.add(label);
      recovering.push({ label, daysSince: mg.daysSince });
      if (recovering.length >= 4) break;
    }

    return { readyMuscles: ready, recoveringMuscles: recovering };
  }, [muscleGroups]);

  const showReadinessBadge = Boolean(trainingLoad?.hasRecoveryData);
  const showLogRecoveryPrompt = !todayRecoveryLog && Boolean(onLogRecovery);
  const hasReadinessSection = showReadinessBadge || showLogRecoveryPrompt;
  const hasMusclesSection = readyMuscles.length > 0 || recoveringMuscles.length > 0;
  const hasTopBlock = hasReadinessSection || Boolean(topReadySummary);

  if (!hasTopBlock && topPRs.length === 0 && !hasMusclesSection) return null;

  const isLowReadiness =
    trainingLoad?.recommendation === 'rest' || trainingLoad?.recommendation === 'deload';

  return (
    <section
      aria-label="מוכנות יומית, שיאים ומוכנות שרירים"
      data-atmo={showReadinessBadge ? (isLowReadiness ? 'strength' : 'readiness') : undefined}
      className={
        showReadinessBadge ? 'atmo-hero-card space-y-4' : `${DASHBOARD_SURFACE_CARD} space-y-4`
      }
      style={showReadinessBadge ? undefined : { padding: 18 }}
    >
      {hasTopBlock && (
        <div className="space-y-3">
          {showReadinessBadge && trainingLoad && (
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="atmo-pill" style={{ padding: '4px 10px', fontSize: 12 }}>
                  <Activity size={12} aria-hidden="true" />
                  מוכנות
                </span>
                <span
                  style={{
                    fontFamily: 'var(--font-body)',
                    fontSize: 12,
                    fontWeight: 600,
                    color: 'var(--atmo-text)',
                  }}
                >
                  {RECOMMENDATION_SHORT_HE[trainingLoad.recommendation]}
                </span>
              </div>

              <SegmentedArcGauge
                progress={trainingLoad.readinessScore}
                compact
                ariaLabel={`מוכנות ${trainingLoad.readinessScore} מתוך 100 — ${RECOMMENDATION_SHORT_HE[trainingLoad.recommendation]}`}
                value={trainingLoad.readinessScore}
                sublabel={todayRecoveryLog ? 'מבוסס על דיווח היום' : 'מבוסס על הדיווח האחרון'}
              />

              {todayRecoveryLog && (
                <div className="atmo-kpi-tray" role="group" aria-label="מדדי התאוששות היום">
                  <div className="atmo-kpi-cell" style={{ padding: '10px 8px' }}>
                    <span style={{ fontSize: 11, fontWeight: 600, color: 'var(--fs-muted)' }}>
                      שינה
                    </span>
                    <span
                      style={{
                        display: 'inline-flex',
                        alignItems: 'baseline',
                        gap: 3,
                        fontFamily: 'var(--font-display)',
                        fontWeight: 700,
                        fontSize: 14.5,
                        color: 'var(--fs-ink)',
                        lineHeight: 1.15,
                      }}
                    >
                      {todayRecoveryLog.sleepHours ? (
                        <>
                          <span dir="ltr" className="kinetic-number">
                            {todayRecoveryLog.sleepHours}
                          </span>
                          <span
                            style={{
                              fontFamily: 'var(--font-body)',
                              fontSize: 11,
                              fontWeight: 600,
                              color: 'var(--fs-muted)',
                            }}
                          >
                            שע׳
                          </span>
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
                  <div className="atmo-kpi-cell" style={{ padding: '10px 8px' }}>
                    <span style={{ fontSize: 11, fontWeight: 600, color: 'var(--fs-muted)' }}>
                      אנרגיה
                    </span>
                    <span
                      dir="ltr"
                      className="kinetic-number"
                      style={{
                        fontFamily: 'var(--font-display)',
                        fontWeight: 700,
                        fontSize: 14.5,
                        color: 'var(--fs-ink)',
                        lineHeight: 1.15,
                      }}
                    >
                      {todayRecoveryLog.energyLevel}/5
                    </span>
                    <SegmentedMiniTicks
                      count={10}
                      percent={Math.round(((todayRecoveryLog.energyLevel - 1) / 4) * 100)}
                      color="var(--atmo-readiness-accent)"
                      delayMs={60}
                    />
                  </div>
                  <div className="atmo-kpi-cell" style={{ padding: '10px 8px' }}>
                    <span style={{ fontSize: 11, fontWeight: 600, color: 'var(--fs-muted)' }}>
                      רעננות
                    </span>
                    <span
                      dir="ltr"
                      className="kinetic-number"
                      style={{
                        fontFamily: 'var(--font-display)',
                        fontWeight: 700,
                        fontSize: 14.5,
                        color: 'var(--fs-ink)',
                        lineHeight: 1.15,
                      }}
                    >
                      {todayRecoveryLog.sorenessLevel}/5
                    </span>
                    <SegmentedMiniTicks
                      count={10}
                      percent={Math.round(((todayRecoveryLog.sorenessLevel - 1) / 4) * 100)}
                      color="var(--atmo-rose-accent)"
                      delayMs={120}
                    />
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Glanceable Per-Muscle Readiness Summary Strip -> 1-tap to /progress?tab=recovery */}
          {topReadySummary && (
            <Link
              to="/progress?tab=recovery"
              aria-label={`התאוששות שרירים ${topReadySummary.score}%. ${topReadySummary.label}. למפת ההתאוששות`}
              className={`w-full flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-2xl focus-ring ${TACTILE_PRESS} [@media(hover:hover)]:hover:border-[var(--color-border-strong)]`}
              style={{
                minHeight: 44,
                background: 'color-mix(in srgb, var(--fs-accent) 10%, var(--fs-surface-2))',
                border: '1px solid color-mix(in srgb, var(--fs-accent) 26%, var(--color-border))',
                color: 'var(--fs-ink)',
                textDecoration: 'none',
              }}
            >
              <span className="inline-flex items-center gap-2 min-w-0 flex-1">
                <span
                  aria-hidden="true"
                  style={{
                    width: 8,
                    height: 8,
                    borderRadius: 9999,
                    background: topReadySummary.low ? 'var(--fs-warn)' : 'var(--fs-accent)',
                    flexShrink: 0,
                  }}
                />
                <span
                  className="truncate"
                  style={{
                    fontFamily: 'var(--font-body)',
                    fontSize: 13,
                    fontWeight: 600,
                    color: 'var(--fs-ink)',
                    lineHeight: 1.3,
                  }}
                >
                  {topReadySummary.label}
                </span>
              </span>
              <span className="inline-flex items-center gap-1 shrink-0">
                <span
                  dir="ltr"
                  className="kinetic-number"
                  style={{
                    fontFamily: 'var(--font-display)',
                    fontSize: 13,
                    fontWeight: 700,
                    color: topReadySummary.low ? 'var(--fs-warn)' : 'var(--fs-accent-text)',
                  }}
                >
                  {topReadySummary.score}%
                </span>
                <ChevronLeft
                  size={15}
                  aria-hidden="true"
                  className="ltr:rotate-180"
                  style={{ color: 'var(--fs-muted)', flexShrink: 0 }}
                />
              </span>
            </Link>
          )}

          {showLogRecoveryPrompt && onLogRecovery && (
            <button
              type="button"
              onClick={onLogRecovery}
              className={`w-full inline-flex items-center justify-between gap-2 px-3 py-2.5 rounded-2xl focus-ring ${TACTILE_PRESS} [@media(hover:hover)]:hover:border-[var(--color-border-strong)]`}
              style={{
                minHeight: 44,
                background: 'var(--fs-surface-2)',
                border: '1px solid var(--color-border)',
                color: 'var(--fs-ink)',
                fontFamily: 'var(--font-body)',
                fontSize: 13,
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              <span className="inline-flex items-center gap-2 min-w-0">
                <Heart
                  size={15}
                  aria-hidden="true"
                  style={{ color: 'var(--fs-accent-text)', flexShrink: 0 }}
                />
                <span className="truncate">
                  דיווח התאוששות להיום (
                  <span dir="ltr" className="kinetic-number">
                    10
                  </span>{' '}
                  שנ׳)
                </span>
              </span>
              <ChevronLeft
                size={15}
                aria-hidden="true"
                className="ltr:rotate-180"
                style={{ color: 'var(--fs-muted)', flexShrink: 0 }}
              />
            </button>
          )}
        </div>
      )}

      {topPRs.length > 0 && (
        <div
          className="space-y-2.5"
          style={{
            paddingTop: hasTopBlock ? 12 : 0,
            borderTop: hasTopBlock ? '1px solid var(--color-separator)' : 'none',
          }}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <Trophy
                size={15}
                style={{ color: 'var(--fs-accent-text)', flexShrink: 0 }}
                aria-hidden="true"
              />
              <h3
                style={{
                  fontFamily: 'var(--font-body)',
                  fontSize: 13.5,
                  fontWeight: 700,
                  color: 'var(--fs-heading)',
                  margin: 0,
                }}
              >
                שיאים אחרונים
              </h3>
            </div>
            <button
              type="button"
              onClick={onOpenStrength}
              className={`inline-flex items-center gap-0.5 focus-ring whitespace-nowrap ${TACTILE_PRESS}`}
              style={{
                background: 'none',
                border: 'none',
                padding: '4px 4px',
                minHeight: 44,
                color: 'var(--fs-link)',
                fontFamily: 'var(--font-body)',
                fontSize: 12.5,
                fontWeight: 600,
                cursor: 'pointer',
                flexShrink: 0,
              }}
            >
              לכל השיאים
              <ChevronLeft size={14} aria-hidden="true" className="ltr:rotate-180" />
            </button>
          </div>

          <div className="space-y-2">
            {topPRs.map((pr) => (
              <div
                key={pr.id}
                className="flex items-center justify-between gap-3"
                style={{
                  background: 'var(--fs-surface-2)',
                  border: '1px solid var(--color-border)',
                  borderRadius: 'var(--radius-lg)',
                  padding: '10px 12px',
                }}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      padding: '2px 7px',
                      borderRadius: 'var(--radius-full)',
                      background: 'var(--fs-signal)',
                      color: 'var(--color-on-mustard)',
                      fontFamily: 'var(--font-body)',
                      fontSize: 11,
                      fontWeight: 700,
                      lineHeight: 1.25,
                      flexShrink: 0,
                    }}
                  >
                    שיא
                  </span>
                  <span
                    className="truncate"
                    style={{
                      fontFamily: 'var(--font-body)',
                      fontSize: 13.5,
                      fontWeight: 600,
                      color: 'var(--fs-ink)',
                    }}
                  >
                    <bdi>{displayExerciseName(pr.exerciseName)}</bdi>
                  </span>
                </div>
                <span className="inline-flex items-baseline gap-1 shrink-0">
                  <span
                    dir="ltr"
                    className="kinetic-number"
                    style={{
                      fontFamily: 'var(--font-display)',
                      fontSize: 15,
                      fontWeight: 700,
                      color: 'var(--fs-heading)',
                    }}
                  >
                    {pr.weight} × {pr.reps}
                  </span>
                  <span
                    style={{
                      fontFamily: 'var(--font-body)',
                      fontSize: 11.5,
                      fontWeight: 600,
                      color: 'var(--fs-muted)',
                    }}
                  >
                    ק״ג
                  </span>
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {hasMusclesSection && (
        <div
          className="space-y-3"
          style={{
            paddingTop: topPRs.length > 0 || hasTopBlock ? 12 : 0,
            borderTop:
              topPRs.length > 0 || hasTopBlock ? '1px solid var(--color-separator)' : 'none',
          }}
        >
          {readyMuscles.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center gap-2">
                <ShieldCheck
                  size={15}
                  style={{ color: 'var(--fs-accent-text)', flexShrink: 0 }}
                  aria-hidden="true"
                />
                <h3
                  style={{
                    fontFamily: 'var(--font-body)',
                    fontSize: 13.5,
                    fontWeight: 700,
                    color: 'var(--fs-heading)',
                    margin: 0,
                  }}
                >
                  שרירים מוכנים לאימון
                </h3>
              </div>
              <div className="flex flex-wrap gap-2">
                {readyMuscles.map((m) => (
                  <Link
                    key={m.label}
                    to={`/templates?muscle=${encodeURIComponent(m.label)}`}
                    aria-label={`בחירת תבנית ל${m.label} · ${m.daysSince} ימים מאז האימון האחרון`}
                    className={`inline-flex items-center gap-1.5 px-3 rounded-full text-xs focus-ring ${TACTILE_PRESS} [@media(hover:hover)]:hover:border-[var(--fs-accent)]`}
                    style={{
                      minHeight: 44,
                      background: 'color-mix(in srgb, var(--fs-accent) 12%, var(--fs-surface-2))',
                      border:
                        '1px solid color-mix(in srgb, var(--fs-accent) 28%, var(--color-border))',
                      color: 'var(--fs-ink)',
                      fontFamily: 'var(--font-body)',
                      textDecoration: 'none',
                    }}
                  >
                    <span style={{ fontWeight: 600 }}>{m.label}</span>
                    <span style={{ color: 'var(--fs-muted)' }}>
                      ·{' '}
                      <span dir="ltr" className="kinetic-number">
                        {m.daysSince}
                      </span>{' '}
                      ימים
                    </span>
                  </Link>
                ))}
              </div>
            </div>
          )}

          {recoveringMuscles.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center gap-2">
                <Clock
                  size={14}
                  style={{ color: 'var(--fs-muted)', flexShrink: 0 }}
                  aria-hidden="true"
                />
                <h3
                  style={{
                    fontFamily: 'var(--font-body)',
                    fontSize: 12.5,
                    fontWeight: 600,
                    color: 'var(--fs-muted)',
                    margin: 0,
                  }}
                >
                  מתאוששים עכשיו
                </h3>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {recoveringMuscles.map((m) => (
                  <span
                    key={m.label}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-full text-xs"
                    style={{
                      background: 'var(--fs-surface-2)',
                      border: '1px solid var(--color-border)',
                      color: 'var(--fs-muted)',
                      fontFamily: 'var(--font-body)',
                    }}
                  >
                    <span style={{ fontWeight: 600, color: 'var(--fs-ink)' }}>{m.label}</span>
                    <span>· {m.daysSince === 0 ? 'היום' : 'אתמול'}</span>
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
});
