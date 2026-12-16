import { memo, useCallback } from 'react';
import type { WorkoutSet } from '../../../../types';
import AnimatedCheckmark from '../AnimatedCheckmark';
import { buildCompletedRowAriaLabel, computeSetVolume } from './connectedSetUtils';

export interface ConnectedSetRowProps {
  set: WorkoutSet;
  index: number;
  totalSets: number;
  status: 'completed' | 'skipped' | 'upcoming';
  isJustCompleted: boolean;
  onSelectCompleted?: ((setIndex: number) => void) | undefined;
}

interface RowContentProps {
  set: WorkoutSet;
  index: number;
  totalSets: number;
  status: 'completed' | 'skipped' | 'upcoming';
  isJustCompleted: boolean;
}

const ConnectedSetRowContent = memo(function ConnectedSetRowContent({
  set,
  index,
  totalSets,
  status,
  isJustCompleted,
}: RowContentProps) {
  const isCompleted = status === 'completed';
  const isSkipped = status === 'skipped';
  const isLast = index === totalSets - 1;
  const weight = set.weight ?? 0;
  const reps = set.reps ?? 0;
  const setVolume = computeSetVolume(set);
  const stemColor = isCompleted
    ? 'color-mix(in srgb, var(--fs-accent) 52%, transparent)'
    : 'var(--color-border)';

  return (
    <>
      <div
        className="relative flex flex-col items-center justify-center shrink-0"
        style={{ width: 28, alignSelf: 'stretch' }}
      >
        {index > 0 && (
          <span
            aria-hidden="true"
            style={{
              position: 'absolute',
              top: 0,
              bottom: '50%',
              width: 1.5,
              background: stemColor,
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
              background: stemColor,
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
            border: isCompleted ? '1.5px solid var(--fs-accent)' : '1px solid var(--color-border)',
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
          ) : set.isWarmup ? (
            'ח'
          ) : (
            <span dir="ltr" className="kinetic-number">
              {index + 1}
            </span>
          )}
        </span>
      </div>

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
          ) : weight > 0 || reps > 0 ? (
            <>
              {weight > 0 && (
                <>
                  <span dir="ltr" className="kinetic-number" style={{ fontWeight: 700 }}>
                    {weight}
                  </span>{' '}
                  <span style={{ color: 'var(--fs-muted)', fontSize: 12.5 }}>ק״ג</span>
                </>
              )}
              {weight > 0 && reps > 0 ? ' × ' : ''}
              {reps > 0 && (
                <>
                  <span dir="ltr" className="kinetic-number" style={{ fontWeight: 700 }}>
                    {reps}
                  </span>{' '}
                  <span style={{ color: 'var(--fs-muted)', fontSize: 12.5 }}>חזרות</span>
                </>
              )}
            </>
          ) : (
            'סט ממתין'
          )}
        </span>
        {set.rpe != null && set.rpe > 0 && (
          <span
            dir="ltr"
            className="kinetic-number text-xs font-semibold px-2 py-0.5 rounded-full"
            style={{
              background: 'var(--fs-surface-2)',
              color: 'var(--fs-ink)',
            }}
          >
            RPE {set.rpe}
          </span>
        )}
      </div>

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
});

export const ConnectedSetRow = memo(function ConnectedSetRow({
  set,
  index,
  totalSets,
  status,
  isJustCompleted,
  onSelectCompleted,
}: ConnectedSetRowProps) {
  const handleSelect = useCallback(() => {
    onSelectCompleted?.(index);
  }, [onSelectCompleted, index]);

  if (status === 'completed' && onSelectCompleted) {
    return (
      <button
        type="button"
        onClick={handleSelect}
        aria-label={buildCompletedRowAriaLabel(index + 1, set.weight ?? 0, set.reps ?? 0)}
        className="focus-ring touch-manipulation flex items-center gap-3 px-2 py-2.5 rounded-xl transition-[background-color,transform] duration-150 hover:bg-[var(--fs-overlay-hover)] active:scale-[0.97] motion-reduce:active:scale-100"
        style={{
          minHeight: 44,
          background: 'transparent',
          border: 'none',
          cursor: 'pointer',
          width: '100%',
        }}
      >
        <ConnectedSetRowContent
          set={set}
          index={index}
          totalSets={totalSets}
          status={status}
          isJustCompleted={isJustCompleted}
        />
      </button>
    );
  }

  return (
    <div className="flex items-center gap-3 px-2 py-2.5" style={{ minHeight: 40 }}>
      <ConnectedSetRowContent
        set={set}
        index={index}
        totalSets={totalSets}
        status={status}
        isJustCompleted={isJustCompleted}
      />
    </div>
  );
});
