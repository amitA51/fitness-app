import { m } from 'framer-motion';
import { StepPathTimeline } from '../../components/ui/StepPathTimeline';
import { BBT_PROGRAM_METADATA } from '../../data/bbtProgramMetadata';
import { TRAINING_DAYS } from '../../services/programProgressService';
import './program.css';

const EASE_OUT: [number, number, number, number] = [0.16, 1, 0.3, 1];
const TOTAL_DAYS = BBT_PROGRAM_METADATA.totalWeeks * TRAINING_DAYS.length;

interface ProgramHeroHeaderProps {
  completedSet: ReadonlySet<string>;
  currentWeek: number;
  reduceMotion: boolean;
}

export function ProgramHeroHeader({
  completedSet,
  currentWeek,
  reduceMotion,
}: ProgramHeroHeaderProps) {
  const pct = Math.round((completedSet.size / TOTAL_DAYS) * 100);

  const timelineItems = BBT_PROGRAM_METADATA.blocks.map((b, idx) => {
    const blockDaysTotal = b.weeks.length * TRAINING_DAYS.length;
    let blockDaysDone = 0;
    for (const w of b.weeks) {
      for (const dt of TRAINING_DAYS) {
        if (completedSet.has(`${w}-${dt}`)) blockDaysDone += 1;
      }
    }
    const isCurrentBlock = b.weeks.includes(currentWeek);
    return {
      id: b.name,
      badge: String(idx + 1),
      label: b.nameHe,
      sublabel: `${b.weeks[0]}–${b.weeks[b.weeks.length - 1]}`,
      status:
        blockDaysDone >= blockDaysTotal
          ? ('done' as const)
          : isCurrentBlock
            ? ('current' as const)
            : ('upcoming' as const),
    };
  });

  return (
    <header className="prog-header">
      <div className="prog-header__kicker">
        <bdi dir="ltr">{BBT_PROGRAM_METADATA.level}</bdi> ·{' '}
        <span className="kinetic-number" dir="ltr">
          {BBT_PROGRAM_METADATA.totalWeeks}
        </span>{' '}
        שבועות
      </div>
      <h1 className="prog-header__title">{BBT_PROGRAM_METADATA.titleHe}</h1>
      <p className="prog-header__subtitle">
        <span className="kinetic-number" dir="ltr">
          5
        </span>{' '}
        אימונים בשבוע · התקדמות מודרכת לפי <bdi dir="ltr">RPE</bdi>
      </p>

      {/* Progress bar & mesocycle step path */}
      <div className="prog-progress">
        <div className="prog-progress__meta">
          <span>
            <bdi className="kinetic-number" dir="ltr">
              {completedSet.size}/{TOTAL_DAYS}
            </bdi>{' '}
            אימונים הושלמו
          </span>
          <span className="kinetic-number" dir="ltr">
            {pct}%
          </span>
        </div>
        <div aria-hidden="true" className="prog-progress__track">
          <m.div
            initial={reduceMotion ? false : { scaleX: 0 }}
            animate={{ scaleX: pct / 100 }}
            transition={reduceMotion ? { duration: 0 } : { duration: 0.22, ease: EASE_OUT }}
            className="prog-progress__fill"
          />
        </div>
        <div className="prog-timeline-wrap">
          <StepPathTimeline
            orientation="horizontal"
            ariaLabel="בלוקי תוכנית 12 השבועות"
            items={timelineItems}
          />
        </div>
      </div>
    </header>
  );
}
