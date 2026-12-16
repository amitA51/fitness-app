import { PartyPopper, Play } from 'lucide-react';
import { BBT_PROGRAM_METADATA, getProgramDayMetadata } from '../../data/bbtProgramMetadata';
import type { TrainingDay } from '../../services/programProgressService';
import { HE_NOUNS, pluralizeHe } from '../../utils/pluralizeHe';
import './program.css';

interface ProgramContinueCardProps {
  status: 'active' | 'completed';
  week: number;
  dayType: TrainingDay;
  starting: boolean;
  onStart: () => void;
}

export function ProgramContinueCard({
  status,
  week,
  dayType,
  starting,
  onStart,
}: ProgramContinueCardProps) {
  if (status !== 'active') {
    return (
      <div className="prog-complete-banner">
        <PartyPopper size={20} aria-hidden="true" />
        <span>
          סיימתם את כל{' '}
          <span className="kinetic-number" dir="ltr">
            {BBT_PROGRAM_METADATA.totalWeeks}
          </span>{' '}
          השבועות! כל הכבוד.
        </span>
      </div>
    );
  }

  const day = getProgramDayMetadata(week, dayType);
  if (!day) return null;

  return (
    <div className="prog-continue-card">
      <div>
        <div className="prog-continue-card__kicker">האימון הבא שלכם</div>
        <h2 className="prog-continue-card__title">
          שבוע{' '}
          <span className="kinetic-number" dir="ltr">
            {week}
          </span>{' '}
          · {day.dayHe}
        </h2>
        <div className="prog-continue-card__meta">
          {day.exerciseCount === 1 ? (
            pluralizeHe(1, HE_NOUNS.exercise)
          ) : (
            <>
              <span className="kinetic-number" dir="ltr">
                {day.exerciseCount}
              </span>{' '}
              {HE_NOUNS.exercise.many}
            </>
          )}{' '}
          · {day.blockHe}
        </div>
      </div>
      <div className="prog-continue-card__cta-wrap">
        <button
          type="button"
          onClick={onStart}
          disabled={starting}
          aria-busy={starting || undefined}
          className="btn btn-primary focus-ring w-full min-h-[48px]"
        >
          <Play size={16} aria-hidden="true" fill="currentColor" />
          <span>{starting ? 'מתחילים…' : 'התחלת האימון'}</span>
        </button>
      </div>
    </div>
  );
}
