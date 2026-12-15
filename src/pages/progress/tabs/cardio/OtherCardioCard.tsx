// Cardio other than running in the last 30 days: one row per discipline
// (walking, cycling, rowing, swimming), and one row per sport for the rest —
// yoga, padel and the rowing machine each keep their own name and icon.

import { ActivityIcon } from '../../../../components/cardio/ActivityIcon';
import {
  CARDIO_DISCIPLINE_LABELS,
  cardioActivityConfig,
} from '../../../../utils/cardio/activities';
import { UNIT_KM, formatClock, formatKm } from '../../../../utils/cardio/format';
import type { ActivityTotal, DisciplineTotal } from '../../../../utils/cardio/stats';
import { SectionCard } from '../../components/SectionCard';
import './progress-cardio.css';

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

const EMPTY_ACTIVITIES: readonly ActivityTotal[] = [];

export function OtherCardioCard({
  totals,
  activities = EMPTY_ACTIVITIES,
  title = 'פעילויות נוספות ב־30 הימים האחרונים',
}: OtherCardioCardProps) {
  const rows: Row[] = [];
  for (const t of totals) {
    if (t.discipline === 'other') continue;
    rows.push({
      key: t.discipline,
      label: CARDIO_DISCIPLINE_LABELS[t.discipline],
      activity: null,
      distanceKm: t.distanceKm,
      durationSec: t.durationSec,
    });
  }
  for (const a of activities) {
    rows.push({
      key: a.activity,
      label: cardioActivityConfig(a.activity).label,
      activity: a.activity,
      distanceKm: a.distanceKm,
      durationSec: a.durationSec,
    });
  }
  if (rows.length === 0) return null;

  return (
    <SectionCard>
      <h3 className="pc-title pc-title--spaced">{title}</h3>
      <ul className="pc-list">
        {rows.map((r) => (
          <li key={r.key} className="pc-row">
            <span className="pc-activity-name">
              {r.activity && (
                <span className="pc-activity-icon" aria-hidden="true">
                  <ActivityIcon activity={r.activity} size={18} />
                </span>
              )}
              {r.label}
            </span>
            <span>
              {r.distanceKm > 0 && (
                <>
                  <span dir="ltr" className="kinetic-number">
                    {formatKm(r.distanceKm)}
                  </span>{' '}
                  {UNIT_KM} ·{' '}
                </>
              )}
              <span dir="ltr" className="kinetic-number">
                {formatClock(r.durationSec)}
              </span>
            </span>
          </li>
        ))}
      </ul>
    </SectionCard>
  );
}
