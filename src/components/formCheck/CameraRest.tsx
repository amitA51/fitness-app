// CameraRest — the rest countdown on the camera screen. Readable from 2–3 m
// away, with voice heads-up at 10 s and rest-over cue. Pure helpers live in
// `cameraRestUtils.ts` for clean Fast Refresh.
import { memo, useEffect, useRef, useState } from 'react';
import type { RestControls } from '../workout/core/WorkoutContext';
import { formatRest, restSecondsLeft } from './cameraRestUtils';
import './formCheck.css';

const TICK_MS = 250;
/** Seconds left when the voice gives the heads-up. */
const HEADS_UP_S = 10;
/** A rest switched off this close to its end ran out (rather than being skipped). */
const END_SLACK_MS = 1000;
const REST_OVER = 'המנוחה נגמרה. לסט הבא';
const ADD_S = 15;

interface CameraRestProps {
  controls: RestControls;
  /** Speaks unless the voice is muted. */
  say?: (text: string) => void;
}

export const CameraRest = memo<CameraRestProps>(({ controls, say }) => {
  const { rest } = controls;
  const [tickNow, setTickNow] = useState(() => Date.now());
  const headsUpSaid = useRef(false);
  const doneSaid = useRef(false);
  const sayRef = useRef(say);
  sayRef.current = say;
  const before = useRef(rest);

  useEffect(() => {
    const was = before.current;
    before.current = rest;

    // The workout's own timer may switch the rest off right at its end, a beat
    // before the tick below sees 0: a rest that ran out (not skipped) still gets
    // its "rest is over".
    if (!rest.active) {
      const ranOut =
        was.active &&
        was.endTime != null &&
        was.endTime > 0 &&
        Date.now() >= was.endTime - END_SLACK_MS;
      if (ranOut && !doneSaid.current) {
        doneSaid.current = true;
        sayRef.current?.(REST_OVER);
      }
      return;
    }

    const start = restSecondsLeft(rest, Date.now());
    // A rest that is already short (e.g. backdated) gets no "10 seconds" line.
    headsUpSaid.current = start <= HEADS_UP_S;
    doneSaid.current = false;

    const id = setInterval(() => {
      const now = Date.now();
      setTickNow(now);
      const s = restSecondsLeft(rest, now);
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

  const left = restSecondsLeft(rest, Math.max(tickNow, Date.now()));
  if (!rest.active || left <= 0) return null;
  const total = Math.max(rest.totalTime, left, 1);
  const done = Math.min(1, Math.max(0, 1 - left / total));

  return (
    <div className="fc-rest-wrap">
      <section aria-label="מנוחה" className="fc-rest-card">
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
        <div aria-hidden className="fc-rest-bar-track">
          <div
            className={`fc-rest-bar-fill ${left <= HEADS_UP_S ? 'fc-rest-bar-fill--warn' : ''}`.trim()}
            style={{ transform: `scaleX(${done})` }}
          />
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button
            type="button"
            onClick={() => controls.add(ADD_S)}
            aria-label={`להוסיף ${ADD_S} שניות מנוחה`}
            className="fc-btn-press fc-rest-btn"
          >
            <span dir="ltr">+{ADD_S}</span>
          </button>
          <button type="button" onClick={controls.skip} className="fc-btn-press fc-rest-btn">
            לדלג על המנוחה
          </button>
        </div>
      </section>
    </div>
  );
});

CameraRest.displayName = 'CameraRest';
