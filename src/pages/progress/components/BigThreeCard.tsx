// BigThreeCard — the "big three" strength widget, at the STRENGTH surface.
// Shows squat / bench / deadlift estimated-1RM, combined Big Three Total (+ xBW
// ratio when body weight is available), per-lift strength standard tier bars,
// exercise drill-down links, and 1-tap access to the 1RM calculator.

import { Calculator } from 'lucide-react';
import { memo, useCallback, useEffect, useMemo, useState } from 'react';
import { useHighContrast } from '../../../components/charts/useHighContrast';
import { OneRepMaxCalculatorSheet } from '../../../components/strength/OneRepMaxCalculatorSheet';
import { useReducedMotion } from '../../../hooks/useReducedMotion';
import { getBodyWeightKg } from '../../../services/bodyWeightReader';
import { readAthleteProfile } from '../../../services/intelligence/profile';
import type { WorkoutSession } from '../../../types';
import { type StandardGender, computeBigThreeSummary } from '../../../utils/strengthStandards';
import '../progress.css';
import { BigThreeLiftRow } from './BigThreeLiftRow';
import { SectionCard } from './SectionCard';
import {
  type BigThreeEntry,
  type CalculatorPrefill,
  buildBigThreeEntries,
  formatKg,
  formatRatio,
} from './bigThreeHelpers';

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

export const BigThreeCard = memo(function BigThreeCard({
  sessions,
  onSelect,
  bodyWeightKg,
  gender,
  hideHeaderCalculator = false,
}: BigThreeCardProps) {
  const reduced = useReducedMotion();
  const highContrast = useHighContrast();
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

  const entries = useMemo(() => buildBigThreeEntries(sessions), [sessions]);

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
        <div className="flex items-center justify-between gap-2 mb-3">
          <span className="pg-kicker">
            הגדולות · <span dir="ltr">1RM</span> משוער
          </span>

          {!hideHeaderCalculator && (
            <button
              type="button"
              onClick={() => openCalculatorFor(entries[0])}
              className="pg-pill-cta pg-pill-cta--calc focus-ring active:scale-[0.97] motion-reduce:active:scale-100"
            >
              <Calculator size={14} aria-hidden="true" />
              מחשבון 1RM
            </button>
          )}
        </div>

        {showTotalHero && (
          <div data-testid="big-three-total" className="pg-big3-total">
            <div>
              <div className="text-xs font-semibold text-[var(--fs-muted)]">
                {entries.length === 3 ? 'סה״כ הגדולות' : 'סה״כ 2 הגדולות'}
              </div>
              <div className="inline-flex items-baseline gap-1.5 mt-0.5">
                <span
                  className="kinetic-number text-[30px] font-bold leading-none text-[var(--fs-ink)]"
                  dir="ltr"
                  style={{ fontFamily: 'var(--font-display)' }}
                >
                  {formatKg(summary.totalKg)}
                </span>
                <span className="text-xs font-semibold text-[var(--fs-muted)]">ק״ג</span>
              </div>
            </div>

            {summary.bodyweightRatio !== null && (
              <div className="inline-flex items-center gap-2 flex-wrap">
                <span
                  data-testid="big-three-bw-ratio"
                  className="kinetic-number text-xs font-bold text-[var(--fs-accent-text)] px-2.5 py-1 rounded-full"
                  dir="ltr"
                  style={{
                    fontFamily: 'var(--font-mono)',
                    background: 'color-mix(in srgb, var(--fs-accent) 14%, var(--fs-surface))',
                  }}
                >
                  {formatRatio(summary.bodyweightRatio)}× BW
                </span>
                {summary.overallTierLabel && (
                  <span className="pg-big3-tier-chip">{summary.overallTierLabel}</span>
                )}
              </div>
            )}
          </div>
        )}

        <div className="grid gap-2">
          {entries.map((e) => (
            <BigThreeLiftRow
              key={e.lift}
              entry={e}
              standard={summary.lifts[e.lift]}
              highContrast={highContrast}
              reduced={reduced}
              onSelect={onSelect}
              onOpenCalculator={openCalculatorFor}
            />
          ))}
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
