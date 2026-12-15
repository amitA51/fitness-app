// This week's running distance against the weekly goal.

import { Pencil } from 'lucide-react';
import { UNIT_KM, formatKm } from '../../../../utils/cardio/format';
import { SectionCard } from '../../components/SectionCard';
import './progress-cardio.css';

export function WeekGoalCard({
  weekKm,
  goal,
  onEditGoal,
}: {
  weekKm: number;
  goal: number | null;
  onEditGoal: () => void;
}) {
  const progressRatio = goal && goal > 0 ? Math.min(1, Math.max(0, weekKm / goal)) : 0;

  return (
    <SectionCard>
      <div className="pc-goal-stack">
        <div className="pc-card-header">
          <h3 className="pc-title">ריצה השבוע</h3>
          <button
            type="button"
            className="cta-ghost focus-ring pc-edit-btn"
            aria-label={goal ? 'שינוי יעד ריצה שבועי' : 'הגדרת יעד ריצה שבועי'}
            onClick={onEditGoal}
          >
            <Pencil size={14} aria-hidden="true" className="pc-edit-icon" />
            {goal ? 'שינוי יעד' : 'הגדרת יעד'}
          </button>
        </div>
        <p className="pc-goal-figure">
          <span dir="ltr" className="kinetic-number pc-goal-value">
            {formatKm(weekKm)}
          </span>
          {goal && (
            <span dir="ltr" className="kinetic-number pc-goal-target">
              / {formatKm(goal)}
            </span>
          )}
          <span className="pc-goal-unit">{UNIT_KM}</span>
        </p>
        {goal ? (
          <>
            <span aria-hidden="true" className="pc-goal-track">
              <span className="pc-goal-fill" style={{ transform: `scaleX(${progressRatio})` }} />
            </span>
            <p className="pc-muted">
              {weekKm >= goal ? (
                'עמדתם ביעד השבועי.'
              ) : (
                <>
                  נשארו{' '}
                  <span dir="ltr" className="kinetic-number">
                    {formatKm(goal - weekKm)}
                  </span>{' '}
                  {UNIT_KM} ליעד.
                </>
              )}
            </p>
          </>
        ) : (
          <p className="pc-muted">יעד שבועי עוזר להתמיד. הגדילו אותו בהדרגה.</p>
        )}
      </div>
    </SectionCard>
  );
}
