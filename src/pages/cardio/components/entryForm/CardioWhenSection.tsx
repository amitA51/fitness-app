import { memo } from 'react';

export interface CardioWhenSectionProps {
  uid: string;
  date: string;
  time: string;
  todayMax: string;
  error?: string | undefined;
  onChangeDate: (next: string) => void;
  onChangeTime: (next: string) => void;
}

export const CardioWhenSection = memo(function CardioWhenSection({
  uid,
  date,
  time,
  todayMax,
  error,
  onChangeDate,
  onChangeTime,
}: CardioWhenSectionProps) {
  const errId = error ? `${uid}-when-err` : undefined;

  return (
    <div className="cardio-field">
      <div className="cardio-row">
        <div className="cardio-field">
          <label className="cardio-label" htmlFor={`${uid}-date`}>
            תאריך
          </label>
          <input
            id={`${uid}-date`}
            type="date"
            dir="ltr"
            className={`input kinetic-number focus-ring${error ? ' input-error' : ''}`}
            value={date}
            max={todayMax}
            aria-label="תאריך"
            aria-invalid={error ? true : undefined}
            aria-describedby={errId}
            onChange={(e) => onChangeDate(e.target.value)}
          />
        </div>
        <div className="cardio-field">
          <label className="cardio-label" htmlFor={`${uid}-time`}>
            שעת סיום
          </label>
          <input
            id={`${uid}-time`}
            type="time"
            dir="ltr"
            className={`input kinetic-number focus-ring${error ? ' input-error' : ''}`}
            value={time}
            aria-label="שעת סיום"
            aria-invalid={error ? true : undefined}
            aria-describedby={errId}
            onChange={(e) => onChangeTime(e.target.value)}
          />
        </div>
      </div>
      {error && (
        <p id={errId} className="cardio-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
});
