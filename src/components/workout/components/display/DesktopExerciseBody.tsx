// DesktopExerciseBody — Desktop studio view for strength/bodyweight exercises:
// previous session + progression banner, inline note, completion callout,
// optional bodyweight load toggle, and full-width keyboard-first DesktopSetTable.

import { Check, ChevronLeft, Copy, Plus } from 'lucide-react';
import { memo, useCallback } from 'react';
import type { Exercise, SetTechnique, WorkoutSet } from '../../../../types';
import type { ProgressionSuggestion } from '../../hooks/useProgressionSuggestion';
import DesktopSetTable from '../DesktopSetTable';
import { InlineExerciseNote } from '../InlineExerciseNote';
import { ProgressionChip } from '../ProgressionChip';

export interface DesktopExerciseBodyProps {
  exercise: Exercise;
  displaySetIndex: number;
  currentSet: WorkoutSet;
  previousSet?: WorkoutSet | undefined;
  previousSets?: WorkoutSet[] | undefined;
  showGhostValues: boolean;
  hasPreviousValue: boolean;
  canCopyPreviousBoth: boolean;
  showSuggestion: boolean;
  suggestion: ProgressionSuggestion | null;
  suggestionApplied: boolean;
  suggestionAppliedAll: boolean;
  remainingWorkingSetsCount: number;
  isExerciseComplete: boolean;
  workingCompleted: number;
  workingTotal: number;
  hasNextExercise: boolean;
  loadOptional: boolean;
  showLoadCard: boolean;
  weightIncrement: number;
  resolvedEquipment?: string | undefined;
  onCopyPreviousBoth: () => void;
  onApplySuggestion: () => void;
  onApplySuggestionAll: () => void;
  onOpenLoadColumn: () => void;
  onUpdateSet: (field: 'weight' | 'reps', value: number) => void;
  onEditSet: (setIndex: number, updates: Partial<WorkoutSet>) => void;
  onCompleteSet: () => void;
  onAddSet?: (() => void) | undefined;
  onDeleteSet?: ((setIndex: number) => void) | undefined;
  onUndo?: (() => void) | undefined;
  onSkipSet?: (() => void) | undefined;
  onToggleTechnique?: ((technique: SetTechnique, value: boolean) => void) | undefined;
  onAddWarmupRamp?: ((workingWeight: number) => void) | undefined;
  onNextExercise?: (() => void) | undefined;
}

export const DesktopExerciseBody = memo<DesktopExerciseBodyProps>(
  ({
    exercise,
    displaySetIndex,
    currentSet,
    previousSet,
    previousSets,
    showGhostValues,
    hasPreviousValue,
    canCopyPreviousBoth,
    showSuggestion,
    suggestion,
    suggestionApplied,
    suggestionAppliedAll,
    remainingWorkingSetsCount,
    isExerciseComplete,
    workingCompleted,
    workingTotal,
    hasNextExercise,
    loadOptional,
    showLoadCard,
    weightIncrement,
    resolvedEquipment,
    onCopyPreviousBoth,
    onApplySuggestion,
    onApplySuggestionAll,
    onOpenLoadColumn,
    onUpdateSet,
    onEditSet,
    onCompleteSet,
    onAddSet,
    onDeleteSet,
    onUndo,
    onSkipSet,
    onToggleTechnique,
    onAddWarmupRamp,
    onNextExercise,
  }) => {
    const handleSaveNote = useCallback(
      (nextNote: string) => onEditSet(displaySetIndex, { notes: nextNote }),
      [displaySetIndex, onEditSet]
    );

    return (
      <div className="flex flex-col gap-2.5">
        {/* Previous session + smart progression coaching banner */}
        {!isExerciseComplete && (hasPreviousValue || showSuggestion) && (
          <div
            className="flex items-center justify-between flex-wrap gap-2 px-3.5 py-1.5 rounded-[14px]"
            style={{
              background: 'color-mix(in srgb, var(--fs-accent) 8%, var(--fs-surface))',
              border: '1px solid color-mix(in srgb, var(--fs-accent) 22%, transparent)',
            }}
          >
            <div className="flex items-center flex-wrap gap-2.5">
              {hasPreviousValue && previousSet && (
                <>
                  <span
                    className="text-xs font-semibold"
                    style={{
                      fontFamily: 'var(--font-body)',
                      color: 'var(--fs-link)',
                    }}
                  >
                    אימון קודם:
                  </span>
                  <span
                    className="text-sm font-semibold tabular-nums"
                    style={{
                      fontFamily: 'var(--font-display)',
                      color: 'var(--fs-ink)',
                    }}
                  >
                    {previousSet.weight ? (
                      <>
                        <span dir="ltr" className="kinetic-number">
                          {previousSet.weight}
                        </span>{' '}
                        ק״ג
                      </>
                    ) : null}
                    {previousSet.weight && previousSet.reps ? ' × ' : ''}
                    {previousSet.reps ? (
                      <span dir="ltr" className="kinetic-number">
                        {previousSet.reps}
                      </span>
                    ) : null}
                  </span>
                  {canCopyPreviousBoth && (
                    <button
                      type="button"
                      onClick={onCopyPreviousBoth}
                      data-testid="copy-previous-set"
                      aria-label={`שכפול אימון קודם: ${previousSet.weight ?? 0} ק״ג כפול ${previousSet.reps ?? 0}`}
                      className="focus-ring inline-flex items-center gap-1.5 px-3 min-h-[44px] rounded-full text-xs font-bold cursor-pointer transition-transform active:scale-95 motion-reduce:active:scale-100 whitespace-nowrap"
                      style={{
                        background: 'var(--fs-surface)',
                        border:
                          '1px solid color-mix(in srgb, var(--fs-accent) 36%, var(--color-border))',
                        color: 'var(--fs-accent-text)',
                        fontFamily: 'var(--font-body)',
                      }}
                    >
                      <Copy size={12} strokeWidth={2.5} aria-hidden="true" />
                      <span>שכפול קודם</span>
                    </button>
                  )}
                </>
              )}
              {showSuggestion && suggestion && (
                <span
                  className="text-xs"
                  style={{
                    fontFamily: 'var(--font-body)',
                    color: 'var(--fs-muted)',
                  }}
                >
                  {suggestion.reason}
                </span>
              )}
            </div>
            {showSuggestion && suggestion && (
              <ProgressionChip
                suggestion={suggestion}
                applied={suggestionApplied}
                onApply={onApplySuggestion}
                onApplyAll={onApplySuggestionAll}
                remainingWorkingSets={remainingWorkingSetsCount}
                appliedAll={suggestionAppliedAll}
              />
            )}
          </div>
        )}

        {/* Quick 1-line inline set note (setup cues, bench hole, tempo) */}
        <InlineExerciseNote note={currentSet.notes ?? ''} onSaveNote={handleSaveNote} />

        {/* Compact completion callout above the table so lifters can still edit completed sets inline */}
        {isExerciseComplete && (
          <div
            className="flex items-center justify-between gap-4 px-5 py-3.5 rounded-2xl"
            style={{
              background: 'color-mix(in srgb, var(--fs-accent) 10%, var(--fs-surface))',
              border: '1px solid color-mix(in srgb, var(--fs-accent) 28%, var(--color-border))',
            }}
          >
            <div className="flex items-center gap-3">
              <span
                className="size-9 flex items-center justify-center rounded-full shrink-0"
                style={{
                  background: 'var(--fs-accent)',
                  color: 'var(--color-ink-on-accent)',
                }}
              >
                <Check size={20} strokeWidth={3} aria-hidden="true" />
              </span>
              <div>
                <div
                  className="text-base font-bold"
                  style={{
                    fontFamily: 'var(--font-display)',
                    color: 'var(--fs-heading)',
                  }}
                >
                  התרגיל הושלם (
                  <span dir="ltr" className="kinetic-number">
                    {workingCompleted}/{workingTotal}
                  </span>{' '}
                  סטים)
                </div>
                <div className="text-[12.5px]" style={{ color: 'var(--fs-muted)' }}>
                  אפשר לעדכן כל סט ישירות בטבלה או להמשיך לתרגיל הבא.
                </div>
              </div>
            </div>
            {hasNextExercise && onNextExercise && (
              <button
                type="button"
                onClick={onNextExercise}
                className="btn-primary focus-ring inline-flex items-center gap-1.5 shrink-0 min-h-[44px] px-[18px] text-[13.5px]"
              >
                לתרגיל הבא
                <ChevronLeft size={16} strokeWidth={2.5} aria-hidden="true" />
              </button>
            )}
          </div>
        )}

        {/* Bodyweight optional load toggle on desktop */}
        {loadOptional && !showLoadCard && (
          <div className="flex justify-start">
            <button
              type="button"
              onClick={onOpenLoadColumn}
              data-testid="add-load"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[44px] rounded-xl font-semibold text-[12.5px] cursor-pointer focus-ring"
              style={{
                background: 'var(--fs-surface-2)',
                border: '1px solid var(--color-border)',
                color: 'var(--fs-link)',
                fontFamily: 'var(--font-body)',
              }}
            >
              <Plus size={14} strokeWidth={2.5} aria-hidden="true" />
              הוספת עמודת משקל (חגורה, אפוד)
            </button>
          </div>
        )}

        <DesktopSetTable
          exercise={exercise}
          activeSetIndex={displaySetIndex}
          previousSets={showGhostValues ? previousSets : undefined}
          weightIncrement={weightIncrement}
          isExerciseComplete={isExerciseComplete}
          showLoadColumn={showLoadCard}
          suggestedWeight={suggestion?.weight ?? undefined}
          equipment={resolvedEquipment}
          onUpdateActiveSet={onUpdateSet}
          onEditSet={onEditSet}
          onCompleteActiveSet={onCompleteSet}
          onAddSet={onAddSet}
          onDeleteSet={onDeleteSet}
          onUndo={onUndo}
          onSkipSet={onSkipSet}
          onToggleTechnique={onToggleTechnique}
          onAddWarmupRamp={onAddWarmupRamp}
        />
      </div>
    );
  }
);

DesktopExerciseBody.displayName = 'DesktopExerciseBody';
