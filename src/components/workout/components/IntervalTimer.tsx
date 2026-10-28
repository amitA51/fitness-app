// IntervalTimer — Tabata, EMOM, AMRAP, for time and custom work/rest.
// ============================================================================
// Opened from the workout's כלים sheet, and built to stand alone on its own
// route as well (it owns no workout state; `onSave` is optional). Big numerals,
// the phase as colour (accent = work, neutral surface = rest), 3-2-1 beeps and
// haptics through the app's own helpers, and the screen kept awake while it
// runs. The clock is a pure function of timestamps (see core/intervalTimer), so
// locking the phone mid-round does not make it drift.

import { X as CloseIcon, Minus, Pause, Play, Plus } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useReducedMotion } from '../../../hooks/useReducedMotion';
import { webPlatform } from '../../../platform/web';
import { playBeep, unlockAudio } from '../../../utils/audio';
import { formatClock } from '../../../utils/cardio';
import { triggerHaptic } from '../../../utils/haptics';
import {
  INTERVAL_MODE_LABEL,
  INTERVAL_PRESETS,
  type IntervalClock,
  type IntervalConfig,
  type IntervalMode,
  type IntervalResult,
  clockElapsedMs,
  completedRounds,
  intervalCue,
  intervalLabel,
  intervalSnapshot,
  intervalTotalSec,
  pauseClock,
  resumeClock,
  roundsText,
} from '../core/intervalTimer';

export interface IntervalTimerProps {
  /** Log the finished block into the current workout. Absent = standalone timer. */
  onSave?: (result: IntervalResult) => void;
  onClose: () => void;
  /** Clock source — injectable for tests. */
  now?: () => number;
}

const MODES: IntervalMode[] = ['tabata', 'emom', 'amrap', 'forTime', 'custom'];

const PHASE_LABEL = { ready: 'היכונו', work: 'עבודה', rest: 'מנוחה', done: 'סיימתם' } as const;

const btn = {
  minHeight: 48,
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  gap: 8,
  borderRadius: 14,
  border: 'none',
  fontFamily: 'var(--font-display)',
  fontWeight: 600,
  fontSize: 16,
  cursor: 'pointer',
} as const;

function Stepper({
  label,
  value,
  unit,
  step,
  min,
  max,
  onChange,
  format,
}: {
  label: string;
  value: number;
  unit?: string;
  step: number;
  min: number;
  max: number;
  onChange: (v: number) => void;
  format?: (v: number) => string;
}) {
  const set = (v: number) => {
    triggerHaptic('light');
    onChange(Math.min(max, Math.max(min, v)));
  };
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 12,
        padding: '8px 12px',
        background: 'var(--fs-surface)',
        border: '1px solid var(--fs-steel)',
        borderRadius: 14,
      }}
    >
      <span style={{ fontFamily: 'var(--font-body)', fontWeight: 600, color: 'var(--fs-ink)' }}>
        {label}
      </span>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <button
          type="button"
          aria-label={`פחות ${label}`}
          disabled={value <= min}
          onClick={() => set(value - step)}
          className="focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fs-accent)]"
          style={{
            ...btn,
            width: 44,
            minHeight: 44,
            borderRadius: 9999,
            background: 'var(--fs-surface-2)',
            color: 'var(--fs-ink)',
            opacity: value <= min ? 0.45 : 1,
          }}
        >
          <Minus size={18} strokeWidth={2.5} aria-hidden />
        </button>
        <output
          dir="ltr"
          style={{
            minWidth: 64,
            textAlign: 'center',
            fontFamily: 'var(--font-display)',
            fontWeight: 700,
            fontSize: 20,
            fontVariantNumeric: 'tabular-nums',
            color: 'var(--fs-ink)',
          }}
        >
          {format ? format(value) : value}
          {unit && (
            <span style={{ fontSize: 12, color: 'var(--fs-muted)', marginInlineStart: 4 }}>
              {unit}
            </span>
          )}
        </output>
        <button
          type="button"
          aria-label={`יותר ${label}`}
          disabled={value >= max}
          onClick={() => set(value + step)}
          className="focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fs-accent)]"
          style={{
            ...btn,
            width: 44,
            minHeight: 44,
            borderRadius: 9999,
            background: 'color-mix(in srgb, var(--fs-accent) 18%, var(--fs-surface))',
            color: 'var(--fs-ink)',
            opacity: value >= max ? 0.45 : 1,
          }}
        >
          <Plus size={18} strokeWidth={2.5} aria-hidden />
        </button>
      </div>
    </div>
  );
}

export default function IntervalTimer({ onSave, onClose, now = Date.now }: IntervalTimerProps) {
  const reduced = useReducedMotion() ?? false;
  const [config, setConfig] = useState<IntervalConfig>(INTERVAL_PRESETS.tabata);
  const [clock, setClock] = useState<IntervalClock | null>(null);
  const [tick, setTick] = useState(() => now());
  const [athleteRounds, setAthleteRounds] = useState(0);
  const [result, setResult] = useState<IntervalResult | null>(null);
  const lastCue = useRef<string | null>(null);

  const running = clock !== null && clock.pausedAt === null && result === null;
  const snap = useMemo(
    () => (clock ? intervalSnapshot(config, clockElapsedMs(clock, tick)) : null),
    [clock, config, tick]
  );

  // Re-render while running; the position itself always comes from timestamps.
  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => setTick(now()), 250);
    const onVisible = () => {
      if (document.visibilityState === 'visible') setTick(now());
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [running, now]);

  // Keep the screen on while the clock runs (released on pause / close). The
  // OS drops a wake lock when the page hides, so it is re-taken on return.
  useEffect(() => {
    if (!running) return;
    let handle: { release: () => void } | null = null;
    let cancelled = false;
    const acquire = async () => {
      const h = await webPlatform.requestWakeLock().catch(() => null);
      if (cancelled) h?.release();
      else handle = h;
    };
    void acquire();
    const onVisible = () => {
      if (document.visibilityState === 'visible') void acquire();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisible);
      handle?.release();
    };
  }, [running]);

  // 3-2-1 ticks, a tone when a phase begins, a finish tone — each exactly once.
  useEffect(() => {
    if (!snap || !running) return;
    const cue = intervalCue(snap);
    if (!cue || cue.key === lastCue.current) return;
    lastCue.current = cue.key;
    if (cue.kind === 'tick') {
      playBeep(880, 120);
      triggerHaptic('light');
    } else if (cue.kind === 'go') {
      playBeep(1320, 350);
      triggerHaptic('heavy');
    } else {
      playBeep(1320, 700);
      triggerHaptic('success');
    }
  }, [snap, running]);

  const finish = useCallback(() => {
    if (!clock) return;
    const s = intervalSnapshot(config, clockElapsedMs(clock, now()));
    setResult({
      config,
      durationSec: s.workoutElapsed,
      rounds: completedRounds(s, athleteRounds),
    });
  }, [clock, config, athleteRounds, now]);

  // The plan ran out: the block is over.
  useEffect(() => {
    if (snap?.phase === 'done' && result === null) finish();
  }, [snap?.phase, result, finish]);

  const start = () => {
    unlockAudio();
    triggerHaptic('medium');
    const t = now();
    lastCue.current = null;
    setAthleteRounds(0);
    setResult(null);
    setTick(t);
    setClock({ startedAt: t, pausedMs: 0, pausedAt: null });
  };

  const togglePause = () => {
    if (!clock) return;
    const t = now();
    triggerHaptic('light');
    setTick(t);
    setClock(clock.pausedAt === null ? pauseClock(clock, t) : resumeClock(clock, t));
  };

  const reset = () => {
    setClock(null);
    setResult(null);
    setAthleteRounds(0);
  };

  const pickMode = (mode: IntervalMode) => {
    triggerHaptic('light');
    setConfig(INTERVAL_PRESETS[mode]);
  };

  const patch = (p: Partial<IntervalConfig>) => setConfig((c) => ({ ...c, ...p }));
  const total = intervalTotalSec(config);
  const athleteCounts = config.mode === 'amrap' || config.mode === 'forTime';

  // ── Header (shared) ──────────────────────────────────────────────────────
  const header = (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        padding: '12px 16px',
      }}
    >
      <h2
        style={{
          margin: 0,
          fontFamily: 'var(--font-display)',
          fontWeight: 700,
          fontSize: 20,
          color: 'var(--fs-heading)',
        }}
      >
        טיימר אינטרוולים
      </h2>
      <button
        type="button"
        onClick={onClose}
        aria-label="סגירת הטיימר"
        className="focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fs-accent)]"
        style={{
          ...btn,
          width: 44,
          minHeight: 44,
          borderRadius: 9999,
          background: 'var(--fs-surface-2)',
          color: 'var(--fs-ink)',
        }}
      >
        <CloseIcon size={20} aria-hidden />
      </button>
    </div>
  );

  // ── Result ───────────────────────────────────────────────────────────────
  if (result) {
    return (
      <div
        data-testid="interval-timer"
        style={{
          display: 'flex',
          flexDirection: 'column',
          height: '100%',
          background: 'var(--fs-bg)',
        }}
      >
        {header}
        <div
          style={{
            flex: 1,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 12,
            padding: 24,
          }}
        >
          <span style={{ fontFamily: 'var(--font-body)', color: 'var(--fs-muted)', fontSize: 15 }}>
            {intervalLabel(result.config)}
          </span>
          <span
            dir="ltr"
            data-testid="interval-result-time"
            style={{
              fontFamily: 'var(--font-display)',
              fontWeight: 700,
              fontSize: 64,
              lineHeight: 1,
              fontVariantNumeric: 'tabular-nums',
              color: 'var(--fs-ink)',
            }}
          >
            {formatClock(result.durationSec)}
          </span>
          <span
            style={{
              fontFamily: 'var(--font-display)',
              fontWeight: 600,
              fontSize: 20,
              color: 'var(--fs-ink)',
            }}
          >
            {roundsText(result.rounds)}
          </span>
        </div>
        <div style={{ display: 'grid', gap: 10, padding: '0 16px 16px' }}>
          {onSave && result.durationSec > 0 && (
            <button
              type="button"
              onClick={() => {
                triggerHaptic('success');
                onSave(result);
              }}
              className="focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fs-accent)]"
              style={{
                ...btn,
                minHeight: 56,
                background: 'var(--fs-accent)',
                color: 'var(--color-ink-on-accent)',
              }}
            >
              שמירה באימון
            </button>
          )}
          <button
            type="button"
            onClick={reset}
            className="focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fs-accent)]"
            style={{
              ...btn,
              background: 'var(--fs-surface-2)',
              color: 'var(--fs-ink)',
              border: '1px solid var(--fs-steel)',
            }}
          >
            טיימר חדש
          </button>
        </div>
        <div style={{ height: 'env(safe-area-inset-bottom, 0px)' }} />
      </div>
    );
  }

  // ── Running ──────────────────────────────────────────────────────────────
  if (clock && snap) {
    const isWork = snap.phase === 'work';
    const paused = clock.pausedAt !== null;
    return (
      <div
        data-testid="interval-timer"
        data-phase={snap.phase}
        style={{
          display: 'flex',
          flexDirection: 'column',
          height: '100%',
          background: isWork ? 'var(--fs-accent)' : 'var(--fs-surface-2)',
          color: isWork ? 'var(--color-ink-on-accent)' : 'var(--fs-ink)',
          transition: reduced ? 'none' : 'background-color 200ms ease',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '12px 16px',
          }}
        >
          <span style={{ fontFamily: 'var(--font-body)', fontWeight: 600, fontSize: 15 }}>
            {intervalLabel(config)}
          </span>
          <button
            type="button"
            onClick={onClose}
            aria-label="סגירת הטיימר"
            className="focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fs-ink)]"
            style={{
              ...btn,
              width: 44,
              minHeight: 44,
              borderRadius: 9999,
              background: 'color-mix(in srgb, currentColor 12%, transparent)',
              color: 'inherit',
            }}
          >
            <CloseIcon size={20} aria-hidden />
          </button>
        </div>

        <div
          style={{
            flex: 1,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 10,
            padding: '0 16px',
          }}
        >
          <span
            data-testid="interval-phase"
            aria-live="assertive"
            style={{ fontFamily: 'var(--font-display)', fontWeight: 700, fontSize: 28 }}
          >
            {paused ? 'מושהה' : PHASE_LABEL[snap.phase]}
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
              style={{ fontFamily: 'var(--font-display)', fontWeight: 600, fontSize: 22 }}
            >
              סבב {snap.round} מתוך {snap.totalRounds}
            </span>
          ) : (
            <span
              data-testid="interval-round"
              style={{ fontFamily: 'var(--font-display)', fontWeight: 600, fontSize: 22 }}
            >
              {roundsText(athleteRounds)}
            </span>
          )}
          {config.mode === 'emom' && config.repsTarget ? (
            <span style={{ fontFamily: 'var(--font-body)', fontSize: 15 }}>
              יעד: {config.repsTarget} חזרות בכל דקה
            </span>
          ) : null}
        </div>

        <div style={{ display: 'grid', gap: 10, padding: '0 16px 16px' }}>
          {athleteCounts && (
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 3fr', gap: 10 }}>
              <button
                type="button"
                aria-label="הורדת סבב"
                disabled={athleteRounds === 0}
                onClick={() => {
                  triggerHaptic('light');
                  setAthleteRounds((r) => Math.max(0, r - 1));
                }}
                className="focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fs-ink)]"
                style={{
                  ...btn,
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
                onClick={() => {
                  triggerHaptic('medium');
                  setAthleteRounds((r) => r + 1);
                }}
                className={`focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fs-ink)] ${reduced ? '' : 'active:scale-[0.97] transition-transform'}`}
                style={{
                  ...btn,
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
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <button
              type="button"
              onClick={togglePause}
              aria-pressed={paused}
              data-testid="interval-pause"
              className="focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fs-ink)]"
              style={{
                ...btn,
                minHeight: 56,
                background: 'var(--fs-surface)',
                color: 'var(--fs-ink)',
              }}
            >
              {paused ? <Play size={18} aria-hidden /> : <Pause size={18} aria-hidden />}
              {paused ? 'המשיכו' : 'השהו'}
            </button>
            <button
              type="button"
              onClick={finish}
              data-testid="interval-finish"
              className="focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fs-ink)]"
              style={{
                ...btn,
                minHeight: 56,
                background: 'var(--fs-primary)',
                color: 'var(--color-ink-on-dark)',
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

  // ── Setup ────────────────────────────────────────────────────────────────
  const minutes = (v: number) => String(Math.round(v / 60));
  return (
    <div
      data-testid="interval-timer"
      style={{
        display: 'flex',
        flexDirection: 'column',
        height: '100%',
        background: 'var(--fs-bg)',
      }}
    >
      {header}
      <div
        style={{
          flex: 1,
          overflowY: 'auto',
          padding: '0 16px 16px',
          display: 'grid',
          gap: 14,
          alignContent: 'start',
        }}
      >
        <div
          role="group"
          aria-label="סוג הטיימר"
          style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}
        >
          {MODES.map((mode) => {
            const on = config.mode === mode;
            return (
              <button
                key={mode}
                type="button"
                aria-pressed={on}
                onClick={() => pickMode(mode)}
                className="focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fs-accent)]"
                style={{
                  ...btn,
                  minHeight: 44,
                  padding: '0 16px',
                  borderRadius: 9999,
                  fontSize: 15,
                  background: on
                    ? 'color-mix(in srgb, var(--fs-accent) 16%, var(--fs-surface))'
                    : 'var(--fs-surface)',
                  color: 'var(--fs-ink)',
                  border: on ? '2px solid var(--fs-accent)' : '1px solid var(--fs-steel)',
                }}
              >
                {INTERVAL_MODE_LABEL[mode]}
              </button>
            );
          })}
        </div>

        {(config.mode === 'tabata' || config.mode === 'custom') && (
          <>
            <Stepper
              label="עבודה"
              unit="שנ׳"
              value={config.workSec}
              step={5}
              min={5}
              max={600}
              onChange={(v) => patch({ workSec: v })}
            />
            <Stepper
              label="מנוחה"
              unit="שנ׳"
              value={config.restSec}
              step={5}
              min={0}
              max={600}
              onChange={(v) => patch({ restSec: v })}
            />
            <Stepper
              label="סבבים"
              value={config.rounds}
              step={1}
              min={1}
              max={50}
              onChange={(v) => patch({ rounds: v })}
            />
          </>
        )}
        {config.mode === 'emom' && (
          <>
            <Stepper
              label="דקות"
              value={config.rounds}
              step={1}
              min={1}
              max={60}
              onChange={(v) => patch({ rounds: v })}
            />
            <Stepper
              label="יעד חזרות לדקה"
              value={config.repsTarget ?? 0}
              step={1}
              min={0}
              max={100}
              format={(v) => (v === 0 ? 'ללא' : String(v))}
              onChange={(v) => patch({ repsTarget: v || undefined })}
            />
          </>
        )}
        {config.mode === 'amrap' && (
          <Stepper
            label="תקרת זמן"
            unit="דק׳"
            value={config.capSec}
            step={60}
            min={60}
            max={60 * 60}
            format={minutes}
            onChange={(v) => patch({ capSec: v })}
          />
        )}
        {config.mode === 'forTime' && (
          <Stepper
            label="תקרת זמן"
            unit={config.capSec > 0 ? 'דק׳' : undefined}
            value={config.capSec}
            step={60}
            min={0}
            max={60 * 60}
            format={(v) => (v === 0 ? 'ללא' : minutes(v))}
            onChange={(v) => patch({ capSec: v })}
          />
        )}

        <p
          style={{
            margin: 0,
            fontFamily: 'var(--font-body)',
            fontSize: 14,
            color: 'var(--fs-muted)',
          }}
        >
          {total !== null ? (
            <>
              סה״כ <bdi dir="ltr">{formatClock(total)}</bdi>
            </>
          ) : (
            'שעון עצר — לחצו "סיימתי" כשסיימתם'
          )}
        </p>
      </div>
      <div style={{ padding: '0 16px 16px' }}>
        <button
          type="button"
          onClick={start}
          data-testid="interval-start"
          className="w-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fs-accent)]"
          style={{
            ...btn,
            width: '100%',
            minHeight: 56,
            background: 'var(--fs-accent)',
            color: 'var(--color-ink-on-accent)',
            fontSize: 18,
          }}
        >
          <Play size={20} aria-hidden />
          התחילו
        </button>
      </div>
      <div style={{ height: 'env(safe-area-inset-bottom, 0px)' }} />
    </div>
  );
}
