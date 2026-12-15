import { Check, ChevronLeft, Pause, Play } from 'lucide-react';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useIsDesktop } from '../../../hooks/useMediaQuery';
import { useReducedMotion } from '../../../hooks/useReducedMotion';
import type { Exercise } from '../../../types';
import { triggerHaptic } from '../../../utils/haptics';
import { HE_NOUNS, pluralizeHe } from '../../../utils/pluralizeHe';
import AnimatedCheckmark from '../components/AnimatedCheckmark';
import ExerciseNav from '../components/ExerciseNav';
import { splitExerciseName } from '../core/exerciseDisplayName';
import type { SupersetGroup } from '../core/workoutTypes';

/**
 * Cooldown lock after logging a set: instant 0ms commit on first tap, while
 * absorbing accidental double-taps within 650ms (including across auto-advance
 * or last-set -> finish transitions).
 */
export const SET_COMMIT_COOLDOWN_MS = 650;

interface WorkoutBottomBarProps {
  exercises: Exercise[];
  currentExerciseIndex: number;
  onChangeExercise: (idx: number) => void;
  onOpenDrawer: () => void;
  onAddExercise: () => void;
  onCompleteSet: () => void;
  onFinishWorkout?: () => void;
  supersetGroups?: SupersetGroup[];
  isPaused?: boolean;
  onTogglePause?: () => void;
}

const isExerciseDone = (ex: Exercise | undefined): boolean => {
  const total = ex?.sets?.length ?? 0;
  const done = ex?.sets?.filter((s) => s.completedAt).length ?? 0;
  return total > 0 && done >= total;
};

// Bidi-isolate a number embedded in Hebrew copy (U+2066 LRI … U+2069 PDI) so it
// never reorders against the surrounding RTL run. The label is a plain string
// (it doubles as the aria-label), so it cannot use a <span dir="ltr">.
const fmtNum = (n: number) => `\u2066${n}\u2069`;

const WorkoutBottomBar: React.FC<WorkoutBottomBarProps> = ({
  exercises,
  currentExerciseIndex,
  onChangeExercise,
  onOpenDrawer,
  onAddExercise,
  onCompleteSet,
  onFinishWorkout,
  supersetGroups,
  isPaused = false,
  onTogglePause,
}) => {
  const isDesktop = useIsDesktop();
  const prefersReduced = useReducedMotion();
  const commitLockRef = useRef(false);
  const lockTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [isCommitLocked, setIsCommitLocked] = useState(false);

  useEffect(() => {
    return () => {
      if (lockTimerRef.current !== null) {
        clearTimeout(lockTimerRef.current);
        lockTimerRef.current = null;
      }
    };
  }, []);

  const nextIncompleteAfter = exercises
    .slice(currentExerciseIndex + 1)
    .find((ex) => !isExerciseDone(ex));
  const nextIncompleteAny =
    nextIncompleteAfter ??
    exercises.find((ex, idx) => idx !== currentExerciseIndex && !isExerciseDone(ex)) ??
    null;
  const nextExIndex = nextIncompleteAny
    ? exercises.findIndex((ex) => ex === nextIncompleteAny)
    : -1;
  const nextIncompleteAnyName = nextIncompleteAny
    ? splitExerciseName(nextIncompleteAny.name).primary
    : '';
  const nextIncompleteAfterName = nextIncompleteAfter
    ? splitExerciseName(nextIncompleteAfter.name).primary
    : '';

  const currentEx = exercises[currentExerciseIndex];
  const curSets = currentEx?.sets ?? [];
  let curWorkingTotal = 0;
  let curWorkingCompleted = 0;
  let curWarmupTotal = 0;
  let curWarmupCompleted = 0;
  for (const s of curSets) {
    if (s.isWarmup) {
      curWarmupTotal++;
      if (s.completedAt) curWarmupCompleted++;
    } else {
      curWorkingTotal++;
      if (s.completedAt) curWorkingCompleted++;
    }
  }
  const curTotalSets = curSets.length;
  const curCompletedSets = curSets.filter((s) => s.completedAt).length;
  const isExerciseComplete = curTotalSets > 0 && curCompletedSets >= curTotalSets;
  const activeIsWarmup = curSets.find((s) => !s.completedAt)?.isWarmup ?? false;

  let completeLabel: string;
  let desktopCompleteLabel: string;
  if (isExerciseComplete) {
    completeLabel = 'התרגיל הושלם';
    desktopCompleteLabel = 'התרגיל הושלם';
  } else if (activeIsWarmup) {
    const pos = Math.min(curWarmupCompleted + 1, Math.max(curWarmupTotal, 1));
    completeLabel = `סיום חימום ${fmtNum(pos)}`;
    desktopCompleteLabel = `סיום חימום ${fmtNum(pos)}`;
  } else {
    const pos = Math.min(curWorkingCompleted + 1, Math.max(curWorkingTotal, 1));
    completeLabel = `סיום סט ${fmtNum(pos)}`;
    desktopCompleteLabel = `סיום סט ${fmtNum(pos)}`;
  }

  // Haptics for set complete / pause / finish are owned at their causal sites
  // (WorkoutProvider pendingHaptic for COMPLETE_SET, useWorkoutHandlers for
  // pause & finish) — never fire a duplicate haptic here.
  const handleCompleteSetGuarded = useCallback(() => {
    if (isExerciseComplete || commitLockRef.current) return;
    commitLockRef.current = true;
    setIsCommitLocked(true);
    onCompleteSet();
    if (lockTimerRef.current !== null) {
      clearTimeout(lockTimerRef.current);
    }
    lockTimerRef.current = setTimeout(() => {
      lockTimerRef.current = null;
      commitLockRef.current = false;
      setIsCommitLocked(false);
    }, SET_COMMIT_COOLDOWN_MS);
  }, [isExerciseComplete, onCompleteSet]);

  const goToNextExercise = useCallback(() => {
    if (commitLockRef.current || nextExIndex < 0) return;
    triggerHaptic('light');
    onChangeExercise(nextExIndex);
  }, [nextExIndex, onChangeExercise]);

  const handleFinishGuarded = useCallback(() => {
    if (commitLockRef.current) return;
    onFinishWorkout?.();
  }, [onFinishWorkout]);

  const confirmedPillStyle: React.CSSProperties = {
    background: 'var(--fs-accent)',
    color: 'var(--color-ink-on-accent)',
    opacity: 1,
    cursor: 'default',
  };

  if (isDesktop) {
    const kbdStyle: React.CSSProperties = {
      fontFamily: 'var(--font-mono)',
      fontSize: 11,
      fontWeight: 600,
      padding: '2px 7px',
      borderRadius: 6,
      background: 'var(--fs-surface-2)',
      border: '1px solid var(--color-border)',
      color: 'var(--fs-ink)',
    };

    return (
      <div
        className="w-full flex-shrink-0"
        style={{
          background: 'color-mix(in srgb, var(--fs-surface) 92%, transparent)',
          backdropFilter: 'saturate(180%) blur(10px)',
          WebkitBackdropFilter: 'saturate(180%) blur(10px)',
          borderTop: '1px solid var(--color-separator)',
          padding: '12px 20px',
        }}
      >
        <div className="max-w-[1360px] mx-auto w-full flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            {isCommitLocked ? (
              <button
                type="button"
                disabled
                aria-live="polite"
                className={`btn-primary focus-ring inline-flex items-center gap-2 whitespace-nowrap${prefersReduced ? '' : ' workout-commit-pulse'}`}
                style={{ minHeight: 46, paddingInline: 24, ...confirmedPillStyle }}
              >
                <AnimatedCheckmark size={18} strokeWidth={3} animate />
                <span>הסט נרשם</span>
              </button>
            ) : isExerciseComplete && nextIncompleteAny && nextExIndex >= 0 ? (
              <button
                type="button"
                onClick={goToNextExercise}
                className="btn-primary focus-ring inline-flex items-center gap-2 whitespace-nowrap transition-transform duration-150 active:scale-[0.98] motion-reduce:active:scale-100"
                style={{ minHeight: 46, paddingInline: 22 }}
                aria-label={`המשך לתרגיל הבא: ${nextIncompleteAnyName}`}
              >
                <span className="truncate max-w-[260px]">התרגיל הבא: {nextIncompleteAnyName}</span>
                <ChevronLeft size={17} strokeWidth={2.5} aria-hidden="true" className="shrink-0" />
              </button>
            ) : isExerciseComplete && !nextIncompleteAny ? (
              <button
                type="button"
                onClick={handleFinishGuarded}
                className="btn-primary focus-ring inline-flex items-center gap-2 whitespace-nowrap transition-transform duration-150 active:scale-[0.98] motion-reduce:active:scale-100"
                style={{ minHeight: 46, paddingInline: 22 }}
              >
                <Check size={18} strokeWidth={3} aria-hidden="true" />
                <span>כל התרגילים הושלמו · סיום ושמירת האימון</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={handleCompleteSetGuarded}
                className="btn-primary focus-ring inline-flex items-center gap-2.5 whitespace-nowrap transition-transform duration-150 active:scale-[0.98] motion-reduce:active:scale-100"
                style={{ minHeight: 46, paddingInline: 24 }}
                aria-label={desktopCompleteLabel}
              >
                <Check size={18} strokeWidth={3} aria-hidden="true" />
                <span>{desktopCompleteLabel}</span>
                <kbd
                  dir="ltr"
                  style={{
                    fontFamily: 'var(--font-mono)',
                    fontSize: 11,
                    fontWeight: 700,
                    padding: '2px 7px',
                    borderRadius: 6,
                    background: 'color-mix(in srgb, currentColor 16%, transparent)',
                    border: '1px solid color-mix(in srgb, currentColor 22%, transparent)',
                    color: 'inherit',
                  }}
                >
                  Ctrl+Enter
                </kbd>
              </button>
            )}

            {!isExerciseComplete && nextIncompleteAfter && (
              <button
                type="button"
                onClick={goToNextExercise}
                className="inline-flex items-center gap-2 px-3.5 rounded-full whitespace-nowrap transition-[background-color,border-color,transform] duration-150 hover:bg-[var(--fs-surface-2)] hover:border-[var(--fs-accent)] active:scale-[0.98] motion-reduce:active:scale-100 focus-ring"
                style={{
                  minHeight: 46,
                  background: 'transparent',
                  border: '1px solid var(--color-border)',
                  color: 'var(--fs-ink-muted)',
                  fontFamily: 'var(--font-body)',
                  fontSize: 13,
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                <span style={{ color: 'var(--fs-muted)' }}>הבא:</span>
                <span className="max-w-[200px] truncate" style={{ color: 'var(--fs-heading)' }}>
                  {nextIncompleteAfterName}
                </span>
              </button>
            )}
          </div>

          <div
            className="hidden xl:flex items-center gap-3.5 text-xs"
            style={{ color: 'var(--fs-muted)', fontFamily: 'var(--font-body)' }}
          >
            <span className="inline-flex items-center gap-1.5">
              <kbd dir="ltr" style={kbdStyle}>
                Enter
              </kbd>
              מעבר שדה / סיום
            </span>
            <span className="inline-flex items-center gap-1.5">
              <kbd dir="ltr" style={kbdStyle}>
                Alt+←/→
              </kbd>
              מעבר תרגיל
            </span>
            <span className="inline-flex items-center gap-1.5">
              <kbd dir="ltr" style={kbdStyle}>
                Alt+N
              </kbd>
              הוספת תרגיל
            </span>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      className="w-full flex-shrink-0"
      style={{
        // This footer can remain visible behind a sheet. An opaque surface keeps
        // its hierarchy while avoiding a second backdrop sample on the same pixels.
        background: 'var(--fs-bg)',
        borderTop: '0.5px solid var(--color-separator)',
        padding: '10px 16px calc(14px + env(safe-area-inset-bottom, 0px))',
        display: 'flex',
        flexDirection: 'column',
        gap: 10,
      }}
    >
      <div className="flex items-center gap-2.5">
        {onTogglePause && (
          <button
            type="button"
            onClick={onTogglePause}
            aria-label={isPaused ? 'המשך אימון' : 'השהיית אימון'}
            aria-pressed={isPaused}
            className="focus-ring inline-flex items-center justify-center rounded-full shrink-0 transition-transform active:scale-95 motion-reduce:active:scale-100"
            style={{
              width: 54,
              height: 54,
              minWidth: 54,
              minHeight: 54,
              background: isPaused ? 'var(--atmo-strength-accent)' : 'var(--fs-surface-2)',
              border: isPaused ? 'none' : '1px solid var(--color-border)',
              color: isPaused ? 'var(--color-ink-on-accent)' : 'var(--fs-ink)',
              cursor: 'pointer',
            }}
          >
            {isPaused ? (
              <Play size={20} fill="currentColor" aria-hidden="true" />
            ) : (
              <Pause size={20} strokeWidth={2.4} aria-hidden="true" />
            )}
          </button>
        )}

        <div className="flex-1 min-w-0">
          {isCommitLocked ? (
            <button
              type="button"
              disabled
              data-testid="set-commit-confirmed"
              className={`atmo-primary-cta focus-ring whitespace-nowrap${prefersReduced ? '' : ' workout-commit-pulse'}`}
              style={{ minHeight: 54, ...confirmedPillStyle }}
              aria-label="הסט נרשם"
            >
              <AnimatedCheckmark size={19} strokeWidth={2.8} animate />
              <span>הסט נרשם</span>
            </button>
          ) : isExerciseComplete && nextIncompleteAny && nextExIndex >= 0 ? (
            <button
              type="button"
              onClick={goToNextExercise}
              className="atmo-primary-cta focus-ring whitespace-nowrap"
              style={{ minHeight: 54 }}
              aria-label={`המשך לתרגיל הבא: ${nextIncompleteAnyName}`}
            >
              <span className="truncate">לתרגיל הבא · {nextIncompleteAnyName}</span>
              <ChevronLeft size={18} strokeWidth={2.5} aria-hidden="true" className="shrink-0" />
            </button>
          ) : isExerciseComplete && !nextIncompleteAny ? (
            <button
              type="button"
              onClick={handleFinishGuarded}
              className="atmo-primary-cta focus-ring whitespace-nowrap"
              style={{ minHeight: 54 }}
              aria-label="כל התרגילים הושלמו — סיום ושמירת האימון"
            >
              <Check size={19} strokeWidth={2.8} aria-hidden="true" className="shrink-0" />
              <span>סיום ושמירת האימון</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={handleCompleteSetGuarded}
              disabled={isExerciseComplete}
              className="atmo-primary-cta focus-ring whitespace-nowrap"
              style={{ minHeight: 54 }}
              aria-label={completeLabel}
            >
              <Check size={19} strokeWidth={2.8} aria-hidden="true" className="shrink-0" />
              <span>{completeLabel}</span>
            </button>
          )}
        </div>
      </div>

      <ExerciseNav
        exercises={exercises}
        currentIndex={currentExerciseIndex}
        onChangeExercise={onChangeExercise}
        onOpenDrawer={onOpenDrawer}
        onAddExercise={onAddExercise}
        supersetGroups={supersetGroups}
      />

      {!isExerciseComplete && nextIncompleteAfter && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            padding: '10px 14px',
            background: 'color-mix(in srgb, var(--fs-accent) 8%, var(--fs-surface))',
            border: '1px solid color-mix(in srgb, var(--fs-accent) 18%, transparent)',
            borderRadius: 'var(--radius-full)',
          }}
        >
          <span
            style={{
              fontFamily: 'var(--font-body)',
              fontSize: 12,
              fontWeight: 600,
              color: 'var(--fs-accent-text)',
              letterSpacing: '-0.01em',
              flexShrink: 0,
            }}
          >
            הבא
          </span>
          <span
            style={{
              fontFamily: 'var(--font-body)',
              fontSize: 14,
              fontWeight: 600,
              color: 'var(--fs-ink)',
              letterSpacing: '-0.01em',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
              flex: 1,
            }}
          >
            {nextIncompleteAfterName || '—'}
          </span>
          <span
            style={{
              fontFamily: 'var(--font-body)',
              fontSize: 12,
              color: 'var(--fs-muted)',
              flexShrink: 0,
            }}
          >
            {pluralizeHe(nextIncompleteAfter.sets?.length || 0, HE_NOUNS.set)}
          </span>
        </div>
      )}
    </div>
  );
};

export default React.memo(WorkoutBottomBar);
