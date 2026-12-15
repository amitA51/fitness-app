// Result summary screen for IntervalTimer.

import { memo } from 'react';
import { formatClock } from '../../../../utils/cardio/format';
import { triggerHaptic } from '../../../../utils/haptics';
import { type IntervalResult, intervalLabel, roundsText } from '../../core/intervalTimer';
import { IntervalTimerHeader } from './IntervalStepper';
import { INTERVAL_BTN_STYLE } from './intervalUiConstants';

export interface IntervalResultViewProps {
  result: IntervalResult;
  onSave?: (result: IntervalResult) => void;
  onReset: () => void;
  onClose: () => void;
}

export const IntervalResultView = memo<IntervalResultViewProps>(
  ({ result, onSave, onReset, onClose }) => (
    <div
      data-testid="interval-timer"
      className="flex flex-col h-full"
      style={{ background: 'var(--fs-bg)' }}
    >
      <IntervalTimerHeader onClose={onClose} />

      <div className="flex-1 flex flex-col items-center justify-center gap-3 p-6">
        <span
          className="text-base"
          style={{ fontFamily: 'var(--font-body)', color: 'var(--fs-muted)' }}
        >
          {intervalLabel(result.config)}
        </span>
        <span
          dir="ltr"
          data-testid="interval-result-time"
          style={{
            fontFamily: 'var(--font-display)',
            fontWeight: 700,
            fontSize: 64,
            lineHeight: 1,
            fontVariantNumeric: 'tabular-nums',
            color: 'var(--fs-ink)',
          }}
        >
          {formatClock(result.durationSec)}
        </span>
        <span
          className="font-semibold text-xl"
          style={{ fontFamily: 'var(--font-display)', color: 'var(--fs-ink)' }}
        >
          {roundsText(result.rounds)}
        </span>
      </div>

      <div className="grid gap-2.5 px-4 pb-4">
        {onSave && result.durationSec > 0 && (
          <button
            type="button"
            onClick={() => {
              triggerHaptic('success');
              onSave(result);
            }}
            className="focus-ring"
            style={{
              ...INTERVAL_BTN_STYLE,
              minHeight: 56,
              background: 'var(--fs-accent)',
              color: 'var(--color-ink-on-accent)',
            }}
          >
            שמירה באימון
          </button>
        )}
        <button
          type="button"
          onClick={onReset}
          className="focus-ring"
          style={{
            ...INTERVAL_BTN_STYLE,
            background: 'var(--fs-surface-2)',
            color: 'var(--fs-ink)',
            border: '1px solid var(--fs-steel)',
          }}
        >
          טיימר חדש
        </button>
      </div>
      <div style={{ height: 'env(safe-area-inset-bottom, 0px)' }} />
    </div>
  )
);
IntervalResultView.displayName = 'IntervalResultView';
