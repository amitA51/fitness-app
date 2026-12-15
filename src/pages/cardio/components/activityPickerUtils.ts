import type { CardioActivity } from '../../../types';
import {
  CARDIO_ACTIVITIES,
  type CardioGroup,
  DEFAULT_TOP_ACTIVITIES,
} from '../../../utils/cardio/activities';

/** The quick row: the most-used, with the current choice always in it. */
export function quickActivities(
  value: CardioActivity,
  top: readonly CardioActivity[]
): CardioActivity[] {
  const list = top.length > 0 ? [...top] : [...DEFAULT_TOP_ACTIVITIES];
  if (list.includes(value)) return list;
  return [value, ...list.slice(0, Math.max(0, list.length - 1))];
}

/** Pre-grouped activity IDs by group, computed once to avoid repeated filter+map per render. */
export const ACTIVITIES_BY_GROUP: Readonly<Record<CardioGroup, readonly CardioActivity[]>> =
  CARDIO_ACTIVITIES.reduce(
    (acc, item) => {
      acc[item.group].push(item.id);
      return acc;
    },
    {
      run_walk: [] as CardioActivity[],
      ride_water: [] as CardioActivity[],
      studio: [] as CardioActivity[],
      games: [] as CardioActivity[],
    }
  );
