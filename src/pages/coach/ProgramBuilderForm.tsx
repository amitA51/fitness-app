// ============================================================================
// PROGRAM BUILDER FORM — template picker, program title & editable day cards
// ============================================================================

import { Plus } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import type { PersonalExercise } from '../../types';
import type { CoachProgramTemplate } from '../../types/coach';
import { ProgramDayCard } from './ProgramDayCard';
import type { ProgramDay, ProgramExercise } from './programBuilderUtils';

interface ProgramBuilderFormProps {
  library: readonly PersonalExercise[];
  libraryLoading: boolean;
  libraryError: string | null;
  templates: readonly CoachProgramTemplate[];
  templatesError: string | null;
  programName: string;
  days: readonly ProgramDay[];
  invalidDayIdx: number | null;
  registerDayRef: (dayIdx: number, el: HTMLElement | null) => void;
  onSelectTemplate: (e: React.ChangeEvent<HTMLSelectElement>) => void;
  onProgramNameChange: (name: string) => void;
  onAddDay: () => void;
  onUpdateDayName: (idx: number, name: string) => void;
  onMoveDay: (idx: number, dir: -1 | 1) => void;
  onRemoveDay: (idx: number) => void;
  onAddExercise: (dayIdx: number) => void;
  onMoveExercise: (dayIdx: number, exIdx: number, dir: -1 | 1) => void;
  onRemoveExercise: (dayIdx: number, exIdx: number) => void;
  onSetExerciseName: (dayIdx: number, exIdx: number, name: string) => void;
  onUpdateExercise: (dayIdx: number, exIdx: number, patch: Partial<ProgramExercise>) => void;
}

export function ProgramBuilderForm({
  library,
  libraryLoading,
  libraryError,
  templates,
  templatesError,
  programName,
  days,
  invalidDayIdx,
  registerDayRef,
  onSelectTemplate,
  onProgramNameChange,
  onAddDay,
  onUpdateDayName,
  onMoveDay,
  onRemoveDay,
  onAddExercise,
  onMoveExercise,
  onRemoveExercise,
  onSetExerciseName,
  onUpdateExercise,
}: ProgramBuilderFormProps) {
  return (
    <>
      <datalist id="coach-exercise-library">
        {library.map((ex) => (
          <option key={ex.id} value={ex.name ?? ''}>
            {ex.name ?? ''}
          </option>
        ))}
      </datalist>

      {templatesError && (
        <p className="text-[var(--fs-muted)] text-xs mb-2 font-body">לא ניתן לטעון תבניות שמורות</p>
      )}

      {templates.length > 0 && (
        <div className="mb-4">
          <label
            htmlFor="program-template-select"
            className="block font-body text-[13px] text-[var(--fs-muted)] mb-1.5"
          >
            תבנית שמורה
          </label>
          <select
            id="program-template-select"
            dir="rtl"
            onChange={onSelectTemplate}
            defaultValue=""
            className="focus-ring w-full min-h-[44px] bg-[var(--fs-surface)] border border-[var(--color-border-strong)] text-[var(--fs-ink)] font-body text-sm px-3 rounded-xl appearance-auto"
          >
            <option value="">בחירת תבנית…</option>
            {templates.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </div>
      )}

      <div className="mb-4">
        <Input
          label="שם התוכנית"
          value={programName}
          onChange={(e) => onProgramNameChange(e.target.value)}
          placeholder="אופציונלי"
        />
      </div>

      {libraryLoading && (
        <p className="text-[var(--fs-muted)] text-xs mb-2 font-body">טוען ספריית תרגילים…</p>
      )}

      {libraryError && (
        <p className="text-[var(--fs-muted)] text-xs mb-2 font-body">
          ספריית התרגילים לא נטענה, אפשר להקליד שם תרגיל ידנית
        </p>
      )}

      <div
        className={
          days.length > 1 ? 'grid grid-cols-1 lg:grid-cols-2 lg:gap-4 lg:items-start' : undefined
        }
      >
        {days.map((day, dayIdx) => (
          <ProgramDayCard
            key={day.id}
            day={day}
            dayIdx={dayIdx}
            totalDays={days.length}
            isInvalid={invalidDayIdx === dayIdx}
            registerRef={(el) => registerDayRef(dayIdx, el)}
            onUpdateDayName={onUpdateDayName}
            onMoveDay={onMoveDay}
            onRemoveDay={onRemoveDay}
            onAddExercise={onAddExercise}
            onMoveExercise={onMoveExercise}
            onRemoveExercise={onRemoveExercise}
            onSetExerciseName={onSetExerciseName}
            onUpdateExercise={onUpdateExercise}
          />
        ))}
      </div>

      <Button
        type="button"
        variant="secondary"
        fullWidth
        onClick={onAddDay}
        className="mb-2 gap-1.5"
      >
        <Plus size={16} aria-hidden="true" />
        הוסיפו יום
      </Button>
    </>
  );
}
