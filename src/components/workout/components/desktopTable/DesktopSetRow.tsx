import { Flame, TrendingDown, Zap } from 'lucide-react';
import { memo } from 'react';
import type { WorkoutSet } from '../../../../types';
import { DesktopSetStatusCell } from './DesktopSetStatusCell';
import { type DesktopSetRowMeta, RPE_OPTIONS, type SetTypeBadgeKind } from './desktopSetTableUtils';

export interface DesktopSetRowProps {
  meta: DesktopSetRowMeta;
  totalRows: number;
  rowStatus: 'active' | 'completed' | 'pending';
  weightIncrement: number;
  showLoadColumn: boolean;
  isJustCompleted: boolean;
  onRegisterRepsRef: (index: number, el: HTMLInputElement | null) => void;
  onFocusReps: (index: number) => void;
  onFieldChange: (setIdx: number, field: 'weight' | 'reps', rawValue: string) => void;
  onCopyPrevious: (setIdx: number, prev: WorkoutSet) => void;
  onCycleBadge: (setIdx: number, set: WorkoutSet) => void;
  onEditRpe: (setIdx: number, rpe: number | null) => void;
  onCompleteActiveSet: () => void;
  onDeleteSet?: ((setIdx: number) => void) | undefined;
}

const BADGE_ICONS: Record<SetTypeBadgeKind, typeof Flame> = {
  warmup: Flame,
  dropSet: TrendingDown,
  failure: Zap,
};

export const DesktopSetRow = memo(function DesktopSetRow({
  meta,
  totalRows,
  rowStatus,
  weightIncrement,
  showLoadColumn,
  isJustCompleted,
  onRegisterRepsRef,
  onFocusReps,
  onFieldChange,
  onCopyPrevious,
  onCycleBadge,
  onEditRpe,
  onCompleteActiveSet,
  onDeleteSet,
}: DesktopSetRowProps) {
  const { set, index, displayNum, prev, hasPrev, typeBadge } = meta;
  const isActive = rowStatus === 'active';
  const isCompleted = rowStatus === 'completed';
  const BadgeIcon = typeBadge ? BADGE_ICONS[typeBadge.kind] : null;

  const inputStyle = {
    minHeight: 44,
    background: isActive ? 'var(--fs-bg)' : 'var(--fs-surface-2)',
    border: isActive
      ? '1.5px solid color-mix(in srgb, var(--fs-accent) 60%, var(--color-border))'
      : '1px solid var(--color-border)',
    color: 'var(--fs-heading)',
    fontFamily: 'var(--font-display)',
    fontSize: 16,
    fontWeight: 700,
  } as const;

  return (
    <tr
      className={`group transition-colors duration-150${isActive ? '' : ' workout-desktop-row'}`}
      style={{
        borderBottom: index < totalRows - 1 ? '1px solid var(--color-separator)' : 'none',
        background: isActive
          ? 'color-mix(in srgb, var(--fs-accent) 10%, var(--fs-surface))'
          : isCompleted
            ? 'color-mix(in srgb, var(--fs-accent) 4%, var(--fs-surface))'
            : 'transparent',
      }}
    >
      <td
        className="py-2 ps-4 pe-2 align-middle"
        style={{
          borderInlineStart: isActive ? '3px solid var(--fs-accent)' : '3px solid transparent',
        }}
      >
        <button
          type="button"
          onClick={() => onCycleBadge(index, set)}
          title="לחיצה להחלפת סוג הסט (עבודה / חימום / דרופ / כשל)"
          aria-label={`סט ${index + 1}${typeBadge ? ` (${typeBadge.label})` : ''} — לחיצה לשינוי סוג הסט`}
          className="inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 min-h-[44px] min-w-[44px] rounded-lg border-0 cursor-pointer text-xs font-bold transition-[background-color,transform] duration-150 hover:bg-[var(--fs-surface-2)] active:scale-[0.97] motion-reduce:active:scale-100 focus-ring touch-manipulation whitespace-nowrap"
          style={{
            background: isActive ? 'var(--fs-heading)' : 'var(--fs-surface-2)',
            color: isActive ? 'var(--fs-surface)' : typeBadge ? typeBadge.tone : 'var(--fs-ink)',
            fontFamily: typeBadge ? 'var(--font-body)' : 'var(--font-mono)',
          }}
        >
          {typeBadge && BadgeIcon ? (
            <>
              <BadgeIcon size={13} aria-hidden="true" />
              <span>{typeBadge.label}</span>
            </>
          ) : (
            <span dir="ltr" className="kinetic-number">
              {displayNum}
            </span>
          )}
        </button>
      </td>

      <td className="p-2 align-middle">
        {hasPrev && prev ? (
          <button
            type="button"
            onClick={() => onCopyPrevious(index, prev)}
            title="לחיצה להעתקת הערכים מהאימון הקודם"
            aria-label={`העתקת אימון קודם לסט ${index + 1}: ${prev.weight ?? 0} ק״ג כפול ${prev.reps ?? 0}`}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 min-h-[44px] rounded-lg bg-transparent cursor-pointer text-xs font-semibold transition-[background-color,border-color,transform] duration-150 hover:bg-[var(--fs-surface-2)] active:scale-[0.97] motion-reduce:active:scale-100 focus-ring touch-manipulation whitespace-nowrap"
            style={{
              border: '1px solid var(--color-border)',
              color: 'var(--fs-muted)',
              fontFamily: 'var(--font-mono)',
            }}
          >
            <span dir="ltr" className="kinetic-number">
              {prev.weight ? `${prev.weight}` : '-'} × {prev.reps ?? '-'}
            </span>
          </button>
        ) : (
          <span className="text-xs" style={{ color: 'var(--fs-muted)' }}>
            -
          </span>
        )}
      </td>

      {showLoadColumn && (
        <td className="p-2 text-center align-middle">
          <input
            type="number"
            inputMode="decimal"
            dir="ltr"
            min={0}
            step={weightIncrement}
            value={set.weight ? String(set.weight) : ''}
            placeholder={prev?.weight ? String(prev.weight) : '0'}
            aria-label={`משקל לסט ${index + 1} בקילוגרמים`}
            onChange={(e) => onFieldChange(index, 'weight', e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey) {
                e.preventDefault();
                onFocusReps(index);
              }
            }}
            className="w-24 text-center rounded-xl px-2.5 py-2 kinetic-number focus-ring transition-colors duration-150 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
            style={inputStyle}
          />
        </td>
      )}

      <td className="p-2 text-center align-middle">
        <input
          ref={(el) => onRegisterRepsRef(index, el)}
          type="number"
          inputMode="numeric"
          dir="ltr"
          min={0}
          step={1}
          value={set.reps ? String(set.reps) : ''}
          placeholder={prev?.reps ? String(prev.reps) : '0'}
          aria-label={`חזרות לסט ${index + 1}`}
          onChange={(e) => onFieldChange(index, 'reps', e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey && isActive) {
              e.preventDefault();
              onCompleteActiveSet();
            }
          }}
          className="w-20 text-center rounded-xl px-2.5 py-2 kinetic-number focus-ring transition-colors duration-150 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
          style={inputStyle}
        />
      </td>

      <td className="p-2 text-center align-middle">
        <select
          dir="ltr"
          aria-label={`דירוג מאמץ RPE לסט ${index + 1}`}
          value={set.rpe ? String(set.rpe) : ''}
          onChange={(e) => {
            const val = e.target.value ? Number.parseFloat(e.target.value) : null;
            onEditRpe(index, val);
          }}
          className="kinetic-number rounded-xl px-2 py-1.5 min-h-[44px] min-w-[64px] text-center text-[12.5px] font-semibold cursor-pointer focus-ring transition-colors duration-150"
          style={{
            background: 'var(--fs-surface-2)',
            border: '1px solid var(--color-border)',
            color: set.rpe ? 'var(--fs-heading)' : 'var(--fs-muted)',
            fontFamily: 'var(--font-mono)',
          }}
        >
          <option value="">-</option>
          {RPE_OPTIONS.map((r) => (
            <option key={r} value={String(r)}>
              {r}
            </option>
          ))}
        </select>
      </td>

      <DesktopSetStatusCell
        index={index}
        totalRows={totalRows}
        rowStatus={rowStatus}
        isJustCompleted={isJustCompleted}
        onCompleteActiveSet={onCompleteActiveSet}
        onDeleteSet={onDeleteSet}
      />
    </tr>
  );
});
