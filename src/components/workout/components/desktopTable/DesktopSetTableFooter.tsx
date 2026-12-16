import { Flame, Plus, RotateCcw, SkipForward } from 'lucide-react';
import { memo } from 'react';

export interface DesktopSetTableFooterProps {
  exerciseVolume: number;
  warmupWorkingWeight?: number | undefined;
  onAddSet?: (() => void) | undefined;
  onAddWarmupRamp?: ((workingWeight: number) => void) | undefined;
  onSkipWarmup?: (() => void) | undefined;
  onUndo?: (() => void) | undefined;
}

export const DesktopSetTableFooter = memo(function DesktopSetTableFooter({
  exerciseVolume,
  warmupWorkingWeight,
  onAddSet,
  onAddWarmupRamp,
  onSkipWarmup,
  onUndo,
}: DesktopSetTableFooterProps) {
  return (
    <div
      className="px-4 py-3 flex flex-wrap items-center justify-between gap-2"
      style={{
        borderTop: '1px solid var(--color-separator)',
        background: 'var(--fs-surface-2)',
      }}
    >
      <div className="flex flex-wrap items-center gap-2">
        {onAddSet && (
          <button
            type="button"
            onClick={onAddSet}
            className="inline-flex items-center gap-1.5 px-3.5 rounded-xl font-semibold whitespace-nowrap transition-[background-color,transform] duration-150 hover:bg-[var(--fs-surface)] active:scale-[0.97] motion-reduce:active:scale-100 focus-ring touch-manipulation"
            style={{
              minHeight: 44,
              background: 'var(--fs-surface)',
              border: '1px solid var(--color-border)',
              color: 'var(--fs-heading)',
              fontFamily: 'var(--font-body)',
              fontSize: 13,
              cursor: 'pointer',
            }}
          >
            <Plus size={15} aria-hidden="true" />
            הוספת סט
          </button>
        )}

        {onAddWarmupRamp && warmupWorkingWeight !== undefined && (
          <button
            type="button"
            onClick={() => onAddWarmupRamp(warmupWorkingWeight)}
            className="inline-flex items-center gap-1.5 px-3 rounded-xl font-semibold whitespace-nowrap transition-[background-color,transform] duration-150 hover:bg-[var(--fs-surface)] active:scale-[0.97] motion-reduce:active:scale-100 focus-ring touch-manipulation"
            style={{
              minHeight: 44,
              background: 'transparent',
              border: '1px solid var(--color-border)',
              color: 'var(--fs-ink-muted)',
              fontFamily: 'var(--font-body)',
              fontSize: 12.5,
              cursor: 'pointer',
            }}
          >
            <Flame size={14} style={{ color: 'var(--fs-warn)' }} aria-hidden="true" />
            <span>
              חימום אוטומטי (מתוך{' '}
              <span dir="ltr" className="kinetic-number">
                {warmupWorkingWeight}
              </span>{' '}
              ק״ג)
            </span>
          </button>
        )}

        {onSkipWarmup && (
          <button
            type="button"
            onClick={onSkipWarmup}
            className="inline-flex items-center gap-1.5 px-3 rounded-xl font-semibold whitespace-nowrap transition-[background-color,transform] duration-150 hover:bg-[var(--fs-surface)] active:scale-[0.97] motion-reduce:active:scale-100 focus-ring touch-manipulation"
            style={{
              minHeight: 44,
              background: 'transparent',
              border: '1px dashed color-mix(in srgb, var(--fs-accent) 45%, var(--color-border))',
              color: 'var(--fs-accent-text)',
              fontFamily: 'var(--font-body)',
              fontSize: 12.5,
              cursor: 'pointer',
            }}
          >
            <SkipForward size={14} aria-hidden="true" />
            דילוג על סט החימום
          </button>
        )}
      </div>

      <div className="flex items-center gap-3">
        {exerciseVolume > 0 && (
          <span
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap"
            style={{
              background: 'var(--fs-surface)',
              border: '1px solid var(--color-border)',
              color: 'var(--fs-muted)',
              fontFamily: 'var(--font-body)',
            }}
          >
            <span>נפח תרגיל:</span>
            <span
              className="font-bold"
              style={{ color: 'var(--fs-heading)', fontFamily: 'var(--font-display)' }}
            >
              <span dir="ltr" className="kinetic-number">
                {Math.round(exerciseVolume).toLocaleString()}
              </span>{' '}
              ק״ג
            </span>
          </span>
        )}

        {onUndo && (
          <button
            type="button"
            onClick={onUndo}
            className="inline-flex items-center gap-1.5 px-3 rounded-full font-medium whitespace-nowrap transition-[background-color,transform] duration-150 hover:bg-[var(--fs-surface)] active:scale-[0.97] motion-reduce:active:scale-100 focus-ring touch-manipulation"
            style={{
              minHeight: 44,
              background: 'transparent',
              border: 'none',
              color: 'var(--fs-muted)',
              fontFamily: 'var(--font-body)',
              fontSize: 12.5,
              cursor: 'pointer',
            }}
          >
            <RotateCcw size={14} aria-hidden="true" />
            ביטול סט אחרון
          </button>
        )}
      </div>
    </div>
  );
});
