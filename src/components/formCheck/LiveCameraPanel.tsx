// LiveCameraPanel — the phone watches the set: counts reps out loud, calls out
// the one fault that matters, and fills the count into the logged set.
// Flow and behaviour follow IronM's live form check (Apache-2.0); see
// services/formCheck for the engine.
import { Camera, Check, RefreshCw } from 'lucide-react';
import { memo, useCallback, useEffect, useRef, useState } from 'react';
import type { FormEvent, SetEvent } from '../../services/formCheck/analyser';
import { faultsOfSet, saveFormCheck } from '../../services/formCheck/history';
import { KIND_SETUP } from '../../services/formCheck/moves';
import { POSE_DOWNLOAD_MB } from '../../services/formCheck/poseModel';
import { readFormCheckPrefs, saveFormCheckPrefs } from '../../services/formCheck/prefs';
import type { MoveKind } from '../../services/formCheck/rules';
import {
  FormCheckError,
  type LiveCoach,
  type RecordedRep,
  startLiveCoach,
} from '../../services/formCheck/session';
import type { VoiceMode } from '../../services/formCheck/voice';
import { RepTimeline } from './RepTimeline';
import {
  BigCount,
  CueBubble,
  INK,
  PillButton,
  Segmented,
  Stage,
  VIEW_LABEL,
  accentColor,
  cueText,
} from './formCheckUi';

const CUE_MS = 1800;
const VOICE_OPTIONS: readonly { id: VoiceMode; label: string }[] = [
  { id: 'mute', label: 'בלי קול' },
  { id: 'count', label: 'רק ספירה' },
  { id: 'cue', label: 'ספירה והערות' },
];
const CAMERA_OPTIONS: readonly { id: 'front' | 'rear'; label: string }[] = [
  { id: 'front', label: 'מצלמה קדמית' },
  { id: 'rear', label: 'מצלמה אחורית' },
];

interface LiveCameraPanelProps {
  exerciseName: string;
  kind: MoveKind;
  /** False once every set of the exercise is done: nothing more is written. */
  canLog: boolean;
  onCount: (value: number) => void;
  onCompleteSet: () => void;
  onClose: () => void;
}

/** Ignore a second "finish set" tap within this window (a double tap). */
const FINISH_DEBOUNCE_MS = 1500;

type Phase = 'setup' | 'loading' | 'running' | 'error';

export const LiveCameraPanel = memo<LiveCameraPanelProps>(
  ({ exerciseName, kind, canLog, onCount, onCompleteSet, onClose }) => {
    const setup = KIND_SETUP[kind];
    const unit = setup.hold ? 'שניות' : 'חזרות';
    const videoRef = useRef<HTMLVideoElement | null>(null);
    const canvasRef = useRef<HTMLCanvasElement | null>(null);
    const coachRef = useRef<LiveCoach | null>(null);
    const cueTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
    const pendingSet = useRef<SetEvent | null>(null);
    const firstRepAt = useRef<number | null>(null);
    // The coach outlives renders: read the parent's latest callbacks through
    // refs so a count never lands on the set that was current when it started.
    const latest = useRef({ onCount, onCompleteSet, canLog });
    latest.current = { onCount, onCompleteSet, canLog };
    // The next rep starts a fresh chip row (after an automatic set end).
    const newSetPending = useRef(false);
    // Bumped on unmount / restart, so a camera that finishes opening late is closed.
    const generation = useRef(0);
    const lastFinishAt = useRef(0);

    const [prefs, setPrefs] = useState(readFormCheckPrefs);
    const [phase, setPhase] = useState<Phase>('setup');
    const [error, setError] = useState('');
    const [status, setStatus] = useState('');
    const [count, setCount] = useState(0);
    const [cue, setCue] = useState<{ text: string; bad: boolean } | null>(null);
    const [reps, setReps] = useState<RecordedRep[]>([]);
    const [lastSummary, setLastSummary] = useState('');

    const showCue = useCallback((c: { text: string; bad: boolean }) => {
      setCue(c);
      if (cueTimer.current) clearTimeout(cueTimer.current);
      cueTimer.current = setTimeout(() => setCue(null), CUE_MS);
    }, []);

    const remember = useCallback(
      (e: SetEvent) => {
        saveFormCheck({
          at: new Date().toISOString(),
          exercise: exerciseName,
          source: 'live',
          reps: e.mode === 'reps' ? e.reps : 0,
          seconds: e.mode === 'hold' ? e.seconds : undefined,
          result: e.text,
          faults: faultsOfSet(e),
        });
      },
      [exerciseName]
    );

    const handleEvent = useCallback(
      (e: FormEvent) => {
        if (e.type === 'rep') {
          if (firstRepAt.current == null) firstRepAt.current = e.startedAt;
          setCount(e.n);
          const base = firstRepAt.current;
          const fresh = newSetPending.current;
          newSetPending.current = false;
          setReps((prev) => [
            ...(fresh ? [] : prev),
            {
              n: e.n,
              at: (e.startedAt + e.durationMs - base) / 1000,
              startAt: (e.startedAt - base) / 1000,
              durationS: e.durationMs / 1000,
              faults: e.faults,
              detail: e.detail,
              unclear: e.unclear,
              judged: e.judged,
            },
          ]);
          showCue(cueText(e.faults[0], e.n));
        } else if (e.type === 'cue') {
          showCue(cueText(e.id, 0));
        } else if (e.type === 'tick') {
          setCount(e.seconds);
        } else if (e.type === 'start') {
          setReps([]);
          setLastSummary('');
        } else if (e.type === 'set') {
          const value = e.mode === 'hold' ? e.seconds : e.reps;
          if (latest.current.canLog && value > 0) latest.current.onCount(value);
          pendingSet.current = e;
          newSetPending.current = true;
          remember(e);
          setLastSummary(e.text);
          setCount(0);
          firstRepAt.current = null;
          setStatus(`${e.text}. נרשם בסט — כדי לסיים אותו: "סיום סט"`);
        }
      },
      [remember, showCue]
    );

    const stop = useCallback(() => {
      generation.current += 1;
      coachRef.current?.stop();
      coachRef.current = null;
      if (cueTimer.current) clearTimeout(cueTimer.current);
    }, []);

    // Leaving the screen mid-set keeps what was counted: write it into the set
    // (without finishing the set), then switch the camera off.
    const closeKeepingCount = useCallback(() => {
      coachRef.current?.finishSet();
      stop();
    }, [stop]);

    useEffect(() => closeKeepingCount, [closeKeepingCount]);

    const start = useCallback(async () => {
      const video = videoRef.current;
      const canvas = canvasRef.current;
      if (!video || !canvas) return;
      stop();
      const gen = generation.current;
      setPhase('loading');
      setError('');
      try {
        const coach = await startLiveCoach({
          video,
          canvas,
          kind,
          color: accentColor(),
          voiceMode: prefs.voice,
          rear: prefs.rear,
          callbacks: { onStatus: setStatus, onEvent: handleEvent },
          isCancelled: () => generation.current !== gen,
        });
        if (generation.current !== gen) {
          // Closed (or restarted) while the camera was opening.
          coach.stop();
          return;
        }
        coachRef.current = coach;
        setPhase('running');
      } catch (err) {
        if (generation.current !== gen) return;
        setError(err instanceof FormCheckError ? err.message : 'המצלמה לא נפתחה. אפשר לנסות שוב.');
        setPhase('error');
      }
    }, [handleEvent, kind, prefs.rear, prefs.voice, stop]);

    const finishSet = useCallback(() => {
      const now = Date.now();
      if (now - lastFinishAt.current < FINISH_DEBOUNCE_MS) return;
      lastFinishAt.current = now;
      const ev = coachRef.current?.finishSet() ?? pendingSet.current;
      pendingSet.current = null;
      const value = ev ? (ev.mode === 'hold' ? ev.seconds : ev.reps) : 0;
      if (!latest.current.canLog) {
        setStatus('כל הסטים של התרגיל כבר הושלמו');
        return;
      }
      if (value <= 0) {
        // Nothing counted: never finish an empty set behind the trainee's back.
        setStatus('לא נספר כלום בסט הזה. אפשר לרשום ידנית במסך האימון');
        return;
      }
      latest.current.onCount(value);
      latest.current.onCompleteSet();
      setCount(0);
      setReps([]);
      newSetPending.current = false;
      firstRepAt.current = null;
      setStatus('הסט נשמר. אפשר לנוח — המצלמה ממשיכה לסט הבא');
    }, []);

    const updatePrefs = (next: typeof prefs) => {
      setPrefs(next);
      saveFormCheckPrefs(next);
      if (coachRef.current) coachRef.current.voice.mode = next.voice;
    };

    const running = phase === 'running';
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12, flex: 1, minHeight: 0 }}>
        <Stage videoRef={videoRef} canvasRef={canvasRef} mirror={!prefs.rear}>
          {running && <BigCount value={count} unit={unit} />}
          <CueBubble cue={running ? cue : null} />
          {!running && (
            <div
              style={{
                position: 'absolute',
                inset: 0,
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'center',
                gap: 12,
                padding: 20,
                color: INK,
                textAlign: 'center',
              }}
            >
              <Camera
                size={40}
                strokeWidth={1.6}
                aria-hidden
                style={{ alignSelf: 'center', opacity: 0.9 }}
              />
              <p
                style={{
                  margin: 0,
                  fontFamily: 'var(--font-display)',
                  fontWeight: 700,
                  fontSize: 18,
                }}
              >
                {VIEW_LABEL[setup.view]}
              </p>
              <p style={{ margin: 0, fontSize: 15, lineHeight: 1.5, opacity: 0.9 }}>{setup.tip}</p>
              <p style={{ margin: 0, fontSize: 13, opacity: 0.7 }}>
                הווידאו נשאר בטלפון — לא נשמר ולא נשלח. בפעם הראשונה נטענים בערך{' '}
                <span dir="ltr">{POSE_DOWNLOAD_MB}</span> מגה.
              </p>
              {phase === 'loading' && (
                <p role="status" style={{ margin: 0, fontSize: 15, fontWeight: 700 }}>
                  {status || 'טוען…'}
                </p>
              )}
              {phase === 'error' && (
                <p
                  role="alert"
                  style={{ margin: 0, fontSize: 15, fontWeight: 700, color: 'var(--fs-warn)' }}
                >
                  {error}
                </p>
              )}
            </div>
          )}
        </Stage>

        {running && (
          <p
            role="status"
            aria-live="polite"
            style={{ margin: 0, minHeight: 22, fontSize: 15, color: INK, textAlign: 'center' }}
          >
            {status}
          </p>
        )}
        {running && reps.length > 0 && <RepTimeline reps={reps} />}
        {running && !reps.length && lastSummary && (
          <p style={{ margin: 0, fontSize: 13, color: INK, opacity: 0.75, textAlign: 'center' }}>
            הסט הקודם: {lastSummary}
          </p>
        )}

        <Segmented
          label="קול"
          value={prefs.voice}
          options={VOICE_OPTIONS}
          onChange={(voice) => updatePrefs({ ...prefs, voice })}
        />
        {!running && (
          <Segmented
            label="איזו מצלמה"
            value={prefs.rear ? 'rear' : 'front'}
            options={CAMERA_OPTIONS}
            onChange={(id) => updatePrefs({ ...prefs, rear: id === 'rear' })}
          />
        )}

        <div style={{ display: 'flex', gap: 8 }}>
          {running ? (
            <>
              <PillButton primary onClick={finishSet}>
                <Check size={18} strokeWidth={2.6} aria-hidden />
                סיום סט
              </PillButton>
              <PillButton
                onClick={() => {
                  closeKeepingCount();
                  onClose();
                }}
              >
                סגירת המצלמה
              </PillButton>
            </>
          ) : (
            <PillButton primary onClick={start} disabled={phase === 'loading'}>
              {phase === 'error' ? (
                <RefreshCw size={18} aria-hidden />
              ) : (
                <Camera size={18} aria-hidden />
              )}
              {phase === 'error' ? 'לנסות שוב' : 'להפעיל מצלמה'}
            </PillButton>
          )}
        </div>
      </div>
    );
  }
);

LiveCameraPanel.displayName = 'LiveCameraPanel';
