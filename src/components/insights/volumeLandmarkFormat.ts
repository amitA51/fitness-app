import type { VolumePeriod, VolumeZone } from '../../services/analytics/volumeLandmarks';

export const PERIOD_OPTIONS: readonly { key: VolumePeriod; label: string }[] = [
  { key: 'this_week', label: 'השבוע' },
  { key: 'last_week', label: 'שבוע שעבר' },
  { key: 'avg_4w', label: 'ממוצע 4 שבועות' },
];

export const ZONE_LABEL_HE: Record<VolumeZone, string> = {
  below_mev: 'מתחת ל-MEV',
  optimal_mav: 'טווח צמיחה',
  approaching_mrv: 'קרוב ל-MRV',
  above_mrv: 'מעל MRV',
};

export function formatSetCount(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(1);
}
