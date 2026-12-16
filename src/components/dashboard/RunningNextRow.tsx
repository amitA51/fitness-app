// RunningNextRow — one quiet line on the home screen for runners: the coach's
// next run, one tap from the running coach. Shown only to someone who runs
// (a running goal, or two runs in the last two weeks), so a lifter's home
// stays exactly as it was. The home keeps a single "what's next" block; this
// is a row under it, not a second hero.

import { ChevronLeft } from 'lucide-react';
import { memo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useRunningCoach } from '../../hooks/useRunningCoach';
import { daysLeftText } from '../../pages/cardio/coach/coachFormat';
import { ActivityIcon } from '../cardio/ActivityIcon';
import { TACTILE_PRESS } from './surfaceStyles';

const DAY_MS = 24 * 60 * 60 * 1000;

export const RunningNextRow = memo(function RunningNextRow() {
  const navigate = useNavigate();
  const coach = useRunningCoach();
  const now = Date.now();
  const runsLast14 = coach.load.recentRuns.filter((r) => now - r.at <= 14 * DAY_MS).length;
  // A goal whose date has passed no longer earns a place on the home screen.
  const goal = coach.goal && coach.progress?.phase !== 'past' ? coach.goal : null;
  if (!goal && runsLast14 < 2) return null;

  const daysLeft = goal ? coach.progress?.daysLeft : null;
  const goalLine = goal
    ? daysLeft != null
      ? `${goal.label} · ${daysLeftText(daysLeft)}`
      : goal.label
    : 'מאמן הריצה';
  // "היום: מנוחה" already reads as the answer; the rest gets "הריצה הבאה:".
  const nextLine =
    coach.next.kind === 'rest' ? coach.next.title : `הריצה הבאה: ${coach.next.title}`;

  return (
    <button
      type="button"
      className={`choice-row focus-ring ${TACTILE_PRESS}`}
      onClick={() => navigate('/cardio/coach')}
    >
      <span
        className="choice-row-icon"
        aria-hidden="true"
        style={{ color: 'var(--fs-accent-text)' }}
      >
        <ActivityIcon activity="run" />
      </span>
      <span className="flex-1 min-w-0 grid gap-0.5 text-start">
        <span className="truncate text-[13px]" style={{ color: 'var(--fs-muted)' }}>
          {goalLine}
        </span>
        <span className="line-clamp-2 db-running-title">{nextLine}</span>
      </span>
      <ChevronLeft
        size={18}
        aria-hidden="true"
        className="ltr:rotate-180 shrink-0"
        style={{ color: 'var(--fs-muted)' }}
      />
    </button>
  );
});
