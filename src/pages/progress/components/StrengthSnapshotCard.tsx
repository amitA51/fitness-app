// ============================================================================
// StrengthSnapshotCard — "are my main lifts moving?" on the overview.
// ============================================================================

import { TrendingDown, TrendingUp } from 'lucide-react';
import { memo, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import type { WorkoutSession } from '../../../types';
import '../progress.css';
import { type StrengthSnapshotEntry, strengthSnapshot } from '../progressMetrics';
import { exerciseLabel } from '../strengthFormat';
import { SectionCard } from './SectionCard';

const ROWS = 3;

/** The signed e1RM change, or nothing at all when there is no earlier window. */
function DeltaKg({ delta }: { delta: number | null }) {
  if (delta === null || delta === 0) return null;
  const up = delta > 0;
  const color = up ? 'var(--fs-accent-text)' : 'var(--atmo-strength-text)';
  const Icon = up ? TrendingUp : TrendingDown;
  return (
    <span className="kinetic-number pg-delta-chip" style={{ color }}>
      <Icon size={12} aria-hidden="true" />
      <span dir="ltr">
        {up ? '+' : '−'}
        {Math.abs(delta)}
      </span>
    </span>
  );
}

/** Hebrew aria text for a row: the lift, its number, and the change. */
function rowLabel(entry: StrengthSnapshotEntry): string {
  const name = exerciseLabel(entry.exerciseName);
  const base = `${name}. אחד חזרה מרבי משוער ${entry.e1RM} קילוגרם`;
  if (entry.delta === null || entry.delta === 0) return `${base}. פתיחת פירוט`;
  const dir = entry.delta > 0 ? 'עלייה' : 'ירידה';
  return `${base}. ${dir} של ${Math.abs(entry.delta)} קילוגרם מול ארבעת השבועות שקדמו. פתיחת פירוט`;
}

export const StrengthSnapshotCard = memo(function StrengthSnapshotCard({
  sessions,
}: {
  /** Already filtered to completed sessions by the page. */
  sessions: WorkoutSession[];
}) {
  const navigate = useNavigate();
  const entries = useMemo(() => strengthSnapshot(sessions, ROWS), [sessions]);

  if (entries.length === 0) return null;

  return (
    <SectionCard>
      <div className="mb-3">
        <span className="pg-kicker">
          הכי מאומנים · <span dir="ltr">1RM</span> משוער
        </span>
      </div>

      <div className="grid gap-2">
        {entries.map((entry) => (
          <button
            key={entry.exerciseName}
            type="button"
            className="pg-snapshot-row focus-ring active:scale-[0.99] motion-reduce:active:scale-100"
            aria-label={rowLabel(entry)}
            onClick={() =>
              navigate('/progress', {
                state: { tab: 'workouts', subTab: 'strength', exercise: entry.exerciseName },
              })
            }
          >
            <span className="pg-snapshot-name">{exerciseLabel(entry.exerciseName)}</span>
            <span className="flex items-baseline gap-1.5 shrink-0">
              <DeltaKg delta={entry.delta} />
              <span
                className="kinetic-number text-[22px] font-bold leading-none tracking-[-0.02em] text-[var(--fs-ink)]"
                dir="ltr"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                {entry.e1RM}
              </span>
              <span className="text-xs font-semibold text-[var(--fs-muted)]">ק״ג</span>
            </span>
          </button>
        ))}
      </div>
    </SectionCard>
  );
});

export default StrengthSnapshotCard;
