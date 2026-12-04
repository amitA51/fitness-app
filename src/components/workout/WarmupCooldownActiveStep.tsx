// WarmupCooldownFlow — Active (timer) step
// Fresh Steel / Obsidian design language with Apple Fluid polish.

import { m } from 'framer-motion';
import { ChevronLeft, ChevronRight, Pause, Play } from 'lucide-react';
import type React from 'react';
import { type RoutineItem, formatTime } from './warmupCooldownData';

interface ActiveStepProps {
  type: 'warmup' | 'cooldown';
  currentItem: RoutineItem | undefined;
  currentIndex: number;
  totalItems: number;
  timeLeft: number;
  isPaused: boolean;
  progress: number;
  isWarning: boolean;
  onTogglePause: () => void;
  onPrev: () => void;
  onNext: () => void;
  onSkipAll: () => void;
  isLast: boolean;
}

const ActiveStep: React.FC<ActiveStepProps> = ({
  type,
  currentItem,
  currentIndex,
  totalItems,
  timeLeft,
  isPaused,
  progress,
  isWarning,
  onTogglePause,
  onPrev,
  onNext,
  onSkipAll,
  isLast,
}) => {
  const title = type === 'warmup' ? 'חימום' : 'צינון';
  const timerColor = isWarning ? 'var(--fs-warn)' : 'var(--fs-accent)';

  return (
    <m.div
      key="active"
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
      className="flex flex-col h-full lg:max-h-[760px] w-full mx-auto lg:rounded-[28px] overflow-hidden"
      style={{
        maxWidth: 640,
        background: 'var(--fs-surface)',
        border: '1px solid var(--color-border)',
        boxShadow: 'var(--shadow-deep)',
      }}
    >
      {/* Athletic Dark Header */}
      <div
        className="premium-dark-surface shrink-0 flex items-center justify-between px-4 py-2.5"
        style={{
          flexShrink: 0,
          borderBottom: '1px solid rgba(255,255,255,0.08)',
        }}
      >
        <span
          dir="ltr"
          className="px-2.5 py-1 rounded-full text-xs font-bold tabular-nums"
          style={{
            fontFamily: 'var(--font-mono)',
            background: 'color-mix(in srgb, var(--fs-accent) 18%, transparent)',
            color: 'var(--fs-accent)',
          }}
        >
          {currentIndex + 1} / {totalItems}
        </span>
        <span
          style={{
            fontFamily: 'var(--font-display)',
            fontWeight: 700,
            fontSize: 15,
            color: 'var(--color-ink-on-dark)',
          }}
        >
          {title}
        </span>
        <button
          type="button"
          onClick={onSkipAll}
          className="focus-ring px-3 rounded-full text-xs font-semibold transition-colors hover:bg-white/15 active:scale-95"
          style={{
            background: 'rgba(255,255,255,0.08)',
            border: '1px solid rgba(255,255,255,0.12)',
            color: 'rgba(255,255,255,0.85)',
            cursor: 'pointer',
            fontFamily: 'var(--font-body)',
            minHeight: 38,
          }}
        >
          דלגו על הכל
        </button>
      </div>

      {/* Exercise name */}
      <div
        className="text-center shrink-0"
        style={{
          padding: '28px 20px 0',
          background: 'var(--fs-surface)',
        }}
      >
        <span
          className="inline-block px-3 py-1 rounded-full text-xs font-semibold"
          style={{
            fontFamily: 'var(--font-body)',
            background: 'var(--fs-surface-2)',
            color: 'var(--fs-muted)',
          }}
        >
          {type === 'warmup' ? 'תרגיל חימום' : 'מתיחה'}
        </span>
        <h2
          style={{
            fontFamily: 'var(--font-display)',
            fontWeight: 700,
            fontSize: 28,
            color: 'var(--fs-heading)',
            lineHeight: 1.15,
            letterSpacing: '-0.02em',
            marginTop: 10,
          }}
        >
          {currentItem?.nameHe}
        </h2>
      </div>

      {/* Timer — tactile circular progress ring */}
      <div
        className="flex-1 flex items-center justify-center cursor-pointer"
        style={{ background: 'var(--fs-surface)', minHeight: 0 }}
        role="button"
        tabIndex={0}
        aria-label={isPaused ? 'המשך' : 'השהיה'}
        aria-pressed={isPaused}
        onClick={onTogglePause}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onTogglePause();
          }
        }}
      >
        <div
          style={{
            position: 'relative',
            width: 'min(256px, 64vw)',
            height: 'min(256px, 64vw)',
          }}
        >
          <svg
            aria-hidden="true"
            style={{
              position: 'absolute',
              inset: 0,
              width: '100%',
              height: '100%',
              transform: 'rotate(-90deg)',
            }}
            viewBox="0 0 240 240"
          >
            <circle
              cx="120"
              cy="120"
              r="106"
              stroke="var(--fs-surface-2)"
              strokeWidth="8"
              fill="none"
            />
            <circle
              cx="120"
              cy="120"
              r="106"
              stroke={timerColor}
              strokeWidth="8"
              fill="none"
              strokeLinecap="round"
              strokeDasharray={2 * Math.PI * 106}
              strokeDashoffset={2 * Math.PI * 106 * (1 - progress / 100)}
              style={{ transition: 'stroke-dashoffset 0.5s ease, stroke 0.3s ease' }}
            />
          </svg>

          <div
            style={{
              position: 'absolute',
              inset: 0,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <m.span
              key={timeLeft}
              initial={{ scale: 1.05 }}
              animate={{ scale: 1 }}
              transition={{ duration: 0.16 }}
              dir="ltr"
              className="kinetic-number"
              style={{
                fontFamily: 'var(--font-display)',
                fontWeight: 700,
                fontSize: 'clamp(48px, 14vw, 72px)',
                color: isWarning ? 'var(--fs-warn)' : 'var(--fs-heading)',
                letterSpacing: '-0.03em',
                lineHeight: 1,
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              {formatTime(timeLeft)}
            </m.span>
            <span
              className="inline-flex items-center gap-1 mt-2 text-xs font-semibold"
              style={{
                fontFamily: 'var(--font-body)',
                color: timeLeft === 0 ? 'var(--color-success)' : 'var(--fs-muted)',
              }}
            >
              {timeLeft === 0 ? (
                'הושלם!'
              ) : isPaused ? (
                <>
                  <Play size={12} fill="currentColor" aria-hidden="true" />
                  מושהה
                </>
              ) : (
                <>
                  <Pause size={12} aria-hidden="true" />
                  לחיצה להשהייה
                </>
              )}
            </span>
          </div>
        </div>
      </div>

      {/* Navigation Footer */}
      <div
        className="shrink-0 px-5 pt-3 pb-5"
        style={{
          background: 'var(--fs-surface)',
          borderTop: '1px solid var(--color-separator)',
          paddingBottom: 'calc(18px + env(safe-area-inset-bottom, 0px))',
        }}
      >
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={onPrev}
            disabled={currentIndex === 0}
            className="focus-ring flex items-center justify-center rounded-full transition-[background-color,transform,opacity] duration-150 hover:bg-[var(--fs-overlay-hover)] active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed"
            style={{
              width: 52,
              height: 52,
              background: 'var(--fs-surface-2)',
              color: 'var(--fs-ink)',
              border: '1px solid var(--color-border)',
              cursor: currentIndex === 0 ? 'not-allowed' : 'pointer',
              flexShrink: 0,
            }}
            aria-label="תרגיל קודם"
          >
            <ChevronRight size={20} strokeWidth={2.4} aria-hidden="true" />
          </button>

          <button type="button" onClick={onNext} className="start-workout-btn focus-ring flex-1">
            <span>{isLast ? 'סיום והתחלת האימון' : 'הבא'}</span>
            {!isLast && <ChevronLeft size={18} strokeWidth={2.5} aria-hidden="true" />}
          </button>
        </div>
      </div>
    </m.div>
  );
};

export default ActiveStep;
