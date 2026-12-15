// LiveCameraDock — bottom controls, live status banner, auto-save countdown strip,
// rep timeline, voice/camera/finish toggles, and primary action buttons.
import { ArrowLeft, Camera, Check, Play, RefreshCw } from 'lucide-react';
import { memo, useEffect, useRef } from 'react';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import type { FormCheckPrefs } from '../../services/formCheck/prefs';
import type { RecordedClip } from '../../services/formCheck/recorder';
import type { RecordedRep } from '../../services/formCheck/session';
import { RepTimeline } from './RepTimeline';
import { INK } from './formCheckHelpers';
import { PillButton, Segmented } from './formCheckUi';
import {
  AUTO_SAVE_MS,
  CAMERA_OPTIONS,
  FINISH_OPTIONS,
  type LivePhase,
  VOICE_OPTIONS,
} from './liveCameraUtils';
import './formCheck.css';

/** "8 חזרות — שומר את הסט" with a draining bar and a way to say "not yet". */
function AutoSaveStrip({ text, onKeepGoing }: { text: string; onKeepGoing: () => void }) {
  const bar = useRef<HTMLDivElement | null>(null);
  const reduced = useReducedMotion();

  useEffect(() => {
    if (reduced || !bar.current?.animate) return;
    const anim = bar.current.animate([{ transform: 'scaleX(1)' }, { transform: 'scaleX(0)' }], {
      duration: AUTO_SAVE_MS,
      easing: 'linear',
      fill: 'forwards',
    });
    return () => anim.cancel();
  }, [reduced]);

  return (
    <div className="fc-autosave-strip">
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <p style={{ margin: 0, flex: 1, fontSize: 15, fontWeight: 700 }}>
          {text}. שומר ומתחיל מנוחה…
        </p>
        <button type="button" onClick={onKeepGoing} className="fc-btn-press fc-autosave-btn">
          עוד לא סיימתי
        </button>
      </div>
      <div
        aria-hidden
        style={{
          height: 4,
          borderRadius: 'var(--radius-full)',
          background: 'rgba(255,255,255,0.15)',
          overflow: 'hidden',
        }}
      >
        <div
          ref={bar}
          style={{
            height: '100%',
            background: 'var(--fs-accent)',
            transformOrigin: 'var(--progress-fill-origin-inline-start)',
          }}
        />
      </div>
    </div>
  );
}

interface LiveCameraDockProps {
  phase: LivePhase;
  running: boolean;
  status: string;
  autoSave: { readonly value: number; readonly text: string } | null;
  reps: readonly RecordedRep[];
  lastSummary: string;
  prefs: FormCheckPrefs;
  canLog: boolean;
  recordedClip: RecordedClip | null;
  isRecording: boolean;
  onUpdatePrefs: (next: FormCheckPrefs) => void;
  onKeepGoing: () => void;
  onFinishSet: () => void;
  onNext?: () => void;
  onOpenReplay: () => void;
  onCloseCamera: () => void;
  onStart: () => void;
}

export const LiveCameraDock = memo<LiveCameraDockProps>(
  ({
    phase,
    running,
    status,
    autoSave,
    reps,
    lastSummary,
    prefs,
    canLog,
    recordedClip,
    isRecording,
    onUpdatePrefs,
    onKeepGoing,
    onFinishSet,
    onNext,
    onOpenReplay,
    onCloseCamera,
    onStart,
  }) => (
    <>
      {running && (
        <p
          role="status"
          aria-live="polite"
          style={{ margin: 0, minHeight: 22, fontSize: 15, color: INK, textAlign: 'center' }}
        >
          {status}
        </p>
      )}
      {running && autoSave && <AutoSaveStrip text={autoSave.text} onKeepGoing={onKeepGoing} />}
      {running && reps.length > 0 && <RepTimeline reps={reps} />}
      {running && !reps.length && lastSummary && (
        <p style={{ margin: 0, fontSize: 13, color: INK, opacity: 0.78, textAlign: 'center' }}>
          הסט הקודם: {lastSummary}
        </p>
      )}

      <Segmented
        label="קול"
        value={prefs.voice}
        options={VOICE_OPTIONS}
        onChange={(voice) => onUpdatePrefs({ ...prefs, voice })}
      />
      {!running && (
        <Segmented
          label="איזו מצלמה"
          value={prefs.rear ? 'rear' : 'front'}
          options={CAMERA_OPTIONS}
          onChange={(id) => onUpdatePrefs({ ...prefs, rear: id === 'rear' })}
        />
      )}
      {!running && (
        <Segmented
          label="סיום הסט"
          value={prefs.autoFinish ? 'auto' : 'tap'}
          options={FINISH_OPTIONS}
          onChange={(id) => onUpdatePrefs({ ...prefs, autoFinish: id === 'auto' })}
        />
      )}

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        {running ? (
          <>
            {canLog || !onNext ? (
              <PillButton primary onClick={onFinishSet}>
                <Check size={18} strokeWidth={2.6} aria-hidden />
                סיום סט
              </PillButton>
            ) : (
              <PillButton primary onClick={onNext}>
                לתרגיל הבא
                <ArrowLeft size={18} strokeWidth={2.4} aria-hidden />
              </PillButton>
            )}
            {recordedClip && !isRecording && (
              <PillButton onClick={onOpenReplay} className="fc-pill-btn--replay">
                <Play size={17} aria-hidden style={{ color: 'var(--fs-accent)' }} />
                צפייה ב־Replay
              </PillButton>
            )}
            <PillButton onClick={onCloseCamera}>סגירת המצלמה</PillButton>
          </>
        ) : (
          <PillButton primary onClick={onStart} disabled={phase === 'loading'}>
            {phase === 'error' ? (
              <RefreshCw size={18} aria-hidden />
            ) : (
              <Camera size={18} aria-hidden />
            )}
            {phase === 'error' ? 'לנסות שוב' : 'להפעיל מצלמה'}
          </PillButton>
        )}
      </div>
    </>
  )
);

LiveCameraDock.displayName = 'LiveCameraDock';
