import { Check, Copy } from 'lucide-react';
import { memo } from 'react';
import type { WorkoutSet } from '../../../../types';
import { buildPreviousAriaLabel, formatPreviousCompactValue } from './connectedSetUtils';

export interface ConnectedPreviousPillProps {
  previousSet: WorkoutSet;
  onCommitPrevious?: (() => void) | undefined;
}

export const ConnectedPreviousPill = memo(function ConnectedPreviousPill({
  previousSet,
  onCommitPrevious,
}: ConnectedPreviousPillProps) {
  const prevWeight = previousSet.weight ?? 0;
  const prevReps = previousSet.reps ?? 0;
  const prevCompactValue = formatPreviousCompactValue(prevWeight, prevReps);

  if (onCommitPrevious) {
    return (
      <button
        type="button"
        onClick={onCommitPrevious}
        data-testid="ghost-previous-commit"
        aria-label={buildPreviousAriaLabel(prevWeight, prevReps)}
        className="focus-ring touch-manipulation inline-flex items-center justify-center transition-transform duration-150 active:scale-[0.97] motion-reduce:active:scale-100"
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
          {previousSet.rpe != null && previousSet.rpe > 0 && (
            <span dir="ltr" className="kinetic-number text-xs" style={{ opacity: 0.85 }}>
              RPE {previousSet.rpe}
            </span>
          )}
        </span>
      </button>
    );
  }

  return (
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
  );
});
