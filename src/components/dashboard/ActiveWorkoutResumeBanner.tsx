import { Play } from 'lucide-react';
import { memo, useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { prefetchRoute } from '../../utils/routePrefetch';
import {
  type ActiveWorkoutDraftSummary,
  readActiveWorkoutDraft,
  subscribeActiveWorkoutDraft,
} from './activeWorkoutDraftReader';
import './dashboard.css';
import { TACTILE_PRESS } from './surfaceStyles';

const warmWorkoutRoute = () => prefetchRoute('/workout');

interface ActiveWorkoutResumeBannerProps {
  /** Optional navigation override; defaults to navigating directly to `/workout`. */
  onResume?: () => void;
}

/**
 * Instant 1-tap resume banner displayed at the very top of Home whenever an
 * unfinalized active workout draft exists in `localStorage`.
 * Renders `null` (0 DOM, 0 layout shift) when no workout is in progress.
 */
export const ActiveWorkoutResumeBanner = memo(function ActiveWorkoutResumeBanner({
  onResume,
}: ActiveWorkoutResumeBannerProps = {}) {
  const navigate = useNavigate();
  const [draft, setDraft] = useState<ActiveWorkoutDraftSummary | null>(() =>
    readActiveWorkoutDraft()
  );

  useEffect(() => {
    const sync = () => setDraft(readActiveWorkoutDraft());
    return subscribeActiveWorkoutDraft(sync);
  }, []);

  const hasTimer = draft !== null && draft.startedAt !== null;
  useEffect(() => {
    if (!hasTimer) return;
    const id = window.setInterval(() => {
      setDraft(readActiveWorkoutDraft());
    }, 60_000);
    return () => window.clearInterval(id);
  }, [hasTimer]);

  const handleResume = useCallback(() => {
    if (onResume) {
      onResume();
      return;
    }
    navigate('/workout');
  }, [navigate, onResume]);

  if (!draft) return null;

  return (
    <section
      data-testid="active-workout-resume-banner"
      aria-label="אימון פעיל כרגע"
      className="db-resume-banner"
    >
      <div className="db-resume-body">
        <div className="db-resume-kicker">
          <span className="db-resume-live-dot" aria-hidden="true" />
          <span>אימון פעיל כרגע</span>
        </div>

        <h2 className="db-resume-title">
          <bdi>{draft.workoutName}</bdi>
        </h2>

        <div className="db-resume-stats">
          {draft.totalSets > 0 ? (
            <span>
              <span dir="ltr" className="kinetic-number db-resume-stat-strong">
                {draft.completedSets}/{draft.totalSets}
              </span>{' '}
              סטים
            </span>
          ) : (
            <span>
              {draft.exerciseCount === 1 ? (
                'תרגיל אחד'
              ) : (
                <>
                  <span dir="ltr" className="kinetic-number db-resume-stat-strong">
                    {draft.exerciseCount}
                  </span>{' '}
                  תרגילים
                </>
              )}
            </span>
          )}

          {draft.elapsedMinutes !== null && (
            <>
              <span aria-hidden="true">·</span>
              <span>
                {draft.elapsedMinutes === 0 ? (
                  'פחות מדקה'
                ) : (
                  <>
                    <span dir="ltr" className="kinetic-number db-resume-stat-strong">
                      {draft.elapsedMinutes}
                    </span>{' '}
                    דק׳
                  </>
                )}
              </span>
            </>
          )}
        </div>
      </div>

      <button
        type="button"
        onClick={handleResume}
        onMouseEnter={warmWorkoutRoute}
        onTouchStart={warmWorkoutRoute}
        onFocus={warmWorkoutRoute}
        className={`db-resume-cta focus-ring whitespace-nowrap ${TACTILE_PRESS}`}
      >
        {/* Media play triangle always points right (timeline convention, never flipped in RTL). */}
        <Play
          size={14}
          fill="currentColor"
          aria-hidden="true"
          className="db-play-nudge-sm shrink-0"
        />
        חזרה לאימון
      </button>
    </section>
  );
});
