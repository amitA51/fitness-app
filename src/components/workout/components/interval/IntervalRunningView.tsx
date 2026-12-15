// Running clock screen for IntervalTimer.

import { X as CloseIcon, Pause, Play } from 'lucide-react';
import { memo } from 'react';
import { formatClock } from '../../../../utils/cardio/format';
import {
  type IntervalConfig,
  type IntervalSnapshot,
  intervalLabel,
  roundsText,
} from '../../core/intervalTimer';
import { INTERVAL_BTN_STYLE, INTERVAL_PHASE_LABEL } from './intervalUiConstants';

export interface IntervalRunningViewProps {
  config: IntervalConfig;
  snap: IntervalSnapshot;
  paused: boolean;
  reduced: boolean;
  athleteRounds: number;
  onDecrementRound: () => void;
  onIncrementRound: () => void;
  onTogglePause: () => void;
  onFinish: () => void;
  onClose: () => void;
}

export const IntervalRunningView = memo<IntervalRunningViewProps>(
  ({
    config,
    snap,
    paused,
    reduced,
    athleteRounds,
    onDecrementRound,
    onIncrementRound,
    onTogglePause,
    onFinish,
    onClose,
  }) => {
    const isWork = snap.phase === 'work';
    const athleteCounts = config.mode === 'amrap' || config.mode === 'forTime';

    return (
      <div
        data-testid="interval-timer"
        data-phase={snap.phase}
        className="flex flex-col h-full"
        style={{
          background: isWork ? 'var(--fs-accent)' : 'var(--fs-surface-2)',
          color: isWork ? 'var(--color-ink-on-accent)' : 'var(--fs-ink)',
          transition: reduced ? 'none' : 'background-color 200ms ease',
        }}
      >
        <div className="flex items-center justify-between py-3 px-4">
          <span className="font-semibold text-base" style={{ fontFamily: 'var(--font-body)' }}>
            {intervalLabel(config)}
          </span>
          <button
            type="button"
            onClick={onClose}
            aria-label="סגירת הטיימר"
            className="focus-ring"
            style={{
              ...INTERVAL_BTN_STYLE,
              width: 44,
              minHeight: 44,
              borderRadius: 9999,
              background: 'color-mix(in srgb, currentColor 12%, transparent)',
              color: 'inherit',
            }}
          >
            <CloseIcon size={20} aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 flex flex-col items-center justify-center gap-2.5 px-4">
          <span
            data-testid="interval-phase"
            aria-live="assertive"
            className="font-bold text-3xl"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            {paused ? 'מושהה' : INTERVAL_PHASE_LABEL[snap.phase]}
          </span>
          <span
            data-testid="interval-clock"
            dir="ltr"
            role="timer"
            style={{
              fontFamily: 'var(--font-display)',
              fontWeight: 800,
              fontSize: 'clamp(88px, 30vw, 140px)',
              lineHeight: 1,
              letterSpacing: '-0.04em',
              fontVariantNumeric: 'tabular-nums',
            }}
          >
            {snap.phase === 'ready' ? snap.display : formatClock(snap.display)}
          </span>
          {snap.totalRounds !== null ? (
            <span
              data-testid="interval-round"
              className="font-semibold text-2xl"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              סבב {snap.round} מתוך {snap.totalRounds}
            </span>
          ) : (
            <span
              data-testid="interval-round"
              className="font-semibold text-2xl"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              {roundsText(athleteRounds)}
            </span>
          )}
          {config.mode === 'emom' && config.repsTarget ? (
            <span className="text-base" style={{ fontFamily: 'var(--font-body)' }}>
              יעד: {config.repsTarget} חזרות בכל דקה
            </span>
          ) : null}
        </div>

        <div className="grid gap-2.5 px-4 pb-4">
          {athleteCounts && (
            <div className="grid gap-2.5" style={{ gridTemplateColumns: '1fr 3fr' }}>
              <button
                type="button"
                aria-label="הורדת סבב"
                disabled={athleteRounds === 0}
                onClick={onDecrementRound}
                className="focus-ring"
                style={{
                  ...INTERVAL_BTN_STYLE,
                  minHeight: 72,
                  background: 'var(--fs-surface)',
                  color: 'var(--fs-ink)',
                  opacity: athleteRounds === 0 ? 0.5 : 1,
                }}
              >
                <bdi dir="ltr">−1</bdi>
              </button>
              <button
                type="button"
                data-testid="interval-add-round"
                onClick={onIncrementRound}
                className="focus-ring transition-transform active:scale-[0.97] motion-reduce:active:scale-100"
                style={{
                  ...INTERVAL_BTN_STYLE,
                  minHeight: 72,
                  fontSize: 24,
                  fontWeight: 700,
                  background: 'var(--fs-surface)',
                  color: 'var(--fs-ink)',
                  boxShadow: 'var(--elevation-1)',
                }}
              >
                <bdi dir="ltr">+1</bdi> סבב
              </button>
            </div>
          )}

          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={onTogglePause}
              aria-pressed={paused}
              data-testid="interval-pause"
              className="focus-ring"
              style={{
                ...INTERVAL_BTN_STYLE,
                minHeight: 56,
                background: 'var(--fs-surface)',
                color: 'var(--fs-ink)',
              }}
            >
              {paused ? (
                <Play size={18} aria-hidden="true" />
              ) : (
                <Pause size={18} aria-hidden="true" />
              )}
              {paused ? 'המשיכו' : 'השהו'}
            </button>
            <button
              type="button"
              onClick={onFinish}
              data-testid="interval-finish"
              className="focus-ring"
              style={{
                ...INTERVAL_BTN_STYLE,
                minHeight: 56,
                background: 'var(--fs-panel)',
                color: 'var(--color-ink-on-dark)',
                border: '1px solid var(--fs-edge)',
              }}
            >
              {config.mode === 'forTime' ? 'סיימתי' : 'סיום'}
            </button>
          </div>
        </div>
        <div style={{ height: 'env(safe-area-inset-bottom, 0px)' }} />
      </div>
    );
  }
);
IntervalRunningView.displayName = 'IntervalRunningView';
