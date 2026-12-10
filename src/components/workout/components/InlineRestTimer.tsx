// InlineRestTimer - Warm Copper Atmospheric Segmented-Arc Rest Card
// Mirrors the video's active rest dial: pill badge + elapsed/total rest +
// radial tick countdown arc with flanking -15/+15 circular buttons + live
// 3-col telemetry tray (Volume | Sets | Next) + 1-tap post-set RIR quick-rate.

import { ChevronDown, Link2 } from 'lucide-react';
import { memo, useEffect, useRef, useState } from 'react';
import { useHapticFeedback } from '../../../hooks/useHapticFeedback';
import { useReducedMotion } from '../../../hooks/useReducedMotion';
import { triggerHaptic } from '../../../utils/haptics';
import { SegmentedArcGauge } from '../../atmospheric';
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

function formatPresetLabel(seconds: number): { num: string; unit: string } {
  if (seconds >= 60 && seconds % 60 === 0) {
    return { num: String(seconds / 60), unit: 'דק׳' };
  }
  return { num: String(seconds), unit: 'שנ׳' };
}

interface InlineRestTimerProps {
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
    onStartNextSet,
    totalVolume = 0,
    completedWorkingSets = 0,
    totalWorkingSets = 0,
  }) => {
    const [expanded, setExpanded] = useState(false);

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

    // Heavy haptics at 3 / 2 / 1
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
      if (sec === 3 || sec === 2 || sec === 1) {
        haptics.impact('heavy');
      }
    }, [timeLeft, active, isPaused, haptics]);

    // Countdown audio cues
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

    return (
      <div
        role="status"
        aria-live="polite"
        aria-label="טיימר מנוחה"
        className="px-3.5 pt-2.5 pb-1 flex-shrink-0"
      >
        <div
          data-atmo="strength"
          className="atmo-hero-card max-w-[1360px] mx-auto w-full"
          style={{
            padding: '13px 14px 12px',
            borderRadius: 24,
            boxShadow:
              isFinalCountdown && !prefersReduced
                ? '0 0 28px rgba(var(--atmo-strength-rgb), 0.36)'
                : undefined,
          }}
        >
          {/* Top bar: Rest pill (start) + Presets toggle & Skip pill (end) */}
          <div className="flex items-center justify-between gap-2 mb-0.5">
            <span className="atmo-pill" style={{ padding: '4px 11px', fontSize: 11.5 }}>
              {supersetNextExerciseName ? (
                <>
                  <Link2 size={12} aria-hidden="true" />
                  <span className="truncate max-w-[150px]">
                    הבא בסופרסט: {supersetNextExerciseName}
                  </span>
                </>
              ) : (
                'מנוחה'
              )}
            </span>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('light');
                  setExpanded((prev) => !prev);
                }}
                aria-expanded={expanded}
                aria-label={expanded ? 'הסתרת זמני מנוחה מהירים' : 'זמני מנוחה מהירים'}
                className="focus-ring inline-flex items-center gap-1 px-2.5 rounded-full text-xs font-semibold"
                style={{
                  minHeight: 34,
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
                className="focus-ring px-3.5 rounded-full text-xs font-bold transition-transform active:scale-95"
                style={{
                  minHeight: 34,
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

          {/* Center Segmented Radial Rest Arc with -15 / +15 flanking circles */}
          <SegmentedArcGauge
            progress={remainingPct}
            compact
            ariaLabel={`זמן מנוחה נותר ${formatted} מתוך ${formatTime(effectiveTotalTime)}`}
            value={<SplitFlapDigits value={formatted} />}
            sublabel={
              <>
                מתוך{' '}
                <span dir="ltr" className="kinetic-number">
                  {formatTime(effectiveTotalTime)}
                </span>{' '}
                מנוחה
              </>
            }
            leftControl={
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
              >
                <span dir="ltr">-15</span>
              </button>
            }
            rightControl={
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
              >
                <span dir="ltr">+15</span>
              </button>
            }
          />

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
                  {completedWorkingSets}
                </span>
                {totalWorkingSets > 0 && (
                  <span style={{ fontSize: 10.5, color: 'var(--fs-muted)' }}>
                    מתוך{' '}
                    <span dir="ltr" className="kinetic-number">
                      {totalWorkingSets}
                    </span>
                  </span>
                )}
              </div>
            </div>

            <div className="atmo-kpi-cell" style={{ padding: '9px 10px' }}>
              <span style={{ fontSize: 11, fontWeight: 600, color: 'var(--fs-muted)' }}>
                הסט הבא
              </span>
              <span
                dir="ltr"
                className="kinetic-number truncate"
                style={{
                  fontFamily: 'var(--font-display)',
                  fontWeight: 700,
                  fontSize: 15,
                  color: 'var(--atmo-text)',
                }}
              >
                {hasTarget
                  ? `${nextSetWeight > 0 ? nextSetWeight : ''}${nextSetWeight > 0 && nextSetReps > 0 ? '×' : ''}${nextSetReps > 0 ? nextSetReps : ''}`
                  : nextSetHint || '—'}
              </span>
            </div>
          </div>

          {/* 1-tap post-set RPE/RIR quick-rate strip */}
          {onRateLastSet && (
            <div
              className="flex items-center justify-between gap-2 mt-2.5 pt-2"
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
                      className="focus-ring px-2.5 py-1 rounded-full text-[11px] font-bold transition-transform active:scale-95"
                      style={{
                        minHeight: 32,
                        background: selected
                          ? 'var(--atmo-strength-accent)'
                          : 'var(--atmo-control-bg)',
                        color: selected ? '#0a0a0c' : 'var(--fs-ink)',
                        border: selected
                          ? '1px solid var(--atmo-strength-accent)'
                          : '1px solid var(--atmo-control-border)',
                        cursor: 'pointer',
                      }}
                    >
                      <span dir="ltr" className="kinetic-number">
                        {opt.label}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Expandable quick-preset rest durations drawer */}
          {expanded && (
            <div
              className="mt-3 pt-3 flex flex-col gap-2.5"
              style={{ borderTop: '1px solid var(--atmo-tray-divider)' }}
            >
              <div className="flex items-center justify-center flex-wrap gap-1.5">
                {REST_PRESETS_SEC.map((preset) => {
                  const { num, unit } = formatPresetLabel(preset);
                  const isActivePreset = configuredTotalTime === preset;
                  return (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => handleSelectPreset(preset)}
                      aria-pressed={isActivePreset}
                      className="focus-ring px-3 rounded-full text-xs font-bold transition-transform active:scale-95"
                      style={{
                        minHeight: 36,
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
                      </span>{' '}
                      {unit}
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={handleStartNextSet}
                className="atmo-primary-cta focus-ring"
                style={{ minHeight: 44, fontSize: 14 }}
              >
                התחלת הסט הבא
              </button>
            </div>
          )}
        </div>
      </div>
    );
  }
);

InlineRestTimer.displayName = 'InlineRestTimer';

export default InlineRestTimer;
