// WorkoutHeader - Fresh Steel Compact Appbar
// Brand icon (FS mark), workout name, settings/menu button, timer
// No AI Coach button

import {
  BookOpen,
  Check,
  MoreHorizontal,
  Pause,
  Play,
  Settings,
  Timer,
  Trash2,
} from 'lucide-react';
import { memo, useCallback, useEffect, useRef, useState } from 'react';
import { useReducedMotion } from '../../../hooks/useReducedMotion';
import { triggerHaptic } from '../../../utils/haptics';
import { useWorkoutTimer } from '../hooks/useWorkoutTimer';

// ============================================================
// TYPES
// ============================================================

interface WorkoutHeaderProps {
  startTimestamp: number;
  totalPausedTime: number;
  isPaused: boolean;
  onFinish: () => void;
  onDiscard: () => void;
  onOpenSettings: () => void;
  onOpenTutorial: () => void;
  onOpenAICoach?: () => void;
  onTogglePause?: () => void;
  isSaving?: boolean;
  /** Whether the rest timer is currently running (hides manual launcher while active). */
  restTimerActive?: boolean;
  /** Manual rest-timer launcher when !restTimerActive. */
  onStartRestTimer?: () => void;
  /** Live mobile telemetry strip (gated on displaySettings.showVolumePreview). */
  showVolumePreview?: boolean;
  totalVolume?: number;
  completedWorkingSets?: number;
  totalWorkingSets?: number;
  currentExerciseVolume?: number;
}

// ============================================================
// MONO TIMER (isolated, no parent re-renders)
// ============================================================

const MonoTimer = memo<{
  startTimestamp: number;
  totalPausedTime: number;
  isPaused: boolean;
}>(({ startTimestamp, totalPausedTime, isPaused }) => {
  const { formatted } = useWorkoutTimer({ startTimestamp, totalPausedTime, isPaused });
  const prefersReduced = useReducedMotion();

  return (
    <div
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 7,
        background: isPaused
          ? 'color-mix(in srgb, var(--fs-warn) 14%, var(--fs-surface))'
          : 'color-mix(in srgb, var(--fs-accent) 11%, var(--fs-surface))',
        padding: '4px 12px 4px 10px',
        borderRadius: 9999,
        border: isPaused
          ? '1px solid color-mix(in srgb, var(--fs-warn) 34%, transparent)'
          : '1px solid color-mix(in srgb, var(--fs-accent) 26%, transparent)',
        direction: 'ltr',
        lineHeight: 1.15,
      }}
    >
      <span
        aria-hidden
        style={{
          width: 7,
          height: 7,
          borderRadius: '50%',
          // Paused or reduced motion: static. Running: mint with the live pulse.
          background: isPaused ? 'var(--fs-warn)' : 'var(--fs-accent)',
          boxShadow: isPaused
            ? 'none'
            : '0 0 8px color-mix(in srgb, var(--fs-accent) 60%, transparent)',
          animation: isPaused || prefersReduced ? 'none' : 'pulse-dot 2s infinite ease-in-out',
          flexShrink: 0,
        }}
      />
      <span
        className="tabular-nums kinetic-number"
        style={{
          fontFamily: 'var(--font-display)',
          fontSize: 18,
          fontWeight: 700,
          letterSpacing: '-0.02em',
          color: isPaused ? 'var(--fs-warn)' : 'var(--fs-heading)',
        }}
      >
        {formatted}
      </span>
    </div>
  );
});

MonoTimer.displayName = 'MonoTimer';

// ============================================================
// OVERFLOW MENU (no AI Coach)
// ============================================================

const OverflowMenu = memo<{
  onOpenSettings: () => void;
  onOpenTutorial: () => void;
  onDiscard: () => void;
}>(({ onOpenSettings, onOpenTutorial, onDiscard }) => {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (e: MouseEvent | PointerEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const item = (icon: React.ReactNode, label: string, handler: () => void, destructive = false) => (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        handler();
        setOpen(false);
      }}
      role="menuitem"
      className="w-full flex items-center gap-3 px-4 py-3 hover:bg-[var(--fs-surface-2)] active:bg-[var(--fs-surface-2)] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fs-accent)] focus-visible:ring-inset"
      style={{
        minHeight: 44,
        background: 'var(--fs-surface)',
        color: destructive ? 'var(--color-error)' : 'var(--fs-ink)',
        fontFamily: 'var(--font-body)',
        fontSize: 14,
        fontWeight: 600,
        letterSpacing: '-0.01em',
        borderBottom: destructive ? 'none' : '0.5px solid var(--color-separator)',
        cursor: 'pointer',
      }}
    >
      <span style={{ color: destructive ? 'var(--color-error)' : 'var(--fs-accent-text)' }}>
        {icon}
      </span>
      {label}
    </button>
  );

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setOpen((o) => !o);
        }}
        aria-label="עוד פעולות"
        aria-haspopup="menu"
        aria-expanded={open}
        className="focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fs-accent)] focus-visible:ring-offset-1 transition-[background-color,transform] duration-150 hover:bg-[var(--fs-overlay-hover)] active:scale-95 motion-reduce:active:scale-100"
        style={{
          width: 44,
          height: 44,
          minWidth: 44,
          minHeight: 44,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          borderRadius: 9999,
          background: 'var(--fs-surface-2)',
          border: '1px solid var(--color-border)',
          color: 'var(--fs-ink)',
          cursor: 'pointer',
        }}
      >
        <MoreHorizontal size={18} strokeWidth={2.25} aria-hidden="true" />
      </button>
      {open && (
        <div
          role="menu"
          aria-label="פעולות אימון"
          className="absolute z-50"
          style={{
            top: 'calc(100% + 8px)',
            insetInlineEnd: 0,
            minWidth: 184,
            background: 'var(--fs-surface)',
            border: '1px solid var(--color-border)',
            borderRadius: 'var(--radius-2xl)',
            boxShadow: 'var(--elevation-3, 0 12px 32px rgba(0,0,0,0.18))',
            overflow: 'hidden',
          }}
        >
          {item(
            <BookOpen size={15} strokeWidth={2.2} aria-hidden="true" />,
            'מדריך תרגיל',
            onOpenTutorial
          )}
          {item(
            <Settings size={15} strokeWidth={2.2} aria-hidden="true" />,
            'הגדרות אימון',
            onOpenSettings
          )}
          {item(
            <Trash2 size={15} strokeWidth={2.25} aria-hidden="true" />,
            'ביטול אימון',
            onDiscard,
            true
          )}
        </div>
      )}
    </div>
  );
});

OverflowMenu.displayName = 'OverflowMenu';

// ============================================================
// MAIN HEADER
// ============================================================

const WorkoutHeader = memo<WorkoutHeaderProps>(
  ({
    startTimestamp,
    totalPausedTime,
    isPaused,
    onFinish,
    onDiscard,
    onOpenSettings,
    onOpenTutorial,
    onTogglePause,
    isSaving = false,
    restTimerActive = false,
    onStartRestTimer,
    showVolumePreview = false,
    totalVolume = 0,
    completedWorkingSets = 0,
    totalWorkingSets = 0,
    currentExerciseVolume = 0,
  }) => {
    const handleFinish = useCallback(() => {
      if (isSaving) return;
      triggerHaptic('success');
      onFinish();
    }, [onFinish, isSaving]);

    const handleDiscard = useCallback(() => {
      triggerHaptic('light');
      onDiscard();
    }, [onDiscard]);

    const handleStartRest = useCallback(() => {
      if (!onStartRestTimer) return;
      triggerHaptic('light');
      onStartRestTimer();
    }, [onStartRestTimer]);

    return (
      <header
        className="w-full"
        style={{
          background: 'color-mix(in srgb, var(--fs-bg) 88%, transparent)',
          backdropFilter: 'saturate(160%) blur(10px)',
          WebkitBackdropFilter: 'saturate(160%) blur(10px)',
          padding: '10px 16px',
          borderBottom: '1px solid var(--color-separator)',
          // backdrop-filter makes this header its own stacking context, so the
          // overflow menu's z-index is scoped INSIDE it — lifting the whole
          // header keeps its dropdown above the exercise card below.
          position: 'relative',
          zIndex: 30,
        }}
      >
        <div className="flex items-center justify-between w-full max-w-[1360px] mx-auto gap-2.5">
          {/* Start: Brand mark + live timer pill + concise status label */}
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className="fs-brand-icon"
              style={{
                width: 28,
                height: 28,
                borderRadius: '50%',
                border: '1.5px solid color-mix(in srgb, var(--fs-accent) 45%, var(--color-border))',
                background: `
                  radial-gradient(circle, var(--fs-accent) 0 28%, transparent 29%),
                  var(--fs-panel)
                `,
                flexShrink: 0,
              }}
              aria-hidden="true"
            />

            <MonoTimer
              startTimestamp={startTimestamp}
              totalPausedTime={totalPausedTime}
              isPaused={isPaused}
            />

            <span
              className="hidden sm:inline-block truncate"
              style={{
                fontFamily: 'var(--font-body)',
                fontWeight: 600,
                fontSize: 12.5,
                letterSpacing: '-0.01em',
                color: isPaused ? 'var(--fs-warn)' : 'var(--fs-muted)',
              }}
            >
              {isPaused ? 'אימון מושהה' : 'אימון פעיל'}
            </span>
          </div>

          {/* End: Manual Rest + Pause + Menu + Finish cluster (all 44x44px HIG targets) */}
          <div className="flex items-center gap-1.5 lg:gap-2">
            {!restTimerActive && onStartRestTimer && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  handleStartRest();
                }}
                aria-label="הפעלת טיימר מנוחה"
                title="הפעלת טיימר מנוחה"
                className="focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fs-accent)] focus-visible:ring-offset-1 transition-[background-color,transform] duration-150 hover:bg-[var(--fs-overlay-hover)] active:scale-95 motion-reduce:active:scale-100"
                style={{
                  width: 44,
                  height: 44,
                  minWidth: 44,
                  minHeight: 44,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  borderRadius: 9999,
                  background: 'var(--fs-surface-2)',
                  border: '1px solid var(--color-border)',
                  color: 'var(--fs-ink)',
                  cursor: 'pointer',
                }}
              >
                <Timer size={18} strokeWidth={2.2} aria-hidden="true" />
              </button>
            )}

            {onTogglePause && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onTogglePause();
                }}
                aria-label={isPaused ? 'המשך אימון' : 'השהיית אימון'}
                aria-pressed={isPaused}
                className="focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fs-accent)] focus-visible:ring-offset-1 transition-[background-color,transform] duration-150 hover:bg-[var(--fs-overlay-hover)] active:scale-95 motion-reduce:active:scale-100"
                style={{
                  width: 44,
                  height: 44,
                  minWidth: 44,
                  minHeight: 44,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  borderRadius: 9999,
                  background: isPaused ? 'var(--fs-warn)' : 'var(--fs-surface-2)',
                  border: isPaused ? 'none' : '1px solid var(--color-border)',
                  color: isPaused ? 'var(--color-ink-on-accent)' : 'var(--fs-ink)',
                  cursor: 'pointer',
                }}
              >
                {isPaused ? (
                  <Play size={18} strokeWidth={2.3} aria-hidden="true" />
                ) : (
                  <Pause size={18} strokeWidth={2.3} aria-hidden="true" />
                )}
              </button>
            )}

            <OverflowMenu
              onOpenSettings={onOpenSettings}
              onOpenTutorial={onOpenTutorial}
              onDiscard={handleDiscard}
            />

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                handleFinish();
              }}
              disabled={isSaving}
              aria-label={isSaving ? 'שומר את האימון' : 'סיום אימון'}
              aria-busy={isSaving}
              className="focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fs-accent)] focus-visible:ring-offset-1 disabled:cursor-not-allowed transition-[transform,filter,opacity] duration-150 hover:brightness-[0.97] active:scale-95 motion-reduce:active:scale-100 whitespace-nowrap lg:w-auto lg:px-4 lg:gap-2"
              style={{
                minWidth: 44,
                height: 44,
                minHeight: 44,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                borderRadius: 9999,
                background: 'var(--fs-accent)',
                border: 'none',
                color: 'var(--color-ink-on-accent)',
                fontFamily: 'var(--font-body)',
                fontSize: 13.5,
                fontWeight: 700,
                cursor: isSaving ? 'wait' : 'pointer',
                opacity: isSaving ? 0.6 : 1,
                boxShadow: '0 4px 14px color-mix(in srgb, var(--fs-accent) 30%, transparent)',
              }}
            >
              <Check size={18} strokeWidth={3} aria-hidden="true" />
              <span className="hidden lg:inline">{isSaving ? 'שומר…' : 'סיום אימון'}</span>
            </button>
          </div>
        </div>

        {/* Compact 1-line live mobile session telemetry strip (volume + working sets) */}
        {showVolumePreview && (
          <div
            className="lg:hidden flex items-center justify-between gap-3 mt-2 pt-1.5 text-xs"
            style={{
              borderTop: '0.5px solid var(--color-separator)',
              fontFamily: 'var(--font-body)',
              color: 'var(--fs-muted)',
            }}
            data-testid="mobile-live-telemetry"
          >
            <div className="flex items-center gap-2 min-w-0">
              <span>נפח אימון:</span>
              <span
                style={{
                  color: 'var(--fs-heading)',
                  fontFamily: 'var(--font-display)',
                  fontWeight: 700,
                }}
              >
                <span dir="ltr" className="kinetic-number">
                  {Math.round(totalVolume).toLocaleString()}
                </span>{' '}
                ק״ג
              </span>
              {currentExerciseVolume > 0 && currentExerciseVolume !== totalVolume && (
                <span className="truncate" style={{ color: 'var(--fs-muted)' }}>
                  (תרגיל:{' '}
                  <span dir="ltr" className="kinetic-number">
                    {Math.round(currentExerciseVolume).toLocaleString()}
                  </span>{' '}
                  ק״ג)
                </span>
              )}
            </div>
            <div className="shrink-0 flex items-center gap-1">
              <span>סטים:</span>
              <span
                dir="ltr"
                className="kinetic-number"
                style={{
                  color:
                    totalWorkingSets > 0 && completedWorkingSets >= totalWorkingSets
                      ? 'var(--fs-accent-text)'
                      : 'var(--fs-heading)',
                  fontWeight: 700,
                }}
              >
                {completedWorkingSets}/{totalWorkingSets}
              </span>
            </div>
          </div>
        )}
      </header>
    );
  }
);

WorkoutHeader.displayName = 'WorkoutHeader';

export default WorkoutHeader;
