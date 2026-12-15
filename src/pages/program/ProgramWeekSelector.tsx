import { BBT_PROGRAM_METADATA } from '../../data/bbtProgramMetadata';
import { TRAINING_DAYS } from '../../services/programProgressService';
import './program.css';

interface ProgramWeekSelectorProps {
  selectedWeek: number;
  currentWeek: number;
  completedSet: ReadonlySet<string>;
  onSelectWeek: (week: number) => void;
}

export function ProgramWeekSelector({
  selectedWeek,
  currentWeek,
  completedSet,
  onSelectWeek,
}: ProgramWeekSelectorProps) {
  return (
    <section className="prog-weeks" aria-label="בחירת שבוע בתוכנית">
      {BBT_PROGRAM_METADATA.blocks.map((b) => {
        const first = b.weeks[0];
        const last = b.weeks[b.weeks.length - 1];
        return (
          <div key={b.name}>
            <div className="prog-weeks__block-title">
              {b.nameHe} · שבועות{' '}
              <bdi dir="ltr" className="kinetic-number">
                {first}–{last}
              </bdi>
            </div>
            <div className="prog-weeks__grid">
              {b.weeks.map((w) => {
                const active = w === selectedWeek;
                const isCurrent = w === currentWeek;
                let doneInWeek = 0;
                for (const dt of TRAINING_DAYS) {
                  if (completedSet.has(`${w}-${dt}`)) doneInWeek += 1;
                }
                const weekCompleted = doneInWeek >= TRAINING_DAYS.length;

                return (
                  <button
                    key={w}
                    type="button"
                    className="prog-week-btn focus-ring"
                    data-active={active ? 'true' : undefined}
                    data-current={isCurrent ? 'true' : undefined}
                    data-completed={weekCompleted ? 'true' : undefined}
                    onClick={() => onSelectWeek(w)}
                    aria-pressed={active}
                    aria-label={`שבוע ${w}${isCurrent ? ' · השבוע הנוכחי' : ''}${doneInWeek > 0 ? ` · הושלמו ${doneInWeek} מתוך ${TRAINING_DAYS.length}` : ''}`}
                  >
                    <span className="kinetic-number prog-week-btn__num" dir="ltr">
                      {w}
                    </span>
                    {doneInWeek > 0 && (
                      <span aria-hidden="true" className="prog-week-btn__bar">
                        <span
                          className="prog-week-btn__bar-fill"
                          style={{
                            transform: `scaleX(${Math.min(1, doneInWeek / TRAINING_DAYS.length)})`,
                          }}
                        />
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        );
      })}
    </section>
  );
}
