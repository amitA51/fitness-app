import { Check, Disc, Minus, Plus } from 'lucide-react';
import { memo, useMemo } from 'react';
import { useHapticFeedback } from '../../../hooks/useHapticFeedback';
import type { Exercise, WorkoutSet } from '../../../types';
import {
  DEFAULT_BAR_WEIGHT_KG,
  calculateBarbellPlateLoad,
  formatPlateLoad,
  isBarbellExercise,
} from '../../../utils/plateCalculator';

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
  onSelectCompletedSet?: (setIndex: number) => void;
  onOpenPlateCalc?: () => void;
}

/**
 * Connected Vertical Set-Timeline Card (Active Workout — Mobile).
 * Mirrors the video's stacked Bench Press timeline:
 *  - Completed sets: check circle + vertical stem + `60 kg × 10` + set volume
 *  - Current set: glowing warm-copper highlighted card with side-by-side
 *    `[ − 62.5 kg + ]` & `[ − 8 reps + ]` stepper pills (center taps open Numpad)
 *  - Upcoming sets: subtle dimmed circle + target preview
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
  onSelectCompletedSet,
  onOpenPlateCalc,
}: ConnectedSetTimelineProps) {
  const haptics = useHapticFeedback();
  const sets = exercise.sets ?? [];

  const displayWeight = currentSet.weight || (showGhostWeight ? previousSet?.weight : 0) || 0;
  const isGhostW = !currentSet.weight && showGhostWeight && !!previousSet?.weight;

  const displayReps = currentSet.reps || (showGhostReps ? previousSet?.reps : 0) || 0;
  const isGhostR = !currentSet.reps && showGhostReps && !!previousSet?.reps;

  const plateLoadText = useMemo(() => {
    if (!showLoadCard || !onOpenPlateCalc) return null;
    const effectiveWeight =
      (currentSet.weight || 0) > DEFAULT_BAR_WEIGHT_KG ? currentSet.weight : 0;
    if (!effectiveWeight || effectiveWeight <= DEFAULT_BAR_WEIGHT_KG) return null;
    if (!isBarbellExercise({ name: exercise.name, equipment: resolvedEquipment })) return null;
    return formatPlateLoad(calculateBarbellPlateLoad(effectiveWeight));
  }, [showLoadCard, onOpenPlateCalc, currentSet.weight, exercise.name, resolvedEquipment]);

  if (sets.length === 0) return null;

  return (
    <div
      data-atmo="strength"
      className="set-timeline-card"
      role="region"
      aria-label={`ציר סטים עבור ${exercise.name}`}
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
                  {/* Active set top meta row */}
                  <div className="flex items-center justify-between gap-2 mb-2.5">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        aria-hidden="true"
                        className="inline-flex items-center justify-center rounded-full shrink-0"
                        style={{
                          width: 28,
                          height: 28,
                          background: 'var(--atmo-strength-accent)',
                          color: '#0a0a0c',
                          fontFamily: 'var(--font-display)',
                          fontWeight: 800,
                          fontSize: 13.5,
                          boxShadow: '0 0 14px rgba(var(--atmo-strength-rgb), 0.5)',
                        }}
                      >
                        {s.isWarmup ? 'ח' : idx + 1}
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
                          style={{
                            padding: '2px 8px',
                            borderRadius: 9999,
                            background: 'rgba(var(--atmo-nutrition-rgb), 0.16)',
                            color: 'var(--atmo-nutrition-text)',
                            fontSize: 11,
                            fontWeight: 700,
                          }}
                        >
                          משקל מהמאמן
                        </span>
                      )}
                    </div>

                    {previousSet &&
                      ((previousSet.weight ?? 0) > 0 || (previousSet.reps ?? 0) > 0) && (
                        <button
                          type="button"
                          onClick={() => {
                            haptics.tap();
                            onCopyPreviousBoth?.();
                          }}
                          disabled={!onCopyPreviousBoth}
                          aria-label={`שכפול מהפעם הקודמת: ${previousSet.weight ?? 0} ק״ג כפול ${previousSet.reps ?? 0}`}
                          className="focus-ring rounded-full transition-opacity active:opacity-70"
                          style={{
                            background: 'transparent',
                            border: 'none',
                            padding: '4px 6px',
                            color: 'var(--fs-muted)',
                            fontFamily: 'var(--font-body)',
                            fontSize: 11.5,
                            fontWeight: 600,
                            cursor: onCopyPreviousBoth ? 'pointer' : 'default',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          פעם קודמת{' '}
                          <span dir="ltr" className="kinetic-number">
                            {previousSet.weight ? `${previousSet.weight} × ` : ''}
                            {previousSet.reps ?? 0}
                          </span>
                        </button>
                      )}
                  </div>

                  {/* Side-by-side tactile stepper pills: [ − 62.5 kg + ]  [ − 8 reps + ] */}
                  <div
                    className="grid gap-2.5"
                    style={{
                      gridTemplateColumns: showLoadCard ? '1fr 1fr' : '1fr',
                    }}
                  >
                    {showLoadCard && (
                      <div className="set-stepper-pill" dir="ltr">
                        {enableQuickWeightButtons && (
                          <button
                            type="button"
                            onClick={() => {
                              haptics.tap();
                              onDecrementWeight();
                            }}
                            disabled={(currentSet.weight || 0) <= 0}
                            aria-label={`הפחתת ${loadOptional ? 'משקל נוסף' : 'משקל'} ב-${weightIncrement} ק״ג`}
                            className="set-stepper-btn focus-ring"
                          >
                            <Minus size={16} strokeWidth={2.4} aria-hidden="true" />
                          </button>
                        )}

                        <button
                          type="button"
                          dir="rtl"
                          onClick={() => {
                            haptics.impact('medium');
                            onTapWeight();
                          }}
                          aria-label={`משקל: ${displayWeight} ק״ג — הקישו לעריכה`}
                          className="focus-ring flex-1 min-w-0 flex items-baseline justify-center gap-1 py-1.5 rounded-lg"
                          style={{
                            background: 'transparent',
                            border: 'none',
                            cursor: 'pointer',
                          }}
                        >
                          <span
                            className="kinetic-number"
                            style={{
                              fontFamily: 'var(--font-display)',
                              fontWeight: 700,
                              fontSize: 20,
                              lineHeight: 1,
                              color: isGhostW ? 'var(--fs-muted)' : 'var(--fs-ink)',
                            }}
                          >
                            {displayWeight}
                          </span>
                          <span
                            style={{
                              fontFamily: 'var(--font-body)',
                              fontSize: 11.5,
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
                            onClick={() => {
                              haptics.tap();
                              onIncrementWeight();
                            }}
                            aria-label={`הגדלת ${loadOptional ? 'משקל נוסף' : 'משקל'} ב-${weightIncrement} ק״ג`}
                            className="set-stepper-btn focus-ring"
                          >
                            <Plus size={16} strokeWidth={2.4} aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    )}

                    <div className="set-stepper-pill" dir="ltr">
                      {enableQuickRepsButtons && (
                        <button
                          type="button"
                          onClick={() => {
                            haptics.tap();
                            onDecrementReps();
                          }}
                          disabled={(currentSet.reps || 0) <= 0}
                          aria-label="הפחתת חזרות"
                          className="set-stepper-btn focus-ring"
                        >
                          <Minus size={16} strokeWidth={2.4} aria-hidden="true" />
                        </button>
                      )}

                      <button
                        type="button"
                        dir="rtl"
                        onClick={() => {
                          haptics.impact('medium');
                          onTapReps();
                        }}
                        aria-label={`חזרות: ${displayReps} — הקישו לעריכה`}
                        className="focus-ring flex-1 min-w-0 flex items-baseline justify-center gap-1 py-1.5 rounded-lg"
                        style={{
                          background: 'transparent',
                          border: 'none',
                          cursor: 'pointer',
                        }}
                      >
                        <span
                          className="kinetic-number"
                          style={{
                            fontFamily: 'var(--font-display)',
                            fontWeight: 700,
                            fontSize: 20,
                            lineHeight: 1,
                            color: isGhostR ? 'var(--fs-muted)' : 'var(--fs-ink)',
                          }}
                        >
                          {displayReps}
                        </span>
                        <span
                          style={{
                            fontFamily: 'var(--font-body)',
                            fontSize: 11.5,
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
                          onClick={() => {
                            haptics.tap();
                            onIncrementReps();
                          }}
                          aria-label="הגדלת חזרות"
                          className="set-stepper-btn focus-ring"
                        >
                          <Plus size={16} strokeWidth={2.4} aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Inline barbell plate breakdown pill when applicable */}
                  {plateLoadText && onOpenPlateCalc && (
                    <div className="mt-2 flex justify-center">
                      <button
                        type="button"
                        onClick={() => {
                          haptics.tap();
                          onOpenPlateCalc();
                        }}
                        data-testid="inline-plate-pill"
                        aria-label={`פתיחת מחשבון פלטות: ${plateLoadText}`}
                        className="focus-ring inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold transition-transform active:scale-95"
                        style={{
                          background: 'var(--atmo-control-bg)',
                          border: '1px solid var(--atmo-control-border)',
                          color: 'var(--atmo-strength-text)',
                          cursor: 'pointer',
                        }}
                      >
                        <Disc size={12} aria-hidden="true" />
                        <span>{plateLoadText}</span>
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          }

          // Completed OR Upcoming row with connected vertical timeline stem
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
                        ? 'rgba(var(--atmo-strength-rgb), 0.45)'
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
                        ? 'rgba(var(--atmo-strength-rgb), 0.45)'
                        : 'var(--color-border)',
                    }}
                  />
                )}
                <span
                  aria-hidden="true"
                  className="relative z-10 inline-flex items-center justify-center rounded-full"
                  style={{
                    width: 26,
                    height: 26,
                    background: isCompleted
                      ? 'rgba(var(--atmo-strength-rgb), 0.16)'
                      : 'var(--fs-surface-2)',
                    border: isCompleted
                      ? '1.5px solid rgba(var(--atmo-strength-rgb), 0.65)'
                      : '1px solid var(--color-border)',
                    color: isCompleted ? 'var(--atmo-strength-accent)' : 'var(--fs-muted)',
                    fontFamily: 'var(--font-mono)',
                    fontSize: 12,
                    fontWeight: 700,
                  }}
                >
                  {isCompleted ? <Check size={13} strokeWidth={3} /> : s.isWarmup ? 'ח' : idx + 1}
                </span>
              </div>

              {/* Center set values */}
              <div className="flex-1 min-w-0 flex items-center gap-2 text-start">
                <span
                  style={{
                    fontFamily: 'var(--font-body)',
                    fontSize: 14.5,
                    fontWeight: isCompleted ? 600 : 500,
                    color: isCompleted ? 'var(--fs-ink)' : 'var(--fs-muted)',
                    opacity: isSkipped ? 0.5 : isCompleted ? 1 : 0.72,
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
                    className="kinetic-number"
                    style={{
                      fontSize: 11,
                      fontWeight: 600,
                      padding: '2px 7px',
                      borderRadius: 9999,
                      background: 'var(--fs-surface-2)',
                      color: 'var(--fs-muted)',
                    }}
                  >
                    RPE {s.rpe}
                  </span>
                )}
              </div>

              {/* Trailing volume or target label */}
              <span
                style={{
                  fontFamily: 'var(--font-body)',
                  fontSize: 12,
                  fontWeight: 600,
                  color: 'var(--fs-muted)',
                  opacity: isCompleted ? 0.85 : 0.58,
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
                onClick={() => {
                  haptics.tap();
                  onSelectCompletedSet(idx);
                }}
                aria-label={`עריכת סט ${idx + 1}: ${s.weight ?? 0} ק״ג × ${s.reps ?? 0} חזרות`}
                className="focus-ring flex items-center gap-3 px-2 py-2.5 rounded-xl transition-colors hover:bg-[var(--fs-overlay-hover)] active:scale-[0.99]"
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
    </div>
  );
});

export default ConnectedSetTimeline;
