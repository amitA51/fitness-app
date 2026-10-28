// Cardio other than running in the last 30 days: one row per discipline
// (walking, cycling, rowing, swimming), and one row per sport for the rest —
// yoga, padel and the rowing machine each keep their own name and icon.

import { ActivityIcon } from '../../../../components/cardio/ActivityIcon';
import {
  type ActivityTotal,
  CARDIO_DISCIPLINE_LABELS,
  type DisciplineTotal,
  UNIT_KM,
  cardioActivityConfig,
  formatClock,
  formatKm,
} from '../../../../utils/cardio';
import { SectionCard } from '../../components/SectionCard';
import { rowStyle, titleStyle } from './styles';

interface Row {
  key: string;
  label: string;
  activity: ActivityTotal['activity'] | null;
  distanceKm: number;
  durationSec: number;
}

interface OtherCardioCardProps {
  /** Per-discipline totals; the "other" discipline is ignored (see `activities`). */
  totals: readonly DisciplineTotal[];
  /** Per-activity totals of the efforts in the "other" discipline. */
  activities?: readonly ActivityTotal[];
  title?: string;
}

export function OtherCardioCard({
  totals,
  activities = [],
  title = 'פעילויות נוספות ב־30 הימים האחרונים',
}: OtherCardioCardProps) {
  const rows: Row[] = [
    ...totals
      .filter((t) => t.discipline !== 'other')
      .map((t) => ({
        key: t.discipline,
        label: CARDIO_DISCIPLINE_LABELS[t.discipline],
        activity: null,
        distanceKm: t.distanceKm,
        durationSec: t.durationSec,
      })),
    ...activities.map((a) => ({
      key: a.activity,
      label: cardioActivityConfig(a.activity).label,
      activity: a.activity,
      distanceKm: a.distanceKm,
      durationSec: a.durationSec,
    })),
  ];
  if (rows.length === 0) return null;

  return (
    <SectionCard>
      <h3 style={{ ...titleStyle, marginBottom: 6 }}>{title}</h3>
      <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
        {rows.map((r) => (
          <li key={r.key} style={rowStyle}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
              {r.activity && (
                <span style={{ color: 'var(--fs-accent-2)', display: 'inline-flex' }}>
                  <ActivityIcon activity={r.activity} size={18} />
                </span>
              )}
              {r.label}
            </span>
            <span>
              {r.distanceKm > 0 && (
                <>
                  <span className="kinetic-number">{formatKm(r.distanceKm)}</span> {UNIT_KM} ·{' '}
                </>
              )}
              <span className="kinetic-number">{formatClock(r.durationSec)}</span>
            </span>
          </li>
        ))}
      </ul>
    </SectionCard>
  );
}
