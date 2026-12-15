import { PartyPopper, Play } from 'lucide-react';
import { GlassActionButton } from '../../components/liquid-glass/glass-action-button';
import { BBT_PROGRAM_METADATA, getProgramDayMetadata } from '../../data/bbtProgramMetadata';
import type { TrainingDay } from '../../services/programProgressService';
import './program.css';

const PLAY_ICON = <Play size={16} aria-hidden="true" fill="currentColor" />;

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
          <span className="kinetic-number" dir="ltr">
            {day.exerciseCount}
          </span>{' '}
          תרגילים · {day.blockHe}
        </div>
      </div>
      <div dir="ltr" className="prog-continue-card__cta-wrap">
        <GlassActionButton
          material="tinted"
          size="lg"
          disabled={starting}
          pendingLabel="מתחילים…"
          successLabel="יוצאים לדרך"
          icon={PLAY_ICON}
          onAction={onStart}
          className="bg-[var(--fs-accent)] text-[var(--color-ink-on-accent)]"
        >
          התחלת האימון
        </GlassActionButton>
      </div>
    </div>
  );
}
