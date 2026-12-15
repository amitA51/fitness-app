import { Check, Copy, Disc, Minus, Plus } from 'lucide-react';
import { memo, useCallback, useEffect, useMemo, useReducer, useRef } from 'react';
import { useHapticFeedback } from '../../../hooks/useHapticFeedback';
import type { Exercise, WorkoutSet } from '../../../types';
import {
  DEFAULT_BAR_WEIGHT_KG,
  calculateBarbellPlateLoad,
  formatPlateLoad,
  isBarbellExercise,
} from '../../../utils/plateCalculator';
import { splitExerciseName } from '../core/exerciseDisplayName';
import AnimatedCheckmark from './AnimatedCheckmark';

const EMPTY_SETS: WorkoutSet[] = [];
const EMPTY_KEY_SET: ReadonlySet<string> = new Set();

interface JustCompletedState {
  exerciseId: string | undefined;
  keys: ReadonlySet<string>;
}

type JustCompletedAction =
  | { type: 'mark'; exerciseId: string | undefined; keys: string[] }
  | { type: 'clear' };

function justCompletedReducer(
  state: JustCompletedState,
  action: JustCompletedAction
): JustCompletedState {
  if (action.type === 'mark') {
    return { exerciseId: action.exerciseId, keys: new Set(action.keys) };
  }
  return state.keys.size === 0 ? state : { exerciseId: state.exerciseId, keys: EMPTY_KEY_SET };
}

export interface ConnectedSetTimelineProps {
  exercise: Exercise;
  activeSetIndex: number;
  currentSet: WorkoutSet;
  previousSet?: WorkoutSet;
  showGhostWeight: boolean;
  showGhostReps: boolean;
  showLoadCard: boolean;
  loadOptional: boolean;
  weightIncrement: number;
  enableQuickWeightButtons: boolean;
  enableQuickRepsButtons: boolean;
  resolvedEquipment?: string;
  showCoachWeightMark?: boolean;
  onTapWeight: () => void;
  onTapReps: () => void;
  onIncrementWeight: () => void;
  onDecrementWeight: () => void;
  onIncrementReps: () => void;
  onDecrementReps: () => void;
  onCopyPreviousBoth?: () => void;
  onCommitGhostWeight?: (value: number) => void;
  onCommitGhostReps?: (value: number) => void;
  onSelectCompletedSet?: (setIndex: number) => void;
  onOpenPlateCalc?: () => void;
}

function buildPreviousAriaLabel(weight: number, reps: number): string {
  if (weight > 0 && reps > 0) {
    return `מילוי הסט מהפעם הקודמת: ${weight} ק״ג כפול ${reps} חזרות`;
  }
  if (weight > 0) {
    return `מילוי הסט מהפעם הקודמת: ${weight} ק״ג`;
  }
  return `מילוי הסט מהפעם הקודמת: ${reps} חזרות`;
}

function buildCompletedRowAriaLabel(setNum: number, weight: number, reps: number): string {
  if (weight > 0 && reps > 0) {
    return `עריכת סט ${setNum}: ${weight} ק״ג כפול ${reps} חזרות`;
  }
  if (weight > 0) {
    return `עריכת סט ${setNum}: ${weight} ק״ג`;
  }
  if (reps > 0) {
    return `עריכת סט ${setNum}: ${reps} חזרות`;
  }
  return `עריכת סט ${setNum}`;
}

/**
 * Connected Vertical Set-Timeline Card (Active Workout — Mobile).
 * - Completed sets: check circle + vertical stem + `60 ק״ג × 10 חזרות` + set volume
 * - Current set: glowing warm-copper highlighted card with one-tap ghost "previous"
 *   commit pill (Hevy/Strong style) and >=44px tactile stepper pills for weight & reps
 * - Upcoming sets: neutral circle + target preview (full WCAG AA contrast across
 *   Fresh Steel light, Obsidian dark, and High-Contrast)
 */
export const ConnectedSetTimeline = memo(function ConnectedSetTimeline({
  exercise,
  activeSetIndex,
  currentSet,
  previousSet,
  showGhostWeight,
  showGhostReps,
  showLoadCard,
  loadOptional,
  weightIncrement,
  enableQuickWeightButtons,
  enableQuickRepsButtons,
  resolvedEquipment,
  showCoachWeightMark = false,
  onTapWeight,
  onTapReps,
  onIncrementWeight,
  onDecrementWeight,
  onIncrementReps,
  onDecrementReps,
  onCopyPreviousBoth,
  onCommitGhostWeight,
  onCommitGhostReps,
  onSelectCompletedSet,
  onOpenPlateCalc,
}: ConnectedSetTimelineProps) {
  const haptics = useHapticFeedback();
  const sets = exercise.sets ?? EMPTY_SETS;

  // Track newly completed sets so their check circle draws in with a 210ms stroke + mint pulse.
  const prevCompletedKeysRef = useRef<Set<string> | null>(null);
  const prevExerciseIdRef = useRef<string | undefined>(exercise.id);
  const [justCompleted, dispatchJustCompleted] = useReducer(justCompletedReducer, {
    exerciseId: exercise.id,
    keys: EMPTY_KEY_SET,
  });
  const justCompletedKeys =
    justCompleted.exerciseId === exercise.id ? justCompleted.keys : EMPTY_KEY_SET;

  useEffect(() => {
    const currentCompleted = new Set<string>();
    for (let i = 0; i < sets.length; i++) {
      const s = sets[i];
      if (s && Boolean(s.completedAt) && !s.skipped) {
        currentCompleted.add(s.id || String(i));
      }
    }

    if (prevExerciseIdRef.current !== exercise.id || prevCompletedKeysRef.current === null) {
      prevExerciseIdRef.current = exercise.id;
      prevCompletedKeysRef.current = currentCompleted;
      return undefined;
    }

    const newlyDone: string[] = [];
    for (const key of currentCompleted) {
      if (!prevCompletedKeysRef.current.has(key)) {
        newlyDone.push(key);
      }
    }
    prevCompletedKeysRef.current = currentCompleted;

    if (newlyDone.length === 0) return undefined;

    dispatchJustCompleted({ type: 'mark', exerciseId: exercise.id, keys: newlyDone });
    const timer = window.setTimeout(() => {
      dispatchJustCompleted({ type: 'clear' });
    }, 320);
    return () => window.clearTimeout(timer);
  }, [exercise.id, sets]);

  const displayWeight = currentSet.weight || (showGhostWeight ? previousSet?.weight : 0) || 0;
  const isGhostW = !currentSet.weight && showGhostWeight && !!previousSet?.weight;

  const displayReps = currentSet.reps || (showGhostReps ? previousSet?.reps : 0) || 0;
  const isGhostR = !currentSet.reps && showGhostReps && !!previousSet?.reps;

  const prevWeight = previousSet?.weight ?? 0;
  const prevReps = previousSet?.reps ?? 0;
  const hasPrevious = Boolean(previousSet && (prevWeight > 0 || prevReps > 0));
  const canCommitPrevious = Boolean(
    hasPrevious &&
      (onCopyPreviousBoth ||
        (prevWeight > 0 && !currentSet.weight && onCommitGhostWeight) ||
        (prevReps > 0 && !currentSet.reps && onCommitGhostReps))
  );

  const handleCommitPrevious = useCallback(() => {
    if (!previousSet) return;
    if (onCopyPreviousBoth) {
      onCopyPreviousBoth();
      return;
    }
    if (prevWeight > 0 && onCommitGhostWeight) {
      onCommitGhostWeight(prevWeight);
    }
    if (prevReps > 0 && onCommitGhostReps) {
      onCommitGhostReps(prevReps);
    }
  }, [
    previousSet,
    onCopyPreviousBoth,
    prevWeight,
    onCommitGhostWeight,
    prevReps,
    onCommitGhostReps,
  ]);

  const plateLoadInfo = useMemo(() => {
    if (!showLoadCard || !onOpenPlateCalc) return null;
    const effectiveWeight =
      (currentSet.weight || 0) > DEFAULT_BAR_WEIGHT_KG ? currentSet.weight : 0;
    if (!effectiveWeight || effectiveWeight <= DEFAULT_BAR_WEIGHT_KG) return null;
    if (!isBarbellExercise({ name: exercise.name, equipment: resolvedEquipment })) return null;
    const load = calculateBarbellPlateLoad(effectiveWeight);
    const formatted = formatPlateLoad(load);
    if (!load || !formatted) return null;
    return { load, formatted };
  }, [showLoadCard, onOpenPlateCalc, currentSet.weight, exercise.name, resolvedEquipment]);

  if (sets.length === 0) return null;

  const prevCompactValue =
    prevWeight > 0 && prevReps > 0
      ? `${prevWeight} × ${prevReps}`
      : prevWeight > 0
        ? `${prevWeight} ק״ג`
        : `${prevReps}`;

  return (
    <section
      data-atmo="strength"
      className="set-timeline-card"
      aria-label={`ציר סטים עבור ${splitExerciseName(exercise.name).primary}`}
    >
      <div className="flex flex-col">
        {sets.map((s, idx) => {
          const isCompleted = Boolean(s.completedAt) && !s.skipped;
          const isSkipped = Boolean(s.skipped);
          const isCurrent = idx === activeSetIndex && !isCompleted && !isSkipped;
          const isLast = idx === sets.length - 1;
          const setVolume =
            (s.weight ?? 0) > 0 && (s.reps ?? 0) > 0
              ? Math.round((s.weight ?? 0) * (s.reps ?? 0))
              : 0;

          if (isCurrent) {
            return (
              <div key={s.id || idx} className="relative my-1.5">
                <div className="set-timeline-active-box">
                  {/* Active set top meta row + one-tap ghost previous commit pill */}
                  <div className="flex items-center justify-between gap-2 mb-2.5 flex-wrap">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        aria-hidden="true"
                        className="size-7 inline-flex items-center justify-center rounded-full shrink-0 font-extrabold text-[13.5px]"
                        style={{
                          background: 'var(--atmo-strength-accent)',
                          color: 'var(--color-ink-on-accent)',
                          fontFamily: 'var(--font-display)',
                          boxShadow: '0 0 14px rgba(var(--atmo-strength-rgb), 0.45)',
                        }}
                      >
                        {s.isWarmup ? (
                          'ח'
                        ) : (
                          <span dir="ltr" className="kinetic-number">
                            {idx + 1}
                          </span>
                        )}
                      </span>

                      <span
                        style={{
                          fontFamily: 'var(--font-body)',
                          fontSize: 13.5,
                          fontWeight: 700,
                          color: 'var(--atmo-strength-text)',
                        }}
                      >
                        {s.isWarmup ? 'סט חימום' : 'סט נוכחי'}
                      </span>

                      {showCoachWeightMark && (
                        <span
                          data-testid="coach-weight-mark"
                          className="px-2 py-0.5 rounded-full text-xs font-bold"
                          style={{
                            background: 'rgba(var(--atmo-nutrition-rgb), 0.16)',
                            color: 'var(--atmo-nutrition-text)',
                          }}
                        >
                          משקל מהמאמן
                        </span>
                      )}
                    </div>

                    {hasPrevious &&
                      (canCommitPrevious ? (
                        <button
                          type="button"
                          onClick={handleCommitPrevious}
                          data-testid="ghost-previous-commit"
                          aria-label={buildPreviousAriaLabel(prevWeight, prevReps)}
                          className="focus-ring inline-flex items-center justify-center transition-transform active:scale-95 motion-reduce:active:scale-100"
                          style={{
                            minHeight: 44,
                            minWidth: 44,
                            padding: '4px 0',
                            background: 'transparent',
                            border: 'none',
                            cursor: 'pointer',
                          }}
                        >
                          <span
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full"
                            style={{
                              background: 'rgba(var(--atmo-strength-rgb), 0.14)',
                              border: '1px solid rgba(var(--atmo-strength-rgb), 0.48)',
                              color: 'var(--atmo-strength-text)',
                              fontFamily: 'var(--font-body)',
                              fontSize: 12,
                              fontWeight: 700,
                              whiteSpace: 'nowrap',
                            }}
                          >
                            <Copy size={12} strokeWidth={2.4} aria-hidden="true" />
                            <span>אימון קודם:</span>
                            <span dir="ltr" className="kinetic-number">
                              {prevCompactValue}
                            </span>
                            {previousSet?.rpe != null && previousSet.rpe > 0 && (
                              <span
                                dir="ltr"
                                className="kinetic-number text-xs"
                                style={{ opacity: 0.85 }}
                              >
                                RPE {previousSet.rpe}
                              </span>
                            )}
                          </span>
                        </button>
                      ) : (
                        <span
                          data-testid="ghost-previous-applied"
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold whitespace-nowrap"
                          style={{
                            background: 'var(--fs-surface-2)',
                            border: '1px solid var(--color-border)',
                            color: 'var(--fs-muted)',
                            fontFamily: 'var(--font-body)',
                          }}
                        >
                          <Check size={12} strokeWidth={2.5} aria-hidden="true" />
                          <span>אימון קודם:</span>
                          <span dir="ltr" className="kinetic-number">
                            {prevCompactValue}
                          </span>
                        </span>
                      ))}
                  </div>

                  {/* Tactile stepper pills (>= 44x44 targets, full-width stacked on compact mobile) */}
                  <div
                    className={`grid gap-2 ${showLoadCard ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-1'}`}
                  >
                    {showLoadCard && (
                      <div className="set-stepper-pill" dir="ltr" style={{ minHeight: 52 }}>
                        {enableQuickWeightButtons && (
                          <button
                            type="button"
                            onClick={onDecrementWeight}
                            disabled={(currentSet.weight || 0) <= 0}
                            aria-label={`הפחתת ${loadOptional ? 'משקל נוסף' : 'משקל'} ב-${weightIncrement} ק״ג`}
                            className="set-stepper-btn workout-stepper-pill-btn focus-ring motion-reduce:active:scale-100"
                            style={{
                              width: 44,
                              height: 44,
                              minWidth: 44,
                              minHeight: 44,
                              background: 'var(--fs-surface)',
                              border: '1px solid var(--color-border)',
                              color: 'var(--fs-ink)',
                            }}
                          >
                            <Minus size={17} strokeWidth={2.4} aria-hidden="true" />
                          </button>
                        )}

                        <button
                          type="button"
                          dir="rtl"
                          onClick={onTapWeight}
                          aria-label={
                            isGhostW
                              ? `משקל מוצע מהפעם הקודמת: ${displayWeight} ק״ג — הקישו לעריכה`
                              : `משקל: ${displayWeight} ק״ג — הקישו לעריכה`
                          }
                          className="focus-ring flex-1 min-w-0 flex items-baseline justify-center gap-1.5 py-1.5 rounded-lg transition-transform active:scale-[0.98] motion-reduce:active:scale-100"
                          style={{
                            minHeight: 44,
                            background: 'transparent',
                            border: 'none',
                            cursor: 'pointer',
                          }}
                        >
                          <span
                            dir="ltr"
                            className="kinetic-number"
                            style={{
                              fontFamily: 'var(--font-display)',
                              fontWeight: 700,
                              fontSize: 22,
                              lineHeight: 1,
                              color: isGhostW ? 'var(--fs-muted)' : 'var(--fs-ink)',
                            }}
                          >
                            {displayWeight}
                          </span>
                          <span
                            style={{
                              fontFamily: 'var(--font-body)',
                              fontSize: 12,
                              fontWeight: 600,
                              color: 'var(--fs-muted)',
                            }}
                          >
                            ק״ג
                          </span>
                        </button>

                        {enableQuickWeightButtons && (
                          <button
                            type="button"
                            onClick={onIncrementWeight}
                            aria-label={`הגדלת ${loadOptional ? 'משקל נוסף' : 'משקל'} ב-${weightIncrement} ק״ג`}
                            className="set-stepper-btn workout-stepper-pill-btn focus-ring motion-reduce:active:scale-100"
                            style={{
                              width: 44,
                              height: 44,
                              minWidth: 44,
                              minHeight: 44,
                              background: 'var(--fs-surface)',
                              border: '1px solid var(--color-border)',
                              color: 'var(--fs-ink)',
                            }}
                          >
                            <Plus size={17} strokeWidth={2.4} aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    )}

                    <div className="set-stepper-pill" dir="ltr" style={{ minHeight: 52 }}>
                      {enableQuickRepsButtons && (
                        <button
                          type="button"
                          onClick={onDecrementReps}
                          disabled={(currentSet.reps || 0) <= 0}
                          aria-label="הפחתת חזרות"
                          className="set-stepper-btn workout-stepper-pill-btn focus-ring motion-reduce:active:scale-100"
                          style={{
                            width: 44,
                            height: 44,
                            minWidth: 44,
                            minHeight: 44,
                            background: 'var(--fs-surface)',
                            border: '1px solid var(--color-border)',
                            color: 'var(--fs-ink)',
                          }}
                        >
                          <Minus size={17} strokeWidth={2.4} aria-hidden="true" />
                        </button>
                      )}

                      <button
                        type="button"
                        dir="rtl"
                        onClick={onTapReps}
                        aria-label={
                          isGhostR
                            ? `חזרות מוצעות מהפעם הקודמת: ${displayReps} — הקישו לעריכה`
                            : `חזרות: ${displayReps} — הקישו לעריכה`
                        }
                        className="focus-ring flex-1 min-w-0 flex items-baseline justify-center gap-1.5 py-1.5 rounded-lg transition-transform active:scale-[0.98] motion-reduce:active:scale-100"
                        style={{
                          minHeight: 44,
                          background: 'transparent',
                          border: 'none',
                          cursor: 'pointer',
                        }}
                      >
                        <span
                          dir="ltr"
                          className="kinetic-number"
                          style={{
                            fontFamily: 'var(--font-display)',
                            fontWeight: 700,
                            fontSize: 22,
                            lineHeight: 1,
                            color: isGhostR ? 'var(--fs-muted)' : 'var(--fs-ink)',
                          }}
                        >
                          {displayReps}
                        </span>
                        <span
                          style={{
                            fontFamily: 'var(--font-body)',
                            fontSize: 12,
                            fontWeight: 600,
                            color: 'var(--fs-muted)',
                          }}
                        >
                          חזרות
                        </span>
                      </button>

                      {enableQuickRepsButtons && (
                        <button
                          type="button"
                          onClick={onIncrementReps}
                          aria-label="הגדלת חזרות"
                          className="set-stepper-btn workout-stepper-pill-btn focus-ring motion-reduce:active:scale-100"
                          style={{
                            width: 44,
                            height: 44,
                            minWidth: 44,
                            minHeight: 44,
                            background: 'var(--fs-surface)',
                            border: '1px solid var(--color-border)',
                            color: 'var(--fs-ink)',
                          }}
                        >
                          <Plus size={17} strokeWidth={2.4} aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Inline barbell plate breakdown pill when applicable (>= 44px hit area) */}
                  {plateLoadInfo && onOpenPlateCalc && (
                    <div className="mt-1.5 flex justify-center">
                      <button
                        type="button"
                        onClick={() => {
                          haptics.tap();
                          onOpenPlateCalc();
                        }}
                        data-testid="inline-plate-pill"
                        aria-label={`פתיחת מחשבון פלטות: ${plateLoadInfo.formatted}`}
                        className="focus-ring inline-flex items-center justify-center transition-transform active:scale-95 motion-reduce:active:scale-100 max-w-full"
                        style={{
                          minHeight: 44,
                          minWidth: 44,
                          padding: '4px 0',
                          background: 'transparent',
                          border: 'none',
                          cursor: 'pointer',
                        }}
                      >
                        <span
                          className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold max-w-full"
                          style={{
                            background: 'var(--atmo-control-bg)',
                            border: '1px solid var(--atmo-control-border)',
                            color: 'var(--atmo-strength-text)',
                          }}
                        >
                          <Disc size={12} aria-hidden="true" className="shrink-0" />
                          <span dir="ltr" className="kinetic-number truncate">
                            {plateLoadInfo.load.platesPerSide.join(' + ')}
                          </span>
                          <span className="shrink-0">כל צד</span>
                        </span>
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          }

          // Completed OR Upcoming row with connected vertical timeline stem
          const setKey = s.id || String(idx);
          const isJustCompleted = isCompleted && justCompletedKeys.has(setKey);
          const rowInner = (
            <>
              {/* Node + vertical connecting line */}
              <div
                className="relative flex flex-col items-center justify-center shrink-0"
                style={{ width: 28, alignSelf: 'stretch' }}
              >
                {idx > 0 && (
                  <span
                    aria-hidden="true"
                    style={{
                      position: 'absolute',
                      top: 0,
                      bottom: '50%',
                      width: 1.5,
                      background: isCompleted
                        ? 'color-mix(in srgb, var(--fs-accent) 52%, transparent)'
                        : 'var(--color-border)',
                    }}
                  />
                )}
                {!isLast && (
                  <span
                    aria-hidden="true"
                    style={{
                      position: 'absolute',
                      top: '50%',
                      bottom: 0,
                      width: 1.5,
                      background: isCompleted
                        ? 'color-mix(in srgb, var(--fs-accent) 52%, transparent)'
                        : 'var(--color-border)',
                    }}
                  />
                )}
                <span
                  aria-hidden="true"
                  className={`relative z-10 size-[26px] inline-flex items-center justify-center rounded-full text-xs font-bold${
                    isJustCompleted ? ' workout-check-badge--just-completed' : ''
                  }`}
                  style={{
                    background: isCompleted
                      ? 'color-mix(in srgb, var(--fs-accent) 18%, var(--fs-surface))'
                      : 'var(--fs-surface-2)',
                    border: isCompleted
                      ? '1.5px solid var(--fs-accent)'
                      : '1px solid var(--color-border)',
                    color: isCompleted ? 'var(--fs-accent-text)' : 'var(--fs-muted)',
                    fontFamily: 'var(--font-mono)',
                  }}
                >
                  {isCompleted ? (
                    <AnimatedCheckmark
                      size={13}
                      strokeWidth={3}
                      animate={isJustCompleted}
                      pulse={isJustCompleted}
                    />
                  ) : s.isWarmup ? (
                    'ח'
                  ) : (
                    <span dir="ltr" className="kinetic-number">
                      {idx + 1}
                    </span>
                  )}
                </span>
              </div>

              {/* Center set values — full opacity=1 so --fs-muted always clears WCAG AA */}
              <div className="flex-1 min-w-0 flex items-center gap-2 text-start">
                <span
                  style={{
                    fontFamily: 'var(--font-body)',
                    fontSize: 14.5,
                    fontWeight: isCompleted ? 600 : 500,
                    color: isCompleted ? 'var(--fs-ink)' : 'var(--fs-muted)',
                    textDecoration: isSkipped ? 'line-through' : undefined,
                  }}
                >
                  {isSkipped ? (
                    'דולג'
                  ) : (s.weight ?? 0) > 0 || (s.reps ?? 0) > 0 ? (
                    <>
                      {(s.weight ?? 0) > 0 && (
                        <>
                          <span dir="ltr" className="kinetic-number" style={{ fontWeight: 700 }}>
                            {s.weight}
                          </span>{' '}
                          <span style={{ color: 'var(--fs-muted)', fontSize: 12.5 }}>ק״ג</span>
                        </>
                      )}
                      {(s.weight ?? 0) > 0 && (s.reps ?? 0) > 0 ? ' × ' : ''}
                      {(s.reps ?? 0) > 0 && (
                        <>
                          <span dir="ltr" className="kinetic-number" style={{ fontWeight: 700 }}>
                            {s.reps}
                          </span>{' '}
                          <span style={{ color: 'var(--fs-muted)', fontSize: 12.5 }}>חזרות</span>
                        </>
                      )}
                    </>
                  ) : (
                    'סט ממתין'
                  )}
                </span>
                {s.rpe != null && s.rpe > 0 && (
                  <span
                    dir="ltr"
                    className="kinetic-number text-xs font-semibold px-2 py-0.5 rounded-full"
                    style={{
                      background: 'var(--fs-surface-2)',
                      color: 'var(--fs-ink)',
                    }}
                  >
                    RPE {s.rpe}
                  </span>
                )}
              </div>

              {/* Trailing volume or target label (opacity=1 for WCAG AA contrast) */}
              <span
                style={{
                  fontFamily: 'var(--font-body)',
                  fontSize: 12,
                  fontWeight: 600,
                  color: 'var(--fs-muted)',
                  whiteSpace: 'nowrap',
                }}
              >
                {isCompleted && setVolume > 0 ? (
                  <>
                    <span dir="ltr" className="kinetic-number">
                      {setVolume.toLocaleString()}
                    </span>{' '}
                    ק״ג
                  </>
                ) : !isCompleted && !isSkipped ? (
                  'יעד'
                ) : null}
              </span>
            </>
          );

          if (isCompleted && onSelectCompletedSet) {
            return (
              <button
                key={s.id || idx}
                type="button"
                onClick={() => onSelectCompletedSet(idx)}
                aria-label={buildCompletedRowAriaLabel(idx + 1, s.weight ?? 0, s.reps ?? 0)}
                className="focus-ring flex items-center gap-3 px-2 py-2.5 rounded-xl transition-colors hover:bg-[var(--fs-overlay-hover)] active:scale-[0.99] motion-reduce:active:scale-100"
                style={{
                  minHeight: 44,
                  background: 'transparent',
                  border: 'none',
                  cursor: 'pointer',
                  width: '100%',
                }}
              >
                {rowInner}
              </button>
            );
          }

          return (
            <div
              key={s.id || idx}
              className="flex items-center gap-3 px-2 py-2.5"
              style={{ minHeight: 40 }}
            >
              {rowInner}
            </div>
          );
        })}
      </div>
    </section>
  );
});

export default ConnectedSetTimeline;
