// ============================================================================
// PROGRAM DAY CARD — editable day section inside ProgramBuilder
// ============================================================================

import { ChevronDown, ChevronUp, Plus, Trash2, X } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import {
  type ProgramDay,
  type ProgramExercise,
  isCardioRow,
  rowInMetres,
} from './programBuilderUtils';

interface ProgramDayCardProps {
  day: ProgramDay;
  dayIdx: number;
  totalDays: number;
  isInvalid: boolean;
  registerRef: (el: HTMLElement | null) => void;
  onUpdateDayName: (dayIdx: number, name: string) => void;
  onMoveDay: (dayIdx: number, dir: -1 | 1) => void;
  onRemoveDay: (dayIdx: number) => void;
  onAddExercise: (dayIdx: number) => void;
  onMoveExercise: (dayIdx: number, exIdx: number, dir: -1 | 1) => void;
  onRemoveExercise: (dayIdx: number, exIdx: number) => void;
  onSetExerciseName: (dayIdx: number, exIdx: number, name: string) => void;
  onUpdateExercise: (dayIdx: number, exIdx: number, patch: Partial<ProgramExercise>) => void;
}

export function ProgramDayCard({
  day,
  dayIdx,
  totalDays,
  isInvalid,
  registerRef,
  onUpdateDayName,
  onMoveDay,
  onRemoveDay,
  onAddExercise,
  onMoveExercise,
  onRemoveExercise,
  onSetExerciseName,
  onUpdateExercise,
}: ProgramDayCardProps) {
  const dayHeading = day.name.trim() || `יום ${dayIdx + 1}`;
  const legendText = isInvalid ? `${dayHeading}: לא תקין, צריך שם ולפחות תרגיל אחד` : dayHeading;

  return (
    <fieldset
      ref={registerRef}
      className={`m-0 mb-5 p-4 bg-[var(--fs-surface-2)] border rounded-[var(--radius-xl)] ${
        isInvalid ? 'border-[var(--fs-warn)]' : 'border-[var(--color-border)]'
      }`}
    >
      <legend className="sr-only">{legendText}</legend>

      <div className="flex items-end gap-2 mb-3">
        <div className="flex-1 min-w-0">
          <Input
            label="שם היום"
            value={day.name}
            onChange={(e) => onUpdateDayName(dayIdx, e.target.value)}
          />
        </div>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          onClick={() => onMoveDay(dayIdx, -1)}
          aria-label="העבר יום למעלה"
          disabled={dayIdx === 0}
          className="shrink-0"
        >
          <ChevronUp size={16} aria-hidden="true" />
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          onClick={() => onMoveDay(dayIdx, 1)}
          aria-label="העבר יום למטה"
          disabled={dayIdx === totalDays - 1}
          className="shrink-0"
        >
          <ChevronDown size={16} aria-hidden="true" />
        </Button>
        {totalDays > 1 && (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={() => onRemoveDay(dayIdx)}
            aria-label="הסרת היום"
            className="shrink-0"
          >
            <Trash2 size={16} aria-hidden="true" />
          </Button>
        )}
      </div>

      {day.exercises.map((ex, exIdx) => (
        <div key={ex.id} className="mb-3">
          <div className="flex items-end gap-2">
            <div className="flex-1 min-w-0">
              <Input
                list="coach-exercise-library"
                value={ex.exerciseName}
                onChange={(e) => onSetExerciseName(dayIdx, exIdx, e.target.value)}
                placeholder="שם תרגיל"
                aria-label="שם תרגיל"
              />
            </div>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={() => onMoveExercise(dayIdx, exIdx, -1)}
              aria-label="העבר תרגיל למעלה"
              disabled={exIdx === 0}
              className="shrink-0"
            >
              <ChevronUp size={14} aria-hidden="true" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={() => onMoveExercise(dayIdx, exIdx, 1)}
              aria-label="העבר תרגיל למטה"
              disabled={exIdx === day.exercises.length - 1}
              className="shrink-0"
            >
              <ChevronDown size={14} aria-hidden="true" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={() => onRemoveExercise(dayIdx, exIdx)}
              aria-label="הסרת התרגיל"
              className="shrink-0"
            >
              <X size={14} aria-hidden="true" />
            </Button>
          </div>

          <div className="flex items-end gap-2 mt-2">
            {isCardioRow(ex) ? (
              <>
                <div className="w-16 min-h-[44px] shrink-0">
                  <Input
                    label="דקות"
                    type="number"
                    inputMode="numeric"
                    dir="ltr"
                    value={ex.minutes ?? ''}
                    onChange={(e) => onUpdateExercise(dayIdx, exIdx, { minutes: e.target.value })}
                  />
                </div>
                <div className="w-16 min-h-[44px] shrink-0">
                  <Input
                    label={rowInMetres(ex.exerciseName) ? 'מטרים' : 'ק״מ'}
                    type="number"
                    inputMode="decimal"
                    dir="ltr"
                    value={ex.km ?? ''}
                    onChange={(e) => onUpdateExercise(dayIdx, exIdx, { km: e.target.value })}
                  />
                </div>
              </>
            ) : (
              <>
                <div className="w-16 min-h-[44px] shrink-0">
                  <Input
                    label="סטים"
                    type="number"
                    inputMode="numeric"
                    dir="ltr"
                    value={ex.sets}
                    onChange={(e) => onUpdateExercise(dayIdx, exIdx, { sets: e.target.value })}
                  />
                </div>
                <span className="text-[var(--fs-muted)] text-xs pb-3.5" aria-hidden="true">
                  ×
                </span>
                <div className="w-16 min-h-[44px] shrink-0">
                  <Input
                    label="חזרות"
                    type="number"
                    inputMode="numeric"
                    dir="ltr"
                    value={ex.reps}
                    onChange={(e) => onUpdateExercise(dayIdx, exIdx, { reps: e.target.value })}
                  />
                </div>
                <div className="w-[72px] min-h-[44px] shrink-0">
                  <Input
                    label="ק״ג"
                    type="number"
                    inputMode="decimal"
                    step="any"
                    min={0}
                    dir="ltr"
                    value={ex.weight ?? ''}
                    onChange={(e) => onUpdateExercise(dayIdx, exIdx, { weight: e.target.value })}
                  />
                </div>
              </>
            )}
          </div>
        </div>
      ))}

      <Button
        type="button"
        variant="ghost"
        size="sm"
        onClick={() => onAddExercise(dayIdx)}
        className="mt-2 gap-1.5"
      >
        <Plus size={14} aria-hidden="true" />
        הוסיפו תרגיל
      </Button>
    </fieldset>
  );
}
