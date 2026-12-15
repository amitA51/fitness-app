// LiveCameraPanel — the phone watches the set: counts reps out loud, calls out
// the one fault that matters, and fills the count into the logged set.
// Flow and behaviour follow IronM's live form check (Apache-2.0); see
// services/formCheck for the engine.
import {
  ArrowLeft,
  Camera,
  Check,
  ChevronDown,
  ChevronUp,
  Play,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import type { FormEvent, SetEvent } from '../../services/formCheck/analyser';
import { type SetPlace, liveSetEntry, saveFormCheck } from '../../services/formCheck/history';
import { KIND_SETUP } from '../../services/formCheck/moves';
import { POSE_DOWNLOAD_MB } from '../../services/formCheck/poseModel';
import {
  type FormCheckPrefs,
  readFormCheckPrefs,
  saveFormCheckPrefs,
} from '../../services/formCheck/prefs';
import {
  type RecordedClip,
  type SetRecorder,
  createSetRecorder,
  isRecordingSupported,
} from '../../services/formCheck/recorder';
import type { MoveKind } from '../../services/formCheck/rules';
import {
  FormCheckError,
  type LiveCoach,
  type LiveTelemetry,
  type RecordedRep,
  startLiveCoach,
} from '../../services/formCheck/session';
import { type VoiceMode, totalText } from '../../services/formCheck/voice';
import type { RestControls } from '../workout/core/WorkoutContext';
import { CameraRest } from './CameraRest';
import { ExerciseFormGuide } from './ExerciseFormGuide';
import { FormCheckHudBar } from './FormCheckHudBar';
import { RepTimeline } from './RepTimeline';
import { SetReplaySheet } from './SetReplaySheet';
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
/** How long "התרגיל הבא: …" stays on the picture after the workout moves on. */
const NEXT_UP_MS = 5000;
const VOICE_OPTIONS: readonly { id: VoiceMode; label: string }[] = [
  { id: 'mute', label: 'בלי קול' },
  { id: 'count', label: 'רק ספירה' },
  { id: 'cue', label: 'ספירה והערות' },
];
const CAMERA_OPTIONS: readonly { id: 'front' | 'rear'; label: string }[] = [
  { id: 'front', label: 'מצלמה קדמית' },
  { id: 'rear', label: 'מצלמה אחורית' },
];
const FINISH_OPTIONS: readonly { id: 'auto' | 'tap'; label: string }[] = [
  { id: 'auto', label: 'סיום סט אוטומטי' },
  { id: 'tap', label: 'סיום בלחיצה' },
];
/** After the camera sees the set end, wait this long before saving it (a chance to say "not yet"). */
export const AUTO_SAVE_MS = 5000;
/**
 * The rest timer starts when the set is saved, which can be a while after the
 * last rep (the camera waits to be sure). Count that time as rest, up to this.
 */
const MAX_BACKDATE_S = 25;
/** Fewer reps are never saved by themselves: a sip from a bottle looks like a curl. */
export const MIN_AUTO_REPS = 3;
/** Moving again within this long after the camera saw the set end = it was only a pause. */
export const RESUME_MS = 15000;

/** A set the camera saw end that nobody saved yet. */
interface PendingSet {
  readonly value: number;
  readonly text: string;
  /** performance.now() when the camera saw it end. */
  readonly at: number;
  /** Already written into the set row (and the check history). */
  readonly logged: boolean;
  readonly event: SetEvent;
}

interface LiveCameraPanelProps {
  /** The exercise on screen. When it changes, the open camera moves on to it. */
  exerciseId?: string;
  /** The set being logged. It can change outside the camera (a keyboard shortcut). */
  setIndex?: number;
  /** Its working-set number (1-based), kept with the check for the workout summary. */
  setNumber?: number;
  /** It is a warm-up set. */
  warmup?: boolean;
  exerciseName: string;
  /** null = the camera can't count this exercise: it shows the picture and the rest only. */
  kind: MoveKind | null;
  /** False once every set of the exercise is done: nothing more is written. */
  canLog: boolean;
  onCount: (value: number) => void;
  onCompleteSet: () => void;
  onClose: () => void;
  /** Go to the next exercise (offered once every set here is done). */
  onNext?: () => void;
  /** The workout's rest timer, shown on the camera between sets (null outside a workout). */
  rest?: RestControls | null;
  /** 1-tap handoff to AI Coach from a recorded local replay clip. */
  onAskCoach?: (report: string) => void;
}

/** Ignore a second "finish set" tap within this window (a double tap). */
const FINISH_DEBOUNCE_MS = 1500;

/** What the camera says when the workout moves on to another exercise. */
export function nextExerciseLine(name: string, kind: MoveKind | null): string {
  return kind
    ? `התרגיל הבא: ${name}. ${VIEW_LABEL[KIND_SETUP[kind].view]}`
    : `התרגיל הבא: ${name}. את התרגיל הזה המצלמה לא סופרת`;
}

type Phase = 'setup' | 'loading' | 'running' | 'error';

export const LiveCameraPanel = memo<LiveCameraPanelProps>(
  ({
    exerciseId,
    setIndex,
    setNumber,
    warmup = false,
    exerciseName,
    kind,
    canLog,
    onCount,
    onCompleteSet,
    onClose,
    onNext,
    rest = null,
    onAskCoach,
  }) => {
    const setup = kind ? KIND_SETUP[kind] : null;
    const unit = setup?.hold ? 'שניות' : 'חזרות';
    const videoRef = useRef<HTMLVideoElement | null>(null);
    const canvasRef = useRef<HTMLCanvasElement | null>(null);
    const coachRef = useRef<LiveCoach | null>(null);
    const cueTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
    const firstRepAt = useRef<number | null>(null);
    // The coach outlives renders: read the parent's latest callbacks through
    // refs so a count never lands on the set that was current when it started.
    const latest = useRef({
      onCount,
      onCompleteSet,
      canLog,
      rest,
      exerciseName,
      kind,
      setNumber,
      warmup,
    });
    latest.current = {
      onCount,
      onCompleteSet,
      canLog,
      rest,
      exerciseName,
      kind,
      setNumber,
      warmup,
    };
    // The next rep starts a fresh chip row (after an automatic set end).
    const newSetPending = useRef(false);
    // Bumped on unmount / restart, so a camera that finishes opening late is closed.
    const generation = useRef(0);
    const lastFinishAt = useRef(0);
    // A set the camera saw end but nobody saved yet. If the trainee keeps
    // going, it was a pause, not the end: its count carries into the set.
    const pending = useRef<PendingSet | null>(null);
    const carry = useRef(0);
    const autoTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
    // True while "סיום סט" itself ends the set (no auto-save countdown then).
    const finishing = useRef(false);
    /** performance.now() of the last rep's end — when the rest really began. */
    const lastRepEnd = useRef<number | null>(null);

    const [prefs, setPrefs] = useState(readFormCheckPrefs);
    const prefsRef = useRef(prefs);
    prefsRef.current = prefs;
    const [phase, setPhase] = useState<Phase>('setup');
    const [error, setError] = useState('');
    const [status, setStatus] = useState('');
    const [count, setCount] = useState(0);
    const [cue, setCue] = useState<{ text: string; bad: boolean } | null>(null);
    const [reps, setReps] = useState<RecordedRep[]>([]);
    const repsRef = useRef<RecordedRep[]>([]);
    const [lastSummary, setLastSummary] = useState('');
    const [autoSave, setAutoSave] = useState<{ value: number; text: string } | null>(null);
    const [telemetry, setTelemetry] = useState<LiveTelemetry | null>(null);
    const [guideExpanded, setGuideExpanded] = useState(false);

    // Local privacy-first composite clip recorder (video + skeleton canvas).
    const recordingSupported = useMemo(() => isRecordingSupported(), []);
    const activeRecorderRef = useRef<SetRecorder | null>(null);
    const clipRecorderRef = useRef<SetRecorder | null>(null);
    const recordGenRef = useRef(0);
    const flippingRef = useRef(false);
    const mountedRef = useRef(true);
    const [isRecording, setIsRecording] = useState(false);
    const [recordedClip, setRecordedClip] = useState<RecordedClip | null>(null);
    const [recordedReps, setRecordedReps] = useState<RecordedRep[]>([]);
    const [replayOpen, setReplayOpen] = useState(false);

    useEffect(() => {
      mountedRef.current = true;
      return () => {
        mountedRef.current = false;
      };
    }, []);

    const setRepsSynced = useCallback(
      (next: RecordedRep[] | ((prev: RecordedRep[]) => RecordedRep[])) => {
        const resolved = typeof next === 'function' ? next(repsRef.current) : next;
        repsRef.current = resolved;
        setReps(resolved);
      },
      []
    );

    const disposeAllRecorders = useCallback(() => {
      recordGenRef.current += 1;
      activeRecorderRef.current?.dispose();
      activeRecorderRef.current = null;
      clipRecorderRef.current?.dispose();
      clipRecorderRef.current = null;
    }, []);

    const stopRecording = useCallback(async () => {
      const rec = activeRecorderRef.current;
      if (!rec) return;
      activeRecorderRef.current = null;
      const gen = recordGenRef.current;
      setIsRecording(false);
      const clip = await rec.stop();
      if (!mountedRef.current || recordGenRef.current !== gen) {
        rec.dispose();
        return;
      }
      if (!clip) {
        rec.dispose();
        return;
      }
      // Dispose the previous clip's recorder so its object URL is always revoked.
      clipRecorderRef.current?.dispose();
      clipRecorderRef.current = rec;
      setRecordedClip(clip);
      setRecordedReps(repsRef.current);
    }, []);

    const startRecording = useCallback(() => {
      if (activeRecorderRef.current) return;
      const video = videoRef.current;
      if (!video) return;
      const rec = createSetRecorder({
        video,
        overlayCanvas: canvasRef.current,
        mirror: () => !prefsRef.current.rear,
      });
      if (!rec.start()) {
        rec.dispose();
        setStatus('הקלטה מקומית לא זמינה בדפדפן הזה.');
        return;
      }
      activeRecorderRef.current = rec;
      setReplayOpen(false);
      setIsRecording(true);
    }, []);

    const handleToggleRecord = useCallback(() => {
      if (activeRecorderRef.current) {
        void stopRecording();
      } else {
        startRecording();
      }
    }, [startRecording, stopRecording]);

    const showCue = useCallback((c: { text: string; bad: boolean }, ms = CUE_MS) => {
      setCue(c);
      if (cueTimer.current) clearTimeout(cueTimer.current);
      cueTimer.current = setTimeout(() => setCue(null), ms);
    }, []);

    // The pieces of the set in progress (a pause splits it; the count carries
    // on) and when it was first saved: it is saved again, whole, under that time.
    const setParts = useRef<SetEvent[]>([]);
    const setSavedAt = useRef<string | null>(null);
    const setSavedPlace = useRef<SetPlace>({});
    const remember = useCallback(() => {
      if (!setSavedAt.current) {
        setSavedAt.current = new Date().toISOString();
        // Which set it was is fixed when it is first saved.
        const { setNumber: n, warmup: w } = latest.current;
        setSavedPlace.current = w ? { warmup: true } : { set: n };
      }
      // Read at call time: the camera outlives an exercise change.
      const entry = liveSetEntry(
        latest.current.exerciseName,
        setSavedAt.current,
        setParts.current,
        setSavedPlace.current
      );
      if (entry) saveFormCheck(entry);
    }, []);

    const clearAutoSave = useCallback(() => {
      if (autoTimer.current) clearTimeout(autoTimer.current);
      autoTimer.current = null;
      setAutoSave(null);
    }, []);

    /** The count carried over a pause; the voice counts on from it too. */
    const setCarry = useCallback((value: number) => {
      carry.current = value;
      if (coachRef.current) coachRef.current.voice.offset = value;
    }, []);

    /** Save the set and start the rest (counting the seconds since the last rep). */
    const commitSet = useCallback(
      (value: number) => {
        const p = pending.current;
        clearAutoSave();
        pending.current = null;
        setCarry(0);
        const { canLog: can, onCount: count, onCompleteSet: complete } = latest.current;
        if (!can) {
          setStatus('כל הסטים של התרגיל כבר הושלמו');
          return;
        }
        if (value <= 0) {
          // Nothing counted: never finish an empty set behind the trainee's back.
          setStatus('לא נספר כלום בסט הזה. אפשר לרשום ידנית במסך האימון');
          return;
        }
        if (p && !p.logged) remember();
        if (activeRecorderRef.current) void stopRecording();
        count(value);
        complete();
        const since = lastRepEnd.current;
        lastRepEnd.current = null;
        if (since != null) {
          const restedS = Math.round((performance.now() - since) / 1000);
          if (restedS >= 2) latest.current.rest?.add(-Math.min(restedS, MAX_BACKDATE_S));
        }
        setCount(0);
        newSetPending.current = true;
        firstRepAt.current = null;
        setStatus('הסט נשמר. מנוחה — המצלמה ממשיכה לסט הבא');
      },
      [clearAutoSave, remember, setCarry, stopRecording]
    );

    /** Moving again after the camera saw the set end: a pause, or — long after — a new set. */
    const resumeAfterPending = useCallback(() => {
      const p = pending.current;
      if (!p) return;
      pending.current = null;
      clearAutoSave();
      if (performance.now() - p.at <= RESUME_MS) {
        setCarry(p.value);
        newSetPending.current = false;
        return;
      }
      // A new set. A real one nobody tapped to save is saved now, without a
      // rest (the trainee is already working); a couple of stray reps are dropped.
      setCarry(0);
      const { canLog: can, onCompleteSet: complete, rest: restNow } = latest.current;
      if (p.logged && can) {
        complete();
        restNow?.skip();
        setStatus('הסט הקודם נשמר. סט חדש');
      }
    }, [clearAutoSave, setCarry]);

    const handleEvent = useCallback(
      (e: FormEvent) => {
        if (e.type === 'rep') {
          resumeAfterPending();
          if (firstRepAt.current == null) firstRepAt.current = e.startedAt;
          lastRepEnd.current = e.startedAt + e.durationMs;
          const n = carry.current + e.n;
          setCount(n);
          const base = firstRepAt.current;
          const fresh = newSetPending.current;
          newSetPending.current = false;
          setRepsSynced((prev) => [
            ...(fresh ? [] : prev),
            {
              n,
              at: (e.startedAt + e.durationMs - base) / 1000,
              startAt: (e.startedAt - base) / 1000,
              durationS: e.durationMs / 1000,
              ...(e.eccentricMs != null ? { eccentricMs: e.eccentricMs } : {}),
              ...(e.concentricMs != null ? { concentricMs: e.concentricMs } : {}),
              faults: e.faults,
              detail: e.detail,
              unclear: e.unclear,
              judged: e.judged,
            },
          ]);
          showCue(cueText(e.faults[0], n));
        } else if (e.type === 'cue') {
          showCue(cueText(e.id, 0));
        } else if (e.type === 'tick') {
          resumeAfterPending();
          setCount(carry.current + e.seconds);
        } else if (e.type === 'start') {
          setLastSummary('');
        } else if (e.type === 'set') {
          if (e.mode === 'reps' && e.dropped?.length) {
            // Picking up / putting down the weight was counted as a rep: drop it.
            const gone = new Set(e.dropped.map((n) => carry.current + n));
            setRepsSynced((prev) =>
              prev.filter((r) => !gone.has(r.n)).map((r, i) => ({ ...r, n: i + 1 }))
            );
          }
          const value = carry.current + (e.mode === 'hold' ? e.seconds : e.reps);
          const text = totalText(e, carry.current);
          if (carry.current > 0) setParts.current = [...setParts.current, e];
          else {
            setParts.current = [e];
            setSavedAt.current = null;
          }
          setCarry(0);
          // One or two reps on their own: written only if the trainee says it was a set.
          const small = e.mode === 'reps' && value < MIN_AUTO_REPS;
          const logged = latest.current.canLog && value > 0 && !small;
          if (logged) {
            latest.current.onCount(value);
            remember();
          }
          pending.current = { value, text, at: performance.now(), logged, event: e };
          setLastSummary(text);
          setCount(0);
          firstRepAt.current = null;
          if (finishing.current) return; // "סיום סט" saves it right away
          newSetPending.current = true;
          if (!latest.current.canLog) {
            setStatus(`${text}. כל הסטים של התרגיל כבר הושלמו — לא נרשם`);
          } else if (small) {
            setStatus(`${text}. לא נשמר — אם זה היה סט: "סיום סט"`);
          } else if (logged && prefsRef.current.autoFinish) {
            setAutoSave({ value, text });
            if (autoTimer.current) clearTimeout(autoTimer.current);
            autoTimer.current = setTimeout(() => commitSet(value), AUTO_SAVE_MS);
            setStatus(`${text}. שומר את הסט ומתחיל מנוחה…`);
          } else {
            setStatus(`${text}. נרשם בסט — כדי לסיים אותו: "סיום סט"`);
          }
        }
      },
      [commitSet, remember, resumeAfterPending, setCarry, setRepsSynced, showCue]
    );

    const stop = useCallback(() => {
      generation.current += 1;
      coachRef.current?.stop();
      coachRef.current = null;
      if (cueTimer.current) clearTimeout(cueTimer.current);
      if (autoTimer.current) clearTimeout(autoTimer.current);
      autoTimer.current = null;
    }, []);

    // Leaving the screen mid-set keeps what was counted: write it into the set
    // (without finishing the set), then switch the camera off.
    const closeKeepingCount = useCallback(() => {
      disposeAllRecorders();
      finishing.current = true;
      coachRef.current?.finishSet();
      finishing.current = false;
      // "שומר ומתחיל מנוחה…" was on screen: keep that promise.
      if (autoTimer.current && pending.current) commitSet(pending.current.value);
      stop();
    }, [commitSet, disposeAllRecorders, stop]);

    useEffect(() => closeKeepingCount, [closeKeepingCount]);

    // The workout moved on (the last set saved, a superset turn, or another
    // exercise picked): the camera stays open and watches the new exercise.
    // A count of the old one nobody saved is dropped — the callbacks now
    // write into the new exercise.
    const shownExercise = useRef(exerciseId);
    useEffect(() => {
      if (shownExercise.current === exerciseId) return;
      shownExercise.current = exerciseId;
      clearAutoSave();
      pending.current = null;
      setCarry(0);
      newSetPending.current = false;
      firstRepAt.current = null;
      lastRepEnd.current = null;
      setParts.current = [];
      setSavedAt.current = null;
      setCount(0);
      setRepsSynced([]);
      setLastSummary('');
      setCue(null);
      setTelemetry(null);
      setGuideExpanded(false);
      disposeAllRecorders();
      setIsRecording(false);
      setRecordedClip(null);
      setRecordedReps([]);
      setReplayOpen(false);
      const coach = coachRef.current;
      if (!coach) return; // not filming yet: the setup screen shows the new exercise
      coach.switchKind(kind);
      const line = nextExerciseLine(exerciseName, kind);
      setStatus(line);
      // The status line soon says where to stand; the name stays on the picture.
      showCue({ text: `התרגיל הבא: ${exerciseName}`, bad: false }, NEXT_UP_MS);
      // Not urgent: the set summary that was just spoken finishes first.
      coach.voice.say(line);
    }, [
      clearAutoSave,
      disposeAllRecorders,
      exerciseId,
      exerciseName,
      kind,
      setCarry,
      setRepsSynced,
      showCue,
    ]);

    // The set was finished outside the camera (the workout screen, a keyboard
    // shortcut) while a count waited to be saved: it belonged to that set, so
    // it must not be saved again into the next one. The camera's own saves
    // clear `pending` before the set changes, so they pass through untouched.
    const shownSet = useRef(setIndex);
    useEffect(() => {
      if (shownSet.current === setIndex) return;
      shownSet.current = setIndex;
      if (!pending.current) return;
      clearAutoSave();
      pending.current = null;
      setCarry(0);
      setStatus('הסט נשמר. מנוחה — המצלמה ממשיכה לסט הבא');
    }, [clearAutoSave, setCarry, setIndex]);

    const start = useCallback(async () => {
      const video = videoRef.current;
      const canvas = canvasRef.current;
      if (!video || !canvas) return;
      disposeAllRecorders();
      setIsRecording(false);
      setRecordedClip(null);
      setRecordedReps([]);
      setReplayOpen(false);
      setTelemetry(null);
      stop();
      const gen = generation.current;
      setPhase('loading');
      setError('');
      const watching = latest.current.kind;
      const currentPrefs = prefsRef.current;
      try {
        const coach = await startLiveCoach({
          video,
          canvas,
          kind: watching,
          color: accentColor(),
          voiceMode: currentPrefs.voice,
          rear: currentPrefs.rear,
          showSkeleton: currentPrefs.showSkeleton,
          showAngles: currentPrefs.showAngles,
          showGhost: currentPrefs.showGhost,
          callbacks: {
            onStatus: setStatus,
            onEvent: handleEvent,
            onTelemetry: setTelemetry,
          },
          isCancelled: () => generation.current !== gen,
        });
        if (generation.current !== gen) {
          // Closed (or restarted) while the camera was opening.
          coach.stop();
          return;
        }
        coachRef.current = coach;
        // The workout moved on while the camera was opening (the first model
        // download can take a while): watch the exercise on screen now.
        if (latest.current.kind !== watching) coach.switchKind(latest.current.kind);
        setPhase('running');
      } catch (err) {
        if (generation.current !== gen) return;
        setError(err instanceof FormCheckError ? err.message : 'המצלמה לא נפתחה. אפשר לנסות שוב.');
        setPhase('error');
      }
    }, [disposeAllRecorders, handleEvent, stop]);

    const finishSet = useCallback(() => {
      const now = Date.now();
      if (now - lastFinishAt.current < FINISH_DEBOUNCE_MS) return;
      lastFinishAt.current = now;
      const wasRecording = Boolean(activeRecorderRef.current);
      const { kind: counting, canLog: can, onCompleteSet: complete } = latest.current;
      if (!counting) {
        if (wasRecording) void stopRecording();
        // Nothing is counted here: the button checks the set off as it is
        // in the workout, like the workout screen's own button.
        if (!can) {
          setStatus('כל הסטים של התרגיל כבר הושלמו');
          return;
        }
        complete();
        setStatus('הסט נשמר. מנוחה');
        return;
      }
      finishing.current = true;
      coachRef.current?.finishSet();
      finishing.current = false;
      if (wasRecording) void stopRecording();
      // The set event (if any reps were counted) left its total in `pending`;
      // after "עוד לא סיימתי" with no new reps, the count is still in `carry`.
      commitSet(pending.current?.value ?? carry.current);
    }, [commitSet, stopRecording]);

    // "Not finished yet": keep the count and carry on with the same set.
    const keepGoing = useCallback(() => {
      const p = pending.current;
      clearAutoSave();
      if (!p) return;
      setCarry(p.value);
      pending.current = null;
      newSetPending.current = false;
      setCount(p.value);
      setStatus(`ממשיכים — הספירה ממשיכה מ־${p.value}`);
    }, [clearAutoSave, setCarry]);

    const updatePrefs = useCallback((next: FormCheckPrefs) => {
      prefsRef.current = next;
      setPrefs(next);
      saveFormCheckPrefs(next);
      if (coachRef.current) coachRef.current.voice.mode = next.voice;
    }, []);

    const handleToggleDemoPip = useCallback(() => {
      const cur = prefsRef.current;
      updatePrefs({ ...cur, showDemoPip: !cur.showDemoPip });
    }, [updatePrefs]);

    const handleCloseDemoPip = useCallback(() => {
      const cur = prefsRef.current;
      updatePrefs({ ...cur, showDemoPip: false });
    }, [updatePrefs]);

    const handleToggleAngles = useCallback(() => {
      const cur = prefsRef.current;
      const next = !cur.showAngles;
      updatePrefs({ ...cur, showAngles: next });
      coachRef.current?.setVisuals?.({ showAngles: next });
    }, [updatePrefs]);

    const handleToggleGhost = useCallback(() => {
      const cur = prefsRef.current;
      const next = !cur.showGhost;
      updatePrefs({ ...cur, showGhost: next });
      coachRef.current?.setVisuals?.({ showGhost: next });
    }, [updatePrefs]);

    const handleFlipCamera = useCallback(async () => {
      const coach = coachRef.current;
      if (!coach || flippingRef.current) return;
      const gen = generation.current;
      const nextRear = !prefsRef.current.rear;
      flippingRef.current = true;
      try {
        await coach.flipCamera?.(nextRear);
        if (!mountedRef.current || generation.current !== gen) return;
        updatePrefs({ ...prefsRef.current, rear: nextRear });
      } catch (err) {
        if (!mountedRef.current || generation.current !== gen) return;
        setStatus(
          err instanceof FormCheckError ? err.message : 'לא הצלחנו להחליף מצלמה — אפשר לנסות שוב.'
        );
      } finally {
        flippingRef.current = false;
      }
    }, [updatePrefs]);

    const handleCloseReplay = useCallback(() => setReplayOpen(false), []);

    const handleReplayAskCoach = useCallback(
      (summary: string) => {
        setReplayOpen(false);
        closeKeepingCount();
        onAskCoach?.(summary);
      },
      [closeKeepingCount, onAskCoach]
    );

    const sayLine = useCallback((text: string) => coachRef.current?.voice.say(text, true), []);
    const running = phase === 'running';
    const restOverlayActive = Boolean(running && rest?.rest.active && !autoSave);
    return (
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: running ? 12 : 10,
          flex: 1,
          minHeight: 0,
        }}
      >
        <Stage videoRef={videoRef} canvasRef={canvasRef} mirror={!prefs.rear}>
          {running && setup && <BigCount value={count} unit={unit} />}
          {running && kind && (
            <FormCheckHudBar
              kind={kind}
              telemetry={telemetry}
              reps={reps}
              rearCamera={prefs.rear}
              showDemoPip={prefs.showDemoPip}
              showGhost={prefs.showGhost}
              showAngles={prefs.showAngles}
              canRecord={recordingSupported}
              recording={isRecording}
              onToggleDemoPip={handleToggleDemoPip}
              onToggleGhost={handleToggleGhost}
              onToggleAngles={handleToggleAngles}
              onFlipCamera={handleFlipCamera}
              onToggleRecord={handleToggleRecord}
            />
          )}
          {running && kind && prefs.showDemoPip && !restOverlayActive && (
            <div
              style={{
                position: 'absolute',
                insetInlineStart: 12,
                bottom: 72,
                zIndex: 2,
              }}
            >
              <ExerciseFormGuide kind={kind} mode="pip" onClose={handleCloseDemoPip} />
            </div>
          )}
          <CueBubble cue={running ? cue : null} />
          {running && rest && !autoSave && (
            // One voice at a time: if the workout's own countdown speaks, it
            // covers the rest; the camera stays quiet.
            <CameraRest controls={rest} say={rest.appSpeaks ? undefined : sayLine} />
          )}
          {!running && (
            <div
              style={{
                position: 'absolute',
                inset: 0,
                overflowY: 'auto',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: setup && kind ? 'flex-start' : 'center',
                gap: setup && kind ? 8 : 10,
                padding: setup && kind ? '10px 14px' : 20,
                color: INK,
                textAlign: setup && kind ? 'start' : 'center',
                background:
                  'linear-gradient(180deg, rgba(13, 21, 22, 0.94) 0%, rgba(0, 0, 0, 0.98) 100%)',
              }}
            >
              {phase === 'loading' && (
                <p
                  role="status"
                  style={{
                    margin: 0,
                    padding: '8px 12px',
                    borderRadius: 'var(--radius-lg)',
                    background: 'color-mix(in srgb, var(--fs-accent) 16%, rgba(0, 0, 0, 0.6))',
                    border: '1px solid color-mix(in srgb, var(--fs-accent) 42%, transparent)',
                    fontSize: 14,
                    fontWeight: 700,
                    textAlign: 'center',
                  }}
                >
                  {status || 'טוען…'}
                </p>
              )}
              {phase === 'error' && (
                <p
                  role="alert"
                  style={{
                    margin: 0,
                    padding: '8px 12px',
                    borderRadius: 'var(--radius-lg)',
                    background: 'color-mix(in srgb, var(--fs-warn) 16%, rgba(0, 0, 0, 0.6))',
                    border: '1px solid color-mix(in srgb, var(--fs-warn) 45%, transparent)',
                    fontSize: 14,
                    fontWeight: 700,
                    color: 'var(--fs-warn)',
                    textAlign: 'center',
                  }}
                >
                  {error}
                </p>
              )}

              {setup && kind ? (
                <>
                  <ExerciseFormGuide
                    kind={kind}
                    mode="full"
                    compact={!guideExpanded}
                    surface="stage"
                  />

                  <div
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 2,
                      paddingInline: 2,
                    }}
                  >
                    <p
                      style={{
                        margin: 0,
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 6,
                        fontFamily: 'var(--font-display)',
                        fontWeight: 700,
                        fontSize: 14.5,
                        color: INK,
                      }}
                    >
                      <Camera
                        size={15}
                        strokeWidth={2.2}
                        aria-hidden
                        style={{ color: 'var(--fs-accent)', flexShrink: 0 }}
                      />
                      <span>{VIEW_LABEL[setup.view]}</span>
                    </p>
                    <p style={{ margin: 0, fontSize: 13, lineHeight: 1.38, opacity: 0.9 }}>
                      {setup.tip}
                    </p>
                  </div>

                  <button
                    type="button"
                    aria-expanded={guideExpanded}
                    onClick={() => setGuideExpanded((v) => !v)}
                    className="active:scale-[0.97] motion-reduce:active:scale-100 transition-transform duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fs-accent)]"
                    style={{
                      minHeight: 44,
                      width: '100%',
                      padding: '0 14px',
                      borderRadius: 'var(--radius-full)',
                      background: 'rgba(255, 255, 255, 0.08)',
                      border: '1px solid rgba(255, 255, 255, 0.16)',
                      color: INK,
                      fontSize: 13.5,
                      fontWeight: 700,
                      whiteSpace: 'nowrap',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 8,
                    }}
                  >
                    <span>
                      {guideExpanded ? 'הסתרת ההוראות המלאות' : 'איך לבצע ומה המצלמה בודקת'}
                    </span>
                    {guideExpanded ? (
                      <ChevronUp size={16} aria-hidden />
                    ) : (
                      <ChevronDown size={16} aria-hidden />
                    )}
                  </button>

                  <p
                    style={{
                      margin: 0,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 6,
                      fontSize: 11.5,
                      opacity: 0.72,
                      textAlign: 'center',
                      lineHeight: 1.35,
                    }}
                  >
                    <ShieldCheck
                      size={14}
                      aria-hidden
                      style={{ color: 'var(--fs-accent)', flexShrink: 0 }}
                    />
                    <span>
                      הווידאו נשאר בטלפון — לא נשמר ולא נשלח. בפעם הראשונה נטענים בערך{' '}
                      <span dir="ltr" className="kinetic-number">
                        {POSE_DOWNLOAD_MB}
                      </span>{' '}
                      מגה.
                    </span>
                  </p>
                </>
              ) : (
                <>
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
                    את התרגיל הזה המצלמה לא סופרת
                  </p>
                  <p style={{ margin: 0, fontSize: 15, lineHeight: 1.5, opacity: 0.9 }}>
                    היא תציג את המנוחה ותתחיל לספור לבד בתרגיל הבא שהיא מכירה.
                  </p>
                  <p style={{ margin: 0, fontSize: 13, opacity: 0.7 }}>
                    הווידאו נשאר בטלפון — לא נשמר ולא נשלח. בפעם הראשונה נטענים בערך{' '}
                    <span dir="ltr" className="kinetic-number">
                      {POSE_DOWNLOAD_MB}
                    </span>{' '}
                    מגה.
                  </p>
                </>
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
        {running && autoSave && <AutoSaveStrip text={autoSave.text} onKeepGoing={keepGoing} />}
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
        {!running && (
          <Segmented
            label="סיום הסט"
            value={prefs.autoFinish ? 'auto' : 'tap'}
            options={FINISH_OPTIONS}
            onChange={(id) => updatePrefs({ ...prefs, autoFinish: id === 'auto' })}
          />
        )}

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {running ? (
            <>
              {canLog || !onNext ? (
                <PillButton primary onClick={finishSet}>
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
                <PillButton
                  onClick={() => setReplayOpen(true)}
                  style={{
                    border: '1px solid color-mix(in srgb, var(--fs-accent) 55%, transparent)',
                    background: 'color-mix(in srgb, var(--fs-accent) 14%, rgba(255,255,255,0.08))',
                  }}
                >
                  <Play size={17} aria-hidden style={{ color: 'var(--fs-accent)' }} />
                  צפייה ב־Replay
                </PillButton>
              )}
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

        <SetReplaySheet
          isOpen={replayOpen}
          clip={recordedClip}
          exerciseName={exerciseName}
          reps={recordedReps}
          onAskCoach={onAskCoach ? handleReplayAskCoach : undefined}
          onClose={handleCloseReplay}
        />
      </div>
    );
  }
);

LiveCameraPanel.displayName = 'LiveCameraPanel';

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
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 8,
        padding: '10px 14px',
        borderRadius: 'var(--radius-xl)',
        background: 'rgba(255,255,255,0.08)',
        color: INK,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <p style={{ margin: 0, flex: 1, fontSize: 15, fontWeight: 700 }}>
          {text}. שומר ומתחיל מנוחה…
        </p>
        <button
          type="button"
          onClick={onKeepGoing}
          className="active:scale-[0.97] motion-reduce:active:scale-100 transition-transform duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fs-accent)]"
          style={{
            minHeight: 44,
            padding: '0 14px',
            borderRadius: 'var(--radius-full)',
            fontWeight: 700,
            fontSize: 14,
            whiteSpace: 'nowrap',
            color: INK,
            background: 'rgba(255,255,255,0.14)',
            border: '1px solid rgba(255,255,255,0.2)',
          }}
        >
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
