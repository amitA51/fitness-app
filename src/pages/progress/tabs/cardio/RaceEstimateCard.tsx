// Race-time estimates from the best recent run (Riegel).

import { UNIT_KM, formatClock, formatKm } from '../../../../utils/cardio/format';
import { predictRaceSec } from '../../../../utils/cardio/math';
import type { DatedEffort } from '../../../../utils/cardio/stats';
import { SectionCard } from '../../components/SectionCard';
import './progress-cardio.css';

const RACE_TARGETS = [
  { km: 5, label: '5 ק״מ' },
  { km: 10, label: '10 ק״מ' },
  { km: 21.0975, label: 'חצי מרתון' },
] as const;

export function RaceEstimateCard({ best }: { best: DatedEffort }) {
  return (
    <SectionCard>
      <h3 className="pc-title pc-title--spaced">זמן משוער למרוץ</h3>
      <ul className="pc-list">
        {RACE_TARGETS.map((t) => {
          const sec = predictRaceSec(best.durationSec, best.distanceKm, t.km);
          if (!sec) return null;
          return (
            <li key={t.km} className="pc-row">
              <span>{t.label}</span>
              <strong dir="ltr" className="kinetic-number">
                {formatClock(sec)}
              </strong>
            </li>
          );
        })}
      </ul>
      <p className="pc-muted pc-muted--spaced">
        הערכה לפי הריצה הטובה ביותר שלכם ב־90 הימים האחרונים (
        <span dir="ltr" className="kinetic-number">
          {formatKm(best.distanceKm)}
        </span>{' '}
        {UNIT_KM} ב־
        <span dir="ltr" className="kinetic-number">
          {formatClock(best.durationSec)}
        </span>
        ). בפועל זה תלוי באימון, במסלול ובמזג האוויר.
      </p>
    </SectionCard>
  );
}
