// ============================================================================
// MuscleDistribution — weekly muscle-group distribution view.
// ============================================================================
// Extracted (logic-preserving) from the inline Dashboard block. Shows the top-5
// muscle groups by completed sets for the current week, each as a labelled
// colored progress bar scaled to the busiest group. Built on the canonical
// `Card`, token colors only, RTL-correct via logical properties.

import { memo, useMemo, useState } from 'react';
import { muscleLabel } from '../../constants/muscleNames';
import { countsTowardMuscleWork } from '../../services/analytics/shared';
import type { WorkoutSession } from '../../types';
import { triggerHapticEffect } from '../../utils/haptics';
import { sessionsInWeek, weekStartAt } from '../../utils/trainingWeek';
import { VoltaRingChart, type VoltaSlice } from '../charts/VoltaRingChart';
import { MuscleMap } from '../fitness/MuscleMap';
import { Card } from '../ui/Card';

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
      const sets = ex.sets.filter((set) => set.isCompleted && !set.isWarmup && !set.skipped).length;
      if (sets <= 0) continue;
      muscleMap.set(muscle, (muscleMap.get(muscle) || 0) + sets);
    }
  }

  return [...muscleMap.entries()]
    .map(([muscle, sets]) => ({ muscle, sets }))
    .filter((d) => d.sets > 0)
    .sort((a, b) => b.sets - a.sets);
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
      className="magnetic-card glass-surface fs-accent-rail"
      style={{ padding: '16px 18px' }}
    >
      {/* Identity strip — accent-2 (teal) sets this card apart from
          ConsistencyScore (accent) and MuscleBalanceInsight (warn). */}
      <div
        aria-hidden="true"
        style={{
          position: 'absolute',
          insetInline: 0,
          top: 0,
          height: 3,
          borderRadius: 12,
          background: 'var(--fs-accent-2)',
        }}
      />

      {/* Summary-first: mono kicker + one-line takeaway so the chart leads with
          meaning rather than raw bars. Gender-safe phrasing (noun, no verb). */}
      <span
        style={{
          display: 'block',
          fontFamily: 'var(--font-mono)',
          fontSize: 10,
          letterSpacing: '-0.01em',
          color: 'var(--fs-muted)',
          marginBottom: 4,
        }}
      >
        חלוקת נפח · השבוע
      </span>
      {lead && (
        <p
          style={{
            fontSize: 13,
            lineHeight: 1.5,
            color: 'var(--fs-ink)',
            margin: '0 0 12px',
          }}
        >
          <strong style={{ fontWeight: 700 }}>{lead.muscle}</strong> מוביל עם{' '}
          <span className="kinetic-number" dir="ltr" style={{ fontWeight: 700 }}>
            {lead.sets}
          </span>{' '}
          מתוך{' '}
          <span className="kinetic-number" dir="ltr" style={{ fontWeight: 700 }}>
            {totalSets}
          </span>{' '}
          סטים השבוע.
        </p>
      )}

      <div className="flex flex-col sm:flex-row items-center gap-4" style={{ marginBottom: 14 }}>
        <VoltaRingChart
          slices={voltaSlices}
          totalLabel="סה״כ השבוע"
          unitLabel="סטים"
          activeId={focusedMuscle}
          onActiveChange={setFocusedMuscle}
          size={146}
        />
        <div className="flex-1 w-full min-w-0">
          <MuscleMap primary={focusedMuscle ? [focusedMuscle] : workedMuscles} />
        </div>
      </div>

      <div style={{ display: 'grid', gap: 6 }}>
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
              className="focus-ring text-start"
              style={{
                width: '100%',
                border: 'none',
                borderRadius: 10,
                padding: '6px 8px',
                cursor: 'pointer',
                background: isFocused
                  ? 'color-mix(in srgb, var(--fs-accent) 10%, transparent)'
                  : 'transparent',
                opacity: isDimmed ? 0.5 : 1,
                transition: 'opacity 160ms ease, background-color 160ms ease',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  marginBottom: 4,
                }}
              >
                <span
                  style={{
                    fontFamily: 'var(--font-body)',
                    fontSize: 13,
                    fontWeight: isFocused ? 700 : 600,
                    color: 'var(--fs-ink)',
                  }}
                >
                  {item.muscle}
                </span>
                <span
                  style={{
                    fontFamily: 'var(--font-mono)',
                    fontSize: 11,
                    fontWeight: 600,
                    color: isFocused ? 'var(--fs-accent-text)' : 'var(--fs-muted)',
                  }}
                >
                  <span dir="ltr" className="kinetic-number">
                    {item.sets}
                  </span>{' '}
                  סטים
                </span>
              </div>
              <div
                style={{
                  height: 6,
                  background: 'var(--fs-surface-2)',
                  borderRadius: 999,
                  overflow: 'hidden',
                }}
              >
                <div
                  style={{
                    height: '100%',
                    width: '100%',
                    // scaleX instead of width: compositor-only animation.
                    // Origin = right, the RTL leading edge of the fill.
                    transform: `scaleX(${pct / 100})`,
                    transformOrigin: '100% 50%',
                    borderRadius: 999,
                    background: barColor(i),
                    transition: 'transform 0.5s ease',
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
