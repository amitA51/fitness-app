/**
 * ExerciseCard — one completed exercise: header, best set, and per-set grid.
 * Volume and best-set come from the canonical workoutMath helpers so the
 * numbers match every other screen.
 */

import { m } from 'framer-motion';
import { Trophy } from 'lucide-react';
import { CardioEffortLine } from '../../components/cardio/CardioEffortLine';
import { Card } from '../../components/ui/Card';
import { splitExerciseName } from '../../components/workout/core/exerciseDisplayName';
import { resolveMuscleKey, translateMuscle } from '../../constants/muscleNames';
import type { WorkoutExercise } from '../../types';
import { cardioActivityConfig } from '../../utils/cardio/activities';
import { cardioEffortOf } from '../../utils/cardio/session';
import { formatVolume } from '../../utils/dateUtils';
import { cn } from '../../utils/styles';
import { completedSetsVolume, computeSessionStats, setVolume } from '../../utils/workoutMath';
import { deriveBestExerciseE1RM, formatRpeValue } from './helpers';
import './workoutDetail.css';

interface ExerciseCardProps {
  exercise: WorkoutExercise;
  index: number;
  reduceMotion: boolean;
}

export function ExerciseCard({ exercise, index, reduceMotion }: ExerciseCardProps) {
  // A treadmill / rower inside a gym session: time + distance, not kg × reps.
  const cardio = cardioEffortOf(exercise);
  if (cardio) {
    const rawCardioName =
      exercise.exerciseName || exercise.name || cardioActivityConfig(cardio.activity).label;
    const parsedCardio = splitExerciseName(rawCardioName);
    return (
      <m.div
        initial={reduceMotion ? false : { opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        transition={reduceMotion ? { duration: 0 } : { delay: index * 0.06, duration: 0.24 }}
      >
        <Card variant="elevated" asymmetric className="wd-exercise-card--cardio">
          <h3 className="wd-exercise-title">{parsedCardio.primary}</h3>
          {parsedCardio.secondary && (
            <p className="wd-exercise-subtitle">
              <bdi dir="ltr">{parsedCardio.secondary}</bdi>
            </p>
          )}
          <p className="wd-exercise-cardio-line">
            <CardioEffortLine effort={cardio} />
          </p>
        </Card>
      </m.div>
    );
  }

  const completedSets = exercise.sets.filter((s) => s.isCompleted);
  const totalVolume = completedSetsVolume(exercise.sets);
  // Best working set (warmups excluded by setVolume) via the canonical SSOT.
  const bestSet = computeSessionStats({ exercises: [exercise] }).exerciseStats[0]?.bestSet ?? null;
  const bestE1RM = deriveBestExerciseE1RM(exercise.sets);
  const hasAnyRpe = completedSets.some(
    (s) => typeof s.rpe === 'number' && Number.isFinite(s.rpe) && s.rpe > 0
  );
  const parsedName = splitExerciseName(exercise.exerciseName || exercise.name);
  const muscleHe = translateMuscle(resolveMuscleKey(exercise));

  return (
    <m.div
      initial={reduceMotion ? false : { opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={reduceMotion ? { duration: 0 } : { delay: index * 0.06, duration: 0.24 }}
    >
      <Card variant="elevated" asymmetric noPadding className="wd-exercise-card">
        <div className="wd-exercise-body">
          {/* Exercise Header */}
          <div className="wd-exercise-head">
            <div className="wd-exercise-title-col">
              <h3 className="wd-exercise-title">{parsedName.primary}</h3>
              {parsedName.secondary && (
                <p className="wd-exercise-subtitle">
                  <bdi dir="ltr">{parsedName.secondary}</bdi>
                </p>
              )}
              <div className="wd-exercise-meta">
                <span className="wd-muscle-pill">{muscleHe}</span>
                {exercise.tempo && (
                  <span className="wd-tempo-label">
                    טמפו:{' '}
                    <bdi dir="ltr" className="kinetic-number">
                      {exercise.tempo}
                    </bdi>
                  </span>
                )}
              </div>
            </div>

            {/* Volume badge */}
            <div className="wd-volume-pill">
              <span dir="ltr" className="kinetic-number">
                {formatVolume(totalVolume)}
              </span>{' '}
              ק״ג
            </div>
          </div>

          {/* Best Set Highlight & Estimated 1RM */}
          {(bestSet || bestE1RM !== null) && (
            <div className="wd-best-set">
              {bestSet && (
                <div className="wd-best-set__main">
                  <Trophy size={14} aria-hidden="true" className="wd-icon-accent" />
                  <span className="wd-best-set__label">הסט הטוב ביותר:</span>
                  <span className="wd-best-set__val">
                    <span dir="ltr" className="kinetic-number">
                      {bestSet.weight}
                    </span>{' '}
                    ק״ג ×{' '}
                    <span dir="ltr" className="kinetic-number">
                      {bestSet.reps}
                    </span>{' '}
                    חזרות
                  </span>
                </div>
              )}
              {bestE1RM !== null && (
                <span className="wd-e1rm-pill">
                  <span>
                    <bdi dir="ltr">e1RM</bdi> משוער:{' '}
                    <span dir="ltr" className="kinetic-number wd-e1rm-pill__num">
                      {bestE1RM}
                    </span>{' '}
                    ק״ג
                  </span>
                </span>
              )}
            </div>
          )}

          {/* Sets Tray */}
          <div className="wd-sets-tray">
            <div className={cn('wd-sets-head', hasAnyRpe && 'wd-sets-head--with-rpe')}>
              <span>סט</span>
              <span className="text-center">משקל</span>
              <span className="text-center">חזרות</span>
              <span className="text-center">נפח</span>
              {hasAnyRpe && <span className="text-center">מאמץ</span>}
            </div>

            {completedSets.map((set, setIndex) => {
              const rpeValue =
                typeof set.rpe === 'number' && Number.isFinite(set.rpe) && set.rpe > 0
                  ? set.rpe
                  : null;
              return (
                <div
                  key={set.id || `set-${set.setNumber ?? setIndex + 1}`}
                  className={cn(
                    'wd-sets-row',
                    hasAnyRpe && 'wd-sets-row--with-rpe',
                    set.isWarmup && 'wd-sets-row--warmup'
                  )}
                >
                  <span className="wd-sets-cell wd-sets-cell--start">
                    {set.isWarmup ? (
                      <span className="wd-warmup-chip">חימום</span>
                    ) : (
                      <span dir="ltr" className="kinetic-number">
                        {set.setNumber || setIndex + 1}
                      </span>
                    )}
                  </span>
                  <span className="wd-sets-cell">
                    <span dir="ltr" className="kinetic-number">
                      {set.weight || 0}
                    </span>{' '}
                    ק״ג
                  </span>
                  <span dir="ltr" className="wd-sets-cell kinetic-number">
                    {set.reps || 0}
                  </span>
                  <span dir="ltr" className="wd-sets-cell wd-sets-cell--muted kinetic-number">
                    {setVolume(set).toLocaleString()}
                  </span>
                  {hasAnyRpe && (
                    <span className="wd-sets-cell wd-sets-cell--rpe">
                      {rpeValue !== null && (
                        <span dir="ltr" className="wd-rpe-pill kinetic-number">
                          RPE {formatRpeValue(rpeValue)}
                        </span>
                      )}
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </Card>
    </m.div>
  );
}
