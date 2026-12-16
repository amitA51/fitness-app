import {
  Activity,
  Bike,
  Dumbbell,
  Flower2,
  Footprints,
  Gauge,
  Goal,
  HandFist,
  type LucideIcon,
  Mountain,
  MountainSnow,
  Music,
  PersonStanding,
  Sailboat,
  StretchHorizontal,
  TrendingUp,
  Trophy,
  Volleyball,
  Waves,
  Zap,
} from 'lucide-react';
import { memo } from 'react';
import type { CardioActivity } from '../../types';

const ICONS: Record<CardioActivity, LucideIcon> = {
  run: Footprints,
  treadmill: Gauge,
  walk: PersonStanding,
  hike: Mountain,
  cycle: Bike,
  indoor_cycle: Bike,
  row: Sailboat,
  elliptical: Activity,
  stairs: TrendingUp,
  swim: Waves,
  jump_rope: Zap,
  hiit: Zap,
  yoga: Flower2,
  pilates: StretchHorizontal,
  stretching: StretchHorizontal,
  dance: Music,
  crossfit: Dumbbell,
  combat: HandFist,
  padel: Volleyball,
  tennis: Volleyball,
  soccer: Goal,
  basketball: Trophy,
  climbing: MountainSnow,
  sup: Sailboat,
  kayak: Sailboat,
  surf: Waves,
  ski: MountainSnow,
  other: Activity,
};

interface ActivityIconProps {
  activity: CardioActivity;
  size?: number;
}

/** Lucide glyph of a cardio activity. Decorative — the label carries meaning. */
export const ActivityIcon = memo(function ActivityIcon({ activity, size = 22 }: ActivityIconProps) {
  const Icon = ICONS[activity] ?? Activity;
  return <Icon size={size} aria-hidden="true" />;
});
