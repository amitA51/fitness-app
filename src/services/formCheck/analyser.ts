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
import { type AnyKind, type Flag, type Joints, RUN_FRAMES, buildKind } from './kinds';
import { type MoveKind, RULE, type RuleId, byRank, holdSummary, summary } from './rules';

/** Still after reps for this long → the set is over. */
export const SET_IDLE_MS = 12_000;
/** Left the frame after reps for this long → the set is over. */
export const AWAY_MS = 5_000;
/** Out of the plank position for this long → the hold is over. */
const PLANK_OFF_MS = 1_500;
/** Frames the start position must hold steady before counting begins. */
const READY_FRAMES = 15;
/** Exponential smoothing of landmarks against jitter. */
const SMOOTHING = 0.5;
const LANDMARK_COUNT = 33;
/** Count-only squats: shoulder drop, in standing torso lengths, to enter/leave a rep. */
const COUNT_ONLY_ENTER = 0.4;
const COUNT_ONLY_BACK = 0.15;
/** "Standing still": moved less than this share of the body unit over the last STILL_FRAMES. */
const STILL_FRAMES = 10;
const STILL_TOLERANCE = 0.03;

/** Tracks one coordinate over the last few frames to tell "still" from "moving". */
function createStillness() {
  const recent: number[] = [];
  return {
    push(v: number, unit: number): boolean {
      recent.push(v);
      if (recent.length > STILL_FRAMES) recent.shift();
      if (recent.length < STILL_FRAMES || !(unit > 0)) return false;
      const lo = Math.min(...recent);
      const hi = Math.max(...recent);
      return (hi - lo) / unit < STILL_TOLERANCE;
    },
    reset() {
      recent.length = 0;
    },
  };
}

export type ViewVote = 'side' | 'front' | 'slant';

export interface RepEvent {
  readonly type: 'rep';
  readonly n: number;
  readonly faults: RuleId[];
  readonly detail: string;
  /** ms timestamp the rep left the rest position. */
  readonly startedAt: number;
  /** ms from leaving rest to returning. */
  readonly durationMs: number;
  /** Part of this rep was not seen clearly — faults were not judged. */
  readonly unclear: boolean;
  /** False when only counted (legs out of frame): technique was not checked. */
  readonly judged: boolean;
}

export type SetEvent =
  | {
      readonly type: 'set';
      readonly mode: 'reps';
      readonly reps: number;
      readonly faults: RuleId[][];
      readonly text: string;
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
  step(landmarks: readonly Landmark[] | null, t: number): FormEvent[];
  /** End the set now (the "finish set" button). */
  endSet(): FormEvent[];
  reset(): void;
  readonly reps: number;
  readonly seconds: number;
  /** The counted signal on the last frame (for drawing a movement timeline). */
  readonly metric: number | null;
}

interface RepWrap {
  state: object;
  far: number;
  turned: boolean;
  said: Set<RuleId>;
  unclear: boolean;
}

interface SquatRep {
  minKnee: number;
  deep: boolean;
  leanBottom: number;
  heelRun: number;
  heel: boolean;
  turned: boolean;
  said: Set<RuleId>;
  unclear: boolean;
  valgus: boolean;
  maxDrop: number;
}

interface RaiseRep {
  top: number;
  shrugRun: number;
  shrug: boolean;
  min: number;
  turned: boolean;
  said: Set<RuleId>;
  unclear: boolean;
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
  const K: AnyKind | null = HOLD || BESPOKE ? null : buildKind(kind, g);
  const UPPER = kind === 'raise' || kind === 'shrugs' || kind === 'pullup';

  // ---- mutable per-set state (reset by fresh()) ----
  let reps = 0;
  let phase: 'up' | 'down' = 'up';
  let rep: RepWrap | null = null;
  let squatRep: SquatRep | null = null;
  let raiseRep: RaiseRep | null = null;
  let faultsByRep: RuleId[][] = [];
  let unclearReps = 0;
  let view: ViewVote | null = null;
  let started = false;
  let ready = 0;
  let viewVote: ViewVote | null = null;
  let standLeg: number | null = null;
  let standHeel: number | null = null;
  let standHipY: number | null = null;
  // Count-only squats (feet out of frame): standing shoulder height and torso length.
  let countOnly = false;
  let upperReady = 0;
  let standShY: number | null = null;
  let standTorso: number | null = null;
  let maxShDrop = 0;
  const shStill = createStillness();
  const hipStill = createStillness();
  let smoothed: Landmark[] | null = null;
  let valgusRun = 0;
  let lastRepAt = 0;
  let repStartAt = 0;
  let lastSeen = 0;
  let lastStatus = '';
  let ear: number | null = null;
  let peak: number | null = null;
  let hold = 0;
  let holdFrom: number | null = null;
  let offSince: number | null = null;
  let holdCounts: Partial<Record<RuleId, number>> = {};
  let sagRun = 0;
  let pikeRun = 0;
  let inFault: RuleId | null = null;
  let lastTick = 0;
  let metric: number | null = null;

  const fresh = (keepView: boolean) => {
    reps = 0;
    phase = 'up';
    rep = null;
    squatRep = null;
    raiseRep = null;
    faultsByRep = [];
    unclearReps = 0;
    if (!keepView) {
      view = null;
      started = false;
      ear = null;
      countOnly = false;
    }
    ready = 0;
    viewVote = null;
    standLeg = null;
    standHeel = null;
    standHipY = null;
    upperReady = 0;
    standShY = null;
    standTorso = null;
    maxShDrop = 0;
    shStill.reset();
    hipStill.reset();
    smoothed = null;
    valgusRun = 0;
    lastRepAt = 0;
    repStartAt = 0;
    lastSeen = 0;
    lastStatus = '';
    peak = null;
    hold = 0;
    holdFrom = null;
    offSince = null;
    holdCounts = kind === 'sideplank' ? { hipDrop: 0 } : { sag: 0, pike: 0 };
    sagRun = 0;
    pikeRun = 0;
    inFault = null;
    lastTick = 0;
  };
  fresh(false);

  const at = (lm: readonly Landmark[], i: number): Landmark => lm[i] ?? MISSING;

  const smooth = (lm: readonly Landmark[]): Landmark[] => {
    const prev = smoothed;
    smoothed = prev
      ? lm.map((p, i) => {
          const q = prev[i] ?? p;
          return {
            x: q.x + SMOOTHING * (p.x - q.x),
            y: q.y + SMOOTHING * (p.y - q.y),
            visibility: p.visibility ?? 1,
          };
        })
      : lm.map((p) => ({ x: p.x, y: p.y, visibility: p.visibility ?? 1 }));
    return smoothed;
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
      out.push({
        type: 'set',
        mode: 'reps',
        reps,
        faults: faultsByRep.map((f) => [...f]),
        text: summary(reps, faultsByRep, !countOnly, unclearReps),
      });
    }
    fresh(true);
  };

  const clean = (flags: readonly Flag[]): RuleId[] =>
    flags.filter((f): f is RuleId => typeof f === 'string');

  const finishRep = (
    out: FormEvent[],
    flags: readonly Flag[],
    detail: string,
    t: number,
    unclear: boolean,
    judged = true
  ) => {
    phase = 'up';
    reps += 1;
    lastRepAt = t;
    const faults = byRank(clean(flags));
    faultsByRep.push(faults);
    if (unclear && judged) unclearReps += 1;
    out.push({
      type: 'rep',
      n: reps,
      faults,
      detail,
      startedAt: repStartAt,
      durationMs: Math.max(0, t - repStartAt),
      unclear,
      judged,
    });
  };

  /**
   * Say a fault mid-rep: each fault once per rep, the most important first,
   * and nothing for a rep that was partly out of view.
   */
  const cue = (
    out: FormEvent[],
    r: { said: Set<RuleId>; unclear: boolean } | null,
    flags: readonly Flag[]
  ) => {
    if (!r || r.unclear) return;
    const id = byRank(clean(flags).filter((x) => !r.said.has(x)))[0];
    if (!id) return;
    r.said.add(id);
    out.push({ type: 'cue', id });
  };

  const ok = (p: Landmark | undefined, v = 0.5): p is Landmark =>
    !!p && p.visibility >= v && p.y < 0.99 && p.y > 0.01 && p.x > 0.01 && p.x < 0.99;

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

  // Side view: read the side nearer the camera (better visibility). Split
  // stances also need the far leg; the front leg is the one with the lower ankle.
  const pick = (
    lm: readonly Landmark[],
    need: readonly JointKey[],
    both: readonly JointKey[] = []
  ): Joints | null => {
    const score = (s: 'l' | 'r') =>
      need.reduce((n, k) => n + at(lm, SIDE_INDEX[s][k]).visibility, 0);
    const near = score('l') >= score('r') ? 'l' : 'r';
    const j = take(lm, near);
    const o = take(lm, near === 'l' ? 'r' : 'l');
    if (!need.every((k) => ok(j[k]))) return null;
    let front = j;
    let back = o;
    if (both.length) {
      if (!both.every((k) => ok(o[k], 0.4))) return null;
      [front, back] = j.a.y >= o.a.y ? [j, o] : [o, j];
    }
    return {
      ...j,
      nose: at(lm, NOSE),
      mouth: mouthOf(lm),
      l: take(lm, 'l'),
      r: take(lm, 'r'),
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

  function step(raw: readonly Landmark[] | null, t: number): FormEvent[] {
    const out: FormEvent[] = [];
    const usable = raw && raw.length >= LANDMARK_COUNT ? raw : null;
    if (!usable) {
      metric = null;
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
    const lm = smooth(usable);
    // Front or side: shoulder width against torso length (works lying down too).
    const shW = dist(at(lm, P.ls), at(lm, P.rs));
    const mid = (a: Landmark, b: Landmark) => ({
      x: (a.x + b.x) / 2,
      y: (a.y + b.y) / 2,
      visibility: 1,
    });
    const torso = dist(mid(at(lm, P.ls), at(lm, P.rs)), mid(at(lm, P.lh), at(lm, P.rh))) || 1;
    const vote: ViewVote = shW / torso > 0.45 ? 'front' : shW / torso < 0.28 ? 'side' : 'slant';
    if (kind === 'squat' || kind === 'jumpsquat') return squat(lm, t, out, vote);
    if (kind === 'raise' || kind === 'shrugs') return raise(lm, t, out, vote);

    const need: readonly JointKey[] =
      kind === 'plank'
        ? ['s', 'e', 'h', 'a']
        : kind === 'sideplank'
          ? ['s', 'h', 'a']
          : (K?.need ?? []);
    const front = K?.view === 'front';
    const j = front ? pair(lm, need, !!K?.head) : pick(lm, need, K?.both ?? []);
    if (!j) {
      if (phase === 'down' && rep) rep.unclear = true;
      if (HOLD && started && hold) {
        offPlank(out, t);
        return out;
      }
      status(
        out,
        started
          ? notClear()
          : UPPER
            ? 'להתרחק קצת — הכתפיים והידיים צריכות להיכנס לתמונה'
            : 'להתרחק קצת — כל הגוף צריך להיכנס לתמונה'
      );
      return out;
    }
    if (!started) {
      // A side plank seen side-on stacks the shoulders and reads as "front":
      // any angle is fine for it.
      if (kind !== 'sideplank' && vote !== (front ? 'front' : 'side')) {
        ready = 0;
        status(
          out,
          front
            ? 'לעמוד מול הטלפון, לא בצד ולא באלכסון'
            : 'לעמוד עם הצד לטלפון, לא מולו ולא באלכסון'
        );
        return out;
      }
      const set = HOLD ? horiz(j.s, j.a) < 35 : (K?.ready(j) ?? false);
      ready = set ? ready + 1 : 0;
      if (ready < READY_FRAMES) {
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
      view = vote;
      out.push({ type: 'start', view: vote });
      status(out, 'מתחילים');
    }
    if (HOLD) return plank(j, t, out);
    if (K) cycle(K, j, t, out);
    if (reps && phase === 'up' && t - lastRepAt > SET_IDLE_MS) endSet(out);
    return out;
  }

  // Generic rep: at rest (up) → leaves rest (down) → back past `back` = one.
  // Live faults are said the moment they appear; judged ones when the trainee
  // starts coming back (past `turn` from the extreme); fast moves after the rep.
  function cycle(k: AnyKind, j: Joints, t: number, out: FormEvent[]) {
    const v = k.metric(j);
    metric = v;
    const low = k.rest === 'low';
    if (phase === 'up') {
      peak = peak == null ? v : low ? Math.min(peak, v) : Math.max(peak, v);
      if (low ? v > k.enter : v < k.enter) {
        phase = 'down';
        repStartAt = t;
        rep = { state: k.start(j, peak), far: v, turned: false, said: new Set(), unclear: false };
        peak = null;
        k.frame(j, rep.state, t);
      }
      return;
    }
    const r = rep;
    if (!r) return;
    k.frame(j, r.state, t);
    if (!k.fast) {
      if (k.live) cue(out, r, k.live(r.state));
      r.far = low ? Math.max(r.far, v) : Math.min(r.far, v);
      const turn = k.turn ?? 10;
      if (!r.turned && (low ? v < r.far - turn : v > r.far + turn)) {
        r.turned = true;
        cue(out, r, k.judge(r.state));
      }
    }
    if (low ? v < k.back : v > k.back) {
      finishRep(out, r.unclear ? [] : k.judge(r.state), k.detail(r.state), t, r.unclear);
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
  function raise(
    lm: readonly Landmark[],
    t: number,
    out: FormEvent[],
    vote: ViewVote
  ): FormEvent[] {
    const need = [7, 8, 11, 12, 13, 14, 15, 16, 23, 24];
    if (!need.every((i) => ok(lm[i]))) {
      if (phase === 'down' && raiseRep) raiseRep.unclear = true;
      status(out, started ? notClear() : 'להתרחק קצת — פלג הגוף העליון צריך להיכנס לתמונה');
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
      if (vote !== 'front') {
        ready = 0;
        status(out, 'לעמוד מול הטלפון');
        return out;
      }
      // Shrugs must start relaxed and steady, or the baseline is wrong.
      const down =
        lift < -0.6 &&
        (kind !== 'shrugs' || ready < 3 || Math.abs(earNow / (ear ?? earNow) - 1) < 0.08);
      ready = down ? ready + 1 : 0;
      if (down) ear = ear == null ? earNow : ear * 0.8 + earNow * 0.2;
      if (ready < READY_FRAMES) {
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
        };
      }
    } else if (raiseRep) {
      const r = raiseRep;
      r.top = Math.max(r.top, lift);
      r.shrugRun = earNow < baseEar * RULE.shrug.limit ? r.shrugRun + 1 : 0;
      if (r.shrugRun >= RUN_FRAMES) r.shrug = true;
      cue(out, r, [r.shrug && 'shrug']);
      if (lift < -0.6) {
        finishRep(
          out,
          r.unclear ? [] : [r.shrug && 'shrug'],
          `הרמה עד ${Math.round((1 + r.top) * 100)}% מגובה הכתף`,
          t,
          r.unclear
        );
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
        };
      }
    } else if (raiseRep) {
      const r = raiseRep;
      r.min = Math.min(r.min, ratio);
      if (!r.turned && ratio > r.min + 0.03) {
        r.turned = true;
        cue(out, r, [r.min > RULE.shrugLow.limit && 'shrugLow']);
      }
      if (ratio > 0.95) {
        finishRep(
          out,
          r.unclear ? [] : [r.min > RULE.shrugLow.limit && 'shrugLow'],
          `בשיא נשאר ${Math.round(r.min * 100)}% מהמרחק אוזן–כתף`,
          t,
          r.unclear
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
    const evenSide = BODY_POINTS.filter((_, k) => k % 2 === 0).every((i) => ok(lm[i]));
    const oddSide = BODY_POINTS.filter((_, k) => k % 2 === 1).every((i) => ok(lm[i]));
    if (countOnly) return squatCountOnly(lm, t, out);
    if (!evenSide && !oddSide) {
      if (phase === 'down' && squatRep) squatRep.unclear = true;
      // Gyms rarely leave room to film head to toe. With shoulders and hips
      // clearly in frame for a steady second, fall back to counting by how far
      // the shoulders drop (KineticAI's measure) — reps only, no depth/knee
      // judgement, since the legs aren't seen. Not in IronM; ours.
      if (!started && upperBodyVisible(lm)) {
        upperReady += 1;
        if (upperReady >= READY_FRAMES * 2) {
          countOnly = true;
          started = true;
          view = vote === 'slant' ? 'front' : vote;
          out.push({ type: 'start', view });
          status(out, 'רואה רק את פלג הגוף העליון — סופר חזרות בלי בדיקת עומק');
          return squatCountOnly(lm, t, out);
        }
      } else upperReady = 0;
      status(out, started ? notClear() : 'להתרחק קצת — מהראש עד הרגליים בתמונה');
      return out;
    }
    upperReady = 0;
    const kL = ang(at(lm, P.lh), at(lm, P.lk), at(lm, P.la));
    const kR = ang(at(lm, P.rh), at(lm, P.rk), at(lm, P.ra));
    if (!started) {
      if (vote === 'slant') {
        ready = 0;
        status(out, 'לעמוד עם הצד לטלפון או מולו — לא באלכסון');
        return out;
      }
      const standing = Math.max(kL, kR) > 160;
      ready = standing && vote === viewVote ? ready + 1 : standing ? 1 : 0;
      viewVote = vote;
      if (ready < READY_FRAMES) {
        status(out, standing ? 'לא לזוז — מתחילים עוד רגע' : 'קודם לעמוד ישר');
        return out;
      }
      started = true;
      view = vote;
      out.push({ type: 'start', view: vote });
      status(out, vote === 'side' ? 'מהצד: בודק עומק, נטייה ועקבים' : 'מלפנים: בודק ברכיים');
    }
    if (view === 'side') squatSide(lm, t, out);
    else squatFront(lm, t, out);
    if (reps && phase === 'up' && t - lastRepAt > SET_IDLE_MS) endSet(out);
    return out;
  }

  /** One shoulder and one hip on the same side, clearly seen. */
  function upperBodyVisible(lm: readonly Landmark[]): boolean {
    return (ok(lm[P.ls]) && ok(lm[P.lh])) || (ok(lm[P.rs]) && ok(lm[P.rh]));
  }

  function squatCountOnly(lm: readonly Landmark[], t: number, out: FormEvent[]): FormEvent[] {
    if (!upperBodyVisible(lm)) {
      if (phase === 'down' && squatRep) squatRep.unclear = true;
      status(out, notClear());
      if (reps && lastSeen && t - lastRepAt > SET_IDLE_MS) endSet(out);
      return out;
    }
    const pts = (a: number, b: number) =>
      [at(lm, a), at(lm, b)].filter((p) => ok(p)).map((p) => p.y);
    const avgY = (ys: number[]) => ys.reduce((x, y) => x + y, 0) / (ys.length || 1);
    const shY = avgY(pts(P.ls, P.rs));
    const hipY = avgY(pts(P.lh, P.rh));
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
          heelRun: 0,
          heel: false,
          turned: false,
          said: new Set(),
          unclear: false,
          valgus: false,
          maxDrop: drop,
        };
      }
    } else {
      maxShDrop = Math.max(maxShDrop, drop);
      if (drop < COUNT_ONLY_BACK) {
        finishRep(
          out,
          [],
          `הכתפיים ירדו ${Math.round(maxShDrop * 100)}% מאורך הגו`,
          t,
          // Timing stays valid even if a frame or two was missed; nothing is judged.
          false,
          false
        );
      }
    }
    if (reps && phase === 'up' && t - lastRepAt > SET_IDLE_MS) endSet(out);
    return out;
  }

  function squatSide(lm: readonly Landmark[], t: number, out: FormEvent[]) {
    const j = pick(lm, ['s', 'h', 'k', 'a']) ?? { ...take(lm, 'l') };
    const { s: sh, h: hip, k: knee, a: ank, heel, toe } = j;
    const knA = ang(hip, knee, ank);
    metric = knA;
    const lk = lean(sh, hip);
    const leg = dist(hip, knee) + dist(knee, ank);
    // Heel lift is measured in the STANDING leg length: squatting shortens the
    // leg on screen.
    if (knA > 160) standLeg = standLeg ? standLeg * 0.9 + leg * 0.1 : leg;
    const heelUp = standLeg ? -(heel.y * H) / standLeg : 0;
    if (phase === 'up') {
      if (knA > 160) standHeel = standHeel == null ? heelUp : standHeel * 0.9 + heelUp * 0.1;
      if (knA < 120) {
        phase = 'down';
        repStartAt = t;
        squatRep = {
          minKnee: knA,
          deep: false,
          leanBottom: lk,
          heelRun: 0,
          heel: false,
          turned: false,
          said: new Set(),
          unclear: false,
          valgus: false,
          maxDrop: 0,
        };
      }
      return;
    }
    const r = squatRep;
    if (!r) return;
    if (knA < r.minKnee) {
      r.minKnee = knA;
      r.leanBottom = lk;
    }
    if ((hip.y - knee.y) * H > -RULE.depth.limit * leg) r.deep = true;
    // Deep squats hide the foot behind the hips and the heel point wanders:
    // only judge heels while the foot is clearly seen.
    const seen = knA > 70 && heel.visibility > 0.75 && toe.visibility > 0.75;
    r.heelRun =
      standHeel != null && seen && heelUp - standHeel > RULE.heel.limit ? r.heelRun + 1 : 0;
    if (r.heelRun >= RUN_FRAMES) r.heel = true;
    if (kind !== 'jumpsquat') {
      cue(out, r, [r.heel && 'heel']);
      if (!r.turned && knA > r.minKnee + 10) {
        r.turned = true;
        cue(out, r, [!r.deep && 'depth', r.leanBottom > RULE.lean.limit && 'lean']);
      }
    }
    // Jump squats are only counted: heels leave the floor by design.
    const flags: Flag[] =
      r.unclear || kind === 'jumpsquat'
        ? []
        : [!r.deep && 'depth', r.leanBottom > RULE.lean.limit && 'lean', r.heel && 'heel'];
    if (knA > 160) {
      finishRep(
        out,
        flags,
        `ברך בנקודה הנמוכה: ${Math.round(r.minKnee)}°, נטייה: ${Math.round(r.leanBottom)}°`,
        t,
        r.unclear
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
    if (phase === 'up') {
      if (drop > 0.25) {
        phase = 'down';
        repStartAt = t;
        squatRep = {
          minKnee: 180,
          deep: true,
          leanBottom: 0,
          heelRun: 0,
          heel: false,
          turned: false,
          said: new Set(),
          unclear: false,
          valgus: false,
          maxDrop: drop,
        };
        valgusRun = 0;
      }
      return;
    }
    const r = squatRep;
    if (!r) return;
    r.maxDrop = Math.max(r.maxDrop, drop);
    valgusRun = kneeW < ankW * RULE.valgus.limit ? valgusRun + 1 : 0;
    // Knees caving can hurt: say it during the rep, even on jump squats.
    if (valgusRun >= RUN_FRAMES && !r.valgus) {
      r.valgus = true;
      out.push({ type: 'cue', id: 'valgus' });
    }
    if (drop < 0.08) {
      finishRep(
        out,
        r.unclear ? [] : [r.valgus && 'valgus'],
        `האגן ירד ${Math.round(r.maxDrop * 100)}% מאורך הרגל`,
        t,
        r.unclear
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
  };
}

/** Plain-language view name, for the report. */
export const VIEW_HE: Readonly<Record<ViewVote, string>> = {
  side: 'מהצד',
  front: 'מלפנים',
  slant: 'באלכסון',
};
