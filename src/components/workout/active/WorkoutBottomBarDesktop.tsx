import { Check, ChevronLeft } from 'lucide-react';
import React from 'react';
import AnimatedCheckmark from '../components/AnimatedCheckmark';

export interface WorkoutBottomBarDesktopFlags {
  isCommitLocked: boolean;
  prefersReduced: boolean;
  isExerciseComplete: boolean;
  hasNextIncompleteAny: boolean;
  hasNextIncompleteAfter: boolean;
}

interface WorkoutBottomBarDesktopProps {
  flags: WorkoutBottomBarDesktopFlags;
  nextExIndex: number;
  nextIncompleteAnyName: string;
  nextIncompleteAfterName: string;
  completeLabel: string;
  onCompleteSet: () => void;
  onGoToNextExercise: () => void;
  onFinishWorkout: () => void;
}

const KBD_CLASS =
  'rounded-[6px] px-[7px] py-[2px] text-[12px] font-semibold [font-family:var(--font-mono)] bg-[var(--fs-surface-2)] border border-[var(--color-border)] text-[var(--fs-ink)]';

const WorkoutBottomBarDesktop: React.FC<WorkoutBottomBarDesktopProps> = ({
  flags,
  nextExIndex,
  nextIncompleteAnyName,
  nextIncompleteAfterName,
  completeLabel,
  onCompleteSet,
  onGoToNextExercise,
  onFinishWorkout,
}) => (
  <div
    className="w-full flex-shrink-0 px-5 py-3 border-t border-[var(--color-separator)]"
    style={{
      background: 'color-mix(in srgb, var(--fs-surface) 92%, transparent)',
      backdropFilter: 'saturate(180%) blur(10px)',
      WebkitBackdropFilter: 'saturate(180%) blur(10px)',
    }}
  >
    <div className="max-w-[1360px] mx-auto w-full flex items-center justify-between gap-4">
      <div className="flex items-center gap-3">
        {flags.isCommitLocked ? (
          <button
            type="button"
            disabled
            aria-live="polite"
            className={`btn-primary focus-ring inline-flex items-center gap-2 whitespace-nowrap min-h-[46px] px-6 opacity-100 cursor-default${flags.prefersReduced ? '' : ' workout-commit-pulse'}`}
            style={{
              background: 'var(--fs-accent)',
              color: 'var(--color-ink-on-accent)',
            }}
          >
            <AnimatedCheckmark size={18} strokeWidth={3} animate />
            <span>הסט נרשם</span>
          </button>
        ) : flags.isExerciseComplete && flags.hasNextIncompleteAny && nextExIndex >= 0 ? (
          <button
            type="button"
            onClick={onGoToNextExercise}
            className="btn-primary focus-ring inline-flex items-center gap-2 whitespace-nowrap min-h-[46px] px-[22px] transition-transform duration-150 active:scale-[0.98] motion-reduce:active:scale-100"
            aria-label={`המשך לתרגיל הבא: ${nextIncompleteAnyName}`}
          >
            <span className="truncate max-w-[260px]">התרגיל הבא: {nextIncompleteAnyName}</span>
            <ChevronLeft size={17} strokeWidth={2.5} aria-hidden="true" className="shrink-0" />
          </button>
        ) : flags.isExerciseComplete && !flags.hasNextIncompleteAny ? (
          <button
            type="button"
            onClick={onFinishWorkout}
            className="btn-primary focus-ring inline-flex items-center gap-2 whitespace-nowrap min-h-[46px] px-[22px] transition-transform duration-150 active:scale-[0.98] motion-reduce:active:scale-100"
          >
            <Check size={18} strokeWidth={3} aria-hidden="true" />
            <span>כל התרגילים הושלמו · סיום ושמירת האימון</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={onCompleteSet}
            className="btn-primary focus-ring inline-flex items-center gap-2.5 whitespace-nowrap min-h-[46px] px-6 transition-transform duration-150 active:scale-[0.98] motion-reduce:active:scale-100"
            aria-label={completeLabel}
          >
            <Check size={18} strokeWidth={3} aria-hidden="true" />
            <span>{completeLabel}</span>
            <kbd
              dir="ltr"
              className="rounded-[6px] px-[7px] py-[2px] text-[12px] font-bold [font-family:var(--font-mono)] text-inherit"
              style={{
                background: 'color-mix(in srgb, currentColor 16%, transparent)',
                border: '1px solid color-mix(in srgb, currentColor 22%, transparent)',
              }}
            >
              Ctrl+Enter
            </kbd>
          </button>
        )}

        {!flags.isExerciseComplete && flags.hasNextIncompleteAfter && (
          <button
            type="button"
            onClick={onGoToNextExercise}
            className="inline-flex items-center gap-2 px-3.5 min-h-[46px] rounded-full whitespace-nowrap bg-transparent border border-[var(--color-border)] text-[var(--fs-ink-muted)] text-[13px] font-semibold [font-family:var(--font-body)] cursor-pointer transition-[background-color,border-color,transform] duration-150 hover:bg-[var(--fs-surface-2)] hover:border-[var(--fs-accent)] active:scale-[0.98] motion-reduce:active:scale-100 focus-ring"
          >
            <span className="text-[var(--fs-muted)]">הבא:</span>
            <span className="max-w-[200px] truncate text-[var(--fs-heading)]">
              {nextIncompleteAfterName}
            </span>
          </button>
        )}
      </div>

      <div className="hidden xl:flex items-center gap-3.5 text-xs text-[var(--fs-muted)] [font-family:var(--font-body)]">
        <span className="inline-flex items-center gap-1.5">
          <kbd dir="ltr" className={KBD_CLASS}>
            Enter
          </kbd>
          מעבר שדה / סיום
        </span>
        <span className="inline-flex items-center gap-1.5">
          <kbd dir="ltr" className={KBD_CLASS}>
            Alt+←/→
          </kbd>
          מעבר תרגיל
        </span>
        <span className="inline-flex items-center gap-1.5">
          <kbd dir="ltr" className={KBD_CLASS}>
            Alt+N
          </kbd>
          הוספת תרגיל
        </span>
      </div>
    </div>
  </div>
);

export default React.memo(WorkoutBottomBarDesktop);
