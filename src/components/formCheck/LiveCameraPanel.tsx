// LiveCameraPanel — the phone watches the set: counts reps out loud, calls out
// the one fault that matters, and fills the count into the logged set.
// Constants, reducer, and pure helpers live in `liveCameraUtils.ts` for Fast Refresh.
import { memo, useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import type { FormEvent, SetEvent } from '../../services/formCheck/analyser';
import { EXERCISE_GUIDES } from '../../services/formCheck/exerciseGuides';
import { type SetPlace, liveSetEntry, saveFormCheck } from '../../services/formCheck/history';
import { KIND_SETUP } from '../../services/formCheck/moves';
import type { PoseModelQuality } from '../../services/formCheck/poseModel';
import {
  type FormCheckPrefs,
  readFormCheckPrefs,
  saveFormCheckPrefs,
} from '../../services/formCheck/prefs';
import {
  type SetRecorder,
  createSetRecorder,
  isRecordingSupported,
} from '../../services/formCheck/recorder';
import type { MoveKind } from '../../services/formCheck/rules';
import {
  FormCheckError,
  type LiveCoach,
  type RecordedRep,
  startLiveCoach,
} from '../../services/formCheck/session';
import { totalText } from '../../services/formCheck/voice';
import type { RestControls } from '../workout/core/WorkoutContext';
import { CameraRest } from './CameraRest';
import { ExerciseFormGuide } from './ExerciseFormGuide';
import { FormCheckHudBar } from './FormCheckHudBar';
import { LiveCameraDock } from './LiveCameraDock';
import { LiveCameraSetupOverlay } from './LiveCameraSetupOverlay';
import { SetReplaySheet } from './SetReplaySheet';
import { accentColor, cueText } from './formCheckHelpers';
import { BigCount, CueBubble, Stage } from './formCheckUi';
import {
  AUTO_SAVE_MS,
  type CoachVisualOptionsV4,
  FINISH_DEBOUNCE_MS,
  type FormCheckPrefsV4,
  INITIAL_LIVE_SESSION_STATE,
  type LiveCue,
  type LiveTelemetryV4,
  MAX_BACKDATE_S,
  MIN_AUTO_REPS,
  NEXT_UP_MS,
  type PendingSet,
  RESUME_MS,
  dropAndRenumberReps,
  liveSessionReducer,
  nextExerciseLine,
} from './liveCameraUtils';
import './formCheck.css';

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

async function flipCoachCamera(
  coach: LiveCoach,
  nextRear: boolean,
  isStillActive: () => boolean
): Promise<boolean> {
  await coach.flipCamera?.(nextRear);
  return isStillActive();
}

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
    const newSetPending = useRef(false);
    const generation = useRef(0);
    const lastFinishAt = useRef(0);
    const pending = useRef<PendingSet | null>(null);
    const carry = useRef(0);
    const autoTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
    const finishing = useRef(false);
    const lastRepEnd = useRef<number | null>(null);
    const repsRef = useRef<RecordedRep[]>([]);

    const [prefs, setPrefs] = useState(readFormCheckPrefs);
    const prefsRef = useRef(prefs);
    prefsRef.current = prefs;

    const [session, dispatch] = useReducer(liveSessionReducer, INITIAL_LIVE_SESSION_STATE);

    // Local privacy-first composite clip recorder (video + skeleton canvas).
    const recordingSupported = useMemo(() => isRecordingSupported(), []);
    const activeRecorderRef = useRef<SetRecorder | null>(null);
    const clipRecorderRef = useRef<SetRecorder | null>(null);
    const recordGenRef = useRef(0);
    const flippingRef = useRef(false);
    const mountedRef = useRef(true);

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
        dispatch({ type: 'SET_REPS', reps: resolved });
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
      dispatch({ type: 'STOP_RECORDING' });
      const clip = await rec.stop();
      if (!clip || !mountedRef.current || recordGenRef.current !== gen) {
        rec.dispose();
        return;
      }
      clipRecorderRef.current?.dispose();
      clipRecorderRef.current = rec;
      dispatch({ type: 'CLIP_READY', clip, reps: repsRef.current });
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
        dispatch({ type: 'SET_STATUS', status: 'הקלטה מקומית לא זמינה בדפדפן הזה.' });
        return;
      }
      activeRecorderRef.current = rec;
      dispatch({ type: 'START_RECORDING' });
    }, []);

    const handleToggleRecord = useCallback(() => {
      if (activeRecorderRef.current) {
        void stopRecording();
      } else {
        startRecording();
      }
    }, [startRecording, stopRecording]);

    const scheduleCueClear = useCallback((ms: number) => {
      if (cueTimer.current) clearTimeout(cueTimer.current);
      cueTimer.current = setTimeout(() => dispatch({ type: 'SET_CUE', cue: null }), ms);
    }, []);

    const showCue = useCallback(
      (c: LiveCue) => {
        dispatch({ type: 'SET_CUE', cue: c });
        scheduleCueClear(1800);
      },
      [scheduleCueClear]
    );

    const setParts = useRef<SetEvent[]>([]);
    const setSavedAt = useRef<string | null>(null);
    const setSavedPlace = useRef<SetPlace>({});
    const remember = useCallback(() => {
      if (!setSavedAt.current) {
        setSavedAt.current = new Date().toISOString();
        const { setNumber: n, warmup: w } = latest.current;
        setSavedPlace.current = w ? { warmup: true } : { set: n };
      }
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
      dispatch({ type: 'SET_AUTO_SAVE', autoSave: null });
    }, []);

    const setCarry = useCallback((value: number) => {
      carry.current = value;
      if (coachRef.current) coachRef.current.voice.offset = value;
    }, []);

    const commitSet = useCallback(
      (value: number) => {
        const p = pending.current;
        clearAutoSave();
        pending.current = null;
        setCarry(0);
        const { canLog: can, onCount: countCb, onCompleteSet: complete } = latest.current;
        if (!can) {
          dispatch({ type: 'SET_STATUS', status: 'כל הסטים של התרגיל כבר הושלמו' });
          return;
        }
        if (value <= 0) {
          dispatch({
            type: 'SET_STATUS',
            status: 'לא נספר כלום בסט הזה. אפשר לרשום ידנית במסך האימון',
          });
          return;
        }
        if (p && !p.logged) remember();
        if (activeRecorderRef.current) void stopRecording();
        countCb(value);
        complete();
        const since = lastRepEnd.current;
        lastRepEnd.current = null;
        if (since != null) {
          const restedS = Math.round((performance.now() - since) / 1000);
          if (restedS >= 2) latest.current.rest?.add(-Math.min(restedS, MAX_BACKDATE_S));
        }
        dispatch({ type: 'SET_COUNT', count: 0 });
        newSetPending.current = true;
        firstRepAt.current = null;
        dispatch({ type: 'SET_STATUS', status: 'הסט נשמר. מנוחה — המצלמה ממשיכה לסט הבא' });
      },
      [clearAutoSave, remember, setCarry, stopRecording]
    );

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
      setCarry(0);
      const { canLog: can, onCompleteSet: complete, rest: restNow } = latest.current;
      if (p.logged && can) {
        complete();
        restNow?.skip();
        dispatch({ type: 'SET_STATUS', status: 'הסט הקודם נשמר. סט חדש' });
      }
    }, [clearAutoSave, setCarry]);

    const handleEvent = useCallback(
      (e: FormEvent) => {
        if (e.type === 'rep') {
          resumeAfterPending();
          if (firstRepAt.current == null) firstRepAt.current = e.startedAt;
          lastRepEnd.current = e.startedAt + e.durationMs;
          const n = carry.current + e.n;
          dispatch({ type: 'SET_COUNT', count: n });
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
              ...(e.barPath ? { barPath: e.barPath } : {}),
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
          dispatch({ type: 'SET_COUNT', count: carry.current + e.seconds });
        } else if (e.type === 'start') {
          dispatch({ type: 'SET_LAST_SUMMARY', summary: '' });
        } else if (e.type === 'set') {
          if (e.mode === 'reps' && e.dropped?.length) {
            const gone = new Set(e.dropped.map((n) => carry.current + n));
            setRepsSynced((prev) => dropAndRenumberReps(prev, gone));
          }
          const value = carry.current + (e.mode === 'hold' ? e.seconds : e.reps);
          const text = totalText(e, carry.current);
          if (carry.current > 0) setParts.current = [...setParts.current, e];
          else {
            setParts.current = [e];
            setSavedAt.current = null;
          }
          setCarry(0);
          const small = e.mode === 'reps' && value < MIN_AUTO_REPS;
          const logged = latest.current.canLog && value > 0 && !small;
          if (logged) {
            latest.current.onCount(value);
            remember();
          }
          pending.current = { value, text, at: performance.now(), logged, event: e };
          dispatch({ type: 'SET_LAST_SUMMARY', summary: text });
          dispatch({ type: 'SET_COUNT', count: 0 });
          firstRepAt.current = null;
          if (finishing.current) return;
          newSetPending.current = true;
          if (!latest.current.canLog) {
            dispatch({
              type: 'SET_STATUS',
              status: `${text}. כל הסטים של התרגיל כבר הושלמו — לא נרשם`,
            });
          } else if (small) {
            dispatch({
              type: 'SET_STATUS',
              status: `${text}. לא נשמר — אם זה היה סט: "סיום סט"`,
            });
          } else if (logged && prefsRef.current.autoFinish) {
            dispatch({ type: 'SET_AUTO_SAVE', autoSave: { value, text } });
            if (autoTimer.current) clearTimeout(autoTimer.current);
            autoTimer.current = setTimeout(() => commitSet(value), AUTO_SAVE_MS);
            dispatch({ type: 'SET_STATUS', status: `${text}. שומר את הסט ומתחיל מנוחה…` });
          } else {
            dispatch({
              type: 'SET_STATUS',
              status: `${text}. נרשם בסט — כדי לסיים אותו: "סיום סט"`,
            });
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

    const closeKeepingCount = useCallback(() => {
      disposeAllRecorders();
      finishing.current = true;
      coachRef.current?.finishSet();
      finishing.current = false;
      if (autoTimer.current && pending.current) commitSet(pending.current.value);
      stop();
    }, [commitSet, disposeAllRecorders, stop]);

    useEffect(() => closeKeepingCount, [closeKeepingCount]);

    // Follow active workout exercise changes without tearing down the live camera stream.
    const shownExercise = useRef(exerciseId);
    useEffect(() => {
      if (shownExercise.current === exerciseId) return;
      shownExercise.current = exerciseId;
      if (autoTimer.current) clearTimeout(autoTimer.current);
      autoTimer.current = null;
      pending.current = null;
      setCarry(0);
      newSetPending.current = false;
      firstRepAt.current = null;
      lastRepEnd.current = null;
      setParts.current = [];
      setSavedAt.current = null;
      repsRef.current = [];
      disposeAllRecorders();

      const coach = coachRef.current;
      if (!coach) {
        dispatch({ type: 'RESET_FOR_EXERCISE' });
        return;
      }
      coach.switchKind(kind);
      const line = nextExerciseLine(exerciseName, kind);
      dispatch({
        type: 'RESET_FOR_EXERCISE',
        status: line,
        cue: { text: `התרגיל הבא: ${exerciseName}`, bad: false },
      });
      scheduleCueClear(NEXT_UP_MS);
      coach.voice.say(line);
    }, [disposeAllRecorders, exerciseId, exerciseName, kind, scheduleCueClear, setCarry]);

    // Drop stale pending count when the current set is completed outside the camera.
    const shownSet = useRef(setIndex);
    useEffect(() => {
      if (shownSet.current === setIndex) return;
      shownSet.current = setIndex;
      if (!pending.current) return;
      if (autoTimer.current) clearTimeout(autoTimer.current);
      autoTimer.current = null;
      pending.current = null;
      setCarry(0);
      dispatch({ type: 'SET_AUTO_SAVE', autoSave: null });
      dispatch({ type: 'SET_STATUS', status: 'הסט נשמר. מנוחה — המצלמה ממשיכה לסט הבא' });
    }, [setCarry, setIndex]);

    const start = useCallback(async () => {
      const video = videoRef.current;
      const canvas = canvasRef.current;
      if (!video || !canvas) return;
      disposeAllRecorders();
      dispatch({ type: 'BEGIN_START' });
      stop();
      const gen = generation.current;
      const watching = latest.current.kind;
      const currentPrefs = prefsRef.current as FormCheckPrefsV4;
      const startOpts: Parameters<typeof startLiveCoach>[0] & { handsFree?: boolean } = {
        video,
        canvas,
        kind: watching,
        color: accentColor(),
        voiceMode: currentPrefs.voice,
        rear: currentPrefs.rear,
        showSkeleton: currentPrefs.showSkeleton,
        showAngles: currentPrefs.showAngles,
        showGhost: currentPrefs.showGhost,
        showBarPath: currentPrefs.showBarPath,
        handsFree: Boolean(currentPrefs.handsFree),
        poseQuality: currentPrefs.poseQuality,
        callbacks: {
          onStatus: (text) => dispatch({ type: 'SET_STATUS', status: text }),
          onEvent: handleEvent,
          onTelemetry: (t) => dispatch({ type: 'SET_TELEMETRY', telemetry: t }),
        },
        isCancelled: () => generation.current !== gen,
      };
      try {
        const coach = await startLiveCoach(startOpts);
        if (generation.current !== gen) {
          coach.stop();
          return;
        }
        coachRef.current = coach;
        if (latest.current.kind !== watching) coach.switchKind(latest.current.kind);
        dispatch({ type: 'SET_PHASE', phase: 'running' });
      } catch (err) {
        if (generation.current !== gen) return;
        dispatch({
          type: 'SET_PHASE',
          phase: 'error',
          error: err instanceof FormCheckError ? err.message : 'המצלמה לא נפתחה. אפשר לנסות שוב.',
        });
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
        if (!can) {
          dispatch({ type: 'SET_STATUS', status: 'כל הסטים של התרגיל כבר הושלמו' });
          return;
        }
        complete();
        dispatch({ type: 'SET_STATUS', status: 'הסט נשמר. מנוחה' });
        return;
      }
      finishing.current = true;
      coachRef.current?.finishSet();
      finishing.current = false;
      if (wasRecording) void stopRecording();
      commitSet(pending.current?.value ?? carry.current);
    }, [commitSet, stopRecording]);

    const keepGoing = useCallback(() => {
      const p = pending.current;
      clearAutoSave();
      if (!p) return;
      setCarry(p.value);
      pending.current = null;
      newSetPending.current = false;
      dispatch({ type: 'SET_COUNT', count: p.value });
      dispatch({ type: 'SET_STATUS', status: `ממשיכים — הספירה ממשיכה מ־${p.value}` });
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

    const handleToggleBarPath = useCallback(() => {
      const cur = prefsRef.current;
      const next = !cur.showBarPath;
      updatePrefs({ ...cur, showBarPath: next });
      coachRef.current?.setVisuals?.({ showBarPath: next });
    }, [updatePrefs]);

    const handleToggleHandsFree = useCallback(() => {
      const cur = prefsRef.current as FormCheckPrefsV4;
      const next = !cur.handsFree;
      const updated = { ...cur, handsFree: next } as FormCheckPrefsV4;
      prefsRef.current = updated;
      setPrefs(updated);
      saveFormCheckPrefs({ handsFree: next } as Partial<FormCheckPrefs>);
      (coachRef.current?.setVisuals as ((opts: CoachVisualOptionsV4) => void) | undefined)?.({
        handsFree: next,
      });
    }, []);

    const handleTogglePoseQuality = useCallback(() => {
      const cur = prefsRef.current;
      const next: PoseModelQuality = cur.poseQuality === 'accurate' ? 'fast' : 'accurate';
      updatePrefs({ ...cur, poseQuality: next });
    }, [updatePrefs]);

    const handleFlipCamera = useCallback(async () => {
      const coach = coachRef.current;
      if (!coach || flippingRef.current) return;
      const gen = generation.current;
      const nextRear = !prefsRef.current.rear;
      flippingRef.current = true;
      try {
        const stillActive = await flipCoachCamera(
          coach,
          nextRear,
          () => mountedRef.current && generation.current === gen
        );
        if (!stillActive) return;
        updatePrefs({ ...prefsRef.current, rear: nextRear });
      } catch (err) {
        if (!mountedRef.current || generation.current !== gen) return;
        dispatch({
          type: 'SET_STATUS',
          status:
            err instanceof FormCheckError
              ? err.message
              : 'לא הצלחנו להחליף מצלמה — אפשר לנסות שוב.',
        });
      } finally {
        flippingRef.current = false;
      }
    }, [updatePrefs]);

    const handleToggleGuide = useCallback(() => dispatch({ type: 'TOGGLE_GUIDE' }), []);
    const handleOpenReplay = useCallback(
      () => dispatch({ type: 'SET_REPLAY_OPEN', open: true }),
      []
    );
    const handleCloseReplay = useCallback(
      () => dispatch({ type: 'SET_REPLAY_OPEN', open: false }),
      []
    );
    const handleCloseCamera = useCallback(() => {
      closeKeepingCount();
      onClose();
    }, [closeKeepingCount, onClose]);

    const handleReplayAskCoach = useCallback(
      (summaryText: string) => {
        dispatch({ type: 'SET_REPLAY_OPEN', open: false });
        closeKeepingCount();
        onAskCoach?.(summaryText);
      },
      [closeKeepingCount, onAskCoach]
    );

    const sayLine = useCallback((text: string) => coachRef.current?.voice.say(text, true), []);
    const running = session.phase === 'running';
    const restOverlayActive = Boolean(running && rest?.rest.active && !session.autoSave);
    const handsFree = Boolean((prefs as FormCheckPrefsV4).handsFree);
    const hasGuide = Boolean(kind && EXERCISE_GUIDES[kind]);
    const countdownSec =
      (session.telemetry as LiveTelemetryV4 | null)?.handsFreeCountdownSec ?? null;
    const showCountdown =
      running && (countdownSec === 3 || countdownSec === 2 || countdownSec === 1);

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
          {running && setup && <BigCount value={session.count} unit={unit} />}
          {running && kind && (
            <FormCheckHudBar
              kind={kind}
              telemetry={session.telemetry}
              reps={session.reps}
              rearCamera={prefs.rear}
              showDemoPip={prefs.showDemoPip}
              showGhost={prefs.showGhost}
              showBarPath={prefs.showBarPath}
              showAngles={prefs.showAngles}
              canRecord={recordingSupported}
              recording={session.isRecording}
              onToggleDemoPip={handleToggleDemoPip}
              onToggleGhost={handleToggleGhost}
              onToggleBarPath={handleToggleBarPath}
              onToggleAngles={handleToggleAngles}
              onFlipCamera={handleFlipCamera}
              onToggleRecord={handleToggleRecord}
            />
          )}
          {running && kind && hasGuide && prefs.showDemoPip && !restOverlayActive && (
            <div style={{ position: 'absolute', insetInlineStart: 12, bottom: 72, zIndex: 2 }}>
              <ExerciseFormGuide kind={kind} mode="pip" onClose={handleCloseDemoPip} />
            </div>
          )}
          {showCountdown && (
            <div className="fc-handsfree-countdown-wrap">
              <output aria-live="assertive" aria-atomic="true" className="fc-handsfree-countdown">
                <span className="fc-handsfree-countdown-label">מתחילים בעוד</span>
                <span dir="ltr" className="kinetic-number fc-handsfree-countdown-digit">
                  {countdownSec}
                </span>
              </output>
            </div>
          )}
          <CueBubble cue={running ? session.cue : null} />
          {running && rest && !session.autoSave && (
            <CameraRest controls={rest} say={rest.appSpeaks ? undefined : sayLine} />
          )}
          {!running && (
            <LiveCameraSetupOverlay
              phase={session.phase}
              status={session.status}
              error={session.error}
              kind={kind}
              setup={setup}
              exerciseName={exerciseName}
              handsFree={handsFree}
              onToggleHandsFree={handleToggleHandsFree}
              poseQuality={prefs.poseQuality}
              onTogglePoseQuality={handleTogglePoseQuality}
              guideExpanded={session.guideExpanded}
              onToggleGuide={handleToggleGuide}
            />
          )}
        </Stage>

        <LiveCameraDock
          phase={session.phase}
          running={running}
          status={session.status}
          autoSave={session.autoSave}
          reps={session.reps}
          lastSummary={session.lastSummary}
          prefs={prefs}
          canLog={canLog}
          recordedClip={session.recordedClip}
          isRecording={session.isRecording}
          onUpdatePrefs={updatePrefs}
          onKeepGoing={keepGoing}
          onFinishSet={finishSet}
          onNext={onNext}
          onOpenReplay={handleOpenReplay}
          onCloseCamera={handleCloseCamera}
          onStart={start}
        />

        <SetReplaySheet
          isOpen={session.replayOpen}
          clip={session.recordedClip}
          exerciseName={exerciseName}
          reps={session.recordedReps}
          onAskCoach={onAskCoach ? handleReplayAskCoach : undefined}
          onClose={handleCloseReplay}
        />
      </div>
    );
  }
);

LiveCameraPanel.displayName = 'LiveCameraPanel';
