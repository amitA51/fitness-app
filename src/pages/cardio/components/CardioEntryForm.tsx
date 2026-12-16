// ============================================================================
// CardioEntryForm — the fields of one cardio effort, shared by the log page
// and the live tracker's "finish" step.
// ============================================================================
// Time is the only required field. Distance is asked for up front where it is
// the headline (a run), tucked away where it means little (elliptical, SUP)
// and never asked where it means nothing (yoga, padel). Effort, average heart
// rate and calories sit in the form (our estimate is the calories placeholder);
// max heart rate, incline and climb live behind "פרטים נוספים".

import { memo, useId } from 'react';
import type { CardioActivity } from '../../../types';
import { UNIT_KM, UNIT_M } from '../../../utils/cardio/format';
import { ActivityPicker } from './ActivityPicker';
import { DurationField } from './DurationField';
import { CardioChoiceChips } from './entryForm/CardioChoiceChips';
import { CardioMoreDetailsSection } from './entryForm/CardioMoreDetailsSection';
import { CardioNumberField } from './entryForm/CardioNumberField';
import { CardioWhenSection } from './entryForm/CardioWhenSection';
import {
  type CardioFormInitial,
  type CardioFormValues,
  EFFORT_LEVELS,
  RUN_TYPE_OPTIONS,
} from './entryForm/cardioEntryUtils';
import { useCardioEntryFormState } from './entryForm/useCardioEntryFormState';

export type { CardioFormInitial, CardioFormValues };

interface CardioEntryFormProps {
  activity: CardioActivity;
  /** When given, the activity can be changed from the form. */
  onActivityChange?: (activity: CardioActivity) => void;
  /** The user's most-used activities, shown first in the picker. */
  topActivities?: readonly CardioActivity[];
  /** Ask when the effort happened (date + finish time). */
  showWhen: boolean;
  initial?: CardioFormInitial;
  weightKg: number | null;
  submitLabel: string;
  saving: boolean;
  saveError: string | null;
  onSubmit: (values: CardioFormValues) => void;
  /** Optional secondary action under the save button (e.g. discard). */
  secondary?: { label: string; onClick: () => void };
}

export const CardioEntryForm = memo(function CardioEntryForm({
  activity,
  onActivityChange,
  topActivities,
  showWhen,
  initial,
  weightKg,
  submitLabel,
  saving,
  saveError,
  onSubmit,
  secondary,
}: CardioEntryFormProps) {
  const uid = useId();
  const form = useCardioEntryFormState({
    activity,
    showWhen,
    initial,
    weightKg,
    onSubmit,
  });

  return (
    <form onSubmit={form.handleSubmit} noValidate className="page-stack gap-5">
      {onActivityChange && (
        <ActivityPicker
          value={activity}
          onChange={onActivityChange}
          top={topActivities}
          variant="chips"
          label="פעילות"
        />
      )}

      {showWhen && (
        <CardioWhenSection
          uid={uid}
          date={form.date}
          time={form.time}
          todayMax={form.todayMax}
          error={form.errors.when}
          onChangeDate={form.handleChangeDate}
          onChangeTime={form.handleChangeTime}
        />
      )}

      <DurationField
        label="זמן"
        value={form.duration}
        onChange={form.handleChangeDuration}
        error={form.errors.duration}
      />

      {form.config.distance === 'main' && (
        <CardioNumberField
          id={`${uid}-dist`}
          label="מרחק"
          unit={form.unit === 'm' ? UNIT_M : UNIT_KM}
          value={form.distance}
          onChange={form.handleChangeDistance}
          error={form.errors.distance}
          placeholder={form.unit === 'm' ? '1500' : '5.0'}
          decimal
        />
      )}

      {form.pace && (
        <div className="cardio-preview" aria-live="polite">
          <span>
            {form.config.paceStyle === 'speed' ? 'מהירות' : 'קצב'}{' '}
            <strong dir="ltr" className="kinetic-number tabular-nums">
              {form.pace.value}
            </strong>{' '}
            {form.pace.unit}
          </span>
        </div>
      )}

      <CardioChoiceChips
        legend="כמה זה היה קשה?"
        options={EFFORT_LEVELS}
        selected={form.effort}
        onSelect={form.setEffort}
      />

      {form.config.runTypes && (
        <CardioChoiceChips
          legend="סוג הריצה (לא חובה)"
          options={RUN_TYPE_OPTIONS}
          selected={form.runType}
          onSelect={form.setRunType}
        />
      )}

      <div className="cardio-row">
        <CardioNumberField
          id={`${uid}-hr`}
          label="דופק ממוצע (לא חובה)"
          unit="bpm"
          value={form.avgHr}
          onChange={form.handleChangeAvgHr}
          error={form.errors.avgHr}
        />
        <CardioNumberField
          id={`${uid}-kcal`}
          label="קלוריות (לא חובה)"
          unit="קק״ל"
          value={form.calories}
          onChange={form.setCalories}
          placeholder={form.estimate !== null ? String(form.estimate) : undefined}
          hint={form.estimate !== null ? 'השאירו ריק ונשתמש בהערכה' : undefined}
        />
      </div>

      <CardioMoreDetailsSection
        uid={uid}
        config={form.config}
        isOpen={form.showMore}
        distance={form.distance}
        maxHr={form.maxHr}
        incline={form.incline}
        elevation={form.elevation}
        errors={form.errors}
        onToggleOpen={form.handleToggleMore}
        onChangeDistance={form.handleChangeDistance}
        onChangeMaxHr={form.handleChangeMaxHr}
        onChangeIncline={form.handleChangeIncline}
        onChangeElevation={form.setElevation}
      />

      <div className="cardio-field">
        <label className="cardio-label" htmlFor={`${uid}-notes`}>
          הערות (לא חובה)
        </label>
        <textarea
          id={`${uid}-notes`}
          className="input focus-ring"
          rows={2}
          maxLength={500}
          dir="auto"
          value={form.notes}
          aria-label="הערות (לא חובה)"
          onChange={(e) => form.setNotes(e.target.value)}
        />
      </div>

      <div className="cardio-actions">
        {saveError && (
          <p className="cardio-error" role="alert">
            {saveError}
          </p>
        )}
        <button
          type="submit"
          className="start-workout-btn focus-ring touch-manipulation transition-transform duration-150 active:scale-[0.97] motion-reduce:active:scale-100"
          disabled={saving}
        >
          {saving ? 'שומרים…' : submitLabel}
        </button>
        {secondary && (
          <button
            type="button"
            className="cta-ghost focus-ring touch-manipulation transition-transform duration-150 active:scale-[0.97] motion-reduce:active:scale-100"
            onClick={secondary.onClick}
          >
            {secondary.label}
          </button>
        )}
      </div>
    </form>
  );
});
