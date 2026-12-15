import { Check, Download, RotateCcw, Share2 } from 'lucide-react';
import React from 'react';
import { canNativeShareCard } from '../../../utils/workoutShareCard';
import { showToast } from '../../ui/GlobalToast';

const UTILITY_ACTION_CLASS =
  'flex-1 min-h-[44px] inline-flex items-center justify-center gap-1.5 px-2 bg-transparent border-0 rounded-full text-[13px] font-semibold tracking-[-0.01em] cursor-pointer whitespace-nowrap [font-family:var(--font-body)] focus-ring transition-transform active:scale-[0.98] motion-reduce:active:scale-100';

interface SummarySecondaryActionsProps {
  onViewProgress?: () => void;
  onRepeatWorkout?: () => void;
  onRepeat: () => void;
  onShareCard: () => void;
  isSharingCard: boolean;
  cardFeedback: string | null;
  onExportCSV: () => void;
  onSaveAsTemplate?: () => void;
}

export const SummarySecondaryActions: React.FC<SummarySecondaryActionsProps> = React.memo(
  ({
    onViewProgress,
    onRepeatWorkout,
    onRepeat,
    onShareCard,
    isSharingCard,
    cardFeedback,
    onExportCSV,
    onSaveAsTemplate,
  }) => {
    const nativeShare = canNativeShareCard();

    return (
      <div className="flex flex-col gap-2 px-5 pt-2 pb-5 bg-[var(--fs-bg)]">
        {onViewProgress && (
          <button type="button" onClick={onViewProgress} className="cta-ghost focus-ring w-full">
            צפו בהתקדמות
          </button>
        )}

        {onRepeatWorkout && (
          <button type="button" onClick={onRepeat} className="cta-secondary focus-ring w-full">
            <RotateCcw size={15} strokeWidth={2.5} aria-hidden="true" />
            חזרו על האימון
          </button>
        )}

        <div className="flex gap-1 pt-1">
          <button
            type="button"
            onClick={onShareCard}
            disabled={isSharingCard}
            aria-label={nativeShare ? 'שיתוף כרטיס אימון' : 'שמירת כרטיס אימון כתמונה'}
            className={UTILITY_ACTION_CLASS}
            style={{
              color: cardFeedback ? 'var(--fs-accent-text)' : 'var(--fs-muted)',
              opacity: isSharingCard ? 0.6 : 1,
            }}
          >
            {cardFeedback ? (
              <Check size={14} strokeWidth={2.4} aria-hidden="true" />
            ) : nativeShare ? (
              <Share2 size={14} strokeWidth={2.2} aria-hidden="true" />
            ) : (
              <Download size={14} strokeWidth={2.2} aria-hidden="true" />
            )}
            <span>{isSharingCard ? 'מכין כרטיס...' : 'שתפו כרטיס'}</span>
          </button>
          <button
            type="button"
            onClick={onExportCSV}
            className={`${UTILITY_ACTION_CLASS} text-[var(--fs-muted)]`}
          >
            ייצאו CSV
          </button>
          {onSaveAsTemplate && (
            <button
              type="button"
              onClick={() => {
                const result = onSaveAsTemplate();
                Promise.resolve(result).catch(() => {
                  showToast('שמירת התבנית נכשלה. בדקו את החיבור ונסו שוב.', {
                    variant: 'error',
                  });
                });
              }}
              className={`${UTILITY_ACTION_CLASS} text-[var(--fs-muted)]`}
            >
              שמרו תבנית
            </button>
          )}
        </div>
      </div>
    );
  }
);

SummarySecondaryActions.displayName = 'SummarySecondaryActions';

interface SummaryFooterDockProps {
  cardFeedback: string | null;
  onClose: () => void;
}

export const SummaryFooterDock: React.FC<SummaryFooterDockProps> = React.memo(
  ({ cardFeedback, onClose }) => (
    <div
      className="flex flex-col gap-2 px-5 py-3.5 shrink-0 bg-[var(--fs-bg)]"
      style={{
        borderTop: '0.5px solid var(--color-separator)',
        paddingBottom: 'calc(14px + env(safe-area-inset-bottom, 0px))',
      }}
    >
      {cardFeedback && (
        <output
          aria-live="polite"
          className="flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold text-[var(--fs-accent-text)] [font-family:var(--font-body)]"
          style={{
            background: 'color-mix(in srgb, var(--fs-accent) 14%, var(--fs-surface))',
            border: '1px solid color-mix(in srgb, var(--fs-accent) 32%, transparent)',
          }}
        >
          <Check size={14} strokeWidth={2.5} aria-hidden="true" />
          <span>{cardFeedback}</span>
        </output>
      )}

      <button type="button" onClick={onClose} className="start-workout-btn focus-ring">
        סיום
      </button>
    </div>
  )
);

SummaryFooterDock.displayName = 'SummaryFooterDock';
