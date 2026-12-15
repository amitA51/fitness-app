// TimedHoldInput — the set surface for a hold (plank, wall sit, dead hang).
// ============================================================================
// Replaces the reps card when the exercise is held for time. Two ways in, both
// one tap: start the built-in stopwatch and stop it when the hold breaks, or
// step the seconds with −/+ (and commit last session's time from the ghost).
// The stopwatch reads elapsed time from a start timestamp, so a phone that
// locks mid-plank still shows the true time when it wakes.

import { Play, Square } from 'lucide-react';
import { memo, useEffect, useState } from 'react';
import { useHapticFeedback } from '../../../hooks/useHapticFeedback';
import { useReducedMotion } from '../../../hooks/useReducedMotion';
import type { WorkoutSet } from '../../../types';
import { formatHold } from '../core/exerciseModes';
import type { SetEditUpdates } from '../core/workoutTypes';

/** Seconds added or removed by one tap of the steppers. */
export const HOLD_STEP_SEC = 5;

interface TimedHoldInputProps {
  set: WorkoutSet;
  /** The same set last session, for the one-tap "previous" ghost. */
  previousSet?: WorkoutSet | null;
  onChange: (updates: SetEditUpdates) => void;
  showButtons?: boolean;
}

const stepBtn = {
  height: 48,
  minHeight: 48,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  borderRadius: 9999,
  border: 'none',
  fontFamily: 'var(--font-body)',
  fontWeight: 600,
  fontSize: 16,
  cursor: 'pointer',
} as const;

/** Keyed by set id by the parent, so the stopwatch resets for each new set. */
const TimedHoldInput = memo(function TimedHoldInput({
  set,
  previousSet,
  onChange,
  showButtons = true,
}: TimedHoldInputProps) {
  const haptics = useHapticFeedback();
  const reduced = useReducedMotion() ?? false;
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [now, setNow] = useState(() => Date.now());

  // Re-render only; the value itself is always now − startedAt.
  useEffect(() => {
    if (startedAt === null) return;
    const id = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(id);
  }, [startedAt]);

  const running = startedAt !== null;
  const value = set.duration ?? 0;
  const liveSec = running ? Math.max(0, Math.floor((now - startedAt) / 1000)) : value;
  const ghost = previousSet?.duration ?? 0;
  const showGhost = !running && value === 0 && ghost > 0;

  // A hold carries no reps — clearing them keeps the set a pure timed set even
  // when the plan pre-filled a rep target.
  const write = (sec: number) => onChange({ duration: Math.max(0, sec), reps: 0 });

  const toggleStopwatch = () => {
    if (running) {
      const elapsed = Math.max(0, Math.round((Date.now() - startedAt) / 1000));
      setStartedAt(null);
      haptics.impact('medium');
      write(elapsed);
      return;
    }
    haptics.impact('light');
    const t = Date.now();
    setNow(t);
    setStartedAt(t);
  };

  return (
    <div
      className="flex flex-col items-center gap-2 px-3.5 pt-4 pb-3.5"
      style={{
        background: 'var(--fs-surface)',
        border: '1px solid color-mix(in srgb, var(--color-border) 85%, transparent)',
        borderRadius: 'var(--radius-2xl)',
        boxShadow: 'var(--elevation-1)',
      }}
    >
      <span
        id={`hold-label-${set.id}`}
        style={{
          fontFamily: 'var(--font-body)',
          fontSize: 13,
          fontWeight: 600,
          color: 'var(--fs-muted)',
        }}
      >
        זמן החזקה
      </span>
      <output
        aria-labelledby={`hold-label-${set.id}`}
        aria-live={running ? 'off' : 'polite'}
        data-testid="hold-value"
        dir="ltr"
        style={{
          fontFamily: 'var(--font-display)',
          fontWeight: 700,
          fontSize: 'clamp(40px, 12vw, 52px)',
          lineHeight: 1,
          letterSpacing: '-0.03em',
          fontVariantNumeric: 'tabular-nums',
          color: running ? 'var(--fs-link)' : value > 0 ? 'var(--fs-ink)' : 'var(--fs-muted)',
        }}
      >
        {formatHold(liveSec)}
      </output>

      {showGhost && (
        <button
          type="button"
          onClick={() => {
            haptics.tap();
            write(ghost);
          }}
          aria-label={`השתמשו בזמן הקודם ${formatHold(ghost)}`}
          className="min-h-[44px] px-3.5 py-1.5 rounded-full text-[13px] font-semibold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fs-accent)] focus-visible:ring-offset-1 active:scale-95 motion-reduce:active:scale-100 transition-transform"
          style={{
            fontFamily: 'var(--font-body)',
            color: 'var(--fs-link)',
            background: 'color-mix(in srgb, var(--fs-accent) 12%, transparent)',
            border: '1px solid color-mix(in srgb, var(--fs-accent) 24%, transparent)',
          }}
        >
          קודם <bdi dir="ltr">{formatHold(ghost)}</bdi>
        </button>
      )}

      <button
        type="button"
        onClick={toggleStopwatch}
        aria-pressed={running}
        data-testid="hold-stopwatch"
        className={`w-full min-h-[52px] gap-2 rounded-[14px] text-base focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fs-accent)] focus-visible:ring-offset-1 ${reduced ? '' : 'active:scale-[0.97] transition-transform'}`}
        style={{
          ...stepBtn,
          fontFamily: 'var(--font-display)',
          background: running ? 'var(--fs-surface-2)' : 'var(--fs-accent)',
          color: running ? 'var(--fs-ink)' : 'var(--color-ink-on-accent)',
          border: running ? '1px solid var(--fs-steel)' : 'none',
        }}
      >
        {running ? (
          <>
            <Square size={16} strokeWidth={2.5} aria-hidden="true" />
            עצרו ורשמו
          </>
        ) : (
          <>
            <Play size={16} strokeWidth={2.5} aria-hidden="true" />
            {value > 0 ? 'מדדו שוב' : 'התחילו למדוד'}
          </>
        )}
      </button>

      {showButtons && !running && (
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, width: '100%' }}>
          <button
            type="button"
            onClick={() => {
              haptics.tap();
              write(value - HOLD_STEP_SEC);
            }}
            disabled={value <= 0}
            aria-label={`הפחיתו ${HOLD_STEP_SEC} שניות`}
            className="focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fs-accent)] focus-visible:ring-offset-1 active:scale-95 motion-reduce:active:scale-100 transition-transform disabled:cursor-not-allowed"
            style={{
              ...stepBtn,
              background: 'var(--fs-surface-2)',
              color: 'var(--fs-ink)',
              opacity: value <= 0 ? 0.45 : 1,
            }}
          >
            <bdi dir="ltr">−{HOLD_STEP_SEC}</bdi>
          </button>
          <button
            type="button"
            onClick={() => {
              haptics.tap();
              write(value + HOLD_STEP_SEC);
            }}
            aria-label={`הוסיפו ${HOLD_STEP_SEC} שניות`}
            className="focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fs-accent)] focus-visible:ring-offset-1 active:scale-95 motion-reduce:active:scale-100 transition-transform"
            style={{
              ...stepBtn,
              background: 'color-mix(in srgb, var(--fs-accent) 18%, var(--fs-surface))',
              color: 'var(--fs-ink)',
            }}
          >
            <bdi dir="ltr">+{HOLD_STEP_SEC}</bdi>
          </button>
        </div>
      )}
    </div>
  );
});

export default TimedHoldInput;
