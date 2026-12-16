// MobileExerciseBody — Active set logging surface on mobile (and cardio/timed-hold
// on all viewports): exercise-done callout, skip-warmup, active set input surface,
// progression strip, horizontal action chip bar, and inline set note.

import {
  Check,
  ChevronLeft,
  Flame,
  Plus,
  Repeat,
  RotateCcw,
  SkipForward,
  Sparkles,
  TrendingUp,
  Wrench,
} from 'lucide-react';
import {
  Suspense,
  lazy,
  memo,
  useCallback,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { CardioActivity, Exercise, WorkoutSet } from '../../../../types';
import { formatHold } from '../../core/exerciseModes';
import type { SetEditUpdates } from '../../core/workoutTypes';
import type { ProgressionSuggestion } from '../../hooks/useProgressionSuggestion';
import { formatWeightNumber } from '../../overlays/plateCalculatorLogic';
import ActionChip from '../ActionChip';
import { InlineExerciseNote } from '../InlineExerciseNote';
import { ProgressionChip } from '../ProgressionChip';
import SetInputCard from '../SetInputCard';
import '../workout-micro.css';
import { FormCheckChip } from './FormCheckChip';

type LiveProgressionKind = 'weight' | 'reps' | 'volume';

interface LiveProgressionDelta {
  kind: LiveProgressionKind;
  /** Signed LTR numeric delta (e.g. "+2.5", "+1", "+12%"). */
  deltaValue: string;
  /** Hebrew progression suffix (ktiv maleh, grammatically numbered). */
  suffix: string;
}

/**
 * Computes real-time progression feedback when an active non-warmup strength
 * set beats the matching previous-session set on weight, reps, or total volume.
 * Returns null when warmup, missing/zero previous set, or equal/below previous.
 */
function computeLiveProgressionDelta(
  currentSet: Pick<WorkoutSet, 'weight' | 'reps' | 'isWarmup'>,
  previousSet: Pick<WorkoutSet, 'weight' | 'reps'> | undefined,
  activeIsWarmup = false
): LiveProgressionDelta | null {
  if (activeIsWarmup || currentSet.isWarmup || !previousSet) return null;

  const prevWeight = previousSet.weight ?? 0;
  const prevReps = previousSet.reps ?? 0;
  if (
    !Number.isFinite(prevWeight) ||
    !Number.isFinite(prevReps) ||
    prevWeight <= 0 ||
    prevReps <= 0
  ) {
    return null;
  }

  const currWeight = currentSet.weight ?? 0;
  const currReps = currentSet.reps ?? 0;
  if (
    !Number.isFinite(currWeight) ||
    !Number.isFinite(currReps) ||
    currWeight <= 0 ||
    currReps <= 0
  ) {
    return null;
  }

  const weightDiff = Math.round((currWeight - prevWeight) * 100) / 100;
  const repDiff = Math.round(currReps - prevReps);

  if (weightDiff > 0 && currReps >= prevReps) {
    return {
      kind: 'weight',
      deltaValue: `+${formatWeightNumber(weightDiff)}`,
      suffix: 'ק״ג מהפעם הקודמת',
    };
  }

  if (weightDiff >= 0 && repDiff > 0) {
    return {
      kind: 'reps',
      deltaValue: `+${repDiff}`,
      suffix: repDiff === 1 ? 'חזרה מהפעם הקודמת' : 'חזרות מהפעם הקודמת',
    };
  }

  const prevVolume = Math.round(prevWeight * prevReps * 100) / 100;
  const currVolume = Math.round(currWeight * currReps * 100) / 100;
  if (currVolume > prevVolume) {
    const pct = Math.max(1, Math.round(((currVolume - prevVolume) / prevVolume) * 100));
    return {
      kind: 'volume',
      deltaValue: `+${pct}%`,
      suffix: 'נפח מהסט הקודם',
    };
  }

  return null;
}

const CardioSetInputs = lazy(() => import('../CardioSetInputs'));
const TimedHoldInput = lazy(() => import('../TimedHoldInput'));

const CARDIO_INPUTS_FALLBACK = <div className="min-h-[168px]" aria-hidden="true" />;
const TIMED_HOLD_FALLBACK = <div className="min-h-[140px]" aria-hidden="true" />;

// Symmetric edge fade mask when the horizontal chip row genuinely overflows so a
// Hebrew label at the clip edge fades out instead of being sliced mid-letter.
// CSS mask-image reads alpha only, so var(--fs-ink) is opaque across all themes.
const ACTION_ROW_EDGE_FADE =
  'linear-gradient(to right, transparent 0, var(--fs-ink) 14px, var(--fs-ink) calc(100% - 14px), transparent 100%)';

export interface MobileExerciseBodyProps {
  exercise: Exercise;
  displaySetIndex: number;
  currentSet: WorkoutSet;
  previousSet?: WorkoutSet | undefined;
  showGhostWeight: boolean;
  showGhostReps: boolean;
  cardioActivity: CardioActivity | null;
  timedHold: boolean;
  loadOptional: boolean;
  showLoadCard: boolean;
  resolvedEquipment?: string | undefined;
  weightIncrement: number;
  enableQuickWeightButtons: boolean;
  enableQuickRepsButtons: boolean;
  activeIsWarmup: boolean;
  isExerciseComplete: boolean;
  workingCompleted: number;
  workingTotal: number;
  hasNextExercise: boolean;
  hasPreviousValue: boolean;
  canCopyPreviousBoth: boolean;
  showSuggestion: boolean;
  suggestion: ProgressionSuggestion | null;
  suggestionApplied: boolean;
  suggestionAppliedAll: boolean;
  remainingWorkingSetsCount: number;
  effectiveWorkingWeight: number;
  showFormCheckChip: boolean;
  showWarmupChip: boolean;
  showAlternativesChip: boolean;
  showInlineAddSet: boolean;
  showAiChip: boolean;
  hasAnyTools: boolean;
  showUndoChip: boolean;
  onAddSet?: (() => void) | undefined;
  onNextExercise?: (() => void) | undefined;
  onSkipSet?: (() => void) | undefined;
  onEditSet?: ((setIndex: number, updates: Partial<WorkoutSet>) => void) | undefined;
  onTapWeight: () => void;
  onTapReps: () => void;
  onIncrementWeight: () => void;
  onDecrementWeight: () => void;
  onIncrementReps: () => void;
  onDecrementReps: () => void;
  onCommitGhostWeight: (value: number) => void;
  onCommitGhostReps: (value: number) => void;
  onCopyPreviousBoth: () => void;
  onSelectCompletedSet?: ((setIndex: number) => void) | undefined;
  onOpenPlateCalc?: (() => void) | undefined;
  onOpenLoadCard: () => void;
  onApplySuggestion: () => void;
  onApplySuggestionAll: () => void;
  onOpenFormCheck: () => void;
  onAddWarmupRamp?: ((workingWeight: number) => void) | undefined;
  onOpenAlternatives: () => void;
  onOpenAICoach?: (() => void) | undefined;
  onOpenToolsSheet: () => void;
  onUndo?: (() => void) | undefined;
  onLightHaptic: () => void;
  onMediumHaptic: () => void;
}

export const MobileExerciseBody = memo<MobileExerciseBodyProps>(
  ({
    exercise,
    displaySetIndex,
    currentSet,
    previousSet,
    showGhostWeight,
    showGhostReps,
    cardioActivity,
    timedHold,
    loadOptional,
    showLoadCard,
    resolvedEquipment,
    weightIncrement,
    enableQuickWeightButtons,
    enableQuickRepsButtons,
    activeIsWarmup,
    isExerciseComplete,
    workingCompleted,
    workingTotal,
    hasNextExercise,
    hasPreviousValue,
    canCopyPreviousBoth,
    showSuggestion,
    suggestion,
    suggestionApplied,
    suggestionAppliedAll,
    remainingWorkingSetsCount,
    effectiveWorkingWeight,
    showFormCheckChip,
    showWarmupChip,
    showAlternativesChip,
    showInlineAddSet,
    showAiChip,
    hasAnyTools,
    showUndoChip,
    onAddSet,
    onNextExercise,
    onSkipSet,
    onEditSet,
    onTapWeight,
    onTapReps,
    onIncrementWeight,
    onDecrementWeight,
    onIncrementReps,
    onDecrementReps,
    onCommitGhostWeight,
    onCommitGhostReps,
    onCopyPreviousBoth,
    onSelectCompletedSet: _onSelectCompletedSet,
    onOpenPlateCalc,
    onOpenLoadCard,
    onApplySuggestion,
    onApplySuggestionAll,
    onOpenFormCheck,
    onAddWarmupRamp,
    onOpenAlternatives,
    onOpenAICoach,
    onOpenToolsSheet,
    onUndo,
    onLightHaptic,
    onMediumHaptic,
  }) => {
    const actionChipCount =
      (showFormCheckChip ? 1 : 0) +
      (showWarmupChip ? 1 : 0) +
      (showAlternativesChip ? 1 : 0) +
      (showInlineAddSet ? 1 : 0) +
      (showAiChip ? 1 : 0) +
      (hasAnyTools ? 1 : 0) +
      (showUndoChip ? 1 : 0);
    const hasActionRow = actionChipCount > 0;

    // Measure whether the action row genuinely overflows before applying edge feathering.
    const actionRowRef = useRef<HTMLDivElement | null>(null);
    const [actionRowOverflows, setActionRowOverflows] = useState(false);
    useLayoutEffect(() => {
      const row = actionRowRef.current;
      if (!row || actionChipCount === 0) {
        setActionRowOverflows(false);
        return;
      }
      const measure = () => {
        setActionRowOverflows(row.scrollWidth - row.clientWidth > 1);
      };
      measure();
      window.addEventListener('resize', measure);
      return () => window.removeEventListener('resize', measure);
    }, [actionChipCount]);

    const handleDirectSetChange = useCallback(
      (updates: SetEditUpdates) => onEditSet?.(displaySetIndex, updates),
      [displaySetIndex, onEditSet]
    );

    const handleSaveNote = useCallback(
      (nextNote: string) => onEditSet?.(displaySetIndex, { notes: nextNote }),
      [displaySetIndex, onEditSet]
    );

    const cardioTarget = useMemo(
      () => ({
        durationSec: exercise.targetDurationSec,
        distanceKm: exercise.targetDistanceKm,
      }),
      [exercise.targetDurationSec, exercise.targetDistanceKm]
    );

    const hasEligiblePrevious =
      !cardioActivity &&
      !timedHold &&
      !activeIsWarmup &&
      !currentSet.isWarmup &&
      showLoadCard &&
      (previousSet?.weight ?? 0) > 0 &&
      (previousSet?.reps ?? 0) > 0;

    const liveProgression = useMemo(
      () =>
        hasEligiblePrevious
          ? computeLiveProgressionDelta(currentSet, previousSet, activeIsWarmup)
          : null,
      [hasEligiblePrevious, currentSet, previousSet, activeIsWarmup]
    );

    return (
      <>
        {isExerciseComplete ? (
          /* Exercise-done panel — replaces the input cards once every set is completed. */
          <div
            className="flex flex-col items-center gap-3.5 px-4 py-[22px] rounded-2xl"
            style={{
              background: 'color-mix(in srgb, var(--fs-accent) 8%, var(--fs-surface))',
              border: '1px solid color-mix(in srgb, var(--fs-accent) 25%, var(--fs-steel))',
            }}
          >
            <div
              className="size-12 flex items-center justify-center rounded-full"
              style={{
                background: 'var(--fs-accent)',
                color: 'var(--color-ink-on-accent)',
              }}
            >
              <Check size={26} strokeWidth={3} aria-hidden="true" />
            </div>
            <div
              className="text-lg font-semibold"
              style={{
                fontFamily: 'var(--font-display)',
                color: 'var(--fs-heading)',
              }}
            >
              התרגיל הושלם
            </div>
            <div
              className="text-[12.5px] font-semibold"
              style={{
                fontFamily: 'var(--font-body)',
                color: 'var(--fs-muted)',
              }}
            >
              <span dir="ltr" className="kinetic-number">
                {workingCompleted} / {workingTotal}
              </span>{' '}
              סטים
            </div>
            <div className="flex gap-2.5 w-full mt-0.5">
              {onAddSet && (
                <button
                  type="button"
                  onClick={() => {
                    onLightHaptic();
                    onAddSet();
                  }}
                  className="flex-1 flex items-center justify-center gap-1.5 min-h-[48px] rounded-xl text-sm font-bold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fs-accent)] focus-visible:ring-offset-1 active:scale-95 motion-reduce:active:scale-100 transition-transform"
                  style={{
                    background: 'var(--fs-surface)',
                    border: '1px solid var(--fs-steel)',
                    color: 'var(--fs-ink)',
                    fontFamily: 'var(--font-display)',
                  }}
                >
                  <Plus size={16} strokeWidth={2.5} aria-hidden="true" />
                  הוספת סט
                </button>
              )}
              {hasNextExercise && onNextExercise && (
                <button
                  type="button"
                  onClick={() => {
                    onMediumHaptic();
                    onNextExercise();
                  }}
                  className="flex-1 flex items-center justify-center gap-1.5 min-h-[48px] rounded-xl border-0 text-sm font-semibold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fs-accent)] focus-visible:ring-offset-1 active:scale-95 motion-reduce:active:scale-100 transition-transform"
                  style={{
                    background: 'var(--fs-accent)',
                    color: 'var(--color-ink-on-accent)',
                    fontFamily: 'var(--font-display)',
                  }}
                >
                  לתרגיל הבא
                  <ChevronLeft size={16} strokeWidth={2.5} aria-hidden="true" />
                </button>
              )}
            </div>
          </div>
        ) : (
          <>
            {/* Skip-warmup affordance — only while the active set is a warmup. */}
            {activeIsWarmup && onSkipSet && (
              <button
                type="button"
                onClick={() => {
                  onLightHaptic();
                  onSkipSet();
                }}
                className="flex items-center justify-center gap-2 w-full min-h-[44px] rounded-xl text-[13px] font-semibold tracking-[-0.01em] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fs-accent)] focus-visible:ring-offset-1 active:scale-[0.98] motion-reduce:active:scale-100"
                style={{
                  background: 'color-mix(in srgb, var(--fs-accent) 10%, var(--fs-surface))',
                  border: '1px dashed color-mix(in srgb, var(--fs-accent) 45%, var(--fs-steel))',
                  color: 'var(--fs-accent-text)',
                  fontFamily: 'var(--font-display)',
                }}
                aria-label="דילוג על סט החימום"
              >
                <SkipForward size={15} strokeWidth={2.5} aria-hidden="true" />
                דילוג על סט החימום
              </button>
            )}

            {activeIsWarmup && onSkipSet && <div className="h-3 shrink-0" />}

            {/* Input cards — time + distance for cardio; sculpted twin Weight & Reps
                (or TimedHold) cards for strength, bodyweight & isometric holds */}
            {cardioActivity ? (
              <Suspense fallback={CARDIO_INPUTS_FALLBACK}>
                <CardioSetInputs
                  key={currentSet.id}
                  activity={cardioActivity}
                  set={currentSet}
                  previousSet={previousSet}
                  target={cardioTarget}
                  onChange={handleDirectSetChange}
                />
              </Suspense>
            ) : (
              <div
                className="grid gap-2.5"
                style={{ gridTemplateColumns: showLoadCard ? '1fr 1fr' : '1fr' }}
              >
                {showLoadCard && (
                  <SetInputCard
                    label={loadOptional ? 'משקל נוסף' : 'משקל'}
                    value={currentSet.weight || 0}
                    ghostValue={previousSet?.weight}
                    showGhost={showGhostWeight}
                    unit="ק״ג"
                    incrementAmount={weightIncrement}
                    onTap={onTapWeight}
                    onIncrement={onIncrementWeight}
                    onDecrement={onDecrementWeight}
                    onCommitGhost={onCommitGhostWeight}
                    showButtons={enableQuickWeightButtons}
                    isWeight={true}
                    exercise={{ name: exercise.name, equipment: resolvedEquipment }}
                    onOpenPlateCalc={onOpenPlateCalc}
                  />
                )}
                {timedHold ? (
                  <Suspense fallback={TIMED_HOLD_FALLBACK}>
                    <TimedHoldInput
                      key={currentSet.id}
                      set={currentSet}
                      previousSet={previousSet}
                      onChange={handleDirectSetChange}
                      showButtons={enableQuickRepsButtons}
                    />
                  </Suspense>
                ) : (
                  <SetInputCard
                    label="חזרות"
                    value={currentSet.reps || 0}
                    ghostValue={previousSet?.reps}
                    showGhost={showGhostReps}
                    incrementAmount={1}
                    onTap={onTapReps}
                    onIncrement={onIncrementReps}
                    onDecrement={onDecrementReps}
                    onCommitGhost={onCommitGhostReps}
                    showButtons={enableQuickRepsButtons}
                  />
                )}
              </div>
            )}

            {!cardioActivity && loadOptional && !showLoadCard && (
              <button
                type="button"
                onClick={onOpenLoadCard}
                data-testid="add-load"
                className="self-center mt-1.5 min-h-[44px] px-3.5 inline-flex items-center gap-1.5 bg-transparent border-0 font-semibold text-[13px] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fs-accent)] rounded-xl"
                style={{
                  color: 'var(--fs-link)',
                  fontFamily: 'var(--font-body)',
                }}
              >
                <Plus size={14} strokeWidth={2.5} aria-hidden="true" />
                הוספת משקל (חגורה, אפוד)
              </button>
            )}

            {/* Real-time progression micro-cue: fixed-height slot guarantees 0px CLS
                as the lifter steps weight or reps past the previous session. */}
            {hasEligiblePrevious ? (
              <div className="workout-live-progression-slot" aria-live="polite">
                {liveProgression && (
                  <output
                    data-testid="live-progression-pill"
                    data-progression-kind={liveProgression.kind}
                    className="workout-live-progression-pill"
                  >
                    <TrendingUp
                      size={13}
                      strokeWidth={2.5}
                      aria-hidden="true"
                      className="shrink-0"
                    />
                    <span>
                      <span dir="ltr" className="kinetic-number">
                        {liveProgression.deltaValue}
                      </span>{' '}
                      {liveProgression.suffix}
                    </span>
                  </output>
                )}
              </div>
            ) : (
              <div className="h-2 shrink-0" />
            )}
          </>
        )}

        {/* 5C: Last-session previous-set reference (1-tap copy when empty) + progression target */}
        {!isExerciseComplete && (hasPreviousValue || showSuggestion) && (
          <>
            <div
              className={`flex flex-col items-center rounded-[14px] ${
                showSuggestion ? 'px-3.5 pt-1 pb-2.5' : 'px-3.5 py-2'
              }`}
              style={{
                background: 'color-mix(in srgb, var(--fs-accent) 7%, var(--fs-surface))',
                border: '1px solid color-mix(in srgb, var(--fs-accent) 22%, transparent)',
              }}
            >
              <div
                className={`flex items-center justify-center flex-wrap gap-x-2 ${
                  showSuggestion ? 'min-h-[44px]' : ''
                }`}
              >
                {hasPreviousValue && previousSet && (
                  <>
                    <span
                      className="text-xs font-semibold tracking-[-0.01em]"
                      style={{
                        fontFamily: 'var(--font-body)',
                        color: 'var(--fs-link)',
                      }}
                    >
                      אימון קודם:
                    </span>
                    {timedHold ? (
                      <span
                        className="text-[13px] font-semibold tabular-nums"
                        style={{
                          fontFamily: 'var(--font-display)',
                          color: 'var(--fs-ink)',
                        }}
                      >
                        {previousSet.duration ? (
                          <span dir="ltr" className="kinetic-number">
                            {formatHold(previousSet.duration)}
                          </span>
                        ) : null}
                        {previousSet.duration && previousSet.weight ? ' · ' : ''}
                        {previousSet.weight ? (
                          <>
                            <span dir="ltr" className="kinetic-number">
                              {previousSet.weight}
                            </span>{' '}
                            ק״ג
                          </>
                        ) : null}
                      </span>
                    ) : canCopyPreviousBoth ? (
                      <button
                        type="button"
                        onClick={onCopyPreviousBoth}
                        aria-label={`מילוי הסט מהאימון הקודם: ${
                          previousSet.weight ? `${previousSet.weight} ק״ג כפול ` : ''
                        }${previousSet.reps ?? 0} חזרות`}
                        className="focus-ring touch-manipulation inline-flex items-center gap-1 min-h-[44px] -my-2 px-2 rounded-lg bg-transparent border-0 text-[13px] font-semibold tabular-nums cursor-pointer transition-transform duration-150 active:scale-[0.97] motion-reduce:active:scale-100"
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
                        {previousSet.weight && previousSet.reps ? (
                          <span aria-hidden="true">×</span>
                        ) : null}
                        {previousSet.reps ? (
                          <>
                            <span dir="ltr" className="kinetic-number">
                              {previousSet.reps}
                            </span>{' '}
                            חזרות
                          </>
                        ) : null}
                      </button>
                    ) : (
                      <span
                        className="text-[13px] font-semibold tabular-nums"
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
                          <>
                            <span dir="ltr" className="kinetic-number">
                              {previousSet.reps}
                            </span>{' '}
                            חזרות
                          </>
                        ) : null}
                      </span>
                    )}
                  </>
                )}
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
              {showSuggestion && suggestion && (
                <span
                  className="text-xs font-medium leading-[1.35] text-center"
                  style={{
                    fontFamily: 'var(--font-body)',
                    color: 'var(--fs-muted)',
                  }}
                >
                  {suggestion.reason}
                </span>
              )}
            </div>
            <div className="h-3 shrink-0" />
          </>
        )}

        {/* 5D: Per-set horizontal scrolling action chip row */}
        {hasActionRow && (
          <div
            ref={actionRowRef}
            className="flex items-center gap-1.5 mt-2 shrink-0 overflow-x-auto"
            style={{
              scrollbarWidth: 'none',
              touchAction: 'pan-x',
              overscrollBehaviorInline: 'contain',
              scrollSnapType: 'inline proximity',
              scrollPaddingInline: 2,
              maskImage: actionRowOverflows ? ACTION_ROW_EDGE_FADE : undefined,
              WebkitMaskImage: actionRowOverflows ? ACTION_ROW_EDGE_FADE : undefined,
            }}
          >
            {showFormCheckChip && <FormCheckChip onClick={onOpenFormCheck} />}
            {showWarmupChip && onAddWarmupRamp && (
              <ActionChip
                icon={<Flame size={14} strokeWidth={2.5} aria-hidden="true" />}
                label="חימום אוטומטי"
                onClick={() => {
                  onLightHaptic();
                  onAddWarmupRamp(effectiveWorkingWeight);
                }}
                ariaLabel={`הוספת סטי חימום אוטומטיים מתוך ${effectiveWorkingWeight} ק״ג`}
              />
            )}
            {showAlternativesChip && (
              <ActionChip
                icon={<Repeat size={14} strokeWidth={2.5} aria-hidden="true" />}
                label="תרגיל חלופי"
                onClick={() => {
                  onLightHaptic();
                  onOpenAlternatives();
                }}
                ariaLabel="החלפת התרגיל בתרגיל חלופי"
              />
            )}
            {showInlineAddSet && onAddSet && (
              <ActionChip
                icon={<Plus size={14} strokeWidth={2.5} aria-hidden="true" />}
                label="הוספת סט"
                onClick={() => {
                  onLightHaptic();
                  onAddSet();
                }}
                ariaLabel="הוספת סט לתרגיל"
              />
            )}
            {showAiChip && onOpenAICoach && (
              <ActionChip
                icon={<Sparkles size={14} strokeWidth={2.5} aria-hidden="true" />}
                label="מאמן AI"
                onClick={() => {
                  onLightHaptic();
                  onOpenAICoach();
                }}
                ariaLabel="מאמן AI, מדריך תרגיל ופתק לסט"
              />
            )}
            {hasAnyTools && (
              <ActionChip
                icon={<Wrench size={14} strokeWidth={2.5} aria-hidden="true" />}
                label="כלים"
                onClick={onOpenToolsSheet}
                ariaLabel="כלים נוספים לתרגיל"
              />
            )}
            <div className="flex-1" />
            {showUndoChip && onUndo && (
              <ActionChip
                icon={<RotateCcw size={14} strokeWidth={2.5} aria-hidden="true" />}
                onClick={onUndo}
                ariaLabel="ביטול סט אחרון"
              />
            )}
          </div>
        )}

        {/* Inline quick set note on mobile too — lets lifters jot cues like bench notch */}
        {!isExerciseComplete && onEditSet && (
          <div className="mt-2.5">
            <InlineExerciseNote note={currentSet.notes ?? ''} onSaveNote={handleSaveNote} />
          </div>
        )}
      </>
    );
  }
);

MobileExerciseBody.displayName = 'MobileExerciseBody';
