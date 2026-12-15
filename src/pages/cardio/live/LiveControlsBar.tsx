import { Flag, Lock, Pause, Play, Square, Unlock } from 'lucide-react';
import type { LivePhase } from './useLiveTracker';

interface LiveControlsBarProps {
  phase: LivePhase;
  locked: boolean;
  starting: boolean;
  lapsCount: number;
  onStart: () => void;
  onPause: () => void;
  onResume: () => void;
  onFinish: () => void;
  onLap: () => void;
  onToggleLock: () => void;
}

export function LiveControlsBar({
  phase,
  locked,
  starting,
  lapsCount,
  onStart,
  onPause,
  onResume,
  onFinish,
  onLap,
  onToggleLock,
}: LiveControlsBarProps) {
  const isActivePhase = phase === 'running' || phase === 'paused';

  return (
    <section className="cardio-live-controls flex-col items-center gap-3" aria-label="בקרות אימון">
      {isActivePhase && locked ? (
        <div className="flex flex-col items-center gap-2 w-full max-w-[340px]">
          <span
            className="text-xs font-semibold"
            style={{ color: 'var(--fs-muted)', fontFamily: 'var(--font-body)' }}
          >
            המסך נעול למניעת לחיצות מקריות
          </span>
          <button
            type="button"
            className="cardio-live-unlock-btn focus-ring"
            aria-label="שחרור נעילת המסך"
            onClick={onToggleLock}
          >
            <Unlock size={20} aria-hidden="true" />
            שחרור נעילה
          </button>
        </div>
      ) : (
        <>
          {isActivePhase && (
            <div className="flex items-center justify-center gap-3 flex-wrap">
              {phase === 'running' && (
                <button
                  type="button"
                  className="cardio-live-action-pill focus-ring"
                  aria-label="סימון הקפה"
                  onClick={onLap}
                >
                  <Flag size={16} aria-hidden="true" />
                  <span>הקפה</span>
                  {lapsCount > 0 && (
                    <span dir="ltr" className="cardio-lap-badge kinetic-number tabular-nums">
                      {lapsCount}
                    </span>
                  )}
                </button>
              )}
              <button
                type="button"
                className="cardio-live-action-pill focus-ring"
                aria-label="נעילת מסך"
                aria-pressed={locked}
                onClick={onToggleLock}
              >
                <Lock size={16} aria-hidden="true" />
                נעילת מסך
              </button>
            </div>
          )}

          <div className="flex items-center justify-center gap-5">
            {phase === 'ready' && (
              <button
                type="button"
                className="cardio-round-btn focus-ring"
                data-kind="go"
                disabled={starting}
                aria-busy={starting || undefined}
                onClick={onStart}
              >
                <Play size={28} aria-hidden="true" />
                התחלה
              </button>
            )}
            {phase === 'running' && (
              <button
                type="button"
                className="cardio-round-btn focus-ring"
                data-kind="pause"
                onClick={onPause}
              >
                <Pause size={28} aria-hidden="true" />
                השהיה
              </button>
            )}
            {phase === 'paused' && (
              <button
                type="button"
                className="cardio-round-btn focus-ring"
                data-kind="go"
                onClick={onResume}
              >
                <Play size={28} aria-hidden="true" />
                המשך
              </button>
            )}
            {isActivePhase && (
              <button
                type="button"
                className="cardio-round-btn focus-ring"
                data-kind="stop"
                onClick={onFinish}
              >
                <Square size={24} aria-hidden="true" />
                סיום
              </button>
            )}
          </div>
        </>
      )}
    </section>
  );
}
