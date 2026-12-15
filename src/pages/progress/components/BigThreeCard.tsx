// BigThreeCard — the "big three" strength widget, at the STRENGTH surface.
// Shows squat / bench / deadlift estimated-1RM, combined Big Three Total (+ xBW
// ratio when body weight is available), per-lift strength standard tier bars,
// exercise drill-down links, and 1-tap access to the 1RM calculator prefilled
// with each lift's latest top working set.
//
// Matching is by SUBSTRING on the raw exercise name against canonical
// English+Hebrew aliases of the three lifts. Only exercises with logged
// sessions appear (a lift never trained renders nothing — no fake zeros).

import { Calculator } from 'lucide-react';
import { memo, useCallback, useEffect, useMemo, useState } from 'react';
import { useHighContrast } from '../../../components/charts/useHighContrast';
import { OneRepMaxCalculatorSheet } from '../../../components/strength/OneRepMaxCalculatorSheet';
import { useReducedMotion } from '../../../hooks/useReducedMotion';
import { getBodyWeightKg } from '../../../services/bodyWeightReader';
import { readAthleteProfile } from '../../../services/intelligence/profile';
import type { WorkoutSession } from '../../../types';
import {
  type BigThreeLift,
  type LiftStandardResult,
  type StandardGender,
  type StrengthTier,
  computeBigThreeSummary,
} from '../../../utils/strengthStandards';
import { type Zone, zoneColor } from '../../../utils/zoneColor';
import {
  STRENGTH_STATUS_LABEL,
  STRENGTH_STATUS_ZONE,
  buildExerciseProgress,
} from '../progressMetrics';
import { SectionCard } from './SectionCard';

export interface BigThreeCardProps {
  sessions: WorkoutSession[];
  /** Opens that lift's drill-down in the strength panel this card sits in. */
  onSelect: (exerciseName: string) => void;
  /** Optional body weight override (kg). Omit to read live weigh-in / athlete profile. */
  bodyWeightKg?: number | null;
  /** Optional gender override. Omit to read athlete profile. */
  gender?: StandardGender | null;
  /** Hide the top-right header calculator trigger when a sibling section already renders one. */
  hideHeaderCalculator?: boolean;
}

interface BigThreeEntry {
  lift: BigThreeLift;
  name: string;
  short: string;
  currentE1RM: number;
  latestTopWeight: number;
  latestTopReps: number;
  delta: number;
  /** True below the trend minimum — the number exists but has no trend yet. */
  isNew: boolean;
  statusZone: Zone;
  sessionCount: number;
}

interface CalculatorPrefill {
  weight?: number;
  reps?: number;
  exerciseName?: string;
}

/** Canonical aliases (case-insensitive substrings) for each of the big lifts. */
const BIG_THREE_ALIASES: Array<{ lift: BigThreeLift; short: string; pattern: RegExp }> = [
  { lift: 'squat', short: 'סקוואט', pattern: /squat|סקוואט/i },
  { lift: 'bench', short: 'לחיצת חזה', pattern: /bench press|לחיצת חזה|בנץ|בנך/i },
  { lift: 'deadlift', short: 'דדליפט', pattern: /deadlift|דדליפט/i },
];

function matchBigThree(rawName: string): { lift: BigThreeLift; short: string } | null {
  for (const alias of BIG_THREE_ALIASES) {
    if (alias.pattern.test(rawName)) {
      return { lift: alias.lift, short: alias.short };
    }
  }
  return null;
}

function formatRatio(value: number): string {
  const rounded = Math.round(value * 100) / 100;
  return Number.isInteger(rounded) ? String(rounded) : String(rounded);
}

function formatKg(value: number): string {
  const rounded = Math.round(value * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
}

/** Brand-only tier bar fill: deep brand teal for early tiers, vibrant brand mint for intermediate+. */
function tierBarFill(tier: StrengthTier): string {
  return tier === 'beginner' || tier === 'novice' ? 'var(--fs-accent-2)' : 'var(--fs-accent)';
}

/** Text-safe tier color (clears WCAG AA in Fresh Steel light, Obsidian dark, and High Contrast). */
function tierTextColor(tier: StrengthTier): string {
  return tier === 'beginner' || tier === 'novice' ? 'var(--fs-link)' : 'var(--fs-accent-text)';
}

/** Text-safe zone color clearing WCAG AA in Fresh Steel light, Obsidian dark, and High Contrast. */
function zoneTextColor(zone: Zone): string {
  if (zone === 'good') return 'var(--fs-accent-text)';
  if (zone === 'attention') return 'var(--atmo-strength-text)';
  return 'var(--fs-muted)';
}

export const BigThreeCard = memo(function BigThreeCard({
  sessions,
  onSelect,
  bodyWeightKg,
  gender,
  hideHeaderCalculator = false,
}: BigThreeCardProps) {
  const reduced = useReducedMotion();
  const highContrast = useHighContrast();
  // Seed synchronously from athlete profile so first paint never flashes, then
  // reconcile with the latest weigh-in when no explicit prop override is given.
  const [profileWeight, setProfileWeight] = useState<number | null>(() =>
    bodyWeightKg === undefined ? readAthleteProfile().weightKg : null
  );
  const [profileGender, setProfileGender] = useState<StandardGender | null>(() =>
    gender === undefined ? readAthleteProfile().gender : null
  );

  const [calcOpen, setCalcOpen] = useState(false);
  const [calcPrefill, setCalcPrefill] = useState<CalculatorPrefill>({});

  useEffect(() => {
    if (bodyWeightKg !== undefined && gender !== undefined) return;
    let cancelled = false;

    const refresh = async () => {
      const profile = readAthleteProfile();
      if (!cancelled && gender === undefined) {
        setProfileGender(profile.gender);
      }
      if (bodyWeightKg === undefined) {
        const latestBw = await getBodyWeightKg();
        if (!cancelled) {
          setProfileWeight(latestBw);
        }
      }
    };

    void refresh();

    if (typeof window === 'undefined') {
      return () => {
        cancelled = true;
      };
    }

    const onProfileChange = () => {
      void refresh();
    };
    window.addEventListener('BODY_WEIGHT_UPDATED', onProfileChange);
    window.addEventListener('settings-updated', onProfileChange);

    return () => {
      cancelled = true;
      window.removeEventListener('BODY_WEIGHT_UPDATED', onProfileChange);
      window.removeEventListener('settings-updated', onProfileChange);
    };
  }, [bodyWeightKg, gender]);

  const resolvedBodyWeight = bodyWeightKg !== undefined ? bodyWeightKg : profileWeight;
  const resolvedGender = gender !== undefined ? gender : profileGender;

  const entries = useMemo<BigThreeEntry[]>(() => {
    const progress = buildExerciseProgress(sessions);
    const found = new Map<BigThreeLift, BigThreeEntry>();
    for (const p of progress) {
      if (p.sessionCount === 0) continue;
      const matched = matchBigThree(p.exerciseName);
      if (!matched) continue;
      // Keep the strongest-matching variant per lift when several exist
      // (e.g. flat + incline bench both contain "לחיצת חזה") — the one with
      // the highest session count wins; ties break to the higher e1RM.
      const prev = found.get(matched.lift);
      if (
        !prev ||
        p.sessionCount > prev.sessionCount ||
        (p.sessionCount === prev.sessionCount && p.currentE1RM > prev.currentE1RM)
      ) {
        found.set(matched.lift, {
          lift: matched.lift,
          name: p.exerciseName,
          short: matched.short,
          currentE1RM: p.currentE1RM,
          latestTopWeight: p.latestTopWeight,
          latestTopReps: p.latestTopReps,
          delta: p.deltaE1RM,
          isNew: p.status === 'new',
          statusZone: STRENGTH_STATUS_ZONE[p.status],
          sessionCount: p.sessionCount,
        });
      }
    }
    // Display order follows the widget's canonical order (squat -> bench -> deadlift).
    return BIG_THREE_ALIASES.map((a) => found.get(a.lift)).filter(
      (e): e is BigThreeEntry => e !== undefined
    );
  }, [sessions]);

  const summary = useMemo(() => {
    const byLift = new Map(entries.map((e) => [e.lift, e.currentE1RM]));
    return computeBigThreeSummary({
      squat: byLift.get('squat') ?? null,
      bench: byLift.get('bench') ?? null,
      deadlift: byLift.get('deadlift') ?? null,
      bodyWeightKg: resolvedBodyWeight,
      gender: resolvedGender,
    });
  }, [entries, resolvedBodyWeight, resolvedGender]);

  const openCalculatorFor = useCallback((entry?: BigThreeEntry) => {
    if (entry) {
      setCalcPrefill({
        weight: entry.latestTopWeight,
        reps: entry.latestTopReps,
        exerciseName: entry.short,
      });
    } else {
      setCalcPrefill({});
    }
    setCalcOpen(true);
  }, []);

  if (entries.length === 0) return null;

  const showTotalHero = entries.length >= 2 && summary.totalKg > 0;

  return (
    <>
      <SectionCard>
        {/* Header row: title + 1-tap 1RM calculator trigger */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 8,
            marginBottom: 12,
          }}
        >
          <span
            style={{
              fontFamily: 'var(--font-hebrew)',
              fontSize: 12,
              fontWeight: 700,
              letterSpacing: '-0.01em',
              color: 'var(--fs-muted)',
            }}
          >
            הגדולות · 1RM משוער
          </span>

          {!hideHeaderCalculator && (
            <button
              type="button"
              onClick={() => openCalculatorFor(entries[0])}
              className="focus-ring inline-flex items-center gap-1.5 whitespace-nowrap active:scale-[0.97] motion-reduce:active:scale-100"
              style={{
                minHeight: 44,
                paddingInline: 14,
                borderRadius: 'var(--radius-full)',
                border: highContrast
                  ? '2px solid var(--color-border)'
                  : '1px solid var(--color-border)',
                background: 'var(--fs-surface-2)',
                color: 'var(--fs-accent-text)',
                fontFamily: 'var(--font-hebrew)',
                fontSize: 12.5,
                fontWeight: 700,
                cursor: 'pointer',
                transition: reduced ? 'none' : 'transform 120ms var(--ease-out)',
              }}
            >
              <Calculator size={14} aria-hidden="true" />
              מחשבון 1RM
            </button>
          )}
        </div>

        {/* Big Three Total Hero Stat — shown when at least 2 lifts have logged data */}
        {showTotalHero && (
          <div
            data-testid="big-three-total"
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 12,
              flexWrap: 'wrap',
              padding: '12px 14px',
              marginBottom: 12,
              background: 'var(--fs-surface-2)',
              border: highContrast
                ? '1.5px solid var(--color-border)'
                : '1px solid var(--color-border)',
              borderRadius: 'var(--radius-lg)',
            }}
          >
            <div>
              <div
                style={{
                  fontFamily: 'var(--font-hebrew)',
                  fontSize: 11,
                  fontWeight: 600,
                  color: 'var(--fs-muted)',
                }}
              >
                {entries.length === 3 ? 'סה״כ הגדולות' : 'סה״כ 2 הגדולות'}
              </div>
              <div className="inline-flex items-baseline gap-1.5 mt-0.5">
                <span
                  className="kinetic-number"
                  dir="ltr"
                  style={{
                    fontFamily: 'var(--font-display)',
                    fontWeight: 700,
                    fontSize: 30,
                    lineHeight: 1,
                    color: 'var(--fs-ink)',
                  }}
                >
                  {formatKg(summary.totalKg)}
                </span>
                <span
                  style={{
                    fontFamily: 'var(--font-hebrew)',
                    fontSize: 12,
                    fontWeight: 600,
                    color: 'var(--fs-muted)',
                  }}
                >
                  ק״ג
                </span>
              </div>
            </div>

            {summary.bodyweightRatio !== null && (
              <div className="inline-flex items-center gap-2 flex-wrap">
                <span
                  data-testid="big-three-bw-ratio"
                  className="kinetic-number"
                  dir="ltr"
                  style={{
                    fontFamily: 'var(--font-mono)',
                    fontSize: 12,
                    fontWeight: 700,
                    color: 'var(--fs-accent-text)',
                    background: 'color-mix(in srgb, var(--fs-accent) 14%, var(--fs-surface))',
                    padding: '4px 10px',
                    borderRadius: 'var(--radius-full)',
                  }}
                >
                  {formatRatio(summary.bodyweightRatio)}× BW
                </span>
                {summary.overallTierLabel && (
                  <span
                    style={{
                      fontFamily: 'var(--font-hebrew)',
                      fontSize: 12,
                      fontWeight: 700,
                      color: 'var(--fs-ink)',
                      background: 'var(--fs-surface)',
                      border: '1px solid var(--color-border)',
                      padding: '3px 10px',
                      borderRadius: 'var(--radius-full)',
                    }}
                  >
                    {summary.overallTierLabel}
                  </span>
                )}
              </div>
            )}
          </div>
        )}

        {/* Per-lift rows with trend badge, 1-tap prefilled calculator, and strength standard bar */}
        <div style={{ display: 'grid', gap: 8 }}>
          {entries.map((e) => {
            const standard: LiftStandardResult | null = summary.lifts[e.lift];

            return (
              <div
                key={e.lift}
                style={{
                  background: 'var(--fs-surface-2)',
                  border: '1px solid var(--color-border)',
                  borderRadius: 'var(--radius-lg)',
                  padding: '12px',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <button
                    type="button"
                    onClick={() => onSelect(e.name)}
                    aria-label={`${e.short}. אחד חזרה מרבי משוער ${e.currentE1RM} קילוגרם. פתיחת פירוט`}
                    className="focus-ring active:scale-[0.99] motion-reduce:active:scale-100"
                    style={{
                      flex: 1,
                      minWidth: 0,
                      minHeight: 44,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 10,
                      padding: '2px 4px',
                      background: 'transparent',
                      border: 'none',
                      borderRadius: 'var(--radius-md)',
                      cursor: 'pointer',
                      textAlign: 'start',
                    }}
                  >
                    <div style={{ minWidth: 0 }}>
                      <div className="flex items-center gap-2 flex-wrap">
                        <span
                          style={{
                            fontFamily: 'var(--font-hebrew)',
                            fontSize: 14,
                            fontWeight: 700,
                            color: 'var(--fs-ink)',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {e.short}
                        </span>
                        {/* Below the trend minimum there is no delta to state — say "חדש"
                            in the same pill language as the exercise rows, never a dash. */}
                        {e.isNew ? (
                          <span
                            style={{
                              fontFamily: 'var(--font-hebrew)',
                              fontSize: 10.5,
                              fontWeight: 700,
                              color: zoneTextColor(e.statusZone),
                              background: highContrast
                                ? 'var(--fs-surface)'
                                : `color-mix(in srgb, ${zoneColor(e.statusZone)} 14%, var(--fs-surface))`,
                              border: highContrast ? '1px solid var(--color-border)' : undefined,
                              padding: '2px 8px',
                              borderRadius: 'var(--radius-full)',
                              whiteSpace: 'nowrap',
                            }}
                          >
                            {STRENGTH_STATUS_LABEL.new}
                          </span>
                        ) : e.delta !== 0 ? (
                          <span
                            style={{
                              fontFamily: 'var(--font-hebrew)',
                              fontSize: 11,
                              fontWeight: 700,
                              color: zoneTextColor(e.delta > 0 ? 'good' : 'attention'),
                              whiteSpace: 'nowrap',
                            }}
                          >
                            <span dir="ltr" className="kinetic-number">
                              {e.delta > 0 ? '+' : '−'}
                              {Math.abs(e.delta)}
                            </span>{' '}
                            ק״ג
                          </span>
                        ) : null}
                      </div>

                      {e.latestTopWeight > 0 && e.latestTopReps > 0 && (
                        <div
                          className="kinetic-number"
                          dir="ltr"
                          style={{
                            fontFamily: 'var(--font-mono)',
                            fontSize: 11,
                            color: 'var(--fs-muted)',
                            marginTop: 2,
                          }}
                        >
                          {formatKg(e.latestTopWeight)} × {e.latestTopReps}
                        </div>
                      )}
                    </div>

                    <div
                      className="inline-flex items-baseline gap-1 shrink-0"
                      style={{ marginInlineStart: 'auto' }}
                    >
                      <span
                        className="kinetic-number"
                        dir="ltr"
                        style={{
                          fontFamily: 'var(--font-display)',
                          fontWeight: 700,
                          fontSize: 26,
                          lineHeight: 1,
                          color: 'var(--fs-ink)',
                        }}
                      >
                        {e.currentE1RM}
                      </span>
                      <span
                        style={{
                          fontFamily: 'var(--font-hebrew)',
                          fontSize: 11,
                          fontWeight: 600,
                          color: 'var(--fs-muted)',
                        }}
                      >
                        ק״ג
                      </span>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => openCalculatorFor(e)}
                    aria-label={`מחשבון 1RM עבור ${e.short}`}
                    className="focus-ring inline-flex items-center justify-center shrink-0 active:scale-[0.95] motion-reduce:active:scale-100"
                    style={{
                      width: 44,
                      height: 44,
                      borderRadius: 'var(--radius-control)',
                      background: 'var(--fs-surface)',
                      border: '1px solid var(--color-border)',
                      color: 'var(--fs-accent-text)',
                      cursor: 'pointer',
                      transition: 'transform 0.1s var(--ease-out, ease-out)',
                    }}
                  >
                    <Calculator size={16} aria-hidden="true" />
                  </button>
                </div>

                {/* Strength Standard Tier Bar — omitted gracefully if bodyweight is unlogged */}
                {standard && (
                  <div style={{ marginTop: 10 }}>
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'baseline',
                        justifyContent: 'space-between',
                        gap: 8,
                        marginBottom: 5,
                      }}
                    >
                      <div className="inline-flex items-baseline gap-2">
                        <span
                          style={{
                            fontFamily: 'var(--font-hebrew)',
                            fontSize: 11,
                            fontWeight: 700,
                            color: tierTextColor(standard.tier),
                          }}
                        >
                          {standard.tierLabel}
                        </span>
                        <span
                          className="kinetic-number"
                          dir="ltr"
                          style={{
                            fontFamily: 'var(--font-mono)',
                            fontSize: 10,
                            fontWeight: 600,
                            color: 'var(--fs-muted)',
                          }}
                        >
                          {formatRatio(standard.ratio)}× BW
                        </span>
                      </div>

                      <span
                        style={{
                          fontFamily: 'var(--font-hebrew)',
                          fontSize: 11,
                          fontWeight: 600,
                          color: 'var(--fs-muted)',
                        }}
                      >
                        {standard.nextTierLabel ? (
                          <>
                            עוד{' '}
                            <span
                              className="kinetic-number"
                              dir="ltr"
                              style={{ color: 'var(--fs-ink)', fontWeight: 700 }}
                            >
                              {formatKg(standard.kgToNextTier)}
                            </span>{' '}
                            ק״ג · {standard.nextTierLabel}
                          </>
                        ) : (
                          'רמת שיא'
                        )}
                      </span>
                    </div>

                    <div
                      data-testid="lift-tier-bar"
                      data-tier={standard.tier}
                      data-progress={standard.progressPct}
                      aria-hidden="true"
                      style={{
                        height: 6,
                        width: '100%',
                        borderRadius: 'var(--radius-full)',
                        background: 'color-mix(in srgb, var(--fs-ink) 12%, transparent)',
                        overflow: 'hidden',
                      }}
                    >
                      <div
                        style={{
                          width: '100%',
                          height: '100%',
                          transform: `scaleX(${Math.max(standard.progressPct, 4) / 100})`,
                          transformOrigin: 'var(--progress-fill-origin-inline-start)',
                          borderRadius: 'var(--radius-full)',
                          background: tierBarFill(standard.tier),
                          transition: reduced ? 'none' : 'transform 260ms var(--ease-out)',
                        }}
                      />
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </SectionCard>

      <OneRepMaxCalculatorSheet
        isOpen={calcOpen}
        onClose={() => setCalcOpen(false)}
        initialWeight={calcPrefill.weight}
        initialReps={calcPrefill.reps}
        exerciseName={calcPrefill.exerciseName}
      />
    </>
  );
});
