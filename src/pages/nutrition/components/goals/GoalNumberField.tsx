import { type ReactNode, memo } from 'react';

interface GoalNumberFieldProps {
  label: string;
  unit: string;
  value: number;
  disabled?: boolean | undefined;
  icon?: ReactNode;
  onChange: (value: number) => void;
}

export const CalorieFloorNote = memo(function CalorieFloorNote({
  floor,
  calories,
  restCalories,
}: {
  floor: number;
  calories: number;
  restCalories: number;
}) {
  const low = [calories, restCalories].filter((c) => c > 0 && c < floor);
  if (!floor || low.length === 0) return null;

  return (
    <output className="nut-floor-note">
      היעד נמוך מהמינימום הבטוח לגוף שלך:{' '}
      <span dir="ltr" className="kinetic-number">
        {floor.toLocaleString('he-IL')}
      </span>{' '}
      קק״ל ביום (לא פחות ממה שהגוף שורף במנוחה). ירידה מתחת לזה רק בליווי מקצועי.
    </output>
  );
});

export const GoalNumberField = memo(function GoalNumberField({
  label,
  unit,
  value,
  disabled,
  icon,
  onChange,
}: GoalNumberFieldProps) {
  return (
    <label className="flex items-center justify-between gap-3">
      <span
        className="flex items-center gap-2"
        style={{
          fontFamily: 'var(--font-body)',
          fontSize: 14,
          fontWeight: 600,
          color: 'var(--fs-ink)',
        }}
      >
        {icon}
        {label}
      </span>
      <span className="flex items-center gap-2">
        <input
          type="number"
          inputMode="numeric"
          min={0}
          value={value}
          disabled={disabled}
          onChange={(e) => onChange(Math.max(0, Number(e.target.value) || 0))}
          dir="ltr"
          aria-label={label}
          className="nut-goal-input focus-ring"
        />
        <span
          style={{
            fontFamily: 'var(--font-body)',
            fontSize: 12,
            color: 'var(--fs-muted)',
            minWidth: 32,
          }}
        >
          {unit}
        </span>
      </span>
    </label>
  );
});
