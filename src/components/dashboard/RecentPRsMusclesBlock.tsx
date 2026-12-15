import { ChevronLeft, Clock, ShieldCheck, Trophy } from 'lucide-react';
import { memo } from 'react';
import { Link } from 'react-router-dom';
import type { PersonalRecord } from '../../types';
import { displayExerciseName } from './homeStats';
import type { MuscleReadinessChip } from './readinessCardData';
import { TACTILE_PRESS } from './surfaceStyles';

interface RecentPRsMusclesBlockProps {
  topPRs: readonly PersonalRecord[];
  readyMuscles: readonly MuscleReadinessChip[];
  recoveringMuscles: readonly MuscleReadinessChip[];
  hasTopBlock: boolean;
  onOpenStrength: () => void;
}

export const RecentPRsMusclesBlock = memo(function RecentPRsMusclesBlock({
  topPRs,
  readyMuscles,
  recoveringMuscles,
  hasTopBlock,
  onOpenStrength,
}: RecentPRsMusclesBlockProps) {
  const hasMusclesSection = readyMuscles.length > 0 || recoveringMuscles.length > 0;

  return (
    <>
      {topPRs.length > 0 && (
        <div className={`space-y-2.5 ${hasTopBlock ? 'db-readiness-divider' : ''}`}>
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <Trophy
                size={15}
                className="shrink-0"
                style={{ color: 'var(--fs-accent-text)' }}
                aria-hidden="true"
              />
              <h3 className="db-readiness-heading">שיאים אחרונים</h3>
            </div>
            <button
              type="button"
              onClick={onOpenStrength}
              className={`db-readiness-link-btn inline-flex items-center gap-0.5 focus-ring whitespace-nowrap ${TACTILE_PRESS}`}
            >
              לכל השיאים
              <ChevronLeft size={14} aria-hidden="true" className="ltr:rotate-180" />
            </button>
          </div>

          <div className="space-y-2">
            {topPRs.map((pr) => (
              <div key={pr.id} className="db-pr-row flex items-center justify-between gap-3">
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className="db-pr-badge"
                    style={{
                      background: 'var(--fs-signal)',
                      color: 'var(--color-on-mustard)',
                    }}
                  >
                    שיא
                  </span>
                  <span className="truncate db-pr-name">
                    <bdi>{displayExerciseName(pr.exerciseName)}</bdi>
                  </span>
                </div>
                <span className="inline-flex items-baseline gap-1 shrink-0">
                  <span dir="ltr" className="kinetic-number db-pr-weight">
                    {pr.weight} × {pr.reps}
                  </span>
                  <span className="db-pr-unit">ק״ג</span>
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {hasMusclesSection && (
        <div
          className={`space-y-3 ${topPRs.length > 0 || hasTopBlock ? 'db-readiness-divider' : ''}`}
        >
          {readyMuscles.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center gap-2">
                <ShieldCheck
                  size={15}
                  className="shrink-0"
                  style={{ color: 'var(--fs-accent-text)' }}
                  aria-hidden="true"
                />
                <h3 className="db-readiness-heading">שרירים מוכנים לאימון</h3>
              </div>
              <div className="flex flex-wrap gap-2">
                {readyMuscles.map((m) => (
                  <Link
                    key={m.label}
                    to={`/templates?muscle=${encodeURIComponent(m.label)}`}
                    aria-label={`בחירת תבנית ל${m.label} · ${m.daysSince} ימים מאז האימון האחרון`}
                    className={`db-muscle-ready-chip inline-flex items-center gap-1.5 px-3 rounded-full text-xs focus-ring ${TACTILE_PRESS} [@media(hover:hover)]:hover:border-[var(--fs-accent)]`}
                  >
                    <span className="font-semibold">{m.label}</span>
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
                  className="shrink-0"
                  style={{ color: 'var(--fs-muted)' }}
                  aria-hidden="true"
                />
                <h3 className="db-readiness-subheading">מתאוששים עכשיו</h3>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {recoveringMuscles.map((m) => (
                  <span
                    key={m.label}
                    className="db-muscle-recovering-chip inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-full text-xs"
                  >
                    <span className="font-semibold" style={{ color: 'var(--fs-ink)' }}>
                      {m.label}
                    </span>
                    <span>· {m.daysSince === 0 ? 'היום' : 'אתמול'}</span>
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </>
  );
});
