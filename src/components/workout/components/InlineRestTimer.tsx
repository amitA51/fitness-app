// InlineRestTimer - Warm Copper Atmospheric Segmented-Arc Rest Card
// Segmented radial tick countdown arc with flanking -15/+15 circular buttons,
// live 3-col telemetry tray (Volume | Sets | Next), 1-tap post-set RIR quick-rate,
// and final-5s visual + audio/haptic urgency escalation respecting prefers-reduced-motion.

import { m } from 'framer-motion';
import { ChevronDown, Link2, Pause, Play } from 'lucide-react';
import { memo, useEffect, useId, useRef, useState } from 'react';
import { useHapticFeedback } from '../../../hooks/useHapticFeedback';
import { useReducedMotion } from '../../../hooks/useReducedMotion';
import { triggerHaptic } from '../../../utils/haptics';
import { SplitFlapDigits } from '../../ui/SplitFlapDigits';
import { useWorkoutSettings } from '../hooks/useWorkoutSettings';
import { formatTime, useRestTimer } from '../hooks/useWorkoutTimer';

const REST_PRESETS_SEC = [45, 60, 90, 120, 180, 300] as const;

const QUICK_RIR_OPTIONS = [
  { rir: '3', rpe: 7, label: 'RIR 3', ariaLabel: 'דירוג מאמץ לסט האחרון: 3 במאגר (RPE 7)' },
  { rir: '2', rpe: 8, label: 'RIR 2', ariaLabel: 'דירוג מאמץ לסט האחרון: 2 במאגר (RPE 8)' },
  { rir: '1', rpe: 9, label: 'RIR 1', ariaLabel: 'דירוג מאמץ לסט האחרון: 1 במאגר (RPE 9)' },
  { rir: '0', rpe: 10, label: 'RIR 0', ariaLabel: 'דירוג מאמץ לסט האחרון: כשל (RPE 10)' },
] as const;

// Radial arc geometry matching SegmentedArcGauge (compact variant)
const ARC_WIDTH = 264;
const ARC_HEIGHT = 136;
const ARC_CX = ARC_WIDTH / 2;
const ARC_CY = 116;
const ARC_INNER_R = 70;
const ARC_OUTER_R = 92;
const ARC_MID_R = (ARC_INNER_R + ARC_OUTER_R) / 2;
const ARC_HALO_R = ARC_OUTER_R + 7;
const ARC_TICK_COUNT = 36;
const ARC_START_DEG = 178;
const ARC_END_DEG = 362;
const ARC_SWEEP_DEG = ARC_END_DEG - ARC_START_DEG;

function degToRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

function buildArcPath(cx: number, cy: number, r: number, startDeg: number, endDeg: number): string {
  const s = degToRad(startDeg);
  const e = degToRad(endDeg);
  const x1 = cx + Math.cos(s) * r;
  const y1 = cy + Math.sin(s) * r;
  const x2 = cx + Math.cos(e) * r;
  const y2 = cy + Math.sin(e) * r;
  const largeArc = endDeg - startDeg > 180 ? 1 : 0;
  return `M ${x1.toFixed(2)} ${y1.toFixed(2)} A ${r} ${r} 0 ${largeArc} 1 ${x2.toFixed(2)} ${y2.toFixed(2)}`;
}

const HALO_ARC_PATH = buildArcPath(ARC_CX, ARC_CY, ARC_HALO_R, ARC_START_DEG, ARC_END_DEG);

function formatPresetLabel(seconds: number): { num: string; unit: string } {
  if (seconds >= 60 && seconds % 60 === 0) {
    return { num: String(seconds / 60), unit: 'דק׳' };
  }
  return { num: String(seconds), unit: 'שנ׳' };
}

export interface InlineRestTimerProps {
  active: boolean;
  endTime: number | null;
  totalTime?: number;
  onSkip: () => void;
  onAddTime: (seconds: number) => void;
  onSetRestTime?: (seconds: number) => void;
  nextSetHint?: string;
  nextSetWeight?: number;
  nextSetReps?: number;
  supersetNextExerciseName?: string;
  lastCompletedSetRpe?: number | null;
  onRateLastSet?: (rpe: number | null) => void;
  isPaused?: boolean;
  onTogglePause?: () => void;
  onStartNextSet?: () => void;
  /** Live workout telemetry rendered inside the recessed 3-col tray. */
  totalVolume?: number;
  completedWorkingSets?: number;
  totalWorkingSets?: number;
}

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
    onTogglePause,
    onStartNextSet,
    totalVolume = 0,
    completedWorkingSets = 0,
    totalWorkingSets = 0,
  }) => {
    const [expanded, setExpanded] = useState(false);
    const orbFilterId = useId();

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
      timeLeft,
      totalTime: hookTotalTime,
    } = useRestTimer(endTime, active, isPaused, notifyBody, configuredTotalTime);

    const effectiveTotalTime = Math.max(configuredTotalTime ?? 0, hookTotalTime, timeLeft, 1);
    const remainingPct = Math.min(100, Math.max(0, (timeLeft / effectiveTotalTime) * 100));

    const prefersReduced = useReducedMotion();
    const haptics = useHapticFeedback();
    const { announceCountdown, announceReady, get } = useWorkoutSettings();

    const isFinalCountdown = active && timeLeft <= 5 && timeLeft > 0;
    const isUrgentMotion = isFinalCountdown && !isPaused && !prefersReduced;

    // Final-5s urgency haptics: warning tap on entry at 5s, heavy impact at 3 / 2 / 1.
    // Rest-end (0s) vibration & sound are owned solely by WorkoutProvider (REST_END).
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
      if (prev === null || sec >= prev) return;
      if (sec === 5) {
        haptics.warning();
      } else if (sec === 3 || sec === 2 || sec === 1) {
        haptics.impact('heavy');
      }
    }, [timeLeft, active, isPaused, haptics]);

    // Countdown audio cues (beeps / voice at 10..1s, spoken ready at 0s if voice enabled)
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
      if (prev === null || sec >= prev) return;
      if (sec > 0 && sec <= 10) {
        announceCountdown(sec, effectiveTotalTime || sec);
      } else if (sec === 0 && get('voiceCountdownEnabled')) {
        announceReady();
      }
    }, [timeLeft, active, isPaused, effectiveTotalTime, announceCountdown, announceReady, get]);

    // Desktop keyboard shortcuts (+ / - / Escape)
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

    const handleStartNextSet = () => {
      triggerHaptic('medium');
      setExpanded(false);
      (onStartNextSet ?? onSkip)();
    };

    const hasTarget = nextSetWeight > 0 || nextSetReps > 0;

    // Arc tick computation
    const exactLit = (remainingPct / 100) * ARC_TICK_COUNT;
    const orbAngle = ARC_START_DEG + (remainingPct / 100) * ARC_SWEEP_DEG;
    const orbRad = degToRad(orbAngle);
    const orbX = ARC_CX + Math.cos(orbRad) * ARC_MID_R;
    const orbY = ARC_CY + Math.sin(orbRad) * ARC_MID_R;
    const activeStrokeColor = isFinalCountdown ? 'var(--fs-warn)' : 'var(--atmo-accent)';
    const tickStrokeWidth = isFinalCountdown ? 4.5 : 3.5;

    const milestoneAnnouncement = isPaused
      ? 'טיימר המנוחה מושהה'
      : isFinalCountdown
        ? 'חמש שניות לסיום המנוחה'
        : '';

    return (
      <section aria-label="טיימר מנוחה" className="px-3.5 pt-2.5 pb-1 flex-shrink-0">
        {/* Polite milestone-only announcement (avoids per-second screen reader spam) */}
        <span className="sr-only" aria-live="polite" aria-atomic="true">
          {milestoneAnnouncement}
        </span>

        <div
          data-atmo="strength"
          data-urgency={isFinalCountdown ? 'final' : undefined}
          className="atmo-hero-card max-w-[1360px] mx-auto w-full"
          style={{
            padding: '13px 14px 12px',
            borderRadius: 24,
            border: isFinalCountdown ? '2px solid var(--fs-warn)' : undefined,
            backgroundImage: isFinalCountdown
              ? 'radial-gradient(ellipse 92% 72% at 50% 18%, color-mix(in srgb, var(--fs-warn) 24%, transparent) 0%, color-mix(in srgb, var(--fs-warn) 8%, transparent) 55%, transparent 82%)'
              : undefined,
            boxShadow: isUrgentMotion
              ? '0 0 28px color-mix(in srgb, var(--fs-warn) 38%, transparent)'
              : undefined,
            transition: prefersReduced
              ? 'none'
              : 'border-color 240ms ease, box-shadow 240ms ease, background-image 240ms ease',
          }}
        >
          {/* Top bar: Rest status pill (start) + Pause / Presets toggle / Skip (end) */}
          <div className="flex items-center justify-between gap-2 mb-0.5">
            <span
              className="atmo-pill"
              style={{
                padding: '5px 11px',
                fontSize: 11.5,
                ...(isFinalCountdown
                  ? {
                      background: 'color-mix(in srgb, var(--fs-warn) 18%, var(--fs-surface))',
                      borderColor: 'var(--fs-warn)',
                      color: 'var(--fs-ink)',
                    }
                  : {}),
              }}
            >
              {supersetNextExerciseName ? (
                <>
                  <Link2 size={12} aria-hidden="true" />
                  <span className="truncate max-w-[140px]">
                    הבא בסופרסט: {supersetNextExerciseName}
                  </span>
                </>
              ) : isPaused ? (
                'מנוחה מושהית'
              ) : isFinalCountdown ? (
                'מתכוננים לסט'
              ) : (
                'מנוחה'
              )}
            </span>

            <div className="flex items-center gap-1.5">
              {onTogglePause && (
                <button
                  type="button"
                  onClick={onTogglePause}
                  aria-pressed={isPaused}
                  aria-label={isPaused ? 'המשך מנוחה' : 'השהיית מנוחה'}
                  className="focus-ring inline-flex items-center justify-center rounded-full transition-transform active:scale-95 motion-reduce:active:scale-100"
                  style={{
                    minWidth: 44,
                    minHeight: 44,
                    background: isPaused ? 'var(--fs-warn)' : 'var(--atmo-control-bg)',
                    border: isPaused ? 'none' : '1px solid var(--atmo-control-border)',
                    color: isPaused ? 'var(--color-ink-on-accent)' : 'var(--fs-ink)',
                    cursor: 'pointer',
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
                onClick={() => {
                  triggerHaptic('light');
                  setExpanded((prev) => !prev);
                }}
                aria-expanded={expanded}
                aria-label={expanded ? 'הסתרת זמני מנוחה מהירים' : 'זמני מנוחה מהירים'}
                className="focus-ring inline-flex items-center justify-center gap-1 px-3 rounded-full text-xs font-semibold whitespace-nowrap transition-transform active:scale-95 motion-reduce:active:scale-100"
                style={{
                  minWidth: 44,
                  minHeight: 44,
                  background: 'var(--atmo-control-bg)',
                  border: '1px solid var(--atmo-control-border)',
                  color: 'var(--atmo-text)',
                  cursor: 'pointer',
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
                  handleSkip();
                }}
                onClick={(e) => {
                  if (e.detail === 0) handleSkip();
                }}
                aria-label="דילוג על המנוחה"
                className="focus-ring inline-flex items-center justify-center px-4 rounded-full text-xs font-bold whitespace-nowrap transition-transform active:scale-95 motion-reduce:active:scale-100"
                style={{
                  minWidth: 44,
                  minHeight: 44,
                  background: 'var(--atmo-cta-bg)',
                  color: 'var(--atmo-cta-text)',
                  border: 'none',
                  cursor: 'pointer',
                }}
              >
                דילוג
              </button>
            </div>
          </div>

          {/* Center Segmented Radial Rest Arc (SVG is aria-hidden; controls are clean siblings, no role="img") */}
          <div
            dir="ltr"
            className="relative flex items-center justify-center w-full mx-auto select-none"
            style={{ maxWidth: 320, minHeight: ARC_HEIGHT, paddingBlock: 2 }}
          >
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
              className="atmo-dial-btn focus-ring"
              style={{
                position: 'absolute',
                insetInlineStart: 2,
                insetBlockEnd: 10,
                zIndex: 3,
                minWidth: 44,
                minHeight: 44,
              }}
            >
              <span dir="ltr" className="kinetic-number">
                -15
              </span>
            </button>

            <svg
              width="100%"
              height={ARC_HEIGHT}
              viewBox={`0 0 ${ARC_WIDTH} ${ARC_HEIGHT}`}
              aria-hidden="true"
              style={{ maxWidth: ARC_WIDTH, overflow: 'visible', display: 'block' }}
            >
              <defs>
                <filter id={orbFilterId} x="-60%" y="-60%" width="220%" height="220%">
                  <feGaussianBlur stdDeviation="5.5" result="blur" />
                  <feMerge>
                    <feMergeNode in="blur" />
                    <feMergeNode in="SourceGraphic" />
                  </feMerge>
                </filter>
              </defs>

              {/* Final-5s urgency pulsing outer halo ring (static omitted when reduced-motion) */}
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

              {Array.from({ length: ARC_TICK_COUNT }, (_, i) => {
                const frac = ARC_TICK_COUNT > 1 ? i / (ARC_TICK_COUNT - 1) : 0;
                const deg = ARC_START_DEG + frac * ARC_SWEEP_DEG;
                const rad = degToRad(deg);
                const x1 = ARC_CX + Math.cos(rad) * ARC_INNER_R;
                const y1 = ARC_CY + Math.sin(rad) * ARC_INNER_R;
                const x2 = ARC_CX + Math.cos(rad) * ARC_OUTER_R;
                const y2 = ARC_CY + Math.sin(rad) * ARC_OUTER_R;

                const isLit = i + 0.35 <= exactLit;
                const litPos = exactLit > 0 ? Math.min(1, i / Math.max(1, exactLit)) : 0;
                const litOpacity = 0.45 + litPos * 0.55;

                return (
                  <line
                    // biome-ignore lint/suspicious/noArrayIndexKey: fixed angular geometry index
                    key={i}
                    x1={x1}
                    y1={y1}
                    x2={x2}
                    y2={y2}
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
              className="atmo-dial-btn focus-ring"
              style={{
                position: 'absolute',
                insetInlineEnd: 2,
                insetBlockEnd: 10,
                zIndex: 3,
                minWidth: 44,
                minHeight: 44,
              }}
            >
              <span dir="ltr" className="kinetic-number">
                +15
              </span>
            </button>

            {/* Center timer readout with clean role="timer" + aria-live="off" */}
            <div
              role="timer"
              aria-live="off"
              aria-label={`זמן מנוחה נותר ${formatted} מתוך ${formatTime(effectiveTotalTime)}`}
              style={{
                position: 'absolute',
                insetInline: 48,
                insetBlockEnd: 10,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'flex-end',
                textAlign: 'center',
                pointerEvents: 'none',
              }}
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
                style={{
                  marginTop: 5,
                  fontFamily: 'var(--font-body)',
                  fontSize: 12.5,
                  fontWeight: 500,
                  color: 'var(--fs-muted)',
                  lineHeight: 1.25,
                  maxWidth: 164,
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

          {/* Recessed 3-Column Live Session Telemetry Tray */}
          <div className="atmo-kpi-tray mt-2">
            <div className="atmo-kpi-cell" style={{ padding: '9px 10px' }}>
              <span style={{ fontSize: 11, fontWeight: 600, color: 'var(--fs-muted)' }}>נפח</span>
              <div className="flex items-baseline gap-1">
                <span
                  dir="ltr"
                  className="kinetic-number"
                  style={{
                    fontFamily: 'var(--font-display)',
                    fontWeight: 700,
                    fontSize: 16,
                    color: 'var(--fs-ink)',
                  }}
                >
                  {Math.round(totalVolume).toLocaleString()}
                </span>
                <span style={{ fontSize: 10.5, color: 'var(--fs-muted)' }}>ק״ג</span>
              </div>
            </div>

            <div className="atmo-kpi-cell" style={{ padding: '9px 10px' }}>
              <span style={{ fontSize: 11, fontWeight: 600, color: 'var(--fs-muted)' }}>סטים</span>
              <div className="flex items-baseline gap-1 whitespace-nowrap">
                <span
                  dir="ltr"
                  className="kinetic-number"
                  style={{
                    fontFamily: 'var(--font-display)',
                    fontWeight: 700,
                    fontSize: 16,
                    color: 'var(--fs-ink)',
                  }}
                >
                  {totalWorkingSets > 0
                    ? `${completedWorkingSets}/${totalWorkingSets}`
                    : completedWorkingSets}
                </span>
              </div>
            </div>

            <div className="atmo-kpi-cell" style={{ padding: '9px 10px' }}>
              <span style={{ fontSize: 11, fontWeight: 600, color: 'var(--fs-muted)' }}>
                הסט הבא
              </span>
              <span
                className="inline-flex items-baseline gap-1 truncate whitespace-nowrap"
                style={{
                  fontFamily: 'var(--font-display)',
                  fontWeight: 700,
                  fontSize: 15,
                  color: 'var(--atmo-text)',
                }}
              >
                {hasTarget ? (
                  nextSetWeight > 0 && nextSetReps > 0 ? (
                    <span dir="ltr" className="kinetic-number">
                      {nextSetWeight} × {nextSetReps}
                    </span>
                  ) : nextSetWeight > 0 ? (
                    <>
                      <span dir="ltr" className="kinetic-number">
                        {nextSetWeight}
                      </span>
                      <span
                        style={{
                          fontFamily: 'var(--font-body)',
                          fontSize: 11,
                          fontWeight: 600,
                          color: 'var(--fs-muted)',
                        }}
                      >
                        ק״ג
                      </span>
                    </>
                  ) : (
                    <>
                      <span dir="ltr" className="kinetic-number">
                        {nextSetReps}
                      </span>
                      <span
                        style={{
                          fontFamily: 'var(--font-body)',
                          fontSize: 11,
                          fontWeight: 600,
                          color: 'var(--fs-muted)',
                        }}
                      >
                        חזרות
                      </span>
                    </>
                  )
                ) : (
                  nextSetHint || '—'
                )}
              </span>
            </div>
          </div>

          {/* 1-tap post-set RPE/RIR quick-rate strip (every hit target >= 44x44) */}
          {onRateLastSet && (
            <div
              className="flex items-center justify-between gap-2 mt-2 pt-1.5"
              style={{ borderTop: '1px solid var(--atmo-tray-divider)' }}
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
              <div className="flex items-center gap-0.5 sm:gap-1 flex-1 justify-end">
                {QUICK_RIR_OPTIONS.map((opt) => {
                  const selected = lastCompletedSetRpe === opt.rpe;
                  return (
                    <button
                      key={opt.rpe}
                      type="button"
                      onClick={() => handleRateClick(opt.rpe)}
                      aria-pressed={selected}
                      aria-label={opt.ariaLabel}
                      className="focus-ring inline-flex items-center justify-center rounded-full transition-transform active:scale-95 motion-reduce:active:scale-100"
                      style={{
                        minWidth: 44,
                        minHeight: 44,
                        padding: '4px 1px',
                        background: 'transparent',
                        border: 'none',
                        cursor: 'pointer',
                      }}
                    >
                      <span
                        dir="ltr"
                        className="kinetic-number inline-flex items-center justify-center px-2.5 py-2 rounded-full text-[11.5px] font-bold whitespace-nowrap"
                        style={{
                          background: selected
                            ? 'var(--atmo-strength-accent)'
                            : 'var(--atmo-control-bg)',
                          color: selected ? 'var(--color-ink-on-accent)' : 'var(--fs-ink)',
                          border: selected
                            ? '1px solid var(--atmo-strength-accent)'
                            : '1px solid var(--atmo-control-border)',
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

          {/* Expandable quick-preset rest durations drawer (all targets >= 44x44) */}
          {expanded && (
            <div
              className="mt-2.5 pt-2.5 flex flex-col gap-2.5"
              style={{ borderTop: '1px solid var(--atmo-tray-divider)' }}
            >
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
                      className="focus-ring inline-flex items-center justify-center gap-1 px-3.5 rounded-full text-xs font-bold transition-transform active:scale-95 motion-reduce:active:scale-100"
                      style={{
                        minWidth: 44,
                        minHeight: 44,
                        background: isActivePreset
                          ? 'rgba(var(--atmo-strength-rgb), 0.22)'
                          : 'var(--atmo-control-bg)',
                        border: isActivePreset
                          ? '1px solid rgba(var(--atmo-strength-rgb), 0.6)'
                          : '1px solid var(--atmo-control-border)',
                        color: isActivePreset ? 'var(--atmo-text)' : 'var(--fs-ink)',
                        cursor: 'pointer',
                      }}
                    >
                      <span dir="ltr" className="kinetic-number">
                        {num}
                      </span>
                      <span>{unit}</span>
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={handleStartNextSet}
                className="atmo-primary-cta focus-ring"
                style={{ minHeight: 48, fontSize: 14 }}
              >
                התחלת הסט הבא
              </button>
            </div>
          )}
        </div>
      </section>
    );
  }
);

InlineRestTimer.displayName = 'InlineRestTimer';

export default InlineRestTimer;
