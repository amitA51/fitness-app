// ============================================================================
// formCheck/analyser — skeleton frames in, workout events out.
// ----------------------------------------------------------------------------
// Ported from IronM (github.com/thetahealth/ironm, Apache-2.0,
// ironm_agent/web/formcheck.js — createAnalyser). Touches no camera and no DOM,
// so it runs in unit tests on recorded landmark sequences.
//
// step(landmarks, timeMs) is called once per frame and returns what happened:
//   status — a setup hint ("להתרחק קצת…"), only when it changes
//   start  — the trainee is in position; counting begins
//   cue    — a fault worth saying now
//   rep    — one rep finished (with its faults, a measured detail and timing)
//   tick   — a held position gained a second (planks)
//   set    — the set ended (idle, walked away, or finishSet())
//
// Added for Sparkos: every rep carries its start time and duration, so the UI
// can show tempo per rep and how much the set slowed down (KineticAI-style
// rep timeline; the idea, not the code).
// ============================================================================

import type { RepBarPathSummary, SetBarPathSummary } from './barPath';
import {
  BODY_POINTS,
  type JointKey,
  type Landmark,
  MOUTH_L,
  MOUTH_R,
  NOSE,
  P,
  SIDE_INDEX,
  type SideJoints,
  createGeometry,
} from './geometry';
import { COUNT_JOINT, type CountedRep, type Point3, createJointCounter } from './jointCounter';
import { type AnyKind, type Flag, type Joints, RUN_FRAMES, buildKind } from './kinds';
import {
  type MoveKind,
  PRIMARY_ANGLE_JOINTS,
  RULE,
  type RuleId,
  byRank,
  holdSummary,
  summary,
} from './rules';
import {
  type RepLogEntry,
  type ViewVote,
  classifyView,
  createSideLock,
  createViewVote,
  missingHint,
  trimEdges,
} from './tracking';

export type { ViewVote } from './tracking';

/** Still after reps for this long → the set is over. */
export const SET_IDLE_MS = 12_000;
/** Left the frame after reps for this long → the set is over. */
export const AWAY_MS = 5_000;
/** Out of the plank position for this long → the hold is over. */
const PLANK_OFF_MS = 1_500;
/**
 * How long the start position must be seen before counting begins. Short on
 * purpose: on real video people go straight into the set and stand tall for
 * only ~0.3 s between reps — half a second (IronM: 15 frames) never came.
 */
const READY_MS = 200;
/** …over at least this many frames (a phone at 10 fps still needs a few looks). */
const READY_FRAMES = 3;
/**
 * A rep is done once the trainee comes back this share of the way from the
 * rep's extreme to where they themselves rest between reps — not to a fixed
 * angle. On real video a "straight" arm often reads 145–155° (it isn't side-on
 * to the lens), so IronM's fixed 150° return never came and the rep never
 * closed.
 */
const RETURN_SHARE = 0.75;
/** A "rep" faster than this was jitter, not a rep. */
const MIN_REP_MS = 250;
/**
 * A rep counts as "not seen clearly" (faults not judged) only when the
 * joints were lost for this long in one go, or for this share of the rep.
 * One blurry frame used to throw the whole rep's judgement away.
 */
const UNCLEAR_GAP_MS = 500;
const UNCLEAR_SHARE = 0.35;
/**
 * The rules can't run from where the phone stands (wrong angle, or the joints
 * they judge out of frame) for this long: count by the main joint in 3D instead.
 */
const ANY_ANGLE_AFTER_MS = 1500;
/** Share of the last second's frames that must agree on the camera view to start. */
const VIEW_AGREE = 0.7;
/** Families counted from any camera angle; their side-view faults are judged only side-on. */
const ANY_VIEW: readonly MoveKind[] = ['curl'];
/** Families whose first/last rep may be picking up / putting down the weight. */
const TRIM: readonly MoveKind[] = ['curl'];
const LANDMARK_COUNT = 33;
/** Count-only squats: shoulder drop, in standing torso lengths, to enter/leave a rep. */
const COUNT_ONLY_ENTER = 0.4;
/**
 * Legs out of frame this long before the squat falls back to counting only:
 * time to act on "להתרחק קצת" first. (18 frames — 0.6 s — locked a trainee
 * whose feet were cut off for a moment out of every depth check.)
 */
const COUNT_ONLY_AFTER_MS = 2500;
/** A whole side seen again this long (before a set) = judge the squat again. */
const LEGS_BACK_MS = 1000;
/** How far below the picture an ankle may sit and still count as seen (share of height). */
const BOTTOM_SLACK = 0.05;
const COUNT_ONLY_BACK = 0.15;
/** "Standing still": moved less than this share of the body unit over the last STILL_FRAMES. */
const STILL_FRAMES = 10;
const STILL_TOLERANCE = 0.03;
/** Keep recently triggered faults highlighted on the live skeleton for this long. */
export const ACTIVE_FAULT_TTL_MS = 1800;
/** Minimum landmark visibility to report the live primary joint angle. */
const PRIMARY_ANGLE_MIN_VIS = 0.45;
/** Minimum shoulder/hip visibility for front-view bilateral symmetry estimation. */
const SYMMETRY_MIN_VIS = 0.6;
/** EMA smoothing factor for front-view bilateral symmetry index. */
const SYMMETRY_ALPHA = 0.25;

const EMPTY_FAULTS: readonly RuleId[] = [];
const LEFT_BODY_POINTS: readonly number[] = BODY_POINTS.filter((_, k) => k % 2 === 0);
const RIGHT_BODY_POINTS: readonly number[] = BODY_POINTS.filter((_, k) => k % 2 === 1);
const RAISE_NEED = [7, 8, 11, 12, 13, 14, 15, 16, 23, 24] as const;

/** Tracks one coordinate over the last few frames to tell "still" from "moving". */
function createStillness() {
  const recent: number[] = [];
  return {
    push(v: number, unit: number): boolean {
      recent.push(v);
      if (recent.length > STILL_FRAMES) recent.shift();
      if (recent.length < STILL_FRAMES || !(unit > 0)) return false;
      let lo = recent[0] ?? v;
      let hi = lo;
      for (let i = 1; i < recent.length; i++) {
        const x = recent[i] ?? lo;
        if (x < lo) lo = x;
        if (x > hi) hi = x;
      }
      return (hi - lo) / unit < STILL_TOLERANCE;
    },
    reset() {
      recent.length = 0;
    },
  };
}

export interface RepEvent {
  readonly type: 'rep';
  readonly n: number;
  readonly faults: RuleId[];
  readonly detail: string;
  /** ms timestamp the rep left the rest position. */
  readonly startedAt: number;
  /** ms from leaving rest to returning. */
  readonly durationMs: number;
  /** ms from rep start to turnaround / bottom extreme (eccentric phase). */
  readonly eccentricMs?: number;
  /** ms from turnaround back to lockout (concentric phase). */
  readonly concentricMs?: number;
  /** Part of this rep was not seen clearly — faults were not judged. */
  readonly unclear: boolean;
  /** False when only counted (legs out of frame): technique was not checked. */
  readonly judged: boolean;
  /** Optional downsampled bar-path / joint trajectory summary for this rep (populated by session). */
  readonly barPath?: RepBarPathSummary;
}

export type SetEvent =
  | {
      readonly type: 'set';
      readonly mode: 'reps';
      readonly reps: number;
      readonly faults: RuleId[][];
      readonly text: string;
      /** Rep numbers (1-based, as announced) dropped as picking up / putting down the weight. */
      readonly dropped?: number[];
      /** How long each kept rep took, ms (aligned with `faults`). */
      readonly repMs?: number[];
      /** False when only counted (technique not checked from this angle). */
      readonly judged?: boolean;
      /** Reps partly out of view, so not judged. */
      readonly unclear?: number;
      /** Per kept rep: partly out of view (aligned with `faults`). */
      readonly repUnclear?: boolean[];
      /** Optional compact set bar-path summary (Rep 1 vs Final Rep, populated by session). */
      readonly barPath?: SetBarPathSummary;
    }
  | {
      readonly type: 'set';
      readonly mode: 'hold';
      readonly seconds: number;
      readonly counts: Partial<Record<RuleId, number>>;
      readonly text: string;
    };

export type FormEvent =
  | { readonly type: 'status'; readonly text: string }
  | { readonly type: 'start'; readonly view: ViewVote }
  | { readonly type: 'cue'; readonly id: RuleId }
  | RepEvent
  | { readonly type: 'tick'; readonly seconds: number }
  | SetEvent;

export interface Analyser {
  readonly kind: MoveKind;
  /** `world`: MediaPipe's 3D landmarks for the same frame (counting from any angle). */
  step(
    landmarks: readonly Landmark[] | null,
    t: number,
    world?: readonly Point3[] | null
  ): FormEvent[];
  /** End the set now (the "finish set" button). */
  endSet(): FormEvent[];
  reset(): void;
  readonly reps: number;
  readonly seconds: number;
  /** The counted signal on the last frame (for drawing a movement timeline). */
  readonly metric: number | null;
  /**
   * How deep the trainee is on this frame: 0 at the top, 1 = deep enough
   * (the depth rule passes), above 1 = deeper. null where depth isn't judged
   * (no depth rule, wrong view, count-only).
   */
  readonly depth: number | null;
  /** Faults active right now or triggered on the most recent rep within 1.8 s. */
  readonly activeFaults: readonly RuleId[];
  /** Current detected camera view (locked once started, live vote while framing). */
  readonly view: ViewVote | null;
  /** True once the trainee held the start position and the set is underway. */
  readonly framingReady: boolean;
  /** Highest depth achieved during the current or previous rep (reset on new set). */
  readonly peakDepth: number | null;
  /** Live angle (deg) at the exercise's primary joint on the better-seen side, or null. */
  readonly primaryAngleDeg: number | null;
  /** Smoothed front-view bilateral shoulder/hip levelness index (0–100%), or null outside front view. */
  readonly symmetryPct: number | null;
}

/** The gauge stops here: deeper than this reads as "plenty". */
export const DEPTH_MAX = 1.25;
/** Back up to this share of the depth line before the next "deep enough" beep. */
export const DEPTH_REARM = 0.4;

/** Share of the way from `top` to `target` (rest high: the metric falls). */
function depthBetween(v: number, top: number, target: number): number | null {
  const span = top - target;
  if (Math.abs(span) < 1e-6) return null;
  return Math.min(DEPTH_MAX, Math.max(0, (top - v) / span));
}

interface RepWrap {
  state: object;
  far: number;
  farAt: number;
  turned: boolean;
  said: Set<RuleId>;
  unclear: boolean;
}

interface SquatRep {
  minKnee: number;
  deep: boolean;
  leanBottom: number;
  turned: boolean;
  said: Set<RuleId>;
  unclear: boolean;
  valgus: boolean;
  maxDrop: number;
  extremeAt: number;
}

interface RaiseRep {
  top: number;
  shrugRun: number;
  shrug: boolean;
  min: number;
  turned: boolean;
  said: Set<RuleId>;
  unclear: boolean;
  extremeAt: number;
}

const MISSING: Landmark = { x: 0, y: 0, visibility: 0 };
const FRONT_HOLDS: readonly MoveKind[] = ['plank', 'sideplank'];

export function createAnalyser(opts: {
  width: number;
  height: number;
  kind: MoveKind;
}): Analyser {
  const { kind } = opts;
  const g = createGeometry(opts.width, opts.height);
  const { ang, lean, horiz, dist, line, H } = g;
  const HOLD = FRONT_HOLDS.includes(kind);
  const BESPOKE = kind === 'squat' || kind === 'jumpsquat' || kind === 'raise' || kind === 'shrugs';
  const UPPER = kind === 'raise' || kind === 'shrugs' || kind === 'pullup';
  const anyView = ANY_VIEW.includes(kind);
  // How much each rep of this set moved (e.g. curl body swing): the first
  // reps are the trainee's own baseline for "more than usual".
  let amounts: number[] = [];
  const kindContext = {
    side: () => view === 'side',
    base: (): number | null => {
      if (amounts.length < 3) return null;
      const first = [...amounts.slice(0, 3)].sort((a, b) => a - b);
      return first[1] ?? null;
    },
  };
  // Rebuilt for every set: families with a baseline (bench hips, calf heel,
  // fly arm, cossack hips) measure it again in the next set's start position.
  const newKind = (): AnyKind | null => (HOLD || BESPOKE ? null : buildKind(kind, g, kindContext));
  let K: AnyKind | null = newKind();
  const sideLock = createSideLock();
  const views = createViewVote();
  const countSpec = COUNT_JOINT[kind];
  const jc = countSpec ? createJointCounter(countSpec) : null;

  // ---- mutable per-set state (reset by fresh()) ----
  let reps = 0;
  let phase: 'up' | 'down' = 'up';
  let rep: RepWrap | null = null;
  let squatRep: SquatRep | null = null;
  let raiseRep: RaiseRep | null = null;
  let faultsByRep: RuleId[][] = [];
  let unclearByRep: boolean[] = [];
  let view: ViewVote | null = null;
  let started = false;
  let ready = 0;
  let standHipY: number | null = null;
  let standStance: number | null = null;
  // Count-only squats (feet out of frame): standing shoulder height and torso length.
  let countOnly = false;
  // This set is counted by one joint in 3D (the rules couldn't see enough).
  let anyMode = false;
  let blockedSince: number | null = null;
  let upperSince: number | null = null;
  let legsSince: number | null = null;
  let standShY: number | null = null;
  let standTorso: number | null = null;
  let maxShDrop = 0;
  const shStill = createStillness();
  const hipStill = createStillness();
  let valgusRun = 0;
  let lastRepAt = 0;
  let repStartAt = 0;
  let lastSeen = 0;
  let lastStatus = '';
  let ear: number | null = null;
  let peak: number | null = null;
  /** Where this trainee's metric sits at rest between reps (learned per set). */
  let restRef: number | null = null;
  let hold = 0;
  let holdFrom: number | null = null;
  let offSince: number | null = null;
  let holdCounts: Partial<Record<RuleId, number>> = {};
  let sagRun = 0;
  let pikeRun = 0;
  let inFault: RuleId | null = null;
  let lastTick = 0;
  let metric: number | null = null;
  let depth: number | null = null;
  let currentRepPeakDepth: number | null = null;
  let lastRepPeakDepth: number | null = null;
  let primaryAngleDeg: number | null = null;
  let symmetrySmooth: number | null = null;
  const faultTimestamps = new Map<RuleId, number>();
  let readySince: number | null = null;
  let repLog: RepLogEntry[] = [];
  // Joints lost during the current rep: since when, and for how long in total.
  let missSince: number | null = null;
  let missMs = 0;
  let lastFrameT: number | null = null;

  /**
   * Between sets (keepView) the trainee gets back into the start position
   * before the next set is counted, so baselines are measured afresh; only a
   * count-only squat (legs out of frame) stays count-only.
   */
  const fresh = (keepView: boolean) => {
    reps = 0;
    phase = 'up';
    rep = null;
    squatRep = null;
    raiseRep = null;
    faultsByRep = [];
    unclearByRep = [];
    view = null;
    started = false;
    ear = null;
    if (!keepView) countOnly = false;
    anyMode = false;
    blockedSince = null;
    jc?.reset();
    K = newKind();
    amounts = [];
    repLog = [];
    readySince = null;
    missSince = null;
    missMs = 0;
    sideLock.reset();
    views.reset();
    ready = 0;
    standHipY = null;
    standStance = null;
    upperSince = null;
    legsSince = null;
    standShY = null;
    standTorso = null;
    maxShDrop = 0;
    shStill.reset();
    hipStill.reset();
    valgusRun = 0;
    lastRepAt = 0;
    repStartAt = 0;
    lastSeen = 0;
    lastStatus = '';
    peak = null;
    restRef = null;
    hold = 0;
    holdFrom = null;
    offSince = null;
    holdCounts = kind === 'sideplank' ? { hipDrop: 0 } : { sag: 0, pike: 0 };
    sagRun = 0;
    pikeRun = 0;
    inFault = null;
    lastTick = 0;
    depth = null;
    currentRepPeakDepth = null;
    lastRepPeakDepth = null;
    primaryAngleDeg = null;
    symmetrySmooth = null;
    faultTimestamps.clear();
  };
  fresh(false);

  const at = (lm: readonly Landmark[], i: number): Landmark => lm[i] ?? MISSING;

  /** The rep in progress, whichever family it belongs to. */
  const activeRep = (): { unclear: boolean } | null =>
    phase === 'down' ? (rep ?? squatRep ?? raiseRep) : null;

  /** The joints a rep needs were not seen on this frame. */
  const missed = (t: number) => {
    const r = activeRep();
    if (!r) return;
    missSince ??= t;
    if (t - missSince > UNCLEAR_GAP_MS) r.unclear = true;
  };
  /** Book the time between frames as seen or missed. */
  const account = (t: number, seen: boolean) => {
    if (phase === 'down' && !seen && lastFrameT != null) missMs += t - lastFrameT;
    if (seen) missSince = null;
    lastFrameT = t;
  };

  /** The start position held for READY_MS, over at least READY_FRAMES frames. */
  const readyHeld = (ok: boolean, t: number): boolean => {
    if (!ok) {
      ready = 0;
      readySince = null;
      return false;
    }
    ready += 1;
    readySince ??= t;
    return ready >= READY_FRAMES && t - readySince >= READY_MS;
  };

  const status = (out: FormEvent[], text: string) => {
    if (text === lastStatus) return;
    lastStatus = text;
    out.push({ type: 'status', text });
  };

  const endSet = (out: FormEvent[]) => {
    if (HOLD) {
      const seconds = Math.round(hold);
      if (seconds) {
        out.push({
          type: 'set',
          mode: 'hold',
          seconds,
          counts: { ...holdCounts },
          text: holdSummary(seconds, holdCounts),
        });
      }
    } else if (reps) {
      const drop = TRIM.includes(kind) ? trimEdges(repLog, K?.rest === 'low') : [];
      const kept = reps - drop.length;
      const faults = faultsByRep.filter((_, i) => !drop.includes(i)).map((f) => [...f]);
      const unclearReps = unclearByRep.filter((u, i) => u && !drop.includes(i)).length;
      const judged = !countOnly && !anyMode;
      out.push({
        type: 'set',
        mode: 'reps',
        reps: kept,
        faults,
        text: summary(kept, faults, judged, unclearReps),
        repMs: repLog.filter((_, i) => !drop.includes(i)).map((r) => Math.round(r.t - r.start)),
        judged,
        unclear: unclearReps,
        repUnclear: unclearByRep.filter((_, i) => !drop.includes(i)),
        ...(drop.length ? { dropped: drop.map((i) => i + 1) } : {}),
      });
    }
    fresh(true);
  };

  const markFaults = (ids: readonly RuleId[], t: number) => {
    for (const id of ids) faultTimestamps.set(id, t);
  };

  const pruneFaults = (t: number) => {
    for (const [id, atT] of faultTimestamps) {
      if (t - atT > ACTIVE_FAULT_TTL_MS || t < atT) faultTimestamps.delete(id);
    }
  };

  const anglePointOk = (p: Landmark | undefined): p is Landmark =>
    !!p &&
    p.visibility >= PRIMARY_ANGLE_MIN_VIS &&
    p.x > 0.01 &&
    p.x < 0.99 &&
    p.y > 0.01 &&
    p.y < 1 + BOTTOM_SLACK;

  const measurePrimaryAngle = (lm: readonly Landmark[]): number | null => {
    const spec = PRIMARY_ANGLE_JOINTS[kind];
    const sideScore = (ids: readonly [number, number, number]): number => {
      const a = lm[ids[0]];
      const b = lm[ids[1]];
      const c = lm[ids[2]];
      if (!anglePointOk(a) || !anglePointOk(b) || !anglePointOk(c)) return -1;
      return (a.visibility + b.visibility + c.visibility) / 3;
    };
    const lScore = sideScore(spec.left);
    const rScore = sideScore(spec.right);
    if (lScore < 0 && rScore < 0) return null;
    const ids = lScore >= rScore ? spec.left : spec.right;
    const deg = ang(at(lm, ids[0]), at(lm, ids[1]), at(lm, ids[2]));
    return Number.isFinite(deg) ? Math.round(deg) : null;
  };

  const clean = (flags: readonly Flag[]): RuleId[] =>
    flags.filter((f): f is RuleId => typeof f === 'string');

  const updateSymmetry = (lm: readonly Landmark[], isFront: boolean) => {
    if (!isFront) {
      symmetrySmooth = null;
      return;
    }
    const ls = lm[P.ls];
    const rs = lm[P.rs];
    const lh = lm[P.lh];
    const rh = lm[P.rh];
    if (
      !ok(ls, SYMMETRY_MIN_VIS) ||
      !ok(rs, SYMMETRY_MIN_VIS) ||
      !ok(lh, SYMMETRY_MIN_VIS) ||
      !ok(rh, SYMMETRY_MIN_VIS)
    ) {
      symmetrySmooth = null;
      return;
    }
    if (dist(ls, rs) < 8 || dist(lh, rh) < 8) {
      symmetrySmooth = null;
      return;
    }
    const shTilt = horiz(ls, rs);
    const hipTilt = horiz(lh, rh);
    const errDeg = 0.6 * Math.max(shTilt, hipTilt) + 0.4 * Math.min(shTilt, hipTilt);
    const raw = Math.min(100, Math.max(0, 100 - errDeg * 2.5));
    symmetrySmooth =
      symmetrySmooth == null ? raw : symmetrySmooth * (1 - SYMMETRY_ALPHA) + raw * SYMMETRY_ALPHA;
  };

  const finishRep = (
    out: FormEvent[],
    flags: readonly Flag[],
    detail: string,
    t: number,
    unclearSoFar: boolean,
    judged = true,
    far: number | null = null,
    extremeAt: number | null = null
  ): boolean => {
    phase = 'up';
    const duration = t - repStartAt;
    const lostShare = duration > 0 ? missMs / duration : 0;
    missMs = 0;
    missSince = null;
    // Too quick to be a real rep: a jitter spike crossed both thresholds.
    if (duration < MIN_REP_MS) {
      currentRepPeakDepth = null;
      return false;
    }
    if (currentRepPeakDepth != null) lastRepPeakDepth = currentRepPeakDepth;
    currentRepPeakDepth = null;
    const unclear = unclearSoFar || lostShare > UNCLEAR_SHARE;
    reps += 1;
    lastRepAt = t;
    repLog.push({ start: repStartAt, t, far: far ?? 0 });
    const faults = byRank(clean(unclear ? [] : flags));
    if (faults.length) markFaults(faults, t);
    faultsByRep.push(faults);
    unclearByRep.push(unclear && judged);
    const durationMs = Math.max(0, t - repStartAt);
    const split =
      extremeAt != null
        ? (() => {
            const eccentricMs = Math.max(
              0,
              Math.min(durationMs, Math.round(extremeAt - repStartAt))
            );
            const concentricMs = Math.max(0, Math.round(durationMs - eccentricMs));
            return { eccentricMs, concentricMs };
          })()
        : null;
    out.push({
      type: 'rep',
      n: reps,
      faults,
      detail,
      startedAt: repStartAt,
      durationMs,
      ...(split ?? {}),
      unclear,
      judged,
    });
    return !unclear;
  };

  /**
   * Say a fault mid-rep: each fault once per rep, the most important first,
   * and nothing for a rep that was partly out of view.
   */
  const cue = (
    out: FormEvent[],
    r: { said: Set<RuleId>; unclear: boolean } | null,
    flags: readonly Flag[],
    t: number
  ) => {
    if (!r || r.unclear) return;
    const id = byRank(clean(flags).filter((x) => !r.said.has(x)))[0];
    if (!id) return;
    r.said.add(id);
    markFaults([id], t);
    out.push({ type: 'cue', id });
  };

  const ok = (p: Landmark | undefined, v = 0.5): p is Landmark =>
    !!p && p.visibility >= v && p.y < 0.99 && p.y > 0.01 && p.x > 0.01 && p.x < 0.99;
  /** Clearly seen, just past the bottom edge of the picture (≤ BOTTOM_SLACK). */
  const justBelow = (p: Landmark | undefined): boolean =>
    !!p && p.visibility >= 0.5 && p.y >= 0.99 && p.y < 1 + BOTTOM_SLACK && p.x > 0.01 && p.x < 0.99;

  const take = (lm: readonly Landmark[], s: 'l' | 'r'): SideJoints => {
    const idx = SIDE_INDEX[s];
    return {
      ear: at(lm, idx.ear),
      s: at(lm, idx.s),
      e: at(lm, idx.e),
      w: at(lm, idx.w),
      h: at(lm, idx.h),
      k: at(lm, idx.k),
      a: at(lm, idx.a),
      heel: at(lm, idx.heel),
      toe: at(lm, idx.toe),
    };
  };
  const mouthOf = (lm: readonly Landmark[]): Landmark => {
    const a = at(lm, MOUTH_L);
    const b = at(lm, MOUTH_R);
    return {
      x: (a.x + b.x) / 2,
      y: (a.y + b.y) / 2,
      visibility: Math.min(a.visibility, b.visibility),
    };
  };

  // Side view: read the side nearer the camera (better visibility), and keep
  // reading it (sideLock). Split stances also need the far leg; the front leg
  // is the one with the lower ankle. `ankleEdge`: an ankle just below the
  // picture still counts as seen (see squat()).
  const pick = (
    lm: readonly Landmark[],
    need: readonly JointKey[],
    t: number,
    both: readonly JointKey[] = [],
    ankleEdge = false
  ): Joints | null => {
    const near = sideLock.pick(lm, need, t);
    const j = take(lm, near);
    const o = take(lm, near === 'l' ? 'r' : 'l');
    const seen = (k: JointKey) => ok(j[k]) || (ankleEdge && k === 'a' && justBelow(j[k]));
    if (!need.every(seen)) return null;
    let front = j;
    let back = o;
    if (both.length) {
      if (!both.every((k) => ok(o[k], 0.4))) return null;
      [front, back] = j.a.y >= o.a.y ? [j, o] : [o, j];
    }
    const l = near === 'l' ? j : o;
    const r = near === 'l' ? o : j;
    return {
      ...j,
      nose: at(lm, NOSE),
      mouth: mouthOf(lm),
      l,
      r,
      front,
      back,
    };
  };

  // Front view: both sides must be clear; pull-ups also need the face.
  const pair = (
    lm: readonly Landmark[],
    need: readonly JointKey[],
    head: boolean
  ): Joints | null => {
    const l = take(lm, 'l');
    const r = take(lm, 'r');
    const nose = at(lm, NOSE);
    const mouth = mouthOf(lm);
    if (!need.every((k) => ok(l[k]) && ok(r[k]))) return null;
    if (head && !(ok(nose) && ok(mouth))) return null;
    return { ...l, nose, mouth, l, r, front: l, back: r };
  };

  const notClear = (): string => 'לא רואה טוב — כדאי להזיז את הטלפון';

  function step(
    raw: readonly Landmark[] | null,
    t: number,
    world: readonly Point3[] | null = null
  ): FormEvent[] {
    const out: FormEvent[] = [];
    pruneFaults(t);
    depth = null; // set again below by the families that judge depth
    primaryAngleDeg = null;
    const usable = raw && raw.length >= LANDMARK_COUNT ? raw : null;
    if (!usable) {
      metric = null;
      symmetrySmooth = null;
      missed(t);
      account(t, false);
      if (HOLD && started && hold) {
        offPlank(out, t);
        return out;
      }
      if (reps && lastSeen && t - lastSeen > AWAY_MS) endSet(out);
      status(
        out,
        UPPER ? 'צריך להיכנס לתמונה — כל פלג הגוף העליון' : 'צריך להיכנס לתמונה — כל הגוף'
      );
      return out;
    }
    lastSeen = t;
    // No smoothing of our own: MediaPipe already smooths landmarks in video
    // mode, and on the eval clips a second filter only added lag.
    const lm = usable;
    primaryAngleDeg = measurePrimaryAngle(lm);
    // Fed on every frame, so it knows the start position by the time it's needed.
    const counted = jc ? jc.push(lm, world, t) : null;
    if (anyMode) {
      symmetrySmooth = null;
      return anyAngle(counted, t, out);
    }
    // Front or side: shoulder width against torso length (works lying down too).
    const ls = at(lm, P.ls);
    const rs = at(lm, P.rs);
    const lh = at(lm, P.lh);
    const rh = at(lm, P.rh);
    const shW = dist(ls, rs);
    const midShX = (ls.x + rs.x) / 2;
    const midShY = (ls.y + rs.y) / 2;
    const midHipX = (lh.x + rh.x) / 2;
    const midHipY = (lh.y + rh.y) / 2;
    const torso = Math.hypot((midShX - midHipX) * g.W, (midShY - midHipY) * H) || 1;
    const vote = classifyView(shW, torso);
    views.push(vote, t);
    updateSymmetry(lm, (view ?? views.top) === 'front');
    if (kind === 'squat' || kind === 'jumpsquat') return squat(lm, t, out, vote);
    if (kind === 'raise' || kind === 'shrugs') return raise(lm, t, out);

    const need: readonly JointKey[] =
      kind === 'plank'
        ? ['s', 'e', 'h', 'a']
        : kind === 'sideplank'
          ? ['s', 'h', 'a']
          : (K?.need ?? []);
    const front = K?.view === 'front';
    const j = front ? pair(lm, need, !!K?.head) : pick(lm, need, t, K?.both ?? []);
    account(t, !!j);
    if (!j) {
      missed(t);
      if (stuck(t, out)) return out;
      if (HOLD && started && hold) {
        offPlank(out, t);
        return out;
      }
      if (reps && phase === 'up' && t - lastRepAt > SET_IDLE_MS) endSet(out);
      status(
        out,
        missingHint(lm, front ? need : [...need, ...(K?.both ?? [])], (p) => ok(p)) ??
          (started ? notClear() : 'להיכנס לתמונה — כל הגוף צריך להיראות')
      );
      return out;
    }
    if (!started) {
      // A side plank seen side-on stacks the shoulders and reads as "front":
      // any angle is fine for it. Curls are counted from any angle.
      const want = front ? 'front' : 'side';
      if (kind !== 'sideplank' && !anyView && views.share(want) < VIEW_AGREE) {
        readyHeld(false, t);
        if (stuck(t, out)) return out;
        status(out, viewHint(want, views.top));
        return out;
      }
      blockedSince = null;
      const set = HOLD ? horiz(j.s, j.a) < 35 : (K?.ready(j) ?? false);
      if (!readyHeld(set, t)) {
        status(
          out,
          set
            ? 'לא לזוז — מתחילים עוד רגע'
            : HOLD
              ? 'להיכנס לתנוחה ואז מתחילים'
              : 'להיכנס לתנוחת ההתחלה'
        );
        return out;
      }
      started = true;
      view = anyView ? (views.top ?? vote) : kind === 'sideplank' ? vote : want;
      out.push({ type: 'start', view });
      status(
        out,
        anyView && view !== 'side' ? 'סופר חזרות. כדי לבדוק גם תנופה — לצלם מהצד' : 'מתחילים'
      );
    }
    blockedSince = null;
    if (HOLD) return plank(j, t, out);
    if (K) cycle(K, j, t, out);
    if (reps && phase === 'up' && t - lastRepAt > SET_IDLE_MS) endSet(out);
    return out;
  }

  /**
   * The rules can't run from here: wrong angle, or the joints they judge are
   * out of frame (the hips on a bench filmed close). After ANY_ANGLE_AFTER_MS
   * of that, with the main joint in view, the set goes on counted by that
   * joint in 3D — only between reps, so no rep is counted twice.
   */
  function stuck(t: number, out: FormEvent[]): boolean {
    if (!jc || anyMode) return false;
    if (started && (phase !== 'up' || !jc.resting)) return false;
    blockedSince ??= t;
    if (t - blockedSince < ANY_ANGLE_AFTER_MS || !jc.seen) return false;
    anyMode = true;
    if (!started) {
      started = true;
      view = views.top ?? 'slant';
      out.push({ type: 'start', view });
    }
    status(out, 'סופר חזרות מהזווית הזו — בלי בדיקת טכניקה');
    return true;
  }

  /** A set counted by one joint in 3D: reps only, nothing judged. */
  function anyAngle(counted: CountedRep | null, t: number, out: FormEvent[]): FormEvent[] {
    metric = jc?.value ?? null;
    if (counted) {
      reps += 1;
      lastRepAt = t;
      repLog.push({ start: counted.startedAt, t, far: 0 });
      faultsByRep.push([]);
      unclearByRep.push(false);
      out.push({
        type: 'rep',
        n: reps,
        faults: [],
        detail: 'ספירה בלבד — מהזווית הזו הטכניקה לא נבדקת',
        startedAt: counted.startedAt,
        durationMs: counted.durationMs,
        ...(counted.eccentricMs != null && counted.concentricMs != null
          ? { eccentricMs: counted.eccentricMs, concentricMs: counted.concentricMs }
          : {}),
        unclear: false,
        judged: false,
      });
    }
    if (reps && jc?.resting && t - lastRepAt > SET_IDLE_MS) endSet(out);
    return out;
  }

  /** What to tell a trainee who stands at the wrong angle to the phone. */
  function viewHint(want: 'front' | 'side', now: ViewVote | null): string {
    if (want === 'front') {
      return now === 'side' ? 'להסתובב עם הפנים לטלפון' : 'להסתובב עוד קצת — הפנים ישר לטלפון';
    }
    return now === 'front'
      ? 'להסתובב עם הצד לטלפון'
      : 'להסתובב עוד קצת — הצד ישר לטלפון, לא באלכסון';
  }

  /**
   * Where the way back ends a rep: most of the way to the trainee's own rest
   * (RETURN_SHARE), never stricter than the family's fixed `back` line, and
   * never closer to `enter` than half the fixed gap — so a rep can't end and
   * restart on the same few degrees of noise.
   */
  function returnLine(k: AnyKind, far: number): number {
    if (restRef == null) return k.back;
    const own = far + RETURN_SHARE * (restRef - far);
    const loosest = k.enter + (k.back - k.enter) / 2;
    return k.rest === 'low'
      ? Math.min(loosest, Math.max(k.back, own))
      : Math.max(loosest, Math.min(k.back, own));
  }

  // Generic rep: at rest (up) → leaves rest (down) → back past `back` = one.
  // Live faults are said the moment they appear; judged ones when the trainee
  // starts coming back (past `turn` from the extreme); fast moves after the rep.
  function cycle(k: AnyKind, j: Joints, t: number, out: FormEvent[]) {
    const v = k.metric(j);
    metric = v;
    const low = k.rest === 'low';
    if (k.target != null) depth = depthBetween(v, restRef ?? k.back, k.target);
    if (phase === 'up') {
      peak = peak == null ? v : low ? Math.min(peak, v) : Math.max(peak, v);
      if (low ? v > k.enter : v < k.enter) {
        if (peak != null) restRef = restRef == null ? peak : (restRef + peak) / 2;
        phase = 'down';
        repStartAt = t;
        currentRepPeakDepth = depth;
        rep = {
          state: k.start(j, peak),
          far: v,
          farAt: t,
          turned: false,
          said: new Set(),
          unclear: false,
        };
        peak = null;
        k.frame(j, rep.state, t);
      }
      return;
    }
    const r = rep;
    if (!r) return;
    if (depth != null) {
      currentRepPeakDepth =
        currentRepPeakDepth == null ? depth : Math.max(currentRepPeakDepth, depth);
    }
    k.frame(j, r.state, t);
    if (low ? v > r.far : v < r.far) {
      r.far = v;
      r.farAt = t;
    }
    if (!k.fast) {
      if (k.live) {
        const liveFlags = k.live(r.state);
        if (!r.unclear) {
          const active = clean(liveFlags);
          if (active.length) markFaults(active, t);
        }
        cue(out, r, liveFlags, t);
      }
      const turn = k.turn ?? 10;
      if (!r.turned && (low ? v < r.far - turn : v > r.far + turn)) {
        r.turned = true;
        cue(out, r, k.judge(r.state), t);
      }
    }
    if (low ? v < returnLine(k, r.far) : v > returnLine(k, r.far)) {
      const state = r.state;
      const clear = finishRep(
        out,
        r.unclear ? [] : k.judge(state),
        k.detail(state),
        t,
        r.unclear,
        true,
        r.far,
        r.farAt
      );
      if (clear && k.amount) amounts.push(k.amount(state));
    }
  }

  // Planks: count seconds only while the body line is right; a sag or pike is
  // called out and pauses the clock; leaving the position ends the hold.
  function offPlank(out: FormEvent[], t: number) {
    if (offSince == null) offSince = t;
    if (t - offSince > PLANK_OFF_MS) endSet(out);
  }
  function plank(j: Joints, t: number, out: FormEvent[]): FormEvent[] {
    if (horiz(j.s, j.a) > 45) {
      holdFrom = null;
      offPlank(out, t);
      return out;
    }
    offSince = null;
    const d = line(j.s, j.h, j.a);
    metric = d;
    const down: RuleId = kind === 'sideplank' ? 'hipDrop' : 'sag';
    const up: RuleId | null = kind === 'sideplank' ? null : 'pike';
    sagRun = d > RULE[down].limit ? sagRun + 1 : 0;
    pikeRun = up && d < -RULE[up].limit ? pikeRun + 1 : 0;
    const fault: RuleId | null = sagRun >= RUN_FRAMES ? down : pikeRun >= RUN_FRAMES ? up : null;
    if (fault) markFaults([fault], t);
    if (fault && fault !== inFault) {
      holdCounts = { ...holdCounts, [fault]: (holdCounts[fault] ?? 0) + 1 };
      out.push({ type: 'cue', id: fault });
    }
    inFault = fault;
    if (fault || sagRun || pikeRun) {
      holdFrom = null;
      return out;
    }
    if (holdFrom != null) hold += (t - holdFrom) / 1000;
    holdFrom = t;
    const sec = Math.floor(hold);
    if (sec > lastTick) {
      lastTick = sec;
      out.push({ type: 'tick', seconds: sec });
    }
    return out;
  }

  // Lateral / front raise and shrugs: front view, upper body only. A raise is
  // counted when the wrists come up near shoulder height and back down; a
  // shrug is judged against the relaxed ear–shoulder distance taken at the start.
  function raise(lm: readonly Landmark[], t: number, out: FormEvent[]): FormEvent[] {
    const seen = RAISE_NEED.every((i) => ok(lm[i]));
    account(t, seen);
    if (!seen) {
      missed(t);
      if (stuck(t, out)) return out;
      if (reps && phase === 'up' && t - lastRepAt > SET_IDLE_MS) endSet(out);
      status(
        out,
        missingHint(lm, ['ear', 's', 'e', 'w', 'h'], (p) => ok(p)) ??
          (started ? notClear() : 'להתרחק קצת — פלג הגוף העליון צריך להיכנס לתמונה')
      );
      return out;
    }
    const arm = (s: number, e: number, w: number) =>
      dist(at(lm, s), at(lm, e)) + dist(at(lm, e), at(lm, w));
    const lift =
      (((at(lm, 11).y - at(lm, 15).y) * H) / arm(11, 13, 15) +
        ((at(lm, 12).y - at(lm, 16).y) * H) / arm(12, 14, 16)) /
      2;
    const earNow =
      (((at(lm, 11).y - at(lm, 7).y + (at(lm, 12).y - at(lm, 8).y)) / 2) * H) /
      dist(at(lm, 11), at(lm, 12));
    metric = kind === 'shrugs' ? earNow : lift;
    if (!started) {
      if (views.share('front') < VIEW_AGREE) {
        readyHeld(false, t);
        if (stuck(t, out)) return out;
        status(out, viewHint('front', views.top));
        return out;
      }
      blockedSince = null;
      // Shrugs must start relaxed and steady, or the baseline is wrong.
      const down =
        lift < -0.6 &&
        (kind !== 'shrugs' || ready < 3 || Math.abs(earNow / (ear ?? earNow) - 1) < 0.08);
      if (down) ear = ear == null ? earNow : ear * 0.8 + earNow * 0.2;
      if (!readyHeld(down, t)) {
        status(out, down ? 'לא לזוז — מתחילים עוד רגע' : 'ידיים למטה, כתפיים רפויות');
        return out;
      }
      started = true;
      view = 'front';
      out.push({ type: 'start', view: 'front' });
      status(
        out,
        kind === 'shrugs' ? 'מלפנים: סופר הרמות כתפיים' : 'מלפנים: בודק שהכתפיים לא עולות'
      );
    }
    const baseEar = ear ?? earNow;
    if (kind === 'shrugs') return shrugs(earNow, baseEar, t, out);
    if (phase === 'up') {
      if (lift < -0.6) ear = baseEar * 0.95 + earNow * 0.05; // drift with rest
      if (lift > -0.25) {
        phase = 'down';
        repStartAt = t;
        raiseRep = {
          top: lift,
          shrugRun: 0,
          shrug: false,
          min: 1,
          turned: false,
          said: new Set(),
          unclear: false,
          extremeAt: t,
        };
      }
    } else if (raiseRep) {
      const r = raiseRep;
      if (lift > r.top) {
        r.top = lift;
        r.extremeAt = t;
      }
      r.min = Math.min(r.min, earNow / baseEar);
      r.shrugRun = earNow < baseEar * RULE.shrug.limit ? r.shrugRun + 1 : 0;
      if (r.shrugRun >= RUN_FRAMES) {
        r.shrug = true;
        if (!r.unclear) markFaults(['shrug'], t);
      }
      cue(out, r, [r.shrug && 'shrug'], t);
      if (lift < -0.6) {
        // Also a shrug: the shoulders came up clearly more than in this set's
        // first reps (the usual pattern as the set gets hard).
        const base = kindContext.base();
        const creeping = base != null && base - r.min > (RULE.shrug.rise ?? 1);
        const clear = finishRep(
          out,
          r.unclear ? [] : [(r.shrug || creeping) && 'shrug'],
          `הרמה עד ${Math.round((1 + r.top) * 100)}% מגובה הכתף`,
          t,
          r.unclear,
          true,
          null,
          r.extremeAt
        );
        if (clear) amounts.push(r.min);
      }
    }
    if (reps && phase === 'up' && t - lastRepAt > SET_IDLE_MS) endSet(out);
    return out;
  }

  // Shrugs: ear–shoulder distance under 88% of relaxed = up; back over 95% = one.
  function shrugs(earNow: number, baseEar: number, t: number, out: FormEvent[]): FormEvent[] {
    const ratio = earNow / baseEar;
    if (phase === 'up') {
      if (ratio > 0.95) ear = baseEar * 0.95 + earNow * 0.05;
      if (ratio < 0.88) {
        phase = 'down';
        repStartAt = t;
        raiseRep = {
          top: 0,
          shrugRun: 0,
          shrug: false,
          min: ratio,
          turned: false,
          said: new Set(),
          unclear: false,
          extremeAt: t,
        };
      }
    } else if (raiseRep) {
      const r = raiseRep;
      if (ratio < r.min) {
        r.min = ratio;
        r.extremeAt = t;
      }
      if (!r.turned && ratio > r.min + 0.03) {
        r.turned = true;
        cue(out, r, [r.min > RULE.shrugLow.limit && 'shrugLow'], t);
      }
      if (ratio > 0.95) {
        finishRep(
          out,
          r.unclear ? [] : [r.min > RULE.shrugLow.limit && 'shrugLow'],
          `בשיא נשאר ${Math.round(r.min * 100)}% מהמרחק אוזן–כתף`,
          t,
          r.unclear,
          true,
          null,
          r.extremeAt
        );
      }
    }
    if (reps && phase === 'up' && t - lastRepAt > SET_IDLE_MS) endSet(out);
    return out;
  }

  // Squats: two setups. Side-on checks depth, lean and heels; facing the
  // camera checks knees caving in.
  function squat(
    lm: readonly Landmark[],
    t: number,
    out: FormEvent[],
    vote: ViewVote
  ): FormEvent[] {
    // One full side, shoulder to ankle, is enough: side-on, the far side is
    // naturally hidden.
    // A phone low on the floor puts the ankles right at the bottom edge: when
    // the trainee stands up they slip just below it, and dropping those frames
    // merged two reps into one on live video. Placed a little past the edge,
    // an ankle is still good for the knee angle (depth is hip against knee).
    const seen = (i: number) => ok(lm[i]) || ((i === P.la || i === P.ra) && justBelow(lm[i]));
    const evenSide = LEFT_BODY_POINTS.every(seen);
    const oddSide = RIGHT_BODY_POINTS.every(seen);
    if (countOnly && !legsBack(evenSide || oddSide, t, out)) return squatCountOnly(lm, t, out);
    account(t, evenSide || oddSide);
    if (!evenSide && !oddSide) {
      missed(t);
      // Gyms rarely leave room to film head to toe. With shoulders and hips
      // clearly in frame for a steady second, fall back to counting by how far
      // the shoulders drop (KineticAI's measure) — reps only, no depth/knee
      // judgement, since the legs aren't seen. Not in IronM; ours.
      if (!started && upperBodyVisible(lm)) {
        upperSince ??= t;
        if (t - upperSince >= COUNT_ONLY_AFTER_MS) {
          countOnly = true;
          started = true;
          view = vote === 'slant' ? 'front' : vote;
          out.push({ type: 'start', view });
          status(out, 'רואה רק את פלג הגוף העליון — סופר חזרות בלי בדיקת עומק');
          return squatCountOnly(lm, t, out);
        }
      } else upperSince = null;
      if (reps && phase === 'up' && t - lastRepAt > SET_IDLE_MS) endSet(out);
      status(
        out,
        missingHint(lm, ['s', 'h', 'k', 'a'], (p) => ok(p)) ??
          (started ? notClear() : 'להתרחק קצת — מהראש עד הרגליים בתמונה')
      );
      return out;
    }
    upperSince = null;
    const kL = ang(at(lm, P.lh), at(lm, P.lk), at(lm, P.la));
    const kR = ang(at(lm, P.rh), at(lm, P.rk), at(lm, P.ra));
    if (!started) {
      const settled =
        views.share('side') >= VIEW_AGREE
          ? 'side'
          : views.share('front') >= VIEW_AGREE
            ? 'front'
            : null;
      if (!settled) {
        readyHeld(false, t);
        if (stuck(t, out)) return out;
        status(out, 'להסתובב עם הצד לטלפון או עם הפנים אליו — לא באלכסון');
        return out;
      }
      blockedSince = null;
      const standing = Math.max(kL, kR) > 160;
      if (!readyHeld(standing, t)) {
        status(out, standing ? 'לא לזוז — מתחילים עוד רגע' : 'קודם לעמוד ישר');
        return out;
      }
      started = true;
      view = settled;
      out.push({ type: 'start', view: settled });
      status(out, settled === 'side' ? 'מהצד: בודק עומק ונטייה' : 'מלפנים: בודק ברכיים');
    }
    if (view === 'side') squatSide(lm, t, out);
    else squatFront(lm, t, out);
    if (reps && phase === 'up' && t - lastRepAt > SET_IDLE_MS) endSet(out);
    return out;
  }

  /**
   * Counting only because the legs were out of frame: once a whole side is
   * clearly back — before the set's first rep, for a steady second, the view
   * settled — judge depth and knees again. Mid-set it stays: one set, one mode.
   */
  function legsBack(full: boolean, t: number, out: FormEvent[]): boolean {
    if (!full || reps > 0 || phase !== 'up') {
      legsSince = null;
      return false;
    }
    legsSince ??= t;
    const settled =
      views.share('side') >= VIEW_AGREE
        ? 'side'
        : views.share('front') >= VIEW_AGREE
          ? 'front'
          : null;
    if (t - legsSince < LEGS_BACK_MS || !settled) return false;
    countOnly = false;
    legsSince = null;
    standHipY = null;
    standStance = null;
    hipStill.reset();
    if (started) {
      view = settled;
      status(out, settled === 'side' ? 'מהצד: בודק עומק ונטייה' : 'מלפנים: בודק ברכיים');
    }
    return true;
  }

  /** One shoulder and one hip on the same side, clearly seen. */
  function upperBodyVisible(lm: readonly Landmark[]): boolean {
    return (ok(lm[P.ls]) && ok(lm[P.lh])) || (ok(lm[P.rs]) && ok(lm[P.rh]));
  }

  function squatCountOnly(lm: readonly Landmark[], t: number, out: FormEvent[]): FormEvent[] {
    const upperSeen = upperBodyVisible(lm);
    account(t, upperSeen);
    if (!upperSeen) {
      missed(t);
      status(out, notClear());
      if (reps && lastSeen && t - lastRepAt > SET_IDLE_MS) endSet(out);
      return out;
    }
    const avgPairY = (aIdx: number, bIdx: number): number => {
      const a = at(lm, aIdx);
      const b = at(lm, bIdx);
      const aOk = ok(a);
      const bOk = ok(b);
      if (aOk && bOk) return (a.y + b.y) / 2;
      if (aOk) return a.y;
      if (bOk) return b.y;
      return 0;
    };
    const shY = avgPairY(P.ls, P.rs);
    const hipY = avgPairY(P.lh, P.rh);
    // Standing reference: the highest shoulder position seen at rest. When
    // the trainee stands STILL somewhere new (walked closer to the phone after
    // unracking) it settles there; while they move — a descent, however slow —
    // it holds, so the rep is measured against where they really stood.
    // IronM drifted it 2% on every frame, which a slow descent could outrun.
    const torsoNow = hipY - shY;
    const still = shStill.push(shY, standTorso ?? torsoNow);
    if (phase === 'up') {
      if (standShY == null || shY < standShY) standShY = shY;
      else if (still) standShY = standShY * 0.9 + shY * 0.1;
      if (torsoNow > 0 && (standTorso == null || still)) {
        standTorso = standTorso == null ? torsoNow : standTorso * 0.9 + torsoNow * 0.1;
      }
    }
    const drop = (shY - (standShY ?? shY)) / (standTorso || 1);
    metric = drop;
    if (phase === 'up') {
      if (drop > COUNT_ONLY_ENTER) {
        phase = 'down';
        repStartAt = t;
        maxShDrop = drop;
        squatRep = {
          minKnee: 180,
          deep: true,
          leanBottom: 0,
          turned: false,
          said: new Set(),
          unclear: false,
          valgus: false,
          maxDrop: drop,
          extremeAt: t,
        };
      }
    } else {
      if (drop > maxShDrop) {
        maxShDrop = drop;
        if (squatRep) squatRep.extremeAt = t;
      }
      if (drop < COUNT_ONLY_BACK) {
        finishRep(
          out,
          [],
          `הכתפיים ירדו ${Math.round(maxShDrop * 100)}% מאורך הגו`,
          t,
          // Timing stays valid even if a frame or two was missed; nothing is judged.
          false,
          false,
          null,
          squatRep?.extremeAt ?? null
        );
      }
    }
    if (reps && phase === 'up' && t - lastRepAt > SET_IDLE_MS) endSet(out);
    return out;
  }

  function squatSide(lm: readonly Landmark[], t: number, out: FormEvent[]) {
    // squat() let in a side whose ankle is just below the picture: read that
    // side — never the hidden far leg.
    const j =
      pick(lm, ['s', 'h', 'k', 'a'], t, [], true) ??
      take(lm, ok(lm[P.ls]) && ok(lm[P.lh]) && ok(lm[P.lk]) ? 'l' : 'r');
    const { s: sh, h: hip, k: knee, a: ank } = j;
    const knA = ang(hip, knee, ank);
    metric = knA;
    const lk = lean(sh, hip);
    const leg = dist(hip, knee) + dist(knee, ank);
    if (kind === 'squat' && leg > 0) {
      // Standing, the hip sits a thigh's length above the knee; deep enough
      // is RULE.depth.limit of the leg above it (or lower).
      const above = ((knee.y - hip.y) * H) / leg;
      depth = depthBetween(above, dist(hip, knee) / leg, RULE.depth.limit);
    }
    // No heel-lift check: on real video the heel point of a flat foot drifted
    // up to 11% of the leg length at the bottom of a squat — as much as a real
    // lift. A cue that is wrong half the time teaches nothing.
    if (phase === 'up') {
      if (knA < 120) {
        phase = 'down';
        repStartAt = t;
        currentRepPeakDepth = depth;
        squatRep = {
          minKnee: knA,
          deep: false,
          leanBottom: lk,
          turned: false,
          said: new Set(),
          unclear: false,
          valgus: false,
          maxDrop: 0,
          extremeAt: t,
        };
      }
      return;
    }
    const r = squatRep;
    if (!r) return;
    if (depth != null) {
      currentRepPeakDepth =
        currentRepPeakDepth == null ? depth : Math.max(currentRepPeakDepth, depth);
    }
    if (knA < r.minKnee) {
      r.minKnee = knA;
      r.leanBottom = lk;
      r.extremeAt = t;
    }
    if ((hip.y - knee.y) * H > -RULE.depth.limit * leg) r.deep = true;
    if (kind !== 'jumpsquat') {
      if (!r.turned && knA > r.minKnee + 10) {
        r.turned = true;
        cue(out, r, [!r.deep && 'depth', r.leanBottom > RULE.lean.limit && 'lean'], t);
      }
    }
    // Jump squats are only counted: heels leave the floor by design.
    const flags: Flag[] =
      r.unclear || kind === 'jumpsquat'
        ? []
        : [!r.deep && 'depth', r.leanBottom > RULE.lean.limit && 'lean'];
    if (knA > 160) {
      finishRep(
        out,
        flags,
        `ברך בנקודה הנמוכה: ${Math.round(r.minKnee)}°, נטייה: ${Math.round(r.leanBottom)}°`,
        t,
        r.unclear,
        true,
        null,
        r.extremeAt
      );
    }
  }

  function squatFront(lm: readonly Landmark[], t: number, out: FormEvent[]) {
    const hipY = (at(lm, P.lh).y + at(lm, P.rh).y) / 2;
    const leg =
      (dist(at(lm, P.lh), at(lm, P.lk)) +
        dist(at(lm, P.lk), at(lm, P.la)) +
        dist(at(lm, P.rh), at(lm, P.rk)) +
        dist(at(lm, P.rk), at(lm, P.ra))) /
      2 /
      H;
    // Same idea as the count-only mode: the standing hip height settles only
    // while the trainee is still, so a slow descent can't drag it down.
    // (IronM drifts it on every frame at rest.)
    const still = hipStill.push(hipY, leg);
    if (phase === 'up') {
      if (standHipY == null || hipY < standHipY) standHipY = hipY;
      else if (still) standHipY = standHipY * 0.9 + hipY * 0.1;
    }
    const drop = (hipY - (standHipY ?? hipY)) / (leg || 1);
    metric = drop;
    const kneeW = Math.abs(at(lm, P.lk).x - at(lm, P.rk).x);
    const ankW = Math.abs(at(lm, P.la).x - at(lm, P.ra).x);
    const stance = kneeW / (ankW || 1);
    if (phase === 'up') {
      // The trainee's own knees-to-ankles ratio standing tall: a wide stance
      // reads ~0.6 before any squat. Knees caving = well under it.
      if (drop < 0.05)
        standStance = standStance == null ? stance : standStance * 0.8 + stance * 0.2;
      if (drop > 0.25) {
        phase = 'down';
        repStartAt = t;
        squatRep = {
          minKnee: 180,
          deep: true,
          leanBottom: 0,
          turned: false,
          said: new Set(),
          unclear: false,
          valgus: false,
          maxDrop: drop,
          extremeAt: t,
        };
        valgusRun = 0;
      }
      return;
    }
    const r = squatRep;
    if (!r) return;
    if (drop > r.maxDrop) {
      r.maxDrop = drop;
      r.extremeAt = t;
    }
    valgusRun = standStance != null && stance < standStance * RULE.valgus.limit ? valgusRun + 1 : 0;
    // Knees caving can hurt: say it during the rep, even on jump squats.
    if (valgusRun >= RUN_FRAMES) {
      if (!r.unclear) markFaults(['valgus'], t);
      if (!r.valgus) {
        r.valgus = true;
        out.push({ type: 'cue', id: 'valgus' });
      }
    }
    if (drop < 0.08) {
      finishRep(
        out,
        r.unclear ? [] : [r.valgus && 'valgus'],
        `האגן ירד ${Math.round(r.maxDrop * 100)}% מאורך הרגל`,
        t,
        r.unclear,
        true,
        null,
        r.extremeAt
      );
    }
  }

  return {
    kind,
    step,
    endSet: () => {
      const out: FormEvent[] = [];
      endSet(out);
      return out;
    },
    reset: () => fresh(false),
    get reps() {
      return reps;
    },
    get seconds() {
      return Math.round(hold);
    },
    get metric() {
      return metric;
    },
    get depth() {
      return depth;
    },
    get activeFaults() {
      return faultTimestamps.size ? byRank([...faultTimestamps.keys()]) : EMPTY_FAULTS;
    },
    get view() {
      return view ?? views.top;
    },
    get framingReady() {
      return started;
    },
    get peakDepth() {
      return phase === 'down' ? currentRepPeakDepth : lastRepPeakDepth;
    },
    get primaryAngleDeg() {
      return primaryAngleDeg;
    },
    get symmetryPct() {
      return symmetrySmooth == null ? null : Math.round(symmetrySmooth);
    },
  };
}

/** Plain-language view name, for the report. */
export const VIEW_HE: Readonly<Record<ViewVote, string>> = {
  side: 'מהצד',
  front: 'מלפנים',
  slant: 'באלכסון',
};
