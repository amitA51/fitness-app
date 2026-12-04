import { ChevronLeft, ShieldCheck, Trophy } from 'lucide-react';
import { memo, useMemo } from 'react';
import { translateMuscle } from '../../constants/muscleNames';
import type { MuscleGroupLastTrained } from '../../hooks/fitness/insightsAggregator';
import type { PersonalRecord } from '../../types';

interface RecentPRsReadinessCardProps {
  allPRs: PersonalRecord[];
  muscleGroups: MuscleGroupLastTrained[];
  onOpenStrength: () => void;
}

/**
 * Compact Dashboard card surfacing already-loaded PRs and muscle recovery
 * readiness (zero extra IndexedDB reads).
 */
export const RecentPRsReadinessCard = memo(function RecentPRsReadinessCard({
  allPRs,
  muscleGroups,
  onOpenStrength,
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

  const readyMuscles = useMemo(() => {
    const seen = new Set<string>();
    const list: { label: string; daysSince: number }[] = [];
    const sorted = [...muscleGroups].sort((a, b) => b.daysSince - a.daysSince);
    for (const mg of sorted) {
      if (mg.daysSince < 3) continue;
      const label = translateMuscle(mg.muscle);
      if (label === 'קרדיו' || label === 'אחר' || seen.has(label)) continue;
      seen.add(label);
      list.push({ label, daysSince: mg.daysSince });
      if (list.length >= 4) break;
    }
    return list;
  }, [muscleGroups]);

  if (topPRs.length === 0 && readyMuscles.length === 0) return null;

  return (
    <section
      aria-label="שיאים ומוכנות שרירים"
      className="fs-surface-card space-y-4"
      style={{ padding: '18px 18px' }}
    >
      {topPRs.length > 0 && (
        <div className="space-y-2.5">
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
                minHeight: 32,
                color: 'var(--fs-accent-text)',
                fontFamily: 'var(--font-body)',
                fontSize: 12,
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              לכל השיאים
              <ChevronLeft size={14} aria-hidden="true" />
            </button>
          </div>

          <div className="space-y-1.5">
            {topPRs.map((pr) => (
              <div
                key={pr.id}
                className="flex items-center justify-between gap-3 px-3 py-2 rounded-xl"
                style={{
                  background: 'var(--fs-surface-2)',
                  borderInlineEnd: '2px solid var(--fs-accent)',
                }}
              >
                <span
                  className="truncate"
                  style={{
                    fontFamily: 'var(--font-body)',
                    fontSize: 13,
                    fontWeight: 500,
                    color: 'var(--fs-ink)',
                  }}
                >
                  {pr.exerciseName.split('|')[0]?.trim() || pr.exerciseName}
                </span>
                <span
                  dir="ltr"
                  className="kinetic-number shrink-0"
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
            ))}
          </div>
        </div>
      )}

      {readyMuscles.length > 0 && (
        <div
          className="space-y-2"
          style={{
            paddingTop: topPRs.length > 0 ? 12 : 0,
            borderTop: topPRs.length > 0 ? '1px solid var(--color-separator)' : 'none',
          }}
        >
          <div className="flex items-center gap-2">
            <ShieldCheck size={15} style={{ color: 'var(--fs-accent-text)' }} aria-hidden="true" />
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
              <span
                key={m.label}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs"
                style={{
                  background: 'color-mix(in srgb, var(--fs-accent) 12%, var(--fs-surface-2))',
                  color: 'var(--fs-ink)',
                  fontFamily: 'var(--font-body)',
                }}
              >
                <span style={{ fontWeight: 600 }}>{m.label}</span>
                <span style={{ color: 'var(--fs-muted)' }}>· {m.daysSince} ימים</span>
              </span>
            ))}
          </div>
        </div>
      )}
    </section>
  );
});
