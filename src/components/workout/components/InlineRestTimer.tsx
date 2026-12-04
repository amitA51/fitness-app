// InlineRestTimer - Fresh Steel compact rest timer
// Accent progress ring · surface-2 bg · compact layout
//
// Final-5s urgency: the ring thickens (7→9px), recolors to --fs-warn, pulses
// faster and gains a --fs-warn radial glow; heavy impact haptics fire at the
// 3/2/1 marks and a success haptic at 0. ALL escalation (pulse, glow, haptics)
// is gated by prefers-reduced-motion — when reduced, only the color and the
// number change, with no pulse, glow, or haptic escalation.

import { memo, useEffect, useRef, useState } from 'react';
import { useHapticFeedback } from '../../../hooks/useHapticFeedback';
import { triggerHaptic } from '../../../utils/haptics';
import { useWorkoutSettings } from '../hooks/useWorkoutSettings';
import { useRestTimer } from '../hooks/useWorkoutTimer';

interface InlineRestTimerProps {
  active: boolean;
  endTime: number | null;
  onSkip: () => void;
  onAddTime: (seconds: number) => void;
  nextSetHint?: string;
  /** Planned weight (kg) for the upcoming set — shown as a dir="ltr" chip. */
  nextSetWeight?: number;
  /** Planned reps for the upcoming set — shown as a dir="ltr" chip. */
  nextSetReps?: number;
  /** Freeze the countdown while the workout is paused. */
  isPaused?: boolean;
  /**
   * "התחל את הסט הבא": skip rest AND jump straight to entering the next set's
   * weight (removes the skip-then-find-input step). Falls back to onSkip when
   * not provided.
   */
  onStartNextSet?: () => void;
}

const usePrefersReducedMotion = (): boolean => {
  const [reduced, setReduced] = useState<boolean>(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return false;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const handler = (e: MediaQueryListEvent) => setReduced(e.matches);
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, []);

  return reduced;
};

const InlineRestTimer = memo<InlineRestTimerProps>(
  ({
    active,
    endTime,
    onSkip,
    onAddTime,
    nextSetHint,
    nextSetWeight = 0,
    nextSetReps = 0,
    isPaused = false,
    onStartNextSet,
  }) => {
    // Tap the ring to expand into a large glanceable countdown + bigger target
    // readout. Collapsed by default to keep the header compact.
    const [expanded, setExpanded] = useState(false);
    // Body for the screen-off rest-end notification: the next-set hint plus the
    // planned target (e.g. "הסט הבא · 02 · 60ק״ג × 8"). Falls back to the hint
    // alone, then a generic body inside the hook.
    const notifyBody = (() => {
      const parts: string[] = [];
      if (nextSetHint) parts.push(nextSetHint);
      const target = [
        nextSetWeight > 0 ? `${nextSetWeight}ק״ג` : '',
        nextSetReps > 0 ? `${nextSetReps}` : '',
      ]
        .filter(Boolean)
        .join(' × ');
      if (target) parts.push(target);
      return parts.length > 0 ? parts.join(' · ') : undefined;
    })();

    const { formatted, progress, timeLeft, totalTime } = useRestTimer(
      endTime,
      active,
      isPaused,
      notifyBody
    );
    const prefersReduced = usePrefersReducedMotion();
    const haptics = useHapticFeedback();
    // Audio cues honor voiceCountdownEnabled / countdownBeepEnabled inside these
    // helpers, so we can call them unconditionally and let settings gate output.
    const { announceCountdown, announceReady } = useWorkoutSettings();

    const isFinalCountdown = active && timeLeft <= 5 && timeLeft > 0;

    // Per-second escalation: heavy impact at the 3/2/1 marks, a success pulse at
    // 0. `timeLeft` is already whole seconds, so each change here IS a tick.
    //
    // NOT gated on prefers-reduced-motion: that preference is about visual
    // motion (vestibular comfort), not about tactile feedback. Suppressing the
    // countdown buzz for reduced-motion users removed the one cue that works
    // when the phone is on the floor and out of sight. The user-facing haptics
    // switch (useHapticFeedback → hapticsEnabled) remains the way to silence it.
    const lastSecondRef = useRef<number | null>(null);
    useEffect(() => {
      if (!active || isPaused) {
        lastSecondRef.current = null;
        return;
      }
      const sec = timeLeft;
      if (sec === lastSecondRef.current) return;
      const prev = lastSecondRef.current;
      lastSecondRef.current = sec;
      // Only react to a genuine downward tick (skip the initial mount seed and
      // any upward jump from +15s, which would otherwise misfire the buzz).
      if (prev === null || sec >= prev) return;
      if (sec === 3 || sec === 2 || sec === 1) {
        haptics.impact('heavy');
      } else if (sec === 0) {
        haptics.success();
      }
    }, [timeLeft, active, isPaused, haptics]);

    // ── COUNTDOWN AUDIO ───────────────────────────────────────────────────
    // Per-second beeps/voice as rest winds down, then a "get ready" cue exactly
    // when the timer hits 0 — i.e. precise audio right before the next set
    // begins. Independent of prefers-reduced-motion (it's audio, not motion) and
    // independent of the haptics effect so silencing one never mutes the other.
    // `timeLeft` is whole seconds, so each change fires exactly one cue.
    const lastAudioSecondRef = useRef<number | null>(null);
    useEffect(() => {
      if (!active || isPaused) {
        lastAudioSecondRef.current = null;
        return;
      }
      const sec = timeLeft;
      if (sec === lastAudioSecondRef.current) return;
      const prev = lastAudioSecondRef.current;
      lastAudioSecondRef.current = sec;
      // Only react to a genuine downward tick (skip mount seed + +15s jumps).
      if (prev === null || sec >= prev) return;
      if (sec > 0 && sec <= 10) {
        announceCountdown(sec, totalTime || sec);
      } else if (sec === 0) {
        announceReady();
      }
    }, [timeLeft, active, isPaused, totalTime, announceCountdown, announceReady]);

    // Desktop keyboard convenience while resting: +/= adds 15s, - subtracts 15s,
    // Escape skips rest (ignored when typing inside an input or when a dialog is open).
    useEffect(() => {
      if (!active || isPaused) return;
      const onKeyDown = (e: KeyboardEvent) => {
        if (e.ctrlKey || e.metaKey || e.altKey) return;
        const target = e.target as HTMLElement | null;
        const tag = target?.tagName?.toLowerCase();
        if (
          tag === 'input' ||
          tag === 'textarea' ||
          tag === 'select' ||
          target?.isContentEditable
        ) {
          return;
        }
        if (document.querySelector('[role="dialog"]')) return;
        if (e.key === '+' || e.key === '=') {
          e.preventDefault();
          onAddTime(15);
        } else if (e.key === '-') {
          e.preventDefault();
          onAddTime(-15);
        } else if (e.key === 'Escape') {
          e.preventDefault();
          onSkip();
        }
      };
      window.addEventListener('keydown', onKeyDown);
      return () => window.removeEventListener('keydown', onKeyDown);
    }, [active, isPaused, onAddTime, onSkip]);

    if (!active) return null;

    const size = 52;
    // Final-5s urgency thickens the ring (7→9px) so it reads at a glance.
    const stroke = isFinalCountdown ? 9 : 7;
    const radius = (size - stroke) / 2;
    const circumference = 2 * Math.PI * radius;
    const offset = circumference * (1 - Math.min(1, Math.max(0, progress / 100)));

    const handleAddTime = (seconds: number) => {
      triggerHaptic('light');
      onAddTime(seconds);
    };

    const handleSkip = () => {
      triggerHaptic('light');
      onSkip();
    };

    const handleToggleExpand = () => {
      triggerHaptic('light');
      setExpanded((prev) => !prev);
    };

    // "התחל את הסט הבא": skip rest and jump to entering the next set. Collapses
    // the panel first so the header is clean when the numpad/input takes focus.
    const handleStartNextSet = () => {
      triggerHaptic('medium');
      setExpanded(false);
      (onStartNextSet ?? onSkip)();
    };

    const hasTarget = nextSetWeight > 0 || nextSetReps > 0;

    return (
      <>
        <div
          role="status"
          aria-live="polite"
          aria-label="טיימר מנוחה"
          className="accent-glow"
          style={{
            padding: '10px 16px',
            background: isFinalCountdown
              ? 'linear-gradient(180deg, var(--fs-surface) 0%, color-mix(in srgb, var(--fs-warn) 10%, var(--fs-surface)) 100%)'
              : 'linear-gradient(180deg, var(--fs-surface) 0%, color-mix(in srgb, var(--fs-accent) 6%, var(--fs-surface)) 100%)',
            borderBottom: isFinalCountdown
              ? '2px solid var(--fs-warn)'
              : '1.5px solid color-mix(in srgb, var(--fs-accent) 45%, var(--color-border))',
            boxShadow:
              isFinalCountdown && !prefersReduced
                ? '0 4px 20px color-mix(in srgb, var(--fs-warn) 35%, transparent)'
                : 'var(--elevation-1)',
            transition: prefersReduced ? 'none' : 'background 0.3s ease, box-shadow 0.3s ease',
            flexShrink: 0,
          }}
        >
          <div
            className="max-w-[1360px] mx-auto w-full"
            style={{
              display: 'flex',
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 12,
            }}
          >
            <button
              type="button"
              onClick={handleToggleExpand}
              aria-expanded={expanded}
              aria-label={expanded ? 'כיווץ טיימר המנוחה' : 'הרחבת טיימר המנוחה'}
              className="focus-ring rounded-xl transition-transform duration-150 active:scale-[0.98]"
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 12,
                background: 'transparent',
                border: 'none',
                padding: '2px 4px',
                margin: 0,
                cursor: 'pointer',
                textAlign: 'start',
                font: 'inherit',
                color: 'inherit',
                minWidth: 0,
              }}
            >
              <svg
                width={size}
                height={size}
                viewBox={`0 0 ${size} ${size}`}
                style={{ transform: 'rotate(-90deg)', flexShrink: 0 }}
                aria-hidden="true"
              >
                <circle
                  className="ring-track"
                  cx={size / 2}
                  cy={size / 2}
                  r={radius}
                  fill="var(--fs-rubber)"
                  strokeWidth={stroke}
                />
                {/* Final-5s: ring recolors to --fs-warn (.warn) — NOT .signal, which
                  is reserved for PR celebration. Stroke also thickens (7→9px). */}
                <circle
                  className={`ring-progress${isFinalCountdown ? ' warn' : ''}`}
                  cx={size / 2}
                  cy={size / 2}
                  r={radius}
                  fill="none"
                  strokeWidth={stroke}
                  strokeDasharray={circumference}
                  strokeDashoffset={offset}
                  strokeLinecap="round"
                  style={{
                    transition: prefersReduced
                      ? 'none'
                      : 'stroke-dashoffset 1s linear, stroke 0.3s ease, stroke-width 0.3s ease',
                  }}
                />
              </svg>

              <div className="min-w-0">
                <div
                  dir="ltr"
                  style={{
                    fontFamily: 'var(--font-display)',
                    fontWeight: 700,
                    fontSize: 28,
                    lineHeight: 1,
                    color: isFinalCountdown ? 'var(--fs-warn)' : 'var(--fs-heading)',
                    fontVariantNumeric: 'tabular-nums',
                    letterSpacing: '-0.02em',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    transition: 'color 0.2s ease',
                  }}
                >
                  {isFinalCountdown && (
                    <span
                      className="breathing-dot warn"
                      aria-hidden="true"
                      style={{ animationDuration: prefersReduced ? undefined : '0.6s' }}
                    />
                  )}
                  {formatted}
                </div>
                <div
                  style={{
                    fontFamily: 'var(--font-body)',
                    fontSize: 12,
                    letterSpacing: '-0.01em',
                    color: 'var(--fs-accent-text)',
                    marginTop: 2,
                    fontWeight: 700,
                    display: 'flex',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    gap: 6,
                  }}
                >
                  <span>{nextSetHint || 'מנוחה'}</span>
                  {(nextSetWeight > 0 || nextSetReps > 0) && (
                    <span
                      dir="ltr"
                      className="px-2 py-0.5 rounded-full"
                      style={{
                        background: 'var(--fs-surface-2)',
                        color: 'var(--fs-heading)',
                        fontFamily: 'var(--font-mono)',
                        fontSize: 11,
                        fontWeight: 600,
                      }}
                    >
                      {nextSetWeight > 0 ? `${nextSetWeight} ק״ג` : ''}
                      {nextSetWeight > 0 && nextSetReps > 0 ? ' × ' : ''}
                      {nextSetReps > 0 ? `${nextSetReps}` : ''}
                    </span>
                  )}
                </div>
              </div>
            </button>

            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
              <button
                type="button"
                onPointerDown={(e) => {
                  e.preventDefault();
                  handleAddTime(-15);
                }}
                onClick={(e) => {
                  if (e.detail === 0) handleAddTime(-15);
                }}
                aria-label="הפחתת 15 שניות"
                className="focus-ring transition-[transform,background-color] duration-100 hover:bg-[var(--fs-overlay-hover)] active:scale-95"
                style={{
                  minWidth: 48,
                  minHeight: 42,
                  padding: '0 12px',
                  background: 'var(--fs-surface-2)',
                  color: 'var(--fs-ink)',
                  border: '1px solid var(--color-border)',
                  borderRadius: 9999,
                  fontFamily: 'var(--font-mono)',
                  fontSize: 11.5,
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                <span dir="ltr">-15s</span>
              </button>
              <button
                type="button"
                onPointerDown={(e) => {
                  e.preventDefault();
                  handleAddTime(15);
                }}
                onClick={(e) => {
                  if (e.detail === 0) handleAddTime(15);
                }}
                aria-label="הוספת 15 שניות"
                className="focus-ring transition-[transform,background-color] duration-100 hover:bg-[var(--fs-overlay-hover)] active:scale-95"
                style={{
                  minWidth: 48,
                  minHeight: 42,
                  padding: '0 12px',
                  background: 'var(--fs-surface-2)',
                  color: 'var(--fs-ink)',
                  border: '1px solid var(--color-border)',
                  borderRadius: 9999,
                  fontFamily: 'var(--font-mono)',
                  fontSize: 11.5,
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                <span dir="ltr">+15s</span>
              </button>
              <button
                type="button"
                onPointerDown={(e) => {
                  e.preventDefault();
                  handleSkip();
                }}
                onClick={(e) => {
                  if (e.detail === 0) handleSkip();
                }}
                aria-label="דילוג על המנוחה"
                className="focus-ring transition-[transform,filter] duration-100 hover:brightness-[0.97] active:scale-95"
                style={{
                  minWidth: 62,
                  minHeight: 42,
                  padding: '0 16px',
                  background: 'var(--fs-accent)',
                  color: 'var(--color-ink-on-accent)',
                  border: 'none',
                  borderRadius: 9999,
                  fontFamily: 'var(--font-body)',
                  fontSize: 13,
                  fontWeight: 700,
                  cursor: 'pointer',
                  boxShadow: '0 4px 12px color-mix(in srgb, var(--fs-accent) 26%, transparent)',
                }}
              >
                דילוג
              </button>
            </div>
          </div>
        </div>

        {/* Expanded glanceable panel — large countdown + big next-set target +
          a primary "start next set" affordance that skips rest and jumps to the
          weight input. Urgency stays on --fs-warn (no lime). */}
        {expanded && (
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: 14,
              padding: '20px 16px 22px',
              background: 'var(--fs-surface)',
              borderBottom:
                '1.5px solid color-mix(in srgb, var(--fs-accent) 45%, var(--color-border))',
              boxShadow: 'var(--shadow-card)',
            }}
          >
            <div
              dir="ltr"
              className="kinetic-number"
              style={{
                fontFamily: 'var(--font-display)',
                fontWeight: 700,
                fontSize: 72,
                lineHeight: 1,
                letterSpacing: '-0.026em',
                color: isFinalCountdown ? 'var(--fs-warn)' : 'var(--fs-heading)',
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              {formatted}
            </div>

            {hasTarget && (
              <div
                className="px-4 py-2 rounded-2xl"
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: 2,
                  background: 'var(--fs-surface-2)',
                  border: '1px solid var(--color-border)',
                }}
              >
                <span
                  style={{
                    fontFamily: 'var(--font-body)',
                    fontSize: 11.5,
                    fontWeight: 600,
                    color: 'var(--fs-muted)',
                  }}
                >
                  {nextSetHint || 'הסט הבא'}
                </span>
                <span
                  dir="ltr"
                  className="kinetic-number"
                  style={{
                    fontFamily: 'var(--font-display)',
                    fontWeight: 700,
                    fontSize: 22,
                    color: 'var(--fs-heading)',
                    fontVariantNumeric: 'tabular-nums',
                    letterSpacing: '-0.015em',
                  }}
                >
                  {nextSetWeight > 0 ? `${nextSetWeight} ק״ג` : ''}
                  {nextSetWeight > 0 && nextSetReps > 0 ? ' × ' : ''}
                  {nextSetReps > 0 ? `${nextSetReps}` : ''}
                </span>
              </div>
            )}

            {/* Quick preset pills (60/90/120/180s) for instant adjustment between heavy compounds */}
            <div className="flex items-center justify-center flex-wrap gap-2">
              {[60, 90, 120, 180].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => handleAddTime(preset - timeLeft)}
                  className="focus-ring px-3.5 py-1.5 rounded-full text-xs font-bold transition-[background-color,border-color,transform] duration-150 hover:border-[var(--fs-accent)] active:scale-95"
                  style={{
                    minHeight: 36,
                    background: 'var(--fs-surface-2)',
                    border: '1px solid var(--color-border)',
                    color: 'var(--fs-ink)',
                    fontFamily: 'var(--font-mono)',
                    cursor: 'pointer',
                  }}
                >
                  <span dir="ltr">{preset}s</span>
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={handleStartNextSet}
              className="focus-ring transition-[transform,filter] duration-150 hover:brightness-[0.97] active:scale-[0.98]"
              style={{
                width: '100%',
                maxWidth: 320,
                minHeight: 50,
                padding: '0 22px',
                background: 'var(--fs-accent)',
                color: 'var(--color-ink-on-accent)',
                border: 'none',
                borderRadius: 9999,
                fontFamily: 'var(--font-body)',
                fontWeight: 700,
                fontSize: 15,
                cursor: 'pointer',
                boxShadow: '0 6px 20px color-mix(in srgb, var(--fs-accent) 28%, transparent)',
              }}
            >
              התחלת הסט הבא
            </button>
          </div>
        )}
      </>
    );
  }
);

InlineRestTimer.displayName = 'InlineRestTimer';

export default InlineRestTimer;
