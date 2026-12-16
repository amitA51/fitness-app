import { CheckCircle as CheckCircleIcon, Pencil } from 'lucide-react';
import { memo } from 'react';
import type { WorkoutSet } from '../../../../types';
import { EDIT_ICON_TILE_STYLE, UNIT_SUFFIX_STYLE } from './setEditUtils';

export interface SetRowSummaryProps {
  set: WorkoutSet;
  index: number;
  isCompleted: boolean;
  onStartEdit: (index: number) => void;
}

export const SetRowSummary = memo(function SetRowSummary({
  set,
  index,
  isCompleted,
  onStartEdit,
}: SetRowSummaryProps) {
  return (
    <button
      type="button"
      className="focus-ring touch-manipulation flex items-center justify-between w-full min-h-[44px] bg-transparent border-0 px-0.5 py-0 cursor-pointer rounded-lg transition-transform duration-150 active:scale-[0.97] motion-reduce:active:scale-100"
      style={{ direction: 'rtl' }}
      onClick={() => onStartEdit(index)}
    >
      <div className="flex items-center gap-2">
        {isCompleted && (
          <CheckCircleIcon
            className="size-5 shrink-0"
            style={{ color: 'var(--color-check)' }}
            aria-hidden="true"
          />
        )}
        <span
          style={{
            fontFamily: 'var(--font-display)',
            fontWeight: 600,
            fontSize: 15,
            color: 'var(--fs-heading)',
          }}
        >
          סט{' '}
          <span dir="ltr" className="kinetic-number">
            {index + 1}
          </span>
        </span>
        {!isCompleted && (
          <span
            style={{
              fontFamily: 'var(--font-body)',
              fontSize: 12,
              letterSpacing: '-0.01em',
              color: 'var(--fs-muted)',
            }}
          >
            (טרם הושלם)
          </span>
        )}
      </div>

      <div className="flex items-center gap-2">
        <span
          style={{
            fontFamily: 'var(--font-display)',
            fontWeight: 600,
            fontSize: 18,
            color: 'var(--fs-heading)',
          }}
        >
          <span dir="ltr" className="kinetic-number">
            {set.weight || 0}
          </span>
          <span style={UNIT_SUFFIX_STYLE}>ק״ג</span>
        </span>
        <span style={{ color: 'var(--fs-muted)' }} aria-hidden="true">
          ×
        </span>
        <span
          style={{
            fontFamily: 'var(--font-display)',
            fontWeight: 600,
            fontSize: 18,
            color: 'var(--fs-heading)',
          }}
        >
          <span dir="ltr" className="kinetic-number">
            {set.reps || 0}
          </span>
          <span style={UNIT_SUFFIX_STYLE}>חזרות</span>
        </span>
        <span className="flex items-center justify-center shrink-0" style={EDIT_ICON_TILE_STYLE}>
          <Pencil size={12} aria-hidden="true" />
        </span>
      </div>
    </button>
  );
});
