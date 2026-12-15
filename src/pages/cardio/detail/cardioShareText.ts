import { cardioActivityConfig } from '../../../utils/cardio/activities';
import { cardioDistance, cardioPace, formatClock } from '../../../utils/cardio/format';
import type { CardioEffort } from '../../../utils/cardio/session';

/** One line for sharing: "ריצה · 5.2 ק״מ · 28:40 · 5:31 דק׳/ק״מ". */
export function cardioShareText(effort: CardioEffort, label?: string): string {
  const config = cardioActivityConfig(effort.activity);
  const parts = [label || config.label];
  const dist = cardioDistance(effort.activity, effort.distanceKm);
  if (dist) parts.push(`${dist.value} ${dist.unit}`);
  parts.push(formatClock(effort.durationSec));
  const pace = cardioPace(effort.activity, effort.distanceKm, effort.durationSec);
  if (pace) parts.push(`${pace.value} ${pace.unit}`);
  return `${parts.join(' · ')}\nנרשם ב־SparkOS Fitness`;
}
