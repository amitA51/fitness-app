// InlineRestTimer - Fresh Steel compact rest timer
// Accent progress ring · surface-2 bg · compact layout
//
// Final-5s urgency: the ring thickens (7→9px), recolors to --fs-warn, pulses
// faster and gains a --fs-warn radial glow; heavy impact haptics fire at the
// 3/2/1 marks (rest-end audio/haptics at 0 are owned by WorkoutProvider). ALL
// escalation (pulse, glow, haptics) is gated by prefers-reduced-motion — when
// reduced, only the color and the number change, with no pulse, glow, or haptic
// escalation.

import { ChevronDown, Link2 } from 'lucide-react';
import { memo, useEffect, useRef, useState } from 'react';
import { useHapticFeedback } from '../../../hooks/useHapticFeedback';
import { triggerHaptic } from '../../../utils/haptics';
import { useWorkoutSettings } from '../hooks/useWorkoutSettings';
import { useRestTimer } from '../hooks/useWorkoutTimer';

const REST_PRESETS_SEC = [45, 60, 90, 120, 180, 300] as const;

const QUICK_RIR_OPTIONS = [
  { rir: '3', rpe: 7, label: 'RIR 3', ariaLabel: 'דירוג מאמץ לסט האחרון: 3 במאגר (RPE 7)' },
  { rir: '2', rpe: 8, label: 'RIR 2', ariaLabel: 'דירוג מאמץ לסט האחרון: 2 במאגר (RPE 8)' },
  { rir: '1', rpe: 9, label: 'RIR 1', ariaLabel: 'דירוג מאמץ לסט האחרון: 1 במאגר (RPE 9)' },
  { rir: '0', rpe: 10, label: 'RIR 0', ariaLabel: 'דירוג מאמץ לסט האחרון: כשל (RPE 10)' },
] as const;

function formatPresetLabel(seconds: number): { num: string; unit: string } {
  if (seconds >= 60 && seconds % 60 === 0) {
    return { num: String(seconds / 60), unit: 'דק׳' };
  }
  return { num: String(seconds), unit: 'שנ׳' };
}

interface InlineRestTimerProps {
  active: boolean;
  endTime: number | null;
  /** Configured total rest duration (seconds) from reducer state so +/-15s keeps ring progress accurate. */
  totalTime?: number;
  onSkip: () => void;
  onAddTime: (seconds: number) => void;
  /** Direct SET_REST_TIME dispatch for preset pills (45/60/90/120/180/300s). */
  onSetRestTime?: (seconds: number) => void;
  nextSetHint?: string;
  /** Planned weight (kg) for the upcoming set — shown as a dir="ltr" chip. */
  nextSetWeight?: number;
  /** Planned reps for the upcoming set — shown as a dir="ltr" chip. */
  nextSetReps?: number;
  /** Next exercise name when inside a superset/circuit. */
  supersetNextExerciseName?: string;
  /** Current RPE value on the most recently completed set (highlights active RIR quick-rate pill). */
  lastCompletedSetRpe?: number | null;
  /** 1-tap post-set RPE/RIR patch for the just-completed set during rest. */
  onRateLastSet?: (rpe: number | null) => void;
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
    totalTime: configuredTotalTime,
    onSkip,
    onAddTime,
    onSetRestTime,
    nextSetHint,
    nextSetWeight = 0,
    nextSetReps = 0,
    supersetNextExerciseName,
    lastCompletedSetRpe,
    onRateLastSet,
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
      if (supersetNextExerciseName) {
        parts.push(`הבא בסופרסט: ${supersetNextExerciseName}`);
      } else if (nextSetHint) {
        parts.push(nextSetHint);
      }
      const target = [
        nextSetWeight > 0 ? `${nextSetWeight} ק״ג` : '',
        nextSetReps > 0 ? `${nextSetReps}` : '',
      ]
        .filter(Boolean)
        .join(' × ');
      if (target) parts.push(target);
      return parts.length > 0 ? parts.join(' · ') : undefined;
    })();

    const {
      formatted,
      progress: hookProgress,
      timeLeft,
      totalTime: hookTotalTime,
    } = useRestTimer(endTime, active, isPaused, notifyBody, configuredTotalTime);

    // Keep ring total accurate across +/-15s taps by honoring reducer totalTime
    // rather than resetting the ring to 0% whenever endTime changes.
    const effectiveTotalTime = Math.max(configuredTotalTime ?? 0, hookTotalTime, timeLeft);
    const progress =
      effectiveTotalTime > 0
        ? Math.min(100, Math.max(0, ((effectiveTotalTime - timeLeft) / effectiveTotalTime) * 100))
        : hookProgress;

    const prefersReduced = usePrefersReducedMotion();
    const haptics = useHapticFeedback();
    // Audio cues honor voiceCountdownEnabled / countdownBeepEnabled inside these
    // helpers, so we can call them unconditionally and let settings gate output.
    const { announceCountdown, announceReady, get } = useWorkoutSettings();

    const isFinalCountdown = active && timeLeft <= 5 && timeLeft > 0;

    // Per-second escalation: heavy impact at the 3/2/1 marks.
    // Rest-end (sec === 0) vibration & sound are owned solely by WorkoutProvider
    // (REST_END) so foreground completion never double-buzzes or double-beeps.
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
      }
    }, [timeLeft, active, isPaused, haptics]);

    // ── COUNTDOWN AUDIO ───────────────────────────────────────────────────
    // Per-second beeps/voice for 10..1s. At sec === 0, ONLY fire spoken voice
    // when voiceCountdownEnabled is explicitly on — never audioBeep.playReady(),
    // because WorkoutProvider plays the canonical rest-end sound once.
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
        announceCountdown(sec, effectiveTotalTime || sec);
      } else if (sec === 0 && get('voiceCountdownEnabled')) {
        announceReady();
      }
    }, [timeLeft, active, isPaused, effectiveTotalTime, announceCountdown, announceReady, get]);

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

    const handleSelectPreset = (seconds: number) => {
      triggerHaptic('light');
      if (onSetRestTime) {
        onSetRestTime(seconds);
      } else {
        onAddTime(seconds - timeLeft);
      }
    };

    const handleRateClick = (rpe: number) => {
      if (!onRateLastSet) return;
      haptics.selection();
      onRateLastSet(lastCompletedSetRpe === rpe ? null : rpe);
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
                <div className="flex items-center gap-1.5">
                  <div
                    dir="ltr"
                    className="kinetic-number"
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
                  <ChevronDown
                    size={16}
                    strokeWidth={2.5}
                    aria-hidden="true"
                    style={{
                      color: 'var(--fs-muted)',
                      transform: expanded ? 'rotate(180deg)' : 'rotate(0deg)',
                      transition: prefersReduced ? 'none' : 'transform 200ms ease',
                      flexShrink: 0,
                    }}
                  />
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
                  {supersetNextExerciseName ? (
                    <span className="inline-flex items-center gap-1 truncate max-w-[200px]">
                      <Link2
                        size={12}
                        strokeWidth={2.5}
                        aria-hidden="true"
                        style={{ flexShrink: 0 }}
                      />
                      <span className="truncate">הבא בסופרסט: {supersetNextExerciseName}</span>
                    </span>
                  ) : (
                    <span>{nextSetHint || 'מנוחה'}</span>
                  )}
                  {(nextSetWeight > 0 || nextSetReps > 0) && (
                    <span
                      className="px-2 py-0.5 rounded-full inline-flex items-center gap-1"
                      style={{
                        background: 'var(--fs-surface-2)',
                        color: 'var(--fs-heading)',
                        fontFamily: 'var(--font-body)',
                        fontSize: 11,
                        fontWeight: 600,
                      }}
                    >
                      {nextSetWeight > 0 && (
                        <>
                          <span dir="ltr" className="kinetic-number">
                            {nextSetWeight}
                          </span>{' '}
                          ק״ג
                        </>
                      )}
                      {nextSetWeight > 0 && nextSetReps > 0 ? ' × ' : ''}
                      {nextSetReps > 0 && (
                        <span dir="ltr" className="kinetic-number">
                          {nextSetReps}
                        </span>
                      )}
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
                  minHeight: 44,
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
                <span dir="ltr">-15</span>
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
                  minHeight: 44,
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
                <span dir="ltr">+15</span>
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
                  minHeight: 44,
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

          {/* Zero-detour post-set RPE / RIR quick-rate strip */}
          {onRateLastSet && (
            <div
              className="max-w-[1360px] mx-auto w-full flex items-center justify-between gap-2 mt-2 pt-2"
              style={{ borderTop: '0.5px solid var(--color-separator)' }}
              role="group"
              aria-label="דירוג מאמץ מהיר לסט שהסתיים"
            >
              <span
                style={{
                  fontFamily: 'var(--font-body)',
                  fontSize: 11.5,
                  fontWeight: 600,
                  color: 'var(--fs-muted)',
                  whiteSpace: 'nowrap',
                }}
              >
                מאמץ הסט:
              </span>
              <div className="flex items-center gap-1.5 flex-1 justify-end">
                {QUICK_RIR_OPTIONS.map((opt) => {
                  const selected = lastCompletedSetRpe === opt.rpe;
                  return (
                    <button
                      key={opt.rpe}
                      type="button"
                      onClick={() => handleRateClick(opt.rpe)}
                      aria-pressed={selected}
                      aria-label={opt.ariaLabel}
                      className="focus-ring transition-[background-color,color,border-color,transform] duration-100 active:scale-95"
                      style={{
                        minHeight: 44,
                        minWidth: 44,
                        marginBlock: -6,
                        padding: '6px 2px',
                        background: 'transparent',
                        border: 'none',
                        cursor: 'pointer',
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      <span
                        dir="ltr"
                        className="kinetic-number"
                        style={{
                          padding: '4px 10px',
                          borderRadius: 9999,
                          background: selected ? 'var(--fs-accent)' : 'var(--fs-surface-2)',
                          color: selected ? 'var(--color-ink-on-accent)' : 'var(--fs-ink)',
                          border: selected
                            ? '1px solid var(--fs-accent)'
                            : '1px solid var(--color-border)',
                          fontFamily: 'var(--font-body)',
                          fontSize: 11.5,
                          fontWeight: 700,
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {opt.label}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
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

            {(hasTarget || supersetNextExerciseName) && (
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
                    fontSize: 12,
                    fontWeight: 600,
                    color: supersetNextExerciseName ? 'var(--fs-accent-text)' : 'var(--fs-muted)',
                  }}
                >
                  {supersetNextExerciseName
                    ? `הבא בסופרסט: ${supersetNextExerciseName}`
                    : nextSetHint || 'הסט הבא'}
                </span>
                {hasTarget && (
                  <span
                    style={{
                      fontFamily: 'var(--font-display)',
                      fontWeight: 700,
                      fontSize: 22,
                      color: 'var(--fs-heading)',
                      fontVariantNumeric: 'tabular-nums',
                      letterSpacing: '-0.015em',
                    }}
                  >
                    {nextSetWeight > 0 && (
                      <>
                        <span dir="ltr" className="kinetic-number">
                          {nextSetWeight}
                        </span>{' '}
                        ק״ג
                      </>
                    )}
                    {nextSetWeight > 0 && nextSetReps > 0 ? ' × ' : ''}
                    {nextSetReps > 0 && (
                      <span dir="ltr" className="kinetic-number">
                        {nextSetReps}
                      </span>
                    )}
                  </span>
                )}
              </div>
            )}

            {/* +/-30s fine adjustments + direct SET_REST_TIME presets (45s–300s) */}
            <div className="flex items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => handleAddTime(-30)}
                aria-label="הפחתת 30 שניות"
                className="focus-ring px-3.5 rounded-full text-xs font-bold transition-[background-color,border-color,transform] duration-150 hover:border-[var(--fs-accent)] active:scale-95"
                style={{
                  minHeight: 44,
                  background: 'var(--fs-surface-2)',
                  border: '1px solid var(--color-border)',
                  color: 'var(--fs-ink)',
                  fontFamily: 'var(--font-body)',
                  cursor: 'pointer',
                }}
              >
                <span dir="ltr" className="kinetic-number">
                  -30
                </span>{' '}
                שנ׳
              </button>
              <button
                type="button"
                onClick={() => handleAddTime(30)}
                aria-label="הוספת 30 שניות"
                className="focus-ring px-3.5 rounded-full text-xs font-bold transition-[background-color,border-color,transform] duration-150 hover:border-[var(--fs-accent)] active:scale-95"
                style={{
                  minHeight: 44,
                  background: 'var(--fs-surface-2)',
                  border: '1px solid var(--color-border)',
                  color: 'var(--fs-ink)',
                  fontFamily: 'var(--font-body)',
                  cursor: 'pointer',
                }}
              >
                <span dir="ltr" className="kinetic-number">
                  +30
                </span>{' '}
                שנ׳
              </button>
            </div>

            {/* Quick preset pills (45/60/90/120/180/300s) wired directly to SET_REST_TIME */}
            <div className="flex items-center justify-center flex-wrap gap-2">
              {REST_PRESETS_SEC.map((preset) => {
                const { num, unit } = formatPresetLabel(preset);
                const isActivePreset = configuredTotalTime === preset;
                return (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => handleSelectPreset(preset)}
                    aria-pressed={isActivePreset}
                    className="focus-ring px-3.5 rounded-full text-xs font-bold transition-[background-color,border-color,transform] duration-150 hover:border-[var(--fs-accent)] active:scale-95"
                    style={{
                      minHeight: 44,
                      background: isActivePreset
                        ? 'color-mix(in srgb, var(--fs-accent) 18%, var(--fs-surface))'
                        : 'var(--fs-surface-2)',
                      border: isActivePreset
                        ? '1px solid var(--fs-accent)'
                        : '1px solid var(--color-border)',
                      color: isActivePreset ? 'var(--fs-accent-text)' : 'var(--fs-ink)',
                      fontFamily: 'var(--font-body)',
                      cursor: 'pointer',
                    }}
                  >
                    <span dir="ltr" className="kinetic-number">
                      {num}
                    </span>{' '}
                    {unit}
                  </button>
                );
              })}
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
