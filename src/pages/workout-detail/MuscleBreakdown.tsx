/**
 * MuscleBreakdown — per-muscle volume bar chart for a completed session.
 * Per-muscle volume uses the canonical completedSetsVolume helper.
 */

import { m } from 'framer-motion';
import { Activity } from 'lucide-react';
import { MuscleMap } from '../../components/fitness/MuscleMap';
import { resolveMuscleKey, translateMuscle } from '../../constants/muscleNames';
import type { WorkoutExercise } from '../../types';
import { formatVolume } from '../../utils/dateUtils';
import { completedSetsVolume } from '../../utils/workoutMath';
import { SectionCard } from '../progress/components/SectionCard';
import './workoutDetail.css';

interface MuscleBreakdownProps {
  exercises: WorkoutExercise[];
  reduceMotion: boolean;
}

// Fresh Steel rank gradient — never uses --fs-signal (lime is PR-only).
const BAR_COLORS = [
  'var(--fs-accent)',
  'var(--fs-accent-2)',
  'color-mix(in srgb, var(--fs-accent-2) 65%, var(--fs-muted))',
  'var(--fs-muted)',
] as const;

export function MuscleBreakdown({ exercises, reduceMotion }: MuscleBreakdownProps) {
  const muscleStats = new Map<string, { sets: number; volume: number }>();
  const workedMuscles: string[] = [];
  const seenWorked = new Set<string>();

  for (const ex of exercises) {
    const muscleKey = resolveMuscleKey(ex) || 'Other';
    if (muscleKey !== 'Other' && !seenWorked.has(muscleKey)) {
      seenWorked.add(muscleKey);
      workedMuscles.push(muscleKey);
    }

    let sets = 0;
    for (const s of ex.sets) {
      if (s.isCompleted) sets += 1;
    }
    const volume = completedSetsVolume(ex.sets);
    const current = muscleStats.get(muscleKey);
    if (current) {
      current.sets += sets;
      current.volume += volume;
    } else {
      muscleStats.set(muscleKey, { sets, volume });
    }
  }

  let totalVolume = 0;
  for (const stats of muscleStats.values()) {
    totalVolume += stats.volume;
  }

  const sortedMuscles = Array.from(muscleStats.entries()).sort((a, b) => b[1].volume - a[1].volume);

  const getColor = (index: number): string =>
    BAR_COLORS[Math.min(index, BAR_COLORS.length - 1)] ?? 'var(--fs-muted)';

  return (
    <m.div
      initial={reduceMotion ? false : { opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={reduceMotion ? { duration: 0 } : { delay: 0.14, duration: 0.22 }}
    >
      <SectionCard className="wd-section-bordered">
        <h3 className="wd-breakdown-heading">
          <Activity size={15} aria-hidden="true" className="wd-icon-accent" />
          פילוח שרירים
        </h3>

        {workedMuscles.length > 0 && (
          <div className="wd-breakdown-map">
            <MuscleMap primary={workedMuscles} />
          </div>
        )}

        {/* Volume bar chart */}
        <div className="wd-breakdown-list">
          {sortedMuscles.slice(0, 6).map(([muscle, stats], index) => {
            const percentage = totalVolume > 0 ? (stats.volume / totalVolume) * 100 : 0;
            return (
              <div key={muscle}>
                <div className="wd-breakdown-row-head">
                  <span className="wd-breakdown-muscle">{translateMuscle(muscle)}</span>
                  <span className="wd-breakdown-stats">
                    <span dir="ltr" className="kinetic-number">
                      {stats.sets}
                    </span>{' '}
                    סטים ·{' '}
                    <span dir="ltr" className="kinetic-number">
                      {formatVolume(stats.volume)}
                    </span>{' '}
                    ק״ג
                  </span>
                </div>
                <div className="wd-breakdown-track">
                  <m.div
                    initial={reduceMotion ? false : { scaleX: 0 }}
                    animate={{ scaleX: percentage / 100 }}
                    transition={
                      reduceMotion ? { duration: 0 } : { delay: 0.2 + index * 0.05, duration: 0.4 }
                    }
                    className="wd-breakdown-fill"
                    style={{ backgroundColor: getColor(index) }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </SectionCard>
    </m.div>
  );
}
