import { Check, ChevronLeft } from 'lucide-react';
import React, { useCallback } from 'react';
import { useIsDesktop } from '../../../hooks/useMediaQuery';
import type { Exercise } from '../../../types';
import { HE_NOUNS, pluralizeHe } from '../../../utils/pluralizeHe';
import ExerciseNav from '../components/ExerciseNav';
import SlideToComplete from '../components/SlideToComplete';
import type { SupersetGroup } from '../core/workoutTypes';

interface WorkoutBottomBarProps {
  exercises: Exercise[];
  currentExerciseIndex: number;
  onChangeExercise: (idx: number) => void;
  onOpenDrawer: () => void;
  onAddExercise: () => void;
  onCompleteSet: () => void;
  onFinishWorkout?: () => void;
  supersetGroups?: SupersetGroup[];
}

const isExerciseDone = (ex: Exercise | undefined): boolean => {
  const total = ex?.sets?.length ?? 0;
  const done = ex?.sets?.filter((s) => s.completedAt).length ?? 0;
  return total > 0 && done >= total;
};

// Bidi-isolate a number embedded in Hebrew copy (U+2066 LRI … U+2069 PDI) so it
// never reorders against the surrounding RTL run. The slide label is a plain
// string (it doubles as the aria-label), so it cannot use a <span dir="ltr">.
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
}) => {
  const isDesktop = useIsDesktop();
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
  // The slide label names the ACTION and the set it COMPLETES, so the verb
  // carries the direction ("החליקו לסיום סט 2" = this gesture finishes set 2).
  // The X-of-Y total lives on the SetProgress spine above; repeating it here
  // would put the same pair of numbers on screen twice and lengthen a label
  // that must stay on one line inside the track.
  let completeLabel: string;
  let desktopCompleteLabel: string;
  if (isExerciseComplete) {
    completeLabel = 'התרגיל הושלם';
    desktopCompleteLabel = 'התרגיל הושלם';
  } else if (activeIsWarmup) {
    const pos = Math.min(curWarmupCompleted + 1, Math.max(curWarmupTotal, 1));
    completeLabel = `החליקו לסיום חימום ${fmtNum(pos)}`;
    desktopCompleteLabel = `סיום חימום ${fmtNum(pos)}`;
  } else {
    const pos = Math.min(curWorkingCompleted + 1, Math.max(curWorkingTotal, 1));
    completeLabel = `החליקו לסיום סט ${fmtNum(pos)}`;
    desktopCompleteLabel = `סיום סט ${fmtNum(pos)}`;
  }

  const goToNextExercise = useCallback(() => {
    if (nextExIndex >= 0) onChangeExercise(nextExIndex);
  }, [nextExIndex, onChangeExercise]);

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
          backdropFilter: 'saturate(180%) blur(18px)',
          WebkitBackdropFilter: 'saturate(180%) blur(18px)',
          borderTop: '1px solid var(--color-separator)',
          padding: '12px 20px',
        }}
      >
        <div className="max-w-[1360px] mx-auto w-full flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            {isExerciseComplete && nextIncompleteAny && nextExIndex >= 0 ? (
              <button
                type="button"
                onClick={goToNextExercise}
                className="btn-primary focus-ring inline-flex items-center gap-2 transition-transform duration-150 active:scale-[0.98]"
                style={{ minHeight: 46, paddingInline: 22 }}
                aria-label={`המשך לתרגיל הבא: ${nextIncompleteAny.name}`}
              >
                <span>התרגיל הבא: {nextIncompleteAny.name}</span>
                <ChevronLeft size={17} strokeWidth={2.5} aria-hidden="true" />
              </button>
            ) : isExerciseComplete && !nextIncompleteAny ? (
              <button
                type="button"
                onClick={onFinishWorkout}
                className="btn-primary focus-ring inline-flex items-center gap-2 transition-transform duration-150 active:scale-[0.98]"
                style={{ minHeight: 46, paddingInline: 22 }}
              >
                <Check size={18} strokeWidth={3} aria-hidden="true" />
                <span>כל התרגילים הושלמו · סיום ושמירת האימון</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={onCompleteSet}
                className="btn-primary focus-ring inline-flex items-center gap-2.5 transition-transform duration-150 active:scale-[0.98]"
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
                className="inline-flex items-center gap-2 px-3.5 rounded-full transition-[background-color,border-color,transform] duration-150 hover:bg-[var(--fs-surface-2)] hover:border-[var(--fs-accent)] active:scale-[0.98] focus-ring"
                style={{
                  minHeight: 42,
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
                  {nextIncompleteAfter.name}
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
      <div>
        {isExerciseComplete && nextIncompleteAny && nextExIndex >= 0 ? (
          <button
            type="button"
            onClick={goToNextExercise}
            className="start-workout-btn focus-ring"
            style={{ minHeight: 60 }}
            aria-label={`המשך לתרגיל הבא: ${nextIncompleteAny.name}`}
          >
            <span style={{ display: 'grid', gap: 2, textAlign: 'center' }}>
              <span
                style={{
                  fontFamily: 'var(--font-body)',
                  fontSize: 12,
                  fontWeight: 600,
                  letterSpacing: '-0.01em',
                  opacity: 0.9,
                }}
              >
                התרגיל הבא
              </span>
              <span
                style={{
                  fontFamily: 'var(--font-body)',
                  fontWeight: 700,
                  fontSize: 17,
                  letterSpacing: '-0.015em',
                  lineHeight: 1.15,
                  maxWidth: '100%',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
              >
                {nextIncompleteAny.name}
              </span>
            </span>
          </button>
        ) : isExerciseComplete && !nextIncompleteAny ? (
          <div
            role="status"
            className="fs-surface-card"
            style={{
              width: '100%',
              minHeight: 60,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 4,
              padding: '12px 16px',
              borderRadius: 'var(--radius-full)',
            }}
          >
            <span
              style={{
                fontFamily: 'var(--font-body)',
                fontWeight: 600,
                fontSize: 16,
                letterSpacing: '-0.01em',
                color: 'var(--fs-ink)',
              }}
            >
              כל התרגילים הושלמו
            </span>
            <span
              style={{
                fontFamily: 'var(--font-body)',
                fontSize: 13,
                color: 'var(--fs-muted)',
                letterSpacing: '-0.01em',
              }}
            >
              הקישו ✓ למעלה כדי לשמור את האימון
            </span>
          </div>
        ) : (
          <SlideToComplete
            label={completeLabel}
            onComplete={onCompleteSet}
            disabled={isExerciseComplete}
          />
        )}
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
              color: 'var(--fs-accent-2)',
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
            {nextIncompleteAfter.name || '—'}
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
