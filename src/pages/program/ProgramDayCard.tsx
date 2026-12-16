import { Check, ChevronDown, Dumbbell, Play } from 'lucide-react';
import { splitExerciseName } from '../../components/workout/core/exerciseDisplayName';
import {
  type BbtDay,
  enDashRange,
  getExerciseOptions,
  restRangeHe,
} from '../../services/programCatalogService';
import { HE_NOUNS, pluralizeHe } from '../../utils/pluralizeHe';
import { summarizeProgramDayVolume } from './programDaySummary';
import './program.css';

function VolumeCount({
  count,
  noun,
}: {
  count: number;
  noun: (typeof HE_NOUNS)[keyof typeof HE_NOUNS];
}) {
  if (count === 1) return <>{pluralizeHe(1, noun)}</>;
  return (
    <>
      <span dir="ltr" className="kinetic-number">
        {count}
      </span>{' '}
      {noun.many}
    </>
  );
}

interface ProgramDayCardProps {
  day: BbtDay;
  week: number;
  swaps: Record<string, string>;
  done: boolean;
  isCurrent: boolean;
  expanded: boolean;
  starting: boolean;
  onToggle: () => void;
  onStart: () => void;
  onSwap: (order: number, choice: string | null) => void;
}

export function ProgramDayCard({
  day,
  week,
  swaps,
  done,
  isCurrent,
  expanded,
  starting,
  onToggle,
  onStart,
  onSwap,
}: ProgramDayCardProps) {
  const volume = summarizeProgramDayVolume(day.exercises);

  return (
    <div className="prog-day-card" data-current={isCurrent ? 'true' : undefined}>
      <button
        type="button"
        onClick={onToggle}
        className="prog-day-card__trigger focus-ring"
        aria-expanded={expanded}
      >
        <div className="prog-day-card__icon" data-done={done ? 'true' : undefined}>
          {done ? (
            <Check size={16} aria-hidden="true" />
          ) : (
            <Dumbbell size={15} aria-hidden="true" />
          )}
        </div>
        <div className="prog-day-card__heading">
          <div className="prog-day-card__title">{day.dayHe}</div>
          <div className="prog-day-card__sub">
            <VolumeCount count={volume.exerciseCount} noun={HE_NOUNS.exercise} />
            {volume.totalSets > 0 && (
              <>
                {' · '}
                <VolumeCount count={volume.totalSets} noun={HE_NOUNS.set} />
              </>
            )}
            {volume.estimatedMinutes > 0 && (
              <>
                {' · '}
                <span dir="ltr" className="kinetic-number">
                  ~{volume.estimatedMinutes}
                </span>{' '}
                דק׳
              </>
            )}
            {done && (
              <>
                {' · '}
                <span className="prog-day-card__done">הושלם</span>
              </>
            )}
          </div>
        </div>
        <ChevronDown
          size={18}
          aria-hidden="true"
          className="prog-day-card__chevron"
          data-expanded={expanded ? 'true' : undefined}
        />
      </button>

      {expanded && (
        <div className="prog-day-card__panel">
          <ul className="prog-exercise-list">
            {day.exercises.map((ex) => {
              const options = getExerciseOptions(ex);
              const original = options[0];
              const chosenLabel =
                swaps[`${week}-${day.dayType}-${ex.order}`] ?? original?.label ?? ex.nameHe;
              const chosen = options.find((o) => o.label === chosenLabel) ?? original;
              const parsedLabel = splitExerciseName(chosenLabel);
              const chosenHe = chosen?.he ?? parsedLabel.primary;
              const chosenEn =
                parsedLabel.secondary ?? (chosenLabel !== chosenHe ? chosenLabel : null);
              const isSwapped = chosenLabel !== (original?.label ?? chosenLabel);

              return (
                <li key={ex.order} className="prog-exercise-item">
                  <div className="prog-exercise-item__head">
                    <span className="prog-exercise-item__name">
                      {chosenHe}
                      {isSwapped && <span className="prog-exercise-item__swapped">הוחלף</span>}
                    </span>
                    <span className="prog-exercise-item__prescription">
                      <bdi className="kinetic-number" dir="ltr">
                        {ex.workingSets}×{enDashRange(ex.reps)}
                      </bdi>
                    </span>
                  </div>

                  {chosenEn && (
                    <div className="prog-exercise-item__en">
                      <bdi dir="ltr">{chosenEn}</bdi>
                    </div>
                  )}

                  <div className="prog-exercise-item__tags">
                    <span className="prog-tag">
                      <bdi dir="ltr" className="kinetic-number">
                        RPE {ex.earlyRpe}→{ex.lastRpe}
                      </bdi>
                    </span>
                    <span className="prog-tag">
                      מנוחה{' '}
                      <bdi dir="ltr" className="kinetic-number">
                        {restRangeHe(ex.rest)}
                      </bdi>
                    </span>
                    {ex.techniqueHe ? (
                      <span className="prog-tag prog-tag--accent">{ex.techniqueHe}</span>
                    ) : null}
                  </div>

                  {options.length > 1 && (
                    <div className="prog-swaps">
                      <div className="prog-swaps__label">החלפת תרגיל</div>
                      <div className="prog-swaps__row">
                        {options.map((opt, oi) => {
                          const active = opt.label === chosenLabel;
                          return (
                            <button
                              key={opt.label}
                              type="button"
                              onClick={() => onSwap(ex.order, oi === 0 ? null : opt.label)}
                              aria-pressed={active}
                              className="prog-swap-pill focus-ring"
                            >
                              {opt.he}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>

          <button
            type="button"
            onClick={onStart}
            disabled={starting}
            className="start-workout-btn focus-ring whitespace-nowrap active:scale-[0.98] motion-reduce:active:scale-100 prog-start-day-btn"
          >
            <Play size={16} aria-hidden="true" fill="currentColor" />
            התחלת אימון זה
          </button>
        </div>
      )}
    </div>
  );
}
