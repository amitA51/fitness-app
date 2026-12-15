import { Activity, ChevronLeft, Clock, Heart, ShieldCheck, Trophy } from 'lucide-react';
import { memo, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { translateMuscle } from '../../constants/muscleNames';
import type { MuscleGroupLastTrained } from '../../hooks/fitness/insightsAggregator';
import type { RecoveryLog } from '../../services/bodyStatsService';
import type {
  TrainingLoadRecommendation,
  TrainingLoadResult,
} from '../../services/trainingLoadService';
import type { PersonalRecord } from '../../types';
import { SegmentedArcGauge, SegmentedMiniTicks } from '../atmospheric';
import { HoloSlabCard } from '../ui/HoloSlabCard';

const RECOMMENDATION_SHORT_HE: Record<TrainingLoadRecommendation, string> = {
  push: 'מוכנים להעלות עומס',
  maintain: 'מוכנים לשמור על הקצב',
  deload: 'מומלץ עומס קל יותר',
  rest: 'מומלץ יום מנוחה',
};

interface RecentPRsReadinessCardProps {
  allPRs: PersonalRecord[];
  muscleGroups: MuscleGroupLastTrained[];
  onOpenStrength: () => void;
  /** Deterministic training-load reading computed from local sessions + recovery logs. */
  trainingLoad?: TrainingLoadResult | null;
  /** Today's recovery log when already recorded. */
  todayRecoveryLog?: RecoveryLog | null;
  /** 1-tap trigger to open the recovery check-in modal directly from Home. */
  onLogRecovery?: () => void;
}

/**
 * Compact Dashboard card surfacing today's readiness badge, already-loaded PRs,
 * and both ready (>=3d) and recovering (0-1d) muscle groups.
 */
export const RecentPRsReadinessCard = memo(function RecentPRsReadinessCard({
  allPRs,
  muscleGroups,
  onOpenStrength,
  trainingLoad = null,
  todayRecoveryLog = null,
  onLogRecovery,
}: RecentPRsReadinessCardProps) {
  const topPRs = useMemo(() => {
    const sorted = [...allPRs].sort((a, b) => {
      const timeDiff = new Date(b.date).getTime() - new Date(a.date).getTime();
      if (timeDiff !== 0) return timeDiff;
      return b.weight - a.weight;
    });
    const seen = new Set<string>();
    const unique: PersonalRecord[] = [];
    for (const pr of sorted) {
      const key = (pr.exerciseName.split('|')[0] ?? pr.exerciseName).trim().toLowerCase();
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

  if (!hasReadinessSection && topPRs.length === 0 && !hasMusclesSection) return null;

  const isLowReadiness =
    trainingLoad?.recommendation === 'rest' || trainingLoad?.recommendation === 'deload';

  return (
    <section
      aria-label="מוכנות יומית, שיאים ומוכנות שרירים"
      className="fs-surface-card space-y-4"
      style={{ padding: '18px 18px' }}
    >
      {hasReadinessSection && (
        <div className="space-y-2.5">
          {showReadinessBadge && trainingLoad && (
            <div
              data-atmo={isLowReadiness ? 'strength' : 'readiness'}
              className="atmo-hero-card"
              style={{ padding: '14px 14px 12px', borderRadius: 20 }}
            >
              <div className="flex items-center justify-between gap-2 mb-1">
                <span className="atmo-pill" style={{ padding: '3px 10px', fontSize: 11.5 }}>
                  <Activity size={12} aria-hidden="true" />
                  מוכנות
                </span>
                <span
                  style={{
                    fontFamily: 'var(--font-body)',
                    fontSize: 11.5,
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
                <div className="atmo-kpi-tray mt-2" role="group" aria-label="מדדי התאוששות היום">
                  <div className="atmo-kpi-cell" style={{ padding: '9px 8px' }}>
                    <span style={{ fontSize: 10.5, fontWeight: 600, color: 'var(--fs-muted)' }}>
                      שינה
                    </span>
                    <span
                      dir="ltr"
                      className="kinetic-number"
                      style={{
                        fontFamily: 'var(--font-display)',
                        fontWeight: 700,
                        fontSize: 14,
                        color: 'var(--fs-ink)',
                      }}
                    >
                      {todayRecoveryLog.sleepHours
                        ? `${todayRecoveryLog.sleepHours}h`
                        : `${todayRecoveryLog.sleepQuality}/5`}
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
                  <div className="atmo-kpi-cell" style={{ padding: '9px 8px' }}>
                    <span style={{ fontSize: 10.5, fontWeight: 600, color: 'var(--fs-muted)' }}>
                      אנרגיה
                    </span>
                    <span
                      dir="ltr"
                      className="kinetic-number"
                      style={{
                        fontFamily: 'var(--font-display)',
                        fontWeight: 700,
                        fontSize: 14,
                        color: 'var(--fs-ink)',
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
                  <div className="atmo-kpi-cell" style={{ padding: '9px 8px' }}>
                    <span style={{ fontSize: 10.5, fontWeight: 600, color: 'var(--fs-muted)' }}>
                      רעננות
                    </span>
                    <span
                      dir="ltr"
                      className="kinetic-number"
                      style={{
                        fontFamily: 'var(--font-display)',
                        fontWeight: 700,
                        fontSize: 14,
                        color: 'var(--fs-ink)',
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

          {showLogRecoveryPrompt && onLogRecovery && (
            <button
              type="button"
              onClick={onLogRecovery}
              className="w-full inline-flex items-center justify-between gap-2 px-3 py-2 rounded-xl transition-colors hover:bg-[var(--fs-surface-2)] active:scale-[0.98] focus-ring"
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
            paddingTop: hasReadinessSection ? 12 : 0,
            borderTop: hasReadinessSection ? '1px solid var(--color-separator)' : 'none',
          }}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Trophy size={15} style={{ color: 'var(--fs-accent-text)' }} aria-hidden="true" />
              <h3
                style={{
                  fontFamily: 'var(--font-body)',
                  fontSize: 13,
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
              className="inline-flex items-center gap-0.5 focus-ring"
              style={{
                background: 'none',
                border: 'none',
                padding: '4px 2px',
                minHeight: 44,
                color: 'var(--fs-accent-text)',
                fontFamily: 'var(--font-body)',
                fontSize: 12.5,
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              לכל השיאים
              <ChevronLeft size={14} aria-hidden="true" className="ltr:rotate-180" />
            </button>
          </div>

          <div className="space-y-2">
            {topPRs.map((pr) => (
              <HoloSlabCard
                key={pr.id}
                foil="prism"
                maxTilt={5}
                className="rounded-xl"
                style={{
                  background: 'var(--fs-surface-2)',
                  borderInlineEnd: '2.5px solid var(--fs-accent)',
                  padding: '10px 12px',
                }}
              >
                <div className="flex items-center justify-between gap-3">
                  <span
                    className="truncate"
                    style={{
                      fontFamily: 'var(--font-body)',
                      fontSize: 13,
                      fontWeight: 600,
                      color: 'var(--fs-ink)',
                    }}
                  >
                    {pr.exerciseName.split('|')[0]?.trim() || pr.exerciseName}
                  </span>
                  <span
                    dir="ltr"
                    className="kinetic-number holo-slab-float shrink-0"
                    style={{
                      fontFamily: 'var(--font-display)',
                      fontSize: 15,
                      fontWeight: 700,
                      color: 'var(--fs-heading)',
                    }}
                  >
                    {pr.weight} × {pr.reps}
                  </span>
                </div>
              </HoloSlabCard>
            ))}
          </div>
        </div>
      )}

      {hasMusclesSection && (
        <div
          className="space-y-3"
          style={{
            paddingTop: topPRs.length > 0 || hasReadinessSection ? 12 : 0,
            borderTop:
              topPRs.length > 0 || hasReadinessSection
                ? '1px solid var(--color-separator)'
                : 'none',
          }}
        >
          {readyMuscles.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center gap-2">
                <ShieldCheck
                  size={15}
                  style={{ color: 'var(--fs-accent-text)' }}
                  aria-hidden="true"
                />
                <h3
                  style={{
                    fontFamily: 'var(--font-body)',
                    fontSize: 13,
                    fontWeight: 700,
                    color: 'var(--fs-heading)',
                    margin: 0,
                  }}
                >
                  שרירים מוכנים לאימון
                </h3>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {readyMuscles.map((m) => (
                  <Link
                    key={m.label}
                    to={`/templates?muscle=${encodeURIComponent(m.label)}`}
                    aria-label={`בחירת תבנית ל${m.label} · ${m.daysSince} ימים מאז האימון האחרון`}
                    className="inline-flex items-center gap-1.5 px-3 rounded-xl text-xs transition-colors active:scale-[0.98] focus-ring"
                    style={{
                      minHeight: 44,
                      background: 'color-mix(in srgb, var(--fs-accent) 12%, var(--fs-surface-2))',
                      border: '1px solid color-mix(in srgb, var(--fs-accent) 28%, transparent)',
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
                <Clock size={14} style={{ color: 'var(--fs-muted)' }} aria-hidden="true" />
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
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs"
                    style={{
                      background: 'var(--fs-surface-2)',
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
