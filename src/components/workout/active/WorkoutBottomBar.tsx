import { Check, ChevronLeft, Pause, Play } from 'lucide-react';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useIsDesktop } from '../../../hooks/useMediaQuery';
import { useReducedMotion } from '../../../hooks/useReducedMotion';
import type { Exercise } from '../../../types';
import { triggerHaptic } from '../../../utils/haptics';
import { HE_NOUNS, pluralizeHe } from '../../../utils/pluralizeHe';
import AnimatedCheckmark from '../components/AnimatedCheckmark';
import ExerciseNav from '../components/ExerciseNav';
import { splitExerciseName } from '../core/exerciseDisplayName';
import type { SupersetGroup } from '../core/workoutTypes';
import WorkoutBottomBarDesktop, {
  type WorkoutBottomBarDesktopFlags,
} from './WorkoutBottomBarDesktop';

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
// never reorders against the surrounding RTL run.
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
  const [isCommitLocked, setIsCommitLocked] = useState(false);

  useEffect(() => {
    if (!isCommitLocked) return;
    const timerId = setTimeout(() => {
      commitLockRef.current = false;
      setIsCommitLocked(false);
    }, SET_COMMIT_COOLDOWN_MS);
    return () => {
      clearTimeout(timerId);
    };
  }, [isCommitLocked]);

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
  let curCompletedSets = 0;
  for (const s of curSets) {
    if (s.completedAt) curCompletedSets++;
    if (s.isWarmup) {
      curWarmupTotal++;
      if (s.completedAt) curWarmupCompleted++;
    } else {
      curWorkingTotal++;
      if (s.completedAt) curWorkingCompleted++;
    }
  }
  const curTotalSets = curSets.length;
  const isExerciseComplete = curTotalSets > 0 && curCompletedSets >= curTotalSets;
  const activeIsWarmup = curSets.find((s) => !s.completedAt)?.isWarmup ?? false;

  let completeLabel: string;
  if (isExerciseComplete) {
    completeLabel = 'התרגיל הושלם';
  } else if (activeIsWarmup) {
    const pos = Math.min(curWarmupCompleted + 1, Math.max(curWarmupTotal, 1));
    completeLabel = `סיום חימום ${fmtNum(pos)}`;
  } else {
    const pos = Math.min(curWorkingCompleted + 1, Math.max(curWorkingTotal, 1));
    completeLabel = `סיום סט ${fmtNum(pos)}`;
  }

  const handleCompleteSetGuarded = useCallback(() => {
    if (isExerciseComplete || commitLockRef.current) return;
    commitLockRef.current = true;
    setIsCommitLocked(true);
    onCompleteSet();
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

  const hasNextIncompleteAny = Boolean(nextIncompleteAny);
  const hasNextIncompleteAfter = Boolean(nextIncompleteAfter);

  const desktopFlags = useMemo<WorkoutBottomBarDesktopFlags>(
    () => ({
      isCommitLocked,
      prefersReduced,
      isExerciseComplete,
      hasNextIncompleteAny,
      hasNextIncompleteAfter,
    }),
    [
      isCommitLocked,
      prefersReduced,
      isExerciseComplete,
      hasNextIncompleteAny,
      hasNextIncompleteAfter,
    ]
  );

  if (isDesktop) {
    return (
      <WorkoutBottomBarDesktop
        flags={desktopFlags}
        nextExIndex={nextExIndex}
        nextIncompleteAnyName={nextIncompleteAnyName}
        nextIncompleteAfterName={nextIncompleteAfterName}
        completeLabel={completeLabel}
        onCompleteSet={handleCompleteSetGuarded}
        onGoToNextExercise={goToNextExercise}
        onFinishWorkout={handleFinishGuarded}
      />
    );
  }

  return (
    <div
      className="w-full flex-shrink-0 flex flex-col gap-2.5 bg-[var(--fs-bg)]"
      style={{
        borderTop: '0.5px solid var(--color-separator)',
        padding: '10px 16px calc(14px + env(safe-area-inset-bottom, 0px))',
      }}
    >
      <div className="flex items-center gap-2.5">
        {onTogglePause && (
          <button
            type="button"
            onClick={onTogglePause}
            aria-label={isPaused ? 'המשך אימון' : 'השהיית אימון'}
            aria-pressed={isPaused}
            className="focus-ring inline-flex items-center justify-center rounded-full shrink-0 size-[54px] min-w-[54px] min-h-[54px] cursor-pointer transition-transform active:scale-95 motion-reduce:active:scale-100"
            style={{
              background: isPaused ? 'var(--atmo-strength-accent)' : 'var(--fs-surface-2)',
              border: isPaused ? 'none' : '1px solid var(--color-border)',
              color: isPaused ? 'var(--color-ink-on-accent)' : 'var(--fs-ink)',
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
              className={`atmo-primary-cta focus-ring whitespace-nowrap min-h-[54px] opacity-100 cursor-default${prefersReduced ? '' : ' workout-commit-pulse'}`}
              style={{
                background: 'var(--fs-accent)',
                color: 'var(--color-ink-on-accent)',
              }}
              aria-label="הסט נרשם"
            >
              <AnimatedCheckmark size={19} strokeWidth={2.8} animate />
              <span>הסט נרשם</span>
            </button>
          ) : isExerciseComplete && nextIncompleteAny && nextExIndex >= 0 ? (
            <button
              type="button"
              onClick={goToNextExercise}
              className="atmo-primary-cta focus-ring whitespace-nowrap min-h-[54px]"
              aria-label={`המשך לתרגיל הבא: ${nextIncompleteAnyName}`}
            >
              <span className="truncate">לתרגיל הבא · {nextIncompleteAnyName}</span>
              <ChevronLeft size={18} strokeWidth={2.5} aria-hidden="true" className="shrink-0" />
            </button>
          ) : isExerciseComplete && !nextIncompleteAny ? (
            <button
              type="button"
              onClick={handleFinishGuarded}
              className="atmo-primary-cta focus-ring whitespace-nowrap min-h-[54px]"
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
              className="atmo-primary-cta focus-ring whitespace-nowrap min-h-[54px]"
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
          className="flex items-center gap-2 px-3.5 py-2.5 rounded-full"
          style={{
            background: 'color-mix(in srgb, var(--fs-accent) 8%, var(--fs-surface))',
            border: '1px solid color-mix(in srgb, var(--fs-accent) 18%, transparent)',
          }}
        >
          <span className="shrink-0 text-xs font-semibold tracking-[-0.01em] text-[var(--fs-accent-text)] [font-family:var(--font-body)]">
            הבא
          </span>
          <span className="flex-1 truncate text-sm font-semibold tracking-[-0.01em] text-[var(--fs-ink)] [font-family:var(--font-body)]">
            {nextIncompleteAfterName || '—'}
          </span>
          <span className="shrink-0 text-xs text-[var(--fs-muted)] [font-family:var(--font-body)]">
            {pluralizeHe(nextIncompleteAfter.sets?.length || 0, HE_NOUNS.set)}
          </span>
        </div>
      )}
    </div>
  );
};

export default React.memo(WorkoutBottomBar);
