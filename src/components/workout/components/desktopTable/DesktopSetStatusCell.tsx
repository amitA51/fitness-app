import { Check, Trash2 } from 'lucide-react';
import { memo } from 'react';
import AnimatedCheckmark from '../AnimatedCheckmark';

export interface DesktopSetStatusCellProps {
  index: number;
  totalRows: number;
  rowStatus: 'active' | 'completed' | 'pending';
  isJustCompleted: boolean;
  onCompleteActiveSet: () => void;
  onDeleteSet?: ((setIdx: number) => void) | undefined;
}

export const DesktopSetStatusCell = memo(function DesktopSetStatusCell({
  index,
  totalRows,
  rowStatus,
  isJustCompleted,
  onCompleteActiveSet,
  onDeleteSet,
}: DesktopSetStatusCellProps) {
  const isCompleted = rowStatus === 'completed';
  const isActive = rowStatus === 'active';

  return (
    <td className="py-2 ps-2 pe-4 text-end align-middle">
      <div className="inline-flex items-center justify-end gap-1.5">
        {isCompleted ? (
          <span
            className={`relative size-10 inline-flex items-center justify-center rounded-xl${
              isJustCompleted ? ' workout-check-badge--just-completed' : ''
            }`}
            aria-label={`סט ${index + 1} הושלם`}
            style={{
              background: 'var(--fs-accent)',
              color: 'var(--color-ink-on-accent)',
            }}
          >
            <AnimatedCheckmark
              size={17}
              strokeWidth={3}
              animate={isJustCompleted}
              pulse={isJustCompleted}
            />
          </span>
        ) : isActive ? (
          <button
            type="button"
            onClick={onCompleteActiveSet}
            aria-label={`סימון סט ${index + 1} כהושלם`}
            title="סיום סט (Enter או Ctrl+Enter)"
            className="inline-flex items-center justify-center gap-1.5 px-3.5 min-h-[44px] rounded-full border-0 cursor-pointer text-[13px] font-bold whitespace-nowrap transition-[transform,filter] duration-150 hover:brightness-[0.97] active:scale-[0.97] motion-reduce:active:scale-100 focus-ring touch-manipulation"
            style={{
              background: 'var(--fs-accent)',
              color: 'var(--color-ink-on-accent)',
              fontFamily: 'var(--font-body)',
              boxShadow: '0 4px 12px color-mix(in srgb, var(--fs-accent) 26%, transparent)',
            }}
          >
            <Check size={15} strokeWidth={3} aria-hidden="true" />
            <span>בוצע</span>
          </button>
        ) : (
          <span
            className="size-10 inline-flex items-center justify-center rounded-xl text-xs"
            aria-label={`סט ${index + 1} ממתין`}
            style={{
              background: 'var(--fs-surface-2)',
              color: 'var(--fs-muted)',
            }}
          >
            -
          </span>
        )}

        {onDeleteSet && totalRows > 1 && (
          <button
            type="button"
            onClick={() => onDeleteSet(index)}
            aria-label={`מחיקת סט ${index + 1}`}
            className="opacity-0 group-hover:opacity-100 focus:opacity-100 size-11 inline-flex items-center justify-center rounded-lg hover:bg-[var(--color-error-muted)] active:scale-[0.97] motion-reduce:active:scale-100 transition-[opacity,background-color,transform] duration-150 focus-ring touch-manipulation"
            style={{
              color: 'var(--color-error)',
              background: 'transparent',
              border: 'none',
              cursor: 'pointer',
            }}
          >
            <Trash2 size={15} aria-hidden="true" />
          </button>
        )}
      </div>
    </td>
  );
});
