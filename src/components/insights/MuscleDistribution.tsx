// ============================================================================
// MuscleDistribution — weekly muscle-group distribution view.
// ============================================================================
// Shows the top-5 muscle groups by completed sets for the current week, each as
// a labelled colored progress bar scaled to the busiest group. Built on the
// canonical `Card`, token colors only, RTL-correct via logical properties.

import { memo, useMemo, useState } from 'react';
import { muscleLabel } from '../../constants/muscleNames';
import { countsTowardMuscleWork } from '../../services/analytics/shared';
import type { WorkoutSession } from '../../types';
import { triggerHapticEffect } from '../../utils/haptics';
import { sessionsInWeek, weekStartAt } from '../../utils/trainingWeek';
import { VoltaRingChart, type VoltaSlice } from '../charts/VoltaRingChart';
import { MuscleMap } from '../fitness/MuscleMap';
import { Card } from '../ui/Card';
import './insights.css';

export interface MuscleDistributionProps {
  /** Source sessions; filtered to completed + this-week internally. */
  sessions: WorkoutSession[];
}

const TOP_N = 5;

interface MuscleDatum {
  muscle: string;
  sets: number;
}

const computeWeeklyMuscles = (sessions: WorkoutSession[]): MuscleDatum[] => {
  const completed = sessionsInWeek(sessions, weekStartAt(new Date(), 0));

  const muscleMap = new Map<string, number>();
  for (const s of completed) {
    for (const ex of s.exercises) {
      if (!countsTowardMuscleWork(ex)) continue;
      // Canonical Hebrew label (English keys translated, Core/בטן unified) so the
      // distribution groups by muscle consistently and never shows raw English.
      const muscle = muscleLabel(ex);
      let sets = 0;
      for (const set of ex.sets) {
        if (set.isCompleted && !set.isWarmup && !set.skipped) sets += 1;
      }
      if (sets <= 0) continue;
      muscleMap.set(muscle, (muscleMap.get(muscle) || 0) + sets);
    }
  }

  const result: MuscleDatum[] = [];
  for (const [muscle, sets] of muscleMap.entries()) {
    if (sets > 0) {
      result.push({ muscle, sets });
    }
  }
  result.sort((a, b) => b.sets - a.sets);
  return result;
};

// Rank fade: lead = accent, runner-up = accent-2, tertiary = blended accent-muted, rest = muted.
// Never lime (--fs-signal is reserved for PR celebration).
const barColor = (i: number): string =>
  i === 0
    ? 'var(--fs-accent)'
    : i === 1
      ? 'var(--fs-accent-2)'
      : i === 2
        ? 'color-mix(in srgb, var(--fs-accent-2) 60%, var(--fs-muted))'
        : 'var(--fs-muted)';

export const MuscleDistribution = memo(function MuscleDistribution({
  sessions,
}: MuscleDistributionProps) {
  const data = useMemo(() => computeWeeklyMuscles(sessions), [sessions]);
  const [focusedMuscle, setFocusedMuscle] = useState<string | null>(null);

  const top = useMemo(() => data.slice(0, TOP_N), [data]);
  const voltaSlices = useMemo<VoltaSlice[]>(
    () =>
      top.map((item, i) => ({
        id: item.muscle,
        label: item.muscle,
        value: item.sets,
        color: barColor(i),
      })),
    [top]
  );

  if (data.length === 0) return null;

  const workedMuscles = data.map((d) => d.muscle);
  const maxSets = data[0]?.sets || 1;
  const lead = data[0];
  const totalSets = data.reduce((sum, d) => sum + d.sets, 0);

  return (
    <Card
      variant="elevated"
      asymmetric
      noPadding
      className="magnetic-card glass-surface fs-accent-rail ins-card"
    >
      <div aria-hidden="true" className="ins-rail ins-rail--accent-2" />

      {/* Summary-first: kicker + one-line takeaway */}
      <span className="muscle-dist__kicker">חלוקת נפח · השבוע</span>
      {lead && (
        <p className="muscle-dist__takeaway">
          <strong className="muscle-balance__strong">{lead.muscle}</strong> מוביל עם{' '}
          <span className="kinetic-number muscle-balance__strong" dir="ltr">
            {lead.sets}
          </span>{' '}
          מתוך{' '}
          <span className="kinetic-number muscle-balance__strong" dir="ltr">
            {totalSets}
          </span>{' '}
          סטים השבוע.
        </p>
      )}

      <div className="muscle-dist__visual">
        <VoltaRingChart
          slices={voltaSlices}
          totalLabel="סה״כ השבוע"
          unitLabel="סטים"
          activeId={focusedMuscle}
          onActiveChange={setFocusedMuscle}
          size={146}
        />
        <div className="muscle-dist__map-wrap">
          <MuscleMap primary={focusedMuscle ? [focusedMuscle] : workedMuscles} />
        </div>
      </div>

      <div className="muscle-dist__list">
        {top.map((item, i) => {
          const pct = Math.round((item.sets / maxSets) * 100);
          const isFocused = focusedMuscle === item.muscle;
          const isDimmed = focusedMuscle !== null && !isFocused;
          return (
            <button
              type="button"
              key={item.muscle}
              onMouseEnter={() => setFocusedMuscle(item.muscle)}
              onMouseLeave={() => setFocusedMuscle(null)}
              onClick={() => {
                triggerHapticEffect('selection', 'light');
                setFocusedMuscle(isFocused ? null : item.muscle);
              }}
              aria-pressed={isFocused}
              data-focused={isFocused ? 'true' : undefined}
              data-dimmed={isDimmed ? 'true' : undefined}
              className="muscle-dist__row-btn focus-ring"
            >
              <div className="muscle-dist__row-head">
                <span className="muscle-dist__row-name">{item.muscle}</span>
                <span className="muscle-dist__row-sets">
                  <span dir="ltr" className="kinetic-number">
                    {item.sets}
                  </span>{' '}
                  סטים
                </span>
              </div>
              <div className="muscle-dist__track">
                <div
                  className="muscle-dist__fill"
                  style={{
                    transform: `scaleX(${pct / 100})`,
                    background: barColor(i),
                  }}
                />
              </div>
            </button>
          );
        })}
      </div>
    </Card>
  );
});

export default MuscleDistribution;
