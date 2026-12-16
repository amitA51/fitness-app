// Running records: the fastest time per record distance and the longest run,
// each row opening the run it came from.

import { ChevronLeft, Trophy } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { UNIT_KM, formatClock, formatKm } from '../../../../utils/cardio/format';
import { type CardioRecords, RECORD_DISTANCES } from '../../../../utils/cardio/stats';
import { formatHebrewDate } from '../../../../utils/dateUtils';
import { SectionCard } from '../../components/SectionCard';
import './progress-cardio.css';

export function RecordsCard({ records }: { records: CardioRecords }) {
  const navigate = useNavigate();
  const { longest } = records;

  return (
    <SectionCard>
      <h3 className="pc-title pc-title-row pc-title--spaced">
        <Trophy size={16} aria-hidden="true" className="pc-accent-icon" />
        שיאים אישיים בריצה
      </h3>
      <ul className="pc-list">
        {RECORD_DISTANCES.map((d) => {
          const r = records.fastest.get(d.km);
          if (!r) return null;
          return (
            <li key={d.km} className="pc-record-item">
              <button
                type="button"
                className="pc-record-row focus-ring"
                onClick={() => navigate(`/detail/${r.sessionId}`)}
              >
                <span>{d.label}</span>
                <span className="pc-record-meta">
                  <strong dir="ltr" className="kinetic-number">
                    {formatClock(r.seconds)}
                  </strong>
                  <span className="pc-record-date">{formatHebrewDate(r.date)}</span>
                  <ChevronLeft size={16} aria-hidden="true" className="pc-chevron ltr:rotate-180" />
                </span>
              </button>
            </li>
          );
        })}
        {longest && (
          <li className="pc-record-item">
            <button
              type="button"
              className="pc-record-row focus-ring"
              onClick={() => navigate(`/detail/${longest.sessionId}`)}
            >
              <span>הריצה הארוכה ביותר</span>
              <span className="pc-record-meta">
                <strong>
                  <span dir="ltr" className="kinetic-number">
                    {formatKm(longest.distanceKm)}
                  </span>{' '}
                  {UNIT_KM}
                </strong>
                <span className="pc-record-date">{formatHebrewDate(longest.date)}</span>
                <ChevronLeft size={16} aria-hidden="true" className="pc-chevron ltr:rotate-180" />
              </span>
            </button>
          </li>
        )}
      </ul>
      <p className="pc-muted pc-muted--spaced">
        ריצה ארוכה מהמרחק עד 10% נספרת לפי הקצב הממוצע שלה. עם GPS נמדד גם הקטע המהיר בתוך ריצה
        ארוכה.
      </p>
    </SectionCard>
  );
}
