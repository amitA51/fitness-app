import { cardioDistance, cardioPace, formatClock } from '../../utils/cardio/format';
import type { CardioEffort } from '../../utils/cardio/session';

/** Plain-text twin of CardioEffortLine, for share text and screen-reader labels. */
export function cardioEffortText(
  effort: Pick<CardioEffort, 'activity' | 'distanceKm' | 'durationSec'>
): string {
  const parts = [formatClock(effort.durationSec)];
  const dist = cardioDistance(effort.activity, effort.distanceKm);
  if (dist) parts.push(`${dist.value} ${dist.unit}`);
  const pace = cardioPace(effort.activity, effort.distanceKm, effort.durationSec);
  if (pace) parts.push(`${pace.value} ${pace.unit}`);
  return parts.join(' · ');
}
