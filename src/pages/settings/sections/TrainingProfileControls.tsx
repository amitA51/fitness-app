import { Calendar, Dumbbell } from 'lucide-react';
import type React from 'react';
import type { EquipmentAccess } from '../../../services/intelligence/profile';
import { DAYS_PER_WEEK_OPTIONS } from '../../../services/trainingProfile';
import '../settings.css';
import { EQUIPMENT_OPTIONS } from './profileEditUtils';

const LABEL_STYLE: React.CSSProperties = {
  display: 'block',
  fontFamily: 'var(--font-body)',
  fontSize: 13,
  fontWeight: 600,
  color: 'var(--fs-ink)',
};

export function TrainingProfileControls({
  daysPerWeek,
  equipment,
  onDaysPerWeekChange,
  onEquipmentChange,
}: {
  daysPerWeek: number | null;
  equipment: EquipmentAccess | '';
  onDaysPerWeekChange: (days: number) => void;
  onEquipmentChange: (equipment: EquipmentAccess) => void;
}) {
  return (
    <div
      className="flex flex-col gap-4 mt-5 pt-[18px]"
      style={{ borderTop: '1px solid var(--color-border)' }}
    >
      <div>
        <div className="flex items-center gap-2 mb-2">
          <Calendar
            size={15}
            aria-hidden="true"
            style={{ color: 'var(--fs-accent-text)', flexShrink: 0 }}
          />
          <span style={LABEL_STYLE}>יעד אימונים שבועי</span>
        </div>
        <fieldset className="settings-fieldset flex flex-wrap gap-2" aria-label="יעד אימונים שבועי">
          {DAYS_PER_WEEK_OPTIONS.map((days) => {
            const active = daysPerWeek === days;
            return (
              <button
                key={days}
                type="button"
                aria-pressed={active}
                aria-label={`${days} אימונים בשבוע`}
                onClick={() => onDaysPerWeekChange(days)}
                className="settings-choice-chip settings-choice-chip--surface settings-choice-chip--numeric focus-ring"
              >
                <span dir="ltr" className="kinetic-number">
                  {days}
                </span>
              </button>
            );
          })}
        </fieldset>
      </div>

      <div>
        <div className="flex items-center gap-2 mb-2">
          <Dumbbell
            size={15}
            aria-hidden="true"
            style={{ color: 'var(--fs-accent-text)', flexShrink: 0 }}
          />
          <span style={LABEL_STYLE}>ציוד זמין</span>
        </div>
        <fieldset className="settings-fieldset flex flex-wrap gap-2" aria-label="ציוד זמין">
          {EQUIPMENT_OPTIONS.map((opt) => {
            const active = equipment === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                aria-pressed={active}
                onClick={() => onEquipmentChange(opt.value)}
                className="settings-choice-chip settings-choice-chip--surface settings-choice-chip--equipment focus-ring"
              >
                {opt.label}
              </button>
            );
          })}
        </fieldset>
      </div>
    </div>
  );
}
