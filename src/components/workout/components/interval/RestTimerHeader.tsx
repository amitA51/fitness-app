// Top status bar + pause / presets / skip actions for InlineRestTimer.

import { ChevronDown, Link2, Pause, Play } from 'lucide-react';
import { memo } from 'react';

export interface RestTimerHeaderProps {
  displaySupersetNext?: string;
  isPaused: boolean;
  isFinalCountdown: boolean;
  expanded: boolean;
  prefersReduced: boolean;
  onTogglePause?: () => void;
  onToggleExpanded: () => void;
  onSkip: () => void;
}

export const RestTimerHeader = memo<RestTimerHeaderProps>(
  ({
    displaySupersetNext,
    isPaused,
    isFinalCountdown,
    expanded,
    prefersReduced,
    onTogglePause,
    onToggleExpanded,
    onSkip,
  }) => {
    const statusLabel = isPaused ? 'מנוחה מושהית' : isFinalCountdown ? 'מתכוננים לסט' : 'מנוחה';

    return (
      <div className="flex items-center justify-between gap-2 mb-0.5">
        <span
          className="atmo-pill"
          style={{
            padding: '5px 11px',
            fontSize: 12,
            ...(isFinalCountdown
              ? {
                  background: 'color-mix(in srgb, var(--fs-warn) 18%, var(--fs-surface))',
                  borderColor: 'var(--fs-warn)',
                  color: 'var(--fs-ink)',
                }
              : {}),
          }}
        >
          {displaySupersetNext ? (
            <>
              <Link2 size={12} aria-hidden="true" />
              <span className="truncate max-w-[140px]">הבא בסופרסט: {displaySupersetNext}</span>
            </>
          ) : (
            statusLabel
          )}
        </span>

        <div className="flex items-center gap-1.5">
          {onTogglePause && (
            <button
              type="button"
              onClick={onTogglePause}
              aria-pressed={isPaused}
              aria-label={isPaused ? 'המשך מנוחה' : 'השהיית מנוחה'}
              className="focus-ring inline-flex items-center justify-center rounded-full cursor-pointer transition-transform active:scale-95 motion-reduce:active:scale-100"
              style={{
                minWidth: 44,
                minHeight: 44,
                background: isPaused ? 'var(--fs-warn)' : 'var(--atmo-control-bg)',
                border: isPaused ? 'none' : '1px solid var(--atmo-control-border)',
                color: isPaused ? 'var(--color-ink-on-accent)' : 'var(--fs-ink)',
              }}
            >
              {isPaused ? (
                <Play size={16} fill="currentColor" aria-hidden="true" />
              ) : (
                <Pause size={16} strokeWidth={2.4} aria-hidden="true" />
              )}
            </button>
          )}

          <button
            type="button"
            onClick={onToggleExpanded}
            aria-expanded={expanded}
            aria-label={expanded ? 'הסתרת זמני מנוחה מהירים' : 'זמני מנוחה מהירים'}
            className="focus-ring inline-flex items-center justify-center gap-1 px-3 rounded-full text-xs font-semibold whitespace-nowrap cursor-pointer transition-transform active:scale-95 motion-reduce:active:scale-100"
            style={{
              minWidth: 44,
              minHeight: 44,
              background: 'var(--atmo-control-bg)',
              border: '1px solid var(--atmo-control-border)',
              color: 'var(--atmo-text)',
            }}
          >
            <span>זמנים</span>
            <ChevronDown
              size={14}
              aria-hidden="true"
              style={{
                transform: expanded ? 'rotate(180deg)' : 'rotate(0deg)',
                transition: prefersReduced ? 'none' : 'transform 180ms ease',
              }}
            />
          </button>

          <button
            type="button"
            onPointerDown={(e) => {
              e.preventDefault();
              onSkip();
            }}
            onClick={(e) => {
              if (e.detail === 0) onSkip();
            }}
            aria-label="דילוג על המנוחה"
            className="focus-ring inline-flex items-center justify-center px-4 rounded-full text-xs font-bold whitespace-nowrap border-0 cursor-pointer transition-transform active:scale-95 motion-reduce:active:scale-100"
            style={{
              minWidth: 44,
              minHeight: 44,
              background: 'var(--atmo-cta-bg)',
              color: 'var(--atmo-cta-text)',
            }}
          >
            דילוג
          </button>
        </div>
      </div>
    );
  }
);
RestTimerHeader.displayName = 'RestTimerHeader';
