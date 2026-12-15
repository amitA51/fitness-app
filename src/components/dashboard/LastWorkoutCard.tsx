// ============================================================================
// LastWorkoutCard — "what did I last do", one tap from its full detail.
// ============================================================================
// The whole card is the link to `/detail/:id` (44px+ target, one obvious tap).
// Chevron points toward the reading direction (left in RTL = forward), matching
// the other dashboard rows. Lime --fs-signal appears ONLY on the PR chip, paired
// with its documented ink token so it reads in all theme modes.

import { Activity, ChevronLeft, Dumbbell, Trophy } from 'lucide-react';
import { memo } from 'react';
import { Link } from 'react-router-dom';
import { UNIT_KM, formatKm } from '../../utils/cardio/format';
import { formatThousandsDecimal } from '../../utils/formatThousands';
import { formatDuration } from '../../utils/workoutFormatters';
import type { LastWorkoutRecap } from './homeStats';
import { DASHBOARD_SURFACE_CARD, TACTILE_PRESS } from './surfaceStyles';

interface LastWorkoutCardProps {
  recap: LastWorkoutRecap;
}

export const LastWorkoutCard = memo(function LastWorkoutCard({ recap }: LastWorkoutCardProps) {
  const isCardioOnly = recap.distanceKm > 0 && recap.volume === 0;

  return (
    <Link
      to={`/detail/${recap.id}`}
      className={`${DASHBOARD_SURFACE_CARD} db-last-workout-link magnetic-card focus-ring ${TACTILE_PRESS}`}
      aria-label={`האימון האחרון: ${recap.name}, ${recap.dateLabel}`}
    >
      <span aria-hidden="true" className="db-last-workout-orb">
        {isCardioOnly ? (
          <Activity size={18} strokeWidth={2} />
        ) : (
          <Dumbbell size={18} strokeWidth={2} />
        )}
      </span>

      <span className="min-w-0 flex-1 grid gap-1">
        <span className="db-last-workout-kicker">האימון האחרון · {recap.dateLabel}</span>

        <span className="db-last-workout-name">
          <bdi>{recap.name}</bdi>
        </span>

        <span className="db-last-workout-stats">
          {recap.durationSec > 0 && (
            <span className="db-last-workout-stat">{formatDuration(recap.durationSec)}</span>
          )}
          {recap.durationSec > 0 && recap.volume > 0 && (
            <span aria-hidden="true" className="db-last-workout-stat">
              ·
            </span>
          )}
          {recap.volume > 0 && (
            <span className="db-last-workout-stat">
              <span dir="ltr" className="kinetic-number db-last-workout-stat-strong">
                {formatThousandsDecimal(Math.round(recap.volume))}
              </span>{' '}
              ק״ג
            </span>
          )}
          {recap.distanceKm > 0 && (
            <span className="db-last-workout-stat">
              {(recap.durationSec > 0 || recap.volume > 0) && (
                <span aria-hidden="true" className="me-2">
                  ·
                </span>
              )}
              <span dir="ltr" className="kinetic-number db-last-workout-stat-strong">
                {formatKm(recap.distanceKm)}
              </span>{' '}
              {UNIT_KM}
            </span>
          )}
          {recap.prCount > 0 && (
            <span
              className="inline-flex items-center gap-1 db-last-workout-pr-pill"
              style={{
                background: 'var(--fs-signal)',
                color: 'var(--color-on-mustard)',
              }}
            >
              <Trophy size={12} strokeWidth={2.3} aria-hidden="true" />
              {recap.prCount === 1 ? (
                'שיא חדש'
              ) : (
                <>
                  <span dir="ltr" className="kinetic-number">
                    {recap.prCount}
                  </span>{' '}
                  שיאים חדשים
                </>
              )}
            </span>
          )}
        </span>
      </span>

      <ChevronLeft
        size={18}
        aria-hidden="true"
        className="ltr:rotate-180 shrink-0"
        style={{ color: 'var(--fs-muted)' }}
      />
    </Link>
  );
});

export default LastWorkoutCard;
