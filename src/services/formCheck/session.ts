// ============================================================================
// formCheck/session — run the analyser on the live camera or on a video file.
// ----------------------------------------------------------------------------
// Ported from IronM (github.com/thetahealth/ironm, Apache-2.0,
// ironm_agent/web/formcheck.js — startCoach / analyseVideo / painter). Frames
// are processed on the device and never stored or uploaded.
// ============================================================================

import { playBeep, unlockAudio } from '../../utils/audio';
import {
  DEPTH_MAX,
  DEPTH_REARM,
  type FormEvent,
  type RepEvent,
  type SetEvent,
  type ViewVote,
  createAnalyser,
} from './analyser';
import { BONES, DOTS, type Landmark } from './geometry';
import { type PoseModel, loadPoseModel } from './poseModel';
import type { MoveKind, RuleId } from './rules';
import { type Voice, type VoiceMode, browserSpeaker, createVoice, unlockSpeech } from './voice';

/** Only the first 3 minutes of a clip are analysed. */
export const VIDEO_MAX_S = 180;
/** A clip that reports neither metadata nor an error within this long is refused. */
const METADATA_TIMEOUT_MS = 15_000;
/** No rep, hold or cue for this long = resting between sets. */
const IDLE_AFTER_MS = 10_000;
/**
 * While resting, look at most this often: every third frame of a 30 fps
 * camera (10 fps). A hair under 100 ms, or rounding makes it every fourth.
 */
const IDLE_FRAME_MS = 90;

export type FormCheckErrorCode =
  | 'insecure'
  | 'no-camera-api'
  | 'permission'
  | 'camera-busy'
  | 'bad-video'
  | 'model';

export class FormCheckError extends Error {
  constructor(
    readonly code: FormCheckErrorCode,
    message: string
  ) {
    super(message);
    this.name = 'FormCheckError';
  }
}

function modelError(err: unknown): FormCheckError {
  return err instanceof FormCheckError
    ? err
    : new FormCheckError(
        'model',
        'לא הצלחנו לטעון את זיהוי התנועה. צריך חיבור לאינטרנט בפעם הראשונה.'
      );
}

/**
 * The live depth gauge: a bar at the edge of the picture that fills as the
 * trainee goes down, with a line where the rep becomes deep enough. It turns
 * the accent colour once past the line — "how much lower" at a glance.
 */
function drawDepth(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  depth: number,
  color: string
) {
  // Sized by the short side: a portrait 360-pixel stream still gets a bar
  // that reads at arm's length.
  const w = Math.max(14, Math.min(W, H) / 18);
  const x = W - w - Math.max(12, W / 30);
  const top = H * 0.18;
  const h = H * 0.56;
  const bar = (y: number, height: number) => {
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(x, y, w, height, w / 2);
    else ctx.rect(x, y, w, height);
    ctx.fill();
  };
  // Dark track with a light rim: visible on a bright wall and in a dim gym.
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  bar(top, h);
  ctx.strokeStyle = 'rgba(255,255,255,0.6)';
  ctx.lineWidth = Math.max(1.5, w / 8);
  ctx.stroke();
  const filled = (Math.min(depth, DEPTH_MAX) / DEPTH_MAX) * h;
  if (filled > 1) {
    ctx.fillStyle = depth >= 1 ? color : 'rgba(255,255,255,0.85)';
    bar(top, filled);
  }
  const lineY = top + h / DEPTH_MAX;
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = Math.max(2, W / 400);
  ctx.beginPath();
  ctx.moveTo(x - w * 0.6, lineY);
  ctx.lineTo(x + w * 1.6, lineY);
  ctx.stroke();
}

/**
 * Dev server only: every frame the live camera analysed (landmarks, 3D
 * skeleton, events) collects on `window.__formCheckTrace`, so a live run can
 * be replayed offline through the analyser. Stripped from production builds.
 */
function devTrace(
  t: number,
  lm: readonly Landmark[] | null,
  world: readonly { x: number; y: number; z: number }[] | null,
  events: readonly FormEvent[]
) {
  const w = window as unknown as { __formCheckTrace?: unknown[] };
  if (!w.__formCheckTrace) return; // switched on by setting it to []
  const r = (v: number) => Math.round(v * 1000) / 1000;
  w.__formCheckTrace.push({
    t: Math.round(t),
    lm: lm?.map((p) => [r(p.x), r(p.y), r(p.visibility)]) ?? null,
    w: world?.map((p) => [r(p.x), r(p.y), r(p.z)]) ?? null,
    ev: events.filter((e) => e.type !== 'status').map((e) => e.type),
  });
}

/** Draw the skeleton over the video, in the brand accent (and the depth gauge). */
export function createPainter(
  canvas: HTMLCanvasElement,
  color: string
): (lm: readonly Landmark[] | null, depth?: number | null) => void {
  const ctx = canvas.getContext('2d');
  return (lm, depth = null) => {
    if (!ctx) return;
    const W = canvas.width;
    const H = canvas.height;
    ctx.clearRect(0, 0, W, H);
    if (!lm) return;
    if (depth != null) drawDepth(ctx, W, H, depth, color);
    ctx.lineWidth = Math.max(3, W / 200);
    ctx.lineCap = 'round';
    ctx.strokeStyle = color;
    for (const [a, b] of BONES) {
      const p = lm[a];
      const q = lm[b];
      if (!p || !q || p.visibility < 0.4 || q.visibility < 0.4) continue;
      ctx.beginPath();
      ctx.moveTo(p.x * W, p.y * H);
      ctx.lineTo(q.x * W, q.y * H);
      ctx.stroke();
    }
    ctx.fillStyle = '#ffffff';
    for (const i of DOTS) {
      const p = lm[i];
      if (!p || p.visibility < 0.4) continue;
      ctx.beginPath();
      ctx.arc(p.x * W, p.y * H, ctx.lineWidth * 1.3, 0, Math.PI * 2);
      ctx.fill();
    }
  };
}

export interface CoachCallbacks {
  onStatus?(text: string): void;
  onEvent?(e: FormEvent): void;
  onFps?(fps: number): void;
}

export interface LiveCoach {
  readonly voice: Voice;
  readonly reps: number;
  /** End the set now: speaks the summary, returns reps (or seconds for holds). */
  finishSet(): SetEvent | null;
  /**
   * The workout moved on: watch another exercise with the camera still open.
   * null = an exercise the camera can't count — it only shows the picture.
   */
  switchKind(next: MoveKind | null): void;
  stop(): void;
}

/**
 * Open the front camera and watch `kind`. Must be called from a tap (iOS
 * unlocks speech only inside a user gesture).
 */
export async function startLiveCoach(opts: {
  video: HTMLVideoElement;
  canvas: HTMLCanvasElement;
  /** null = only show the picture (an exercise the camera can't count). */
  kind: MoveKind | null;
  color: string;
  voiceMode: VoiceMode;
  /** Use the rear camera (someone else films). */
  rear?: boolean;
  callbacks?: CoachCallbacks;
  /** True once the caller no longer wants the camera (screen closed mid-load). */
  isCancelled?: () => boolean;
}): Promise<LiveCoach> {
  const { video, canvas, kind, callbacks: on = {} } = opts;
  unlockSpeech();
  unlockAudio(); // the "deep enough" beep comes from a camera frame, not a tap
  on.onStatus?.('טוען את זיהוי התנועה…');
  let model: PoseModel;
  try {
    model = await loadPoseModel();
  } catch (err) {
    throw modelError(err);
  }
  if (!navigator.mediaDevices?.getUserMedia) {
    throw window.isSecureContext
      ? new FormCheckError('no-camera-api', 'הדפדפן הזה לא תומך במצלמה.')
      : new FormCheckError('insecure', 'המצלמה עובדת רק בכתובת מאובטחת (https).');
  }
  const constraints: MediaStreamConstraints = {
    // The model looks at a 256-pixel crop: a 540p stream is plenty, and
    // half the pixels of 720p to copy to the GPU on every frame.
    video: {
      facingMode: opts.rear ? 'environment' : 'user',
      width: { ideal: 960 },
      height: { ideal: 540 },
      frameRate: { ideal: 30 },
    },
    audio: false,
  };
  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia(constraints);
  } catch (err) {
    const name = (err as { name?: string })?.name;
    throw name === 'NotAllowedError' || name === 'SecurityError'
      ? new FormCheckError(
          'permission',
          'אין הרשאה למצלמה. אפשר לאשר אותה בהגדרות הדפדפן או הטלפון ולנסות שוב.'
        )
      : new FormCheckError('camera-busy', 'המצלמה לא נפתחה — אולי אפליקציה אחרת משתמשת בה.');
  }
  const releaseStream = () => {
    for (const track of stream.getTracks()) track.stop();
    video.srcObject = null;
  };
  if (opts.isCancelled?.()) {
    releaseStream();
    throw new FormCheckError('camera-busy', 'המצלמה נסגרה.');
  }
  video.srcObject = stream;
  video.muted = true;
  video.playsInline = true;
  try {
    await video.play();
  } catch {
    releaseStream();
    throw new FormCheckError('camera-busy', 'המצלמה לא נפתחה. אפשר לנסות שוב.');
  }
  // The first detection compiles the GPU shaders — seconds on a phone. Do it
  // now, while "loading" is on screen, not on the first frame of the set: in
  // a live run it cost the first rep and a half.
  if (video.readyState >= 2) {
    try {
      model.detect(video, performance.now());
    } catch {
      // A broken GPU path falls back to the CPU inside the model.
    }
  }

  // Keep the screen on during the set; the lock drops when the app goes to
  // the background, so take it again when it comes back.
  let wake: WakeLockSentinel | null = null;
  const lockScreen = async () => {
    try {
      wake = (await navigator.wakeLock?.request('screen')) ?? null;
    } catch {
      // Wake lock unsupported or denied — the screen may dim on long sets.
    }
  };
  await lockScreen();
  const onVisible = () => {
    if (document.visibilityState !== 'visible') return;
    void lockScreen();
    void resume();
  };
  document.addEventListener('visibilitychange', onVisible);

  const voice = createVoice(browserSpeaker(), opts.voiceMode);
  const draw = createPainter(canvas, opts.color);
  let analyser: ReturnType<typeof createAnalyser> | null = null;
  let watching: MoveKind | null = kind;
  let running = true;
  let lastTime = -1;
  let frames = 0;
  let fpsAt = performance.now();
  let raf = 0;
  let vfc = 0;
  // Between sets nothing happens for minutes: run the model at 10 fps then
  // (counting holds at 10 fps on the test clips) to keep the phone cool.
  let lastActive = performance.now();
  let lastDetect = 0;
  // One short beep per rep when it gets deep enough (with the voice on).
  let deepBeeped = false;
  const depthBeep = (depth: number | null) => {
    if (depth == null) return;
    if (depth < DEPTH_REARM) deepBeeped = false;
    else if (depth >= 1 && !deepBeeped) {
      deepBeeped = true;
      if (voice.mode !== 'mute') playBeep(1320, 70);
    }
  };
  // One callback per frame the camera actually delivered. requestAnimationFrame
  // with a currentTime check ran the model twice on some frames and skipped
  // others on a live stream.
  const hasRvfc = typeof video.requestVideoFrameCallback === 'function';
  const schedule = () => {
    if (!running) return;
    if (hasRvfc) vfc = video.requestVideoFrameCallback(loop);
    else raf = requestAnimationFrame(loop);
  };

  const emit = (events: readonly FormEvent[]) => {
    voice.hear(events);
    for (const e of events) {
      if (e.type !== 'status' && e.type !== 'set') lastActive = performance.now();
      if (e.type === 'status') on.onStatus?.(e.text);
      else on.onEvent?.(e);
    }
  };

  // Back from the background (a message, a call): the phone pauses the video
  // and may end the camera track. Without this the picture froze and nothing
  // was counted for the rest of the workout.
  let resuming = false;
  const watchTrack = () => {
    const track = stream.getVideoTracks()[0];
    if (!track) return;
    track.onended = () => {
      if (document.visibilityState === 'visible') void resume();
    };
  };
  const resume = async () => {
    if (!running || resuming) return;
    resuming = true;
    try {
      if (stream.getVideoTracks()[0]?.readyState === 'ended') {
        const next = await navigator.mediaDevices.getUserMedia(constraints);
        if (!running) {
          for (const track of next.getTracks()) track.stop();
          return;
        }
        stream = next;
        video.srcObject = next;
        watchTrack();
      }
      if (video.paused) await video.play();
      // A frame callback asked for while the video was stopped may never come.
      if (hasRvfc) video.cancelVideoFrameCallback(vfc);
      cancelAnimationFrame(raf);
      schedule();
    } catch {
      on.onStatus?.('המצלמה נעצרה. אפשר לסגור את המצלמה ולפתוח אותה שוב.');
    } finally {
      resuming = false;
    }
  };
  watchTrack();

  const loop = (_now?: number, meta?: VideoFrameCallbackMetadata) => {
    if (!running) return;
    const frameTime = meta?.mediaTime ?? video.currentTime;
    const at = performance.now();
    const resting = at - lastActive > IDLE_AFTER_MS && at - lastDetect < IDLE_FRAME_MS;
    const current = watching;
    if (current && video.readyState >= 2 && frameTime !== lastTime && !resting) {
      lastDetect = at;
      lastTime = frameTime;
      if (canvas.width !== video.videoWidth || canvas.height !== video.videoHeight) {
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
        analyser = null;
      }
      if (!analyser && canvas.width && canvas.height) {
        analyser = createAnalyser({ width: canvas.width, height: canvas.height, kind: current });
      }
      const now = performance.now();
      let lm: readonly Landmark[] | null;
      try {
        lm = model.detect(video, now);
      } catch {
        running = false;
        on.onStatus?.('זיהוי התנועה נעצר. אפשר לסגור ולנסות שוב.');
        return;
      }
      const events = analyser ? analyser.step(lm, now, model.world) : [];
      if (import.meta.env.DEV) devTrace(now, lm, model.world, events);
      const depth = analyser?.depth ?? null;
      draw(lm, depth);
      depthBeep(depth);
      emit(events);
      frames += 1;
      if (now - fpsAt >= 1000) {
        on.onFps?.(Math.round((frames * 1000) / (now - fpsAt)));
        frames = 0;
        fpsAt = now;
      }
    }
    schedule();
  };
  schedule();

  return {
    voice,
    get reps() {
      return analyser?.reps ?? 0;
    },
    finishSet() {
      const events = analyser ? analyser.endSet() : [];
      emit(events);
      return (events.find((e) => e.type === 'set') as SetEvent | undefined) ?? null;
    },
    switchKind(next) {
      // A fresh analyser: the new exercise starts from its own start position.
      watching = next;
      analyser = null;
      deepBeeped = false;
      voice.offset = 0;
      lastActive = performance.now();
      draw(null);
    },
    stop() {
      running = false;
      cancelAnimationFrame(raf);
      if (hasRvfc) video.cancelVideoFrameCallback(vfc);
      document.removeEventListener('visibilitychange', onVisible);
      video.pause();
      releaseStream();
      draw(null);
      wake?.release().catch(() => undefined);
      if ('speechSynthesis' in window) window.speechSynthesis.cancel();
    },
  };
}

// ---- Video file analysis ----------------------------------------------------

export interface RecordedRep {
  readonly n: number;
  /** Seconds into the clip where the rep finished. */
  readonly at: number;
  /** Seconds into the clip where the rep started. */
  readonly startAt: number;
  readonly durationS: number;
  readonly faults: RuleId[];
  readonly detail: string;
  readonly unclear: boolean;
  /** False for count-only reps (technique not checked). */
  readonly judged: boolean;
}

export interface VideoResult {
  readonly kind: MoveKind;
  readonly view: ViewVote | null;
  readonly started: boolean;
  readonly reps: RecordedRep[];
  readonly cues: { id: RuleId; at: number }[];
  readonly sets: (SetEvent & { at: number })[];
  readonly frames: number;
  readonly seen: number;
  readonly seconds: number;
  readonly lastStatus: string;
  /** The counted signal over time (for the movement timeline). */
  readonly trace: { t: number; v: number }[];
}

/** Accumulates analyser events into a per-clip result (pure, testable). */
export function createRecorder(kind: MoveKind) {
  const r = {
    kind,
    view: null as ViewVote | null,
    started: false,
    reps: [] as RecordedRep[],
    cues: [] as { id: RuleId; at: number }[],
    sets: [] as (SetEvent & { at: number })[],
    frames: 0,
    seen: 0,
    seconds: 0,
    lastStatus: '',
    trace: [] as { t: number; v: number }[],
  };
  const add = (events: readonly FormEvent[], at: number) => {
    for (const e of events) {
      if (e.type === 'status') r.lastStatus = e.text;
      else if (e.type === 'start') {
        r.started = true;
        r.view = e.view;
      } else if (e.type === 'rep') r.reps.push(toRecorded(e, r.reps.length + 1, at));
      else if (e.type === 'cue') r.cues.push({ id: e.id, at });
      else if (e.type === 'set') {
        // Reps the set end trimmed (picking the weight up / putting it down)
        // were already listed: take them out and renumber the set's reps.
        if (e.mode === 'reps' && e.dropped?.length) {
          const first = r.reps.length - e.reps - e.dropped.length;
          const gone = new Set(e.dropped.map((n) => first + n - 1));
          r.reps = r.reps.filter((_, i) => !gone.has(i)).map((x, i) => ({ ...x, n: i + 1 }));
        }
        r.sets.push({ ...e, at });
      }
    }
  };
  return {
    frame(
      lm: readonly Landmark[] | null,
      events: readonly FormEvent[],
      at: number,
      metric: number | null
    ) {
      r.frames += 1;
      if (lm) r.seen += 1;
      r.seconds = Math.max(r.seconds, at);
      if (metric != null && Number.isFinite(metric)) r.trace.push({ t: at, v: metric });
      add(events, at);
    },
    add,
    result: (): VideoResult => ({
      ...r,
      reps: [...r.reps],
      cues: [...r.cues],
      sets: [...r.sets],
      trace: [...r.trace],
    }),
  };
}

function toRecorded(e: RepEvent, n: number, at: number): RecordedRep {
  const durationS = e.durationMs / 1000;
  return {
    n,
    at,
    startAt: Math.max(0, at - durationS),
    durationS,
    faults: e.faults,
    detail: e.detail,
    unclear: e.unclear,
    judged: e.judged,
  };
}

export interface VideoRun {
  readonly done: Promise<VideoResult>;
  /** Stop analysing now; the result so far resolves `done`. */
  stop(): void;
  /** Free the clip's object URL (call when the screen closes). */
  release(): void;
}

/** Walk a chosen clip frame by frame with the same rules as the live camera. */
export async function analyseVideo(opts: {
  file: Blob;
  kind: MoveKind;
  video: HTMLVideoElement;
  canvas: HTMLCanvasElement;
  color: string;
  onStatus?(text: string): void;
  onEvent?(e: FormEvent, at: number): void;
  onProgress?(fraction: number): void;
  /** True once the caller left (screen closed while the model was loading). */
  isCancelled?: () => boolean;
}): Promise<VideoRun> {
  const { video, canvas, kind } = opts;
  const cancelled = () => new FormCheckError('bad-video', 'הניתוח בוטל.');
  opts.onStatus?.('טוען את זיהוי התנועה…');
  let model: PoseModel;
  try {
    model = await loadPoseModel();
  } catch (err) {
    throw modelError(err);
  }
  if (opts.isCancelled?.()) throw cancelled();
  const url = URL.createObjectURL(opts.file);
  video.muted = true;
  video.playsInline = true;
  video.loop = false;
  video.src = url;
  try {
    await new Promise<void>((resolve, reject) => {
      const bad = () =>
        reject(new FormCheckError('bad-video', 'אי אפשר לנגן את הסרטון הזה. כדאי לנסות קובץ MP4.'));
      // Some files fire neither event: don't leave the screen on "running" forever.
      const timer = setTimeout(bad, METADATA_TIMEOUT_MS);
      video.onloadedmetadata = () => {
        clearTimeout(timer);
        resolve();
      };
      video.onerror = () => {
        clearTimeout(timer);
        bad();
      };
    });
    if (opts.isCancelled?.()) throw cancelled();
  } catch (err) {
    video.removeAttribute('src');
    URL.revokeObjectURL(url);
    throw err;
  }
  const end = Math.min(Number.isFinite(video.duration) ? video.duration : VIDEO_MAX_S, VIDEO_MAX_S);
  canvas.width = video.videoWidth;
  canvas.height = video.videoHeight;
  const analyser = createAnalyser({ width: video.videoWidth, height: video.videoHeight, kind });
  const rec = createRecorder(kind);
  const draw = createPainter(canvas, opts.color);
  const t0 = performance.now();
  let finished = false;
  let last = -1;
  let resolveDone: (r: VideoResult) => void = () => undefined;
  const done = new Promise<VideoResult>((resolve) => {
    resolveDone = resolve;
  });

  const finish = () => {
    if (finished) return;
    finished = true;
    video.pause();
    video.onended = null;
    rec.add(analyser.endSet(), Math.max(last, 0));
    // Clear the last skeleton: the clip is replayed rep by rep afterwards.
    draw(null);
    resolveDone(rec.result());
  };

  const hasRvfc = 'requestVideoFrameCallback' in HTMLVideoElement.prototype;
  const next = () => {
    if (hasRvfc) video.requestVideoFrameCallback((_now, meta) => step(meta.mediaTime));
    else requestAnimationFrame(() => step(video.currentTime));
  };
  function step(mediaTime: number) {
    if (finished) return;
    const at = mediaTime;
    if (at > last) {
      last = at;
      let lm: readonly Landmark[] | null;
      try {
        lm = model.detect(video, t0 + at * 1000);
      } catch {
        opts.onStatus?.('זיהוי התנועה נעצר. התוצאה עד כאן:');
        finish();
        return;
      }
      draw(lm);
      const events = analyser.step(lm, at * 1000, model.world);
      rec.frame(lm, events, at, analyser.metric);
      for (const e of events) {
        if (e.type === 'status') opts.onStatus?.(e.text);
        else opts.onEvent?.(e, at);
      }
      opts.onProgress?.(Math.min(1, at / (end || 1)));
    }
    if (video.ended || video.currentTime >= end) finish();
    else next();
  }
  video.onended = finish;
  try {
    await video.play();
  } catch {
    video.removeAttribute('src');
    URL.revokeObjectURL(url);
    throw new FormCheckError('bad-video', 'אי אפשר לנגן את הסרטון הזה. כדאי לנסות קובץ MP4.');
  }
  next();
  return {
    done,
    stop: finish,
    release: () => {
      finish();
      video.removeAttribute('src');
      video.load();
      URL.revokeObjectURL(url);
    },
  };
}
