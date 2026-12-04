// WorkoutHeader - Fresh Steel Compact Appbar
// Brand icon (FS mark), workout name, settings/menu button, timer
// No AI Coach button

import { Check, MoreHorizontal, Pause, Play, Settings, Trash2 } from 'lucide-react';
import { memo, useCallback, useEffect, useRef, useState } from 'react';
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

  return (
    <div
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 6,
        background: 'color-mix(in srgb, var(--fs-accent) 10%, var(--fs-surface))',
        padding: '2px 12px 2px 10px',
        borderRadius: 9999,
        border: '1px solid color-mix(in srgb, var(--fs-accent) 20%, transparent)',
        direction: 'ltr',
        lineHeight: 1.2,
      }}
    >
      <span
        aria-hidden
        style={{
          width: 8,
          height: 8,
          borderRadius: '50%',
          // Paused: amber, static. Running: mint with the live pulse.
          background: isPaused ? 'var(--fs-warn)' : 'var(--fs-accent)',
          animation: isPaused ? 'none' : 'pulse-dot 2s infinite ease-in-out',
          flexShrink: 0,
        }}
      />
      <span
        className="tabular-nums kinetic-number"
        style={{
          fontFamily: 'var(--font-body)',
          fontSize: 22,
          fontWeight: 700,
          letterSpacing: '-0.02em',
          color: 'var(--fs-accent-2)',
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
      className="w-full flex items-center gap-3 px-4 py-3 active:bg-[var(--fs-surface-2)] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fs-accent)] focus-visible:ring-inset"
      style={{
        background: 'var(--fs-surface)',
        color: destructive ? 'var(--color-error)' : 'var(--fs-ink)',
        fontFamily: 'var(--font-body)',
        fontSize: 14,
        fontWeight: 500,
        letterSpacing: '-0.01em',
        borderBottom: '0.5px solid var(--color-separator)',
      }}
    >
      <span style={{ color: destructive ? 'var(--color-error)' : 'var(--fs-accent)' }}>{icon}</span>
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
        className="focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fs-accent)] focus-visible:ring-offset-1"
        style={{
          width: 42,
          height: 42,
          minWidth: 42,
          minHeight: 42,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          borderRadius: 9999,
          background: 'var(--fs-surface-2)',
          border: 'none',
          color: 'var(--fs-ink)',
          cursor: 'pointer',
        }}
      >
        <MoreHorizontal size={18} strokeWidth={2.25} />
      </button>
      {open && (
        <div
          role="menu"
          aria-label="פעולות אימון"
          className="absolute z-50"
          style={{
            top: 'calc(100% + 6px)',
            insetInlineEnd: 0,
            minWidth: 176,
            background: 'var(--fs-surface)',
            border: '1px solid color-mix(in srgb, var(--color-border) 90%, transparent)',
            borderRadius: 'var(--radius-2xl)',
            boxShadow: 'var(--elevation-3, 0 8px 28px rgba(0,0,0,0.12))',
            overflow: 'hidden',
          }}
        >
          {item(
            <svg
              width={14}
              height={14}
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              aria-hidden="true"
              strokeWidth={2}
            >
              <path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z" />
              <path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z" />
            </svg>,
            'מדריך',
            onOpenTutorial
          )}
          {item(<Settings size={14} strokeWidth={2} />, 'הגדרות', onOpenSettings)}
          {item(<Trash2 size={14} strokeWidth={2.25} />, 'ביטול אימון', onDiscard, true)}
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

    return (
      <header
        className="w-full"
        style={{
          background: 'color-mix(in srgb, var(--fs-bg) 82%, transparent)',
          backdropFilter: 'saturate(180%) blur(18px)',
          WebkitBackdropFilter: 'saturate(180%) blur(18px)',
          padding: '12px 16px',
          borderBottom: '0.5px solid var(--color-separator)',
          // backdrop-filter makes this header its own stacking context, so the
          // overflow menu's z-index is scoped INSIDE it — the exercise card, a
          // later sibling, painted straight over the open menu. Lifting the whole
          // header keeps its dropdown above the content below.
          position: 'relative',
          zIndex: 30,
        }}
      >
        <div className="flex items-center justify-between w-full max-w-[1360px] mx-auto gap-2">
          {/* Left: Brand icon + workout label */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
            <div
              className="fs-brand-icon"
              style={{
                width: 30,
                height: 30,
                borderRadius: '50%',
                border: '2px solid color-mix(in srgb, var(--fs-steel) 70%, transparent)',
                background: `
                  radial-gradient(circle, var(--fs-accent) 0 26%, transparent 27%),
                  var(--fs-primary)
                `,
                flexShrink: 0,
              }}
              aria-hidden
            />

            <div style={{ minWidth: 0 }}>
              <span
                style={{
                  fontFamily: 'var(--font-body)',
                  fontWeight: 600,
                  fontSize: 12,
                  letterSpacing: '-0.01em',
                  color: 'var(--fs-muted)',
                  lineHeight: 1.2,
                  display: 'block',
                  marginBottom: 4,
                }}
              >
                {isPaused ? 'אימון מושהה' : 'אימון פעיל'}
              </span>
              <MonoTimer
                startTimestamp={startTimestamp}
                totalPausedTime={totalPausedTime}
                isPaused={isPaused}
              />
            </div>
          </div>

          {/* Right: actions */}
          <div className="flex items-center gap-1.5 lg:gap-2">
            {onTogglePause && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onTogglePause();
                }}
                aria-label={isPaused ? 'המשך אימון' : 'השהיית אימון'}
                aria-pressed={isPaused}
                className="focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fs-accent)] focus-visible:ring-offset-1"
                style={{
                  width: 42,
                  height: 42,
                  minWidth: 42,
                  minHeight: 42,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  borderRadius: 9999,
                  background: isPaused ? 'var(--fs-warn)' : 'var(--fs-surface-2)',
                  border: 'none',
                  color: isPaused ? 'var(--color-ink-on-accent)' : 'var(--fs-ink)',
                  cursor: 'pointer',
                }}
              >
                {isPaused ? (
                  <Play size={18} strokeWidth={2.25} />
                ) : (
                  <Pause size={18} strokeWidth={2.25} />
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
              className="focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fs-accent)] focus-visible:ring-offset-1 disabled:cursor-not-allowed lg:w-auto lg:px-4 lg:gap-2"
              style={{
                minWidth: 42,
                height: 42,
                minHeight: 42,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                borderRadius: 9999,
                background: 'var(--fs-accent)',
                border: 'none',
                color: 'var(--color-ink-on-accent)',
                fontFamily: 'var(--font-body)',
                fontSize: 14,
                fontWeight: 700,
                cursor: isSaving ? 'wait' : 'pointer',
                opacity: isSaving ? 0.6 : 1,
                boxShadow: '0 4px 14px color-mix(in srgb, var(--fs-accent) 28%, transparent)',
              }}
            >
              <Check size={18} strokeWidth={3} aria-hidden="true" />
              <span className="hidden lg:inline">{isSaving ? 'שומר…' : 'סיום אימון'}</span>
            </button>
          </div>
        </div>
      </header>
    );
  }
);

WorkoutHeader.displayName = 'WorkoutHeader';

export default WorkoutHeader;
