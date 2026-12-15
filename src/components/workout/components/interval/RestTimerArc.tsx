// Segmented radial rest arc + flanking -15/+15 dial buttons + center timer readout.

import { m } from 'framer-motion';
import type React from 'react';
import { memo, useId } from 'react';
import { SplitFlapDigits } from '../../../ui/SplitFlapDigits';
import { formatTime } from '../../hooks/useWorkoutTimer';
import {
  ARC_CX,
  ARC_CY,
  ARC_HEIGHT,
  ARC_MID_R,
  ARC_START_DEG,
  ARC_SWEEP_DEG,
  ARC_TICKS,
  ARC_TICK_COUNT,
  ARC_WIDTH,
  HALO_ARC_PATH,
  degToRad,
} from './restTimerArcMath';

const dialBtnBaseStyle: React.CSSProperties = {
  position: 'absolute',
  insetBlockEnd: 10,
  zIndex: 3,
  minWidth: 44,
  minHeight: 44,
};

const timerReadoutStyle: React.CSSProperties = {
  position: 'absolute',
  insetInline: 48,
  insetBlockEnd: 10,
  pointerEvents: 'none',
};

const RestDialButton = memo<{
  delta: number;
  label: string;
  ariaLabel: string;
  edge: 'start' | 'end';
  onAddTime: (seconds: number) => void;
}>(({ delta, label, ariaLabel, edge, onAddTime }) => (
  <button
    type="button"
    onPointerDown={(e) => {
      e.preventDefault();
      onAddTime(delta);
    }}
    onClick={(e) => {
      if (e.detail === 0) onAddTime(delta);
    }}
    aria-label={ariaLabel}
    className="atmo-dial-btn focus-ring"
    style={{
      ...dialBtnBaseStyle,
      ...(edge === 'start' ? { insetInlineStart: 2 } : { insetInlineEnd: 2 }),
    }}
  >
    <span dir="ltr" className="kinetic-number">
      {label}
    </span>
  </button>
));
RestDialButton.displayName = 'RestDialButton';

export interface RestTimerArcProps {
  formatted: string;
  remainingPct: number;
  effectiveTotalTime: number;
  isFinalCountdown: boolean;
  isUrgentMotion: boolean;
  prefersReduced: boolean;
  onAddTime: (seconds: number) => void;
}

export const RestTimerArc = memo<RestTimerArcProps>(
  ({
    formatted,
    remainingPct,
    effectiveTotalTime,
    isFinalCountdown,
    isUrgentMotion,
    prefersReduced,
    onAddTime,
  }) => {
    const orbFilterId = useId();

    const exactLit = (remainingPct / 100) * ARC_TICK_COUNT;
    const orbAngle = ARC_START_DEG + (remainingPct / 100) * ARC_SWEEP_DEG;
    const orbRad = degToRad(orbAngle);
    const orbX = ARC_CX + Math.cos(orbRad) * ARC_MID_R;
    const orbY = ARC_CY + Math.sin(orbRad) * ARC_MID_R;
    const activeStrokeColor = isFinalCountdown ? 'var(--fs-warn)' : 'var(--atmo-accent)';
    const tickStrokeWidth = isFinalCountdown ? 4.5 : 3.5;

    return (
      <div
        dir="ltr"
        className="relative flex items-center justify-center w-full mx-auto select-none"
        style={{ maxWidth: 320, minHeight: ARC_HEIGHT, paddingBlock: 2 }}
      >
        <RestDialButton
          delta={-15}
          label="-15"
          ariaLabel="הפחתת 15 שניות"
          edge="start"
          onAddTime={onAddTime}
        />

        <svg
          width="100%"
          height={ARC_HEIGHT}
          viewBox={`0 0 ${ARC_WIDTH} ${ARC_HEIGHT}`}
          aria-hidden="true"
          style={{ maxWidth: ARC_WIDTH, overflow: 'visible', display: 'block' }}
        >
          <defs>
            <filter id={orbFilterId} x="-60%" y="-60%" width="220%" height="220%">
              <feDropShadow
                dx="0"
                dy="0"
                stdDeviation="5.5"
                floodColor={activeStrokeColor}
                floodOpacity="0.55"
              />
            </filter>
          </defs>

          {isUrgentMotion && (
            <m.path
              data-testid="rest-urgency-ring"
              d={HALO_ARC_PATH}
              fill="none"
              stroke="var(--fs-warn)"
              strokeWidth={3.5}
              strokeLinecap="round"
              initial={{ opacity: 0.25 }}
              animate={{ opacity: [0.22, 0.78, 0.22] }}
              transition={{
                duration: 0.9,
                repeat: Number.POSITIVE_INFINITY,
                ease: 'easeInOut',
              }}
            />
          )}

          {ARC_TICKS.map((tick) => {
            const isLit = tick.index + 0.35 <= exactLit;
            const litPos = exactLit > 0 ? Math.min(1, tick.index / Math.max(1, exactLit)) : 0;
            const litOpacity = 0.45 + litPos * 0.55;

            return (
              <line
                key={tick.tickId}
                x1={tick.x1}
                y1={tick.y1}
                x2={tick.x2}
                y2={tick.y2}
                stroke={isLit ? activeStrokeColor : 'var(--atmo-tick-inactive)'}
                strokeWidth={tickStrokeWidth}
                strokeLinecap="round"
                opacity={isLit ? litOpacity : 1}
                style={{
                  transition: prefersReduced
                    ? 'none'
                    : 'stroke 200ms ease, stroke-width 200ms ease',
                }}
              />
            );
          })}

          {remainingPct > 1 && (
            <g filter={`url(#${orbFilterId})`}>
              <circle
                cx={orbX}
                cy={orbY}
                r={isFinalCountdown ? 12 : 11}
                fill={activeStrokeColor}
                opacity={isFinalCountdown ? 0.55 : 0.42}
              />
              <circle cx={orbX} cy={orbY} r={5.8} fill="var(--atmo-orb-core)" />
            </g>
          )}
        </svg>

        <RestDialButton
          delta={15}
          label="+15"
          ariaLabel="הוספת 15 שניות"
          edge="end"
          onAddTime={onAddTime}
        />

        <div
          role="timer"
          aria-live="off"
          aria-label={`זמן מנוחה נותר ${formatted} מתוך ${formatTime(effectiveTotalTime)}`}
          className="flex flex-col items-center justify-end text-center"
          style={timerReadoutStyle}
        >
          <div
            dir="ltr"
            className="kinetic-number inline-flex items-center gap-1.5"
            style={{
              fontFamily: 'var(--font-display)',
              fontWeight: 700,
              fontSize: 40,
              lineHeight: 0.96,
              letterSpacing: '-0.035em',
              color: isFinalCountdown ? 'var(--fs-warn)' : 'var(--fs-ink)',
              fontVariantNumeric: 'tabular-nums',
              transition: prefersReduced ? 'none' : 'color 200ms ease',
            }}
          >
            {isFinalCountdown && (
              <span
                data-testid="rest-urgency-dot"
                className="breathing-dot warn"
                aria-hidden="true"
                style={{
                  animation: isUrgentMotion ? undefined : 'none',
                  animationDuration: isUrgentMotion ? '0.6s' : undefined,
                }}
              />
            )}
            <SplitFlapDigits value={formatted} />
          </div>
          <div
            dir="rtl"
            className="mt-1.5 font-medium leading-tight max-w-[164px]"
            style={{
              fontFamily: 'var(--font-body)',
              fontSize: 12.5,
              color: 'var(--fs-muted)',
            }}
          >
            מתוך{' '}
            <span dir="ltr" className="kinetic-number">
              {formatTime(effectiveTotalTime)}
            </span>{' '}
            מנוחה
          </div>
        </div>
      </div>
    );
  }
);
RestTimerArc.displayName = 'RestTimerArc';
