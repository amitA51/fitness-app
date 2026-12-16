import { ChevronDown, ChevronUp } from 'lucide-react';
import { memo } from 'react';
import type { CardioActivityConfig } from '../../../../utils/cardio/activities';
import { UNIT_KM, UNIT_M } from '../../../../utils/cardio/format';
import { CardioNumberField } from './CardioNumberField';
import type { CardioFormErrors } from './cardioEntryUtils';

export interface CardioMoreDetailsSectionProps {
  uid: string;
  config: CardioActivityConfig;
  isOpen: boolean;
  distance: string;
  maxHr: string;
  incline: string;
  elevation: string;
  errors: CardioFormErrors;
  onToggleOpen: () => void;
  onChangeDistance: (next: string) => void;
  onChangeMaxHr: (next: string) => void;
  onChangeIncline: (next: string) => void;
  onChangeElevation: (next: string) => void;
}

export const CardioMoreDetailsSection = memo(function CardioMoreDetailsSection({
  uid,
  config,
  isOpen,
  distance,
  maxHr,
  incline,
  elevation,
  errors,
  onToggleOpen,
  onChangeDistance,
  onChangeMaxHr,
  onChangeIncline,
  onChangeElevation,
}: CardioMoreDetailsSectionProps) {
  const unit = config.distanceUnit;

  return (
    <div className="cardio-field">
      <button
        type="button"
        className="cardio-more focus-ring"
        aria-expanded={isOpen}
        aria-controls={`${uid}-more`}
        onClick={onToggleOpen}
      >
        פרטים נוספים
        {isOpen ? (
          <ChevronUp size={18} aria-hidden="true" />
        ) : (
          <ChevronDown size={18} aria-hidden="true" />
        )}
      </button>

      {isOpen && (
        <div id={`${uid}-more`} className="page-stack gap-4">
          {config.distance === 'optional' && (
            <CardioNumberField
              id={`${uid}-dist`}
              label="מרחק (לא חובה)"
              unit={unit === 'm' ? UNIT_M : UNIT_KM}
              value={distance}
              onChange={onChangeDistance}
              error={errors.distance}
              placeholder={unit === 'm' ? '1500' : '5.0'}
              decimal
            />
          )}

          <div className="cardio-row">
            <CardioNumberField
              id={`${uid}-hrmax`}
              label="דופק מרבי"
              unit="bpm"
              value={maxHr}
              onChange={onChangeMaxHr}
              error={errors.maxHr}
            />
            {config.incline && (
              <CardioNumberField
                id={`${uid}-inc`}
                label="שיפוע"
                unit="%"
                value={incline}
                onChange={onChangeIncline}
                error={errors.incline}
                decimal
              />
            )}
            {config.elevation && (
              <CardioNumberField
                id={`${uid}-elev`}
                label="עלייה מצטברת"
                unit={UNIT_M}
                value={elevation}
                onChange={onChangeElevation}
              />
            )}
          </div>
        </div>
      )}
    </div>
  );
});
