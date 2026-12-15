import { memo } from 'react';
import { cardioDistance, cardioPace, formatClock } from '../../utils/cardio/format';
import type { CardioEffort } from '../../utils/cardio/session';

interface CardioEffortLineProps {
  effort: Pick<CardioEffort, 'activity' | 'distanceKm' | 'durationSec'>;
  /** Show the pace / speed too (default true). */
  withPace?: boolean;
}

/**
 * "28:40 · 5.2 ק״מ · 5:31 דק׳/ק״מ" — the one-line summary of a cardio effort,
 * every number bidi-isolated so the line reads right inside Hebrew text.
 */
export const CardioEffortLine = memo(function CardioEffortLine({
  effort,
  withPace = true,
}: CardioEffortLineProps) {
  const dist = cardioDistance(effort.activity, effort.distanceKm);
  const pace = withPace ? cardioPace(effort.activity, effort.distanceKm, effort.durationSec) : null;
  return (
    <span>
      <span dir="ltr" className="kinetic-number tabular-nums">
        {formatClock(effort.durationSec)}
      </span>
      {dist && (
        <>
          {' · '}
          <span dir="ltr" className="kinetic-number tabular-nums">
            {dist.value}
          </span>{' '}
          {dist.unit}
        </>
      )}
      {pace && (
        <>
          {' · '}
          <span dir="ltr" className="kinetic-number tabular-nums">
            {pace.value}
          </span>{' '}
          {pace.unit}
        </>
      )}
    </span>
  );
});

export default CardioEffortLine;
