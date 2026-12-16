// Pure constants, option lists, types, and reducer for LiveCameraPanel.
import type { SetEvent } from '../../services/formCheck/analyser';
import { KIND_SETUP } from '../../services/formCheck/moves';
import type { FormCheckPrefs } from '../../services/formCheck/prefs';
import type { RecordedClip } from '../../services/formCheck/recorder';
import type { MoveKind } from '../../services/formCheck/rules';
import type {
  CoachVisualOptions,
  LiveTelemetry,
  RecordedRep,
} from '../../services/formCheck/session';
import type { CoverageMode, PartialBodyPreference } from '../../services/formCheck/visibilityScope';
import type { VoiceMode } from '../../services/formCheck/voice';
import { VIEW_LABEL } from './formCheckHelpers';

/** Forward-compatible V4 extensions while parallel session/prefs updates land. */
export type LiveTelemetryV4 = LiveTelemetry & {
  readonly coverageMode?: CoverageMode | null;
  readonly oblique3d?: boolean;
  readonly handsFreeCountdownSec?: 3 | 2 | 1 | null;
};

export type FormCheckPrefsV4 = FormCheckPrefs & {
  readonly handsFree?: boolean;
};

export type CoachVisualOptionsV4 = CoachVisualOptions & {
  readonly handsFree?: boolean;
};

export const PARTIAL_BODY_SETUP_HE: Readonly<Record<PartialBodyPreference, string>> = {
  upper: 'עובד גם בצילום פלג גוף עליון בלבד',
  lower: 'עובד גם בצילום פלג גוף תחתון בלבד',
  full: 'תומך בגוף מלא, פרופיל צד וזווית אלכסונית 3D',
};

export const CUE_MS = 1800;
/** How long "התרגיל הבא: …" stays on the picture after the workout moves on. */
export const NEXT_UP_MS = 5000;
/** After the camera sees the set end, wait this long before saving it (a chance to say "not yet"). */
export const AUTO_SAVE_MS = 5000;
/**
 * The rest timer starts when the set is saved, which can be a while after the
 * last rep (the camera waits to be sure). Count that time as rest, up to this.
 */
export const MAX_BACKDATE_S = 25;
/** Fewer reps are never saved by themselves: a sip from a bottle looks like a curl. */
export const MIN_AUTO_REPS = 3;
/** Moving again within this long after the camera saw the set end = it was only a pause. */
export const RESUME_MS = 15000;
/** Ignore a second "finish set" tap within this window (a double tap). */
export const FINISH_DEBOUNCE_MS = 1500;

export const VOICE_OPTIONS: readonly { id: VoiceMode; label: string }[] = [
  { id: 'mute', label: 'בלי קול' },
  { id: 'count', label: 'רק ספירה' },
  { id: 'cue', label: 'ספירה והערות' },
];

export const CAMERA_OPTIONS: readonly { id: 'front' | 'rear'; label: string }[] = [
  { id: 'front', label: 'מצלמה קדמית' },
  { id: 'rear', label: 'מצלמה אחורית' },
];

export const FINISH_OPTIONS: readonly { id: 'auto' | 'tap'; label: string }[] = [
  { id: 'auto', label: 'סיום סט אוטומטי' },
  { id: 'tap', label: 'סיום בלחיצה' },
];

/** A set the camera saw end that nobody saved yet. */
export interface PendingSet {
  readonly value: number;
  readonly text: string;
  /** performance.now() when the camera saw it end. */
  readonly at: number;
  /** Already written into the set row (and the check history). */
  readonly logged: boolean;
  readonly event: SetEvent;
}

export type LivePhase = 'setup' | 'loading' | 'running' | 'error';

export interface LiveCue {
  readonly text: string;
  readonly bad: boolean;
}

export interface LiveSessionState {
  readonly phase: LivePhase;
  readonly error: string;
  readonly status: string;
  readonly count: number;
  readonly cue: LiveCue | null;
  readonly reps: RecordedRep[];
  readonly lastSummary: string;
  readonly autoSave: { readonly value: number; readonly text: string } | null;
  readonly telemetry: LiveTelemetry | null;
  readonly guideExpanded: boolean;
  readonly isRecording: boolean;
  readonly recordedClip: RecordedClip | null;
  readonly recordedReps: RecordedRep[];
  readonly replayOpen: boolean;
}

export const INITIAL_LIVE_SESSION_STATE: LiveSessionState = {
  phase: 'setup',
  error: '',
  status: '',
  count: 0,
  cue: null,
  reps: [],
  lastSummary: '',
  autoSave: null,
  telemetry: null,
  guideExpanded: false,
  isRecording: false,
  recordedClip: null,
  recordedReps: [],
  replayOpen: false,
};

export type LiveSessionAction =
  | { type: 'SET_PHASE'; phase: LivePhase; error?: string }
  | { type: 'SET_STATUS'; status: string }
  | { type: 'SET_COUNT'; count: number }
  | { type: 'SET_CUE'; cue: LiveCue | null }
  | { type: 'SET_REPS'; reps: RecordedRep[] }
  | { type: 'SET_LAST_SUMMARY'; summary: string }
  | { type: 'SET_AUTO_SAVE'; autoSave: { value: number; text: string } | null }
  | { type: 'SET_TELEMETRY'; telemetry: LiveTelemetry | null }
  | { type: 'TOGGLE_GUIDE' }
  | { type: 'START_RECORDING' }
  | { type: 'STOP_RECORDING' }
  | { type: 'CLIP_READY'; clip: RecordedClip; reps: RecordedRep[] }
  | { type: 'SET_REPLAY_OPEN'; open: boolean }
  | { type: 'BEGIN_START' }
  | { type: 'RESET_FOR_EXERCISE'; status?: string; cue?: LiveCue | null };

export function liveSessionReducer(
  state: LiveSessionState,
  action: LiveSessionAction
): LiveSessionState {
  switch (action.type) {
    case 'SET_PHASE':
      return {
        ...state,
        phase: action.phase,
        error: action.error !== undefined ? action.error : state.error,
      };
    case 'SET_STATUS':
      return { ...state, status: action.status };
    case 'SET_COUNT':
      return { ...state, count: action.count };
    case 'SET_CUE':
      return { ...state, cue: action.cue };
    case 'SET_REPS':
      return { ...state, reps: action.reps };
    case 'SET_LAST_SUMMARY':
      return { ...state, lastSummary: action.summary };
    case 'SET_AUTO_SAVE':
      return { ...state, autoSave: action.autoSave };
    case 'SET_TELEMETRY':
      return { ...state, telemetry: action.telemetry };
    case 'TOGGLE_GUIDE':
      return { ...state, guideExpanded: !state.guideExpanded };
    case 'START_RECORDING':
      return { ...state, isRecording: true, replayOpen: false };
    case 'STOP_RECORDING':
      return { ...state, isRecording: false };
    case 'CLIP_READY':
      return { ...state, recordedClip: action.clip, recordedReps: action.reps };
    case 'SET_REPLAY_OPEN':
      return { ...state, replayOpen: action.open };
    case 'BEGIN_START':
      return {
        ...state,
        phase: 'loading',
        error: '',
        telemetry: null,
        isRecording: false,
        recordedClip: null,
        recordedReps: [],
        replayOpen: false,
      };
    case 'RESET_FOR_EXERCISE':
      return {
        ...state,
        count: 0,
        reps: [],
        lastSummary: '',
        autoSave: null,
        telemetry: null,
        guideExpanded: false,
        isRecording: false,
        recordedClip: null,
        recordedReps: [],
        replayOpen: false,
        status: action.status !== undefined ? action.status : state.status,
        cue: action.cue !== undefined ? action.cue : null,
      };
    default:
      return state;
  }
}

/** What the camera says when the workout moves on to another exercise. */
export function nextExerciseLine(name: string, kind: MoveKind | null): string {
  return kind
    ? `התרגיל הבא: ${name}. ${VIEW_LABEL[KIND_SETUP[kind].view]}`
    : `התרגיל הבא: ${name}. את התרגיל הזה המצלמה לא סופרת`;
}

/** Single-pass filter + renumber for trimmed reps (avoids chained filter().map()). */
export function dropAndRenumberReps(
  prev: readonly RecordedRep[],
  gone: ReadonlySet<number>
): RecordedRep[] {
  const next: RecordedRep[] = [];
  for (let i = 0; i < prev.length; i++) {
    const r = prev[i];
    if (r && !gone.has(r.n)) {
      next.push({ ...r, n: next.length + 1 });
    }
  }
  return next;
}
