import type React from 'react';
import { memo, useCallback } from 'react';
import { SetRowStepperField } from './SetRowStepperField';
import { CANCEL_BTN_STYLE, SAVE_BTN_STYLE, parseRepsValue, parseWeightValue } from './setEditUtils';

export interface SetRowEditorProps {
  index: number;
  weightId: string;
  repsId: string;
  tempWeight: number;
  tempReps: number;
  followingCount: number;
  applyToFollowing: boolean;
  onChangeWeight: (next: number) => void;
  onChangeReps: (next: number) => void;
  onToggleFollowing: (checked: boolean) => void;
  onCancel: () => void;
  onSave: () => void;
}

export const SetRowEditor = memo(function SetRowEditor({
  index,
  weightId,
  repsId,
  tempWeight,
  tempReps,
  followingCount,
  applyToFollowing,
  onChangeWeight,
  onChangeReps,
  onToggleFollowing,
  onCancel,
  onSave,
}: SetRowEditorProps) {
  const handleWeightInput = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const next = parseWeightValue(e.target.value);
      if (next !== null) onChangeWeight(next);
    },
    [onChangeWeight]
  );

  const handleRepsInput = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const next = parseRepsValue(e.target.value);
      if (next !== null) onChangeReps(next);
    },
    [onChangeReps]
  );

  const handleDecWeight = useCallback(
    () => onChangeWeight(Math.max(0, tempWeight - 2.5)),
    [onChangeWeight, tempWeight]
  );
  const handleIncWeight = useCallback(
    () => onChangeWeight(tempWeight + 2.5),
    [onChangeWeight, tempWeight]
  );
  const handleDecReps = useCallback(
    () => onChangeReps(Math.max(0, tempReps - 1)),
    [onChangeReps, tempReps]
  );
  const handleIncReps = useCallback(() => onChangeReps(tempReps + 1), [onChangeReps, tempReps]);

  return (
    <div className="flex flex-col gap-3">
      <div
        style={{
          fontFamily: 'var(--font-body)',
          fontSize: 12,
          letterSpacing: '-0.01em',
          color: 'var(--color-ink-on-accent)',
          fontWeight: 700,
          borderBottom: '1px solid color-mix(in srgb, var(--color-ink-on-accent) 20%, transparent)',
          paddingBottom: 8,
        }}
      >
        סט{' '}
        <span dir="ltr" className="kinetic-number">
          {index + 1}
        </span>{' '}
        · עריכה
      </div>

      <div className="grid grid-cols-2 gap-3">
        <SetRowStepperField
          id={weightId}
          label="ק״ג"
          inputAriaLabel="משקל בקילוגרמים"
          decrementAriaLabel="הפחתת משקל"
          incrementAriaLabel="הגדלת משקל"
          inputMode="decimal"
          step="0.25"
          value={tempWeight}
          onDecrement={handleDecWeight}
          onIncrement={handleIncWeight}
          onInputChange={handleWeightInput}
          onSubmit={onSave}
        />

        <SetRowStepperField
          id={repsId}
          label="חזרות"
          inputAriaLabel="מספר חזרות"
          decrementAriaLabel="הפחתת חזרות"
          incrementAriaLabel="הגדלת חזרות"
          inputMode="numeric"
          value={tempReps}
          onDecrement={handleDecReps}
          onIncrement={handleIncReps}
          onInputChange={handleRepsInput}
          onSubmit={onSave}
        />
      </div>

      {followingCount > 0 && (
        <label className="flex items-center gap-2 cursor-pointer" style={{ minHeight: 44 }}>
          <input
            type="checkbox"
            checked={applyToFollowing}
            onChange={(e) => onToggleFollowing(e.target.checked)}
            className="focus-ring m-0 size-[18px]"
            style={{ accentColor: 'var(--fs-panel)' }}
          />
          <span
            style={{
              fontFamily: 'var(--font-body)',
              fontSize: 13,
              fontWeight: 700,
              color: 'var(--color-ink-on-accent)',
            }}
          >
            {followingCount === 1 ? (
              'החלה על הסט הבא'
            ) : (
              <>
                החלה על{' '}
                <span dir="ltr" className="kinetic-number">
                  {followingCount}
                </span>{' '}
                הסטים הבאים
              </>
            )}
          </span>
        </label>
      )}

      <div className="flex gap-2">
        <button
          type="button"
          onClick={onCancel}
          className="focus-ring touch-manipulation py-3 px-4 rounded-xl cursor-pointer font-bold text-sm transition-transform duration-150 active:scale-[0.97] motion-reduce:active:scale-100"
          style={CANCEL_BTN_STYLE}
        >
          ביטול
        </button>
        <button
          type="button"
          onClick={onSave}
          className="focus-ring touch-manipulation py-3 px-4 rounded-xl cursor-pointer font-bold text-sm transition-transform duration-150 active:scale-[0.97] motion-reduce:active:scale-100"
          style={SAVE_BTN_STYLE}
        >
          שמירה
        </button>
      </div>
    </div>
  );
});
