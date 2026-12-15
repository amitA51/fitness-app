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
import { completedSetsVolume, computeSessionStats, setVolume } from '../../utils/workoutMath';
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

          {/* Best Set Highlight */}
          {bestSet && (
            <div className="wd-best-set">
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

          {/* Sets Tray */}
          <div className="wd-sets-tray">
            <div className="wd-sets-head">
              <span>סט</span>
              <span className="text-center">משקל</span>
              <span className="text-center">חזרות</span>
              <span className="text-center">נפח</span>
            </div>

            {completedSets.map((set, setIndex) => (
              <div key={set.id || `set-${set.setNumber ?? setIndex + 1}`} className="wd-sets-row">
                <span dir="ltr" className="wd-sets-cell wd-sets-cell--start kinetic-number">
                  {set.setNumber || setIndex + 1}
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
              </div>
            ))}
          </div>
        </div>
      </Card>
    </m.div>
  );
}
