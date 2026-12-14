// CameraRest — the rest countdown on the camera screen. The workout's own rest
// timer sits behind the full-screen camera, so between sets the trainee saw
// nothing; now the countdown is here, big enough to read from 2–3 m away, and
// the voice says when ten seconds are left and when the rest is over.
import { memo, useEffect, useRef, useState } from 'react';
import type { RestControls } from '../workout/core/WorkoutContext';
import { INK } from './formCheckUi';

const TICK_MS = 250;
/** Seconds left when the voice gives the heads-up. */
const HEADS_UP_S = 10;
/** A rest switched off this close to its end ran out (rather than being skipped). */
const END_SLACK_MS = 1000;
const REST_OVER = 'המנוחה נגמרה. לסט הבא';
const ADD_S = 15;

/** Seconds left; a paused workout freezes the timer as a negative endTime. */
export function restSecondsLeft(rest: RestControls['rest'], now: number): number {
  if (!rest.active || rest.endTime == null) return 0;
  if (rest.endTime <= 0) return -rest.endTime / 1000;
  return Math.max(0, (rest.endTime - now) / 1000);
}

export function formatRest(seconds: number): string {
  const s = Math.ceil(seconds);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

interface CameraRestProps {
  controls: RestControls;
  /** Speaks unless the voice is muted. */
  say?: (text: string) => void;
}

const smallButton = {
  minHeight: 44,
  minWidth: 44,
  padding: '0 16px',
  borderRadius: 'var(--radius-full)',
  fontWeight: 700,
  fontSize: 15,
  color: INK,
  background: 'rgba(255,255,255,0.14)',
  border: '1px solid rgba(255,255,255,0.2)',
} as const;

export const CameraRest = memo<CameraRestProps>(({ controls, say }) => {
  const { rest } = controls;
  const [left, setLeft] = useState(() => restSecondsLeft(rest, Date.now()));
  const headsUpSaid = useRef(false);
  const doneSaid = useRef(false);
  const sayRef = useRef(say);
  sayRef.current = say;

  useEffect(() => {
    if (!rest.active) return;
    const start = restSecondsLeft(rest, Date.now());
    // A rest that is already short (e.g. backdated) gets no "10 seconds" line.
    headsUpSaid.current = start <= HEADS_UP_S;
    doneSaid.current = false;
    setLeft(start);
    const id = setInterval(() => {
      const s = restSecondsLeft(rest, Date.now());
      setLeft(s);
      if (!headsUpSaid.current && s <= HEADS_UP_S && s > 1) {
        headsUpSaid.current = true;
        sayRef.current?.('עוד עשר שניות');
      }
      if (s <= 0) {
        clearInterval(id);
        if (!doneSaid.current) {
          doneSaid.current = true;
          sayRef.current?.(REST_OVER);
        }
      }
    }, TICK_MS);
    return () => clearInterval(id);
  }, [rest]);

  // The workout's own timer may switch the rest off right at its end, a beat
  // before the tick above sees 0: a rest that ran out (not skipped) still gets
  // its "rest is over".
  const before = useRef(rest);
  useEffect(() => {
    const was = before.current;
    before.current = rest;
    const ranOut =
      was.active &&
      !rest.active &&
      was.endTime != null &&
      was.endTime > 0 &&
      Date.now() >= was.endTime - END_SLACK_MS;
    if (ranOut && !doneSaid.current) {
      doneSaid.current = true;
      sayRef.current?.(REST_OVER);
    }
  }, [rest]);

  if (!rest.active || left <= 0) return null;
  const total = Math.max(rest.totalTime, left, 1);
  const done = 1 - left / total;
  return (
    <div
      style={{
        position: 'absolute',
        insetInline: 16,
        top: '50%',
        transform: 'translateY(-50%)',
        display: 'flex',
        justifyContent: 'center',
        pointerEvents: 'none',
      }}
    >
      <section
        aria-label="מנוחה"
        style={{
          pointerEvents: 'auto',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: 10,
          padding: '14px 22px 16px',
          minWidth: 220,
          borderRadius: 'var(--radius-xl)',
          background: 'rgba(0,0,0,0.62)',
          color: INK,
          boxShadow: '0 12px 32px rgba(0,0,0,0.35)',
        }}
      >
        <span style={{ fontSize: 15, opacity: 0.85 }}>
          מנוחה{controls.isPaused ? ' (בהשהיה)' : ''}
        </span>
        <span
          role="timer"
          aria-live="off"
          className="kinetic-number"
          dir="ltr"
          style={{ fontSize: 64, fontWeight: 700, lineHeight: 1 }}
        >
          {formatRest(left)}
        </span>
        <div
          aria-hidden
          style={{
            width: '100%',
            height: 6,
            borderRadius: 'var(--radius-full)',
            background: 'rgba(255,255,255,0.18)',
            overflow: 'hidden',
          }}
        >
          <div
            style={{
              width: `${Math.round(done * 100)}%`,
              height: '100%',
              background: left <= HEADS_UP_S ? 'var(--fs-warn)' : 'var(--fs-accent)',
              transition: 'width 250ms linear',
            }}
          />
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button
            type="button"
            onClick={() => controls.add(ADD_S)}
            aria-label={`להוסיף ${ADD_S} שניות מנוחה`}
            className="active:scale-[0.98] transition-ui focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fs-accent)]"
            style={smallButton}
          >
            <span dir="ltr">+{ADD_S}</span>
          </button>
          <button
            type="button"
            onClick={controls.skip}
            className="active:scale-[0.98] transition-ui focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fs-accent)]"
            style={smallButton}
          >
            לדלג על המנוחה
          </button>
        </div>
      </section>
    </div>
  );
});

CameraRest.displayName = 'CameraRest';
