// ============================================================================
// formCheck/kinds — how each movement family is counted and judged.
// ----------------------------------------------------------------------------
// Ported from IronM (github.com/thetahealth/ironm, Apache-2.0,
// ironm_agent/web/formcheck.js — kinds()). Every family is a tiny state
// machine over ONE number (`metric`, e.g. the elbow angle):
//   rest --(metric crosses `enter`)--> in the rep --(crosses `back`)--> rep done
// `rest: 'high'` means the metric is large at rest (a straight elbow at the top
// of a push-up); `'low'` means small at rest (the hip angle lying in a bridge).
// While in the rep, `frame` records what the judges need; `live` names faults
// worth saying the moment they appear, `judge` the ones decided per rep.
//
// The per-rep state is mutated in place on purpose: this runs on every camera
// frame (30–60 a second) and never leaves the analyser.
// ============================================================================

import type { Geometry, JointKey, Landmark, SideJoints } from './geometry';
import { RULE, type RuleId } from './rules';

/** Joints handed to a family. Side-view families read the near side directly. */
export interface Joints extends SideJoints {
  readonly nose: Landmark;
  readonly mouth: Landmark;
  readonly l: SideJoints;
  readonly r: SideJoints;
  /** Split stances: the leg whose ankle is lower (closer to the floor). */
  readonly front: SideJoints;
  readonly back: SideJoints;
}

export type Flag = RuleId | false | null | undefined;

export interface KindDef<R> {
  readonly view: 'side' | 'front';
  /** Joints that must be clearly visible on the measured side. */
  readonly need: readonly JointKey[];
  /** Joints that must be visible on the far side as well (split stances). */
  readonly both?: readonly JointKey[];
  /** The face must be visible too (pull-ups: chin over the bar). */
  readonly head?: boolean;
  readonly rest: 'high' | 'low';
  readonly enter: number;
  readonly back: number;
  ready(j: Joints): boolean;
  metric(j: Joints): number;
  start(j: Joints, peak: number | null, descentStartAt?: number | null): R;
  frame(j: Joints, r: R, t: number, metric?: number): void;
  live?(r: R): Flag[];
  judge(r: R): Flag[];
  detail(r: R): string;
  /** Fast movements: say the fault after the rep, not mid-rep. */
  readonly fast?: boolean;
  /** How far the metric must come back from its extreme to count as "turned". */
  readonly turn?: number;
  /** How much the rep moved where it shouldn't (e.g. body swing), kept per set as a baseline. */
  amount?(r: R): number;
  /**
   * The metric at which the rep is deep enough (the family's depth rule
   * passes). Drives the live depth gauge; families without a depth rule
   * have none.
   */
  readonly target?: number;
}

/** What a family may ask the analyser about the set in progress. */
export interface KindContext {
  /** The trainee is filmed side-on (side-view faults can be judged). */
  side(): boolean;
  /** The typical `amount` of this set's first reps, once there are three. */
  base(): number | null;
}

const SIDE_ON: KindContext = { side: () => true, base: () => null };

/**
 * "Arms straight" for a start position. A straight arm that isn't exactly
 * side-on to the lens reads 140–155° on video; IronM's 150° kept some
 * trainees from ever starting.
 */
const STRAIGHT = 140;

/** A fault must hold this many frames in a row before it counts. */
export const RUN_FRAMES = 4;
const streak = (n: number, bad: boolean): number => (bad ? n + 1 : 0);

/** Track how far a signed angle swings within a rep (safe across ±180°). */
interface Span {
  v0: number | null;
  lo: number;
  hi: number;
}
const newSpan = (): Span => ({ v0: null, lo: 0, hi: 0 });
function widen(s: Span, v: number): void {
  if (s.v0 == null) s.v0 = v;
  const d = ((v - s.v0 + 540) % 360) - 180;
  s.lo = Math.min(s.lo, d);
  s.hi = Math.max(s.hi, d);
}
const spread = (s: Span): number => s.hi - s.lo;

const deg = (x: number): string => `${Math.round(x)}°`;
const pct = (x: number): string => `${Math.round(x * 100)}%`;

// biome-ignore lint/suspicious/noExplicitAny: each family has its own rep state; the analyser treats it opaquely.
export type AnyKind = KindDef<any>;
const def = <R>(k: KindDef<R>): AnyKind => k;

/**
 * Build the counter/judge for one movement family. Families with a calibrated
 * baseline (bench, calf raise, fly, lateral) keep it in this closure, so build
 * one per analyser. Squat, raises, shrugs and the holds have bespoke code in
 * the analyser and return null here.
 */
export function buildKind(kind: string, g: Geometry, ctx: KindContext = SIDE_ON): AnyKind | null {
  const { ang, lean, dist, horiz, line, W, H } = g;
  // Body swing in a curl: much more than this set's first reps (getting
  // sloppy as it gets hard), or a lot outright. A fixed 12° fired on clean
  // reps — real strict curls still sway 10–20° on video (IronM §380).
  const swung = (d: number): boolean => {
    const b = ctx.base();
    return (
      d > RULE.swing.limit || (b != null && d - b > (RULE.swing.rise ?? Number.POSITIVE_INFINITY))
    );
  };
  const elbow = (j: SideJoints) => ang(j.s, j.e, j.w);
  const elbows = (j: Joints) => (ang(j.l.s, j.l.e, j.l.w) + ang(j.r.s, j.r.e, j.r.w)) / 2;
  // Wrist height vs shoulder in arm lengths: 0 level, 1 straight up, −1 hanging.
  const armLift = (j: Joints) =>
    [j.l, j.r].reduce(
      (n, x) => n + ((x.s.y - x.w.y) * H) / (dist(x.s, x.e) + dist(x.e, x.w) || 1),
      0
    ) / 2;
  // Leaning back: shoulder behind the hip. The nose tells which way they face.
  const archBack = (j: Joints) => {
    const face = Math.sign(j.nose.x - j.ear.x) || 1;
    return (j.h.x - j.s.x) * face > 0 ? lean(j.s, j.h) : 0;
  };
  // Signed torso tilt and upper-arm direction, for "how much did it move".
  const tilt = (j: SideJoints) =>
    (Math.atan2((j.s.x - j.h.x) * W, (j.h.y - j.s.y) * H) * 180) / Math.PI;
  const armDir = (j: SideJoints) =>
    (Math.atan2((j.e.y - j.s.y) * H, (j.e.x - j.s.x) * W) * 180) / Math.PI;

  /** Lowering time (bench, skull crushers): from rep start to the deepest elbow. */
  interface Drop {
    t0: number | null;
    tMin: number;
    minElbow: number;
  }
  const lowering = (j: Joints, r: Drop, t: number, filteredElbow?: number) => {
    if (r.t0 == null) r.t0 = t;
    const el = filteredElbow ?? elbow(j);
    if (el < r.minElbow) {
      r.minElbow = el;
      r.tMin = t;
    }
  };
  const dropSec = (r: Drop) => Math.max(0, (r.tMin - (r.t0 ?? r.tMin)) / 1000);

  /** x of the hip–knee–ankle line at height y (the ankle's x below it, the hip's above). */
  const legXAt = (j: SideJoints, y: number): number => {
    for (const [p, q] of [
      [j.h, j.k],
      [j.k, j.a],
    ] as const) {
      const lo = Math.min(p.y, q.y);
      const hi = Math.max(p.y, q.y);
      if (y >= lo && y <= hi && hi > lo) return p.x + ((q.x - p.x) * (y - p.y)) / (q.y - p.y);
    }
    return y > j.a.y ? j.a.x : j.h.x;
  };

  switch (kind) {
    case 'pushup':
    case 'kneepush': {
      // Kneeling push-ups measure the body line to the knee, not the ankle.
      const end: JointKey = kind === 'kneepush' ? 'k' : 'a';
      return def({
        view: 'side',
        need: ['s', 'e', 'w', 'h', end],
        rest: 'high',
        enter: 110,
        back: 150,
        target: RULE.shallowPush.limit,
        ready: (j) => elbow(j) > STRAIGHT && horiz(j.s, j[end]) < 40,
        metric: elbow,
        start: (j) => ({ minElbow: elbow(j), sagRun: 0, pikeRun: 0, sag: false, pike: false }),
        frame: (j, r) => {
          r.minElbow = Math.min(r.minElbow, elbow(j));
          const d = line(j.s, j.h, j[end]);
          r.sagRun = streak(r.sagRun, d > RULE.sag.limit);
          r.pikeRun = streak(r.pikeRun, d < -RULE.pike.limit);
          if (r.sagRun >= RUN_FRAMES) r.sag = true;
          if (r.pikeRun >= RUN_FRAMES) r.pike = true;
        },
        live: (r) => [r.sag && 'sag', r.pike && 'pike'],
        judge: (r) => [
          r.sag && 'sag',
          r.pike && 'pike',
          r.minElbow > RULE.shallowPush.limit && 'shallowPush',
        ],
        detail: (r) => `מרפק בנקודה הנמוכה: ${deg(r.minElbow)}`,
      });
    }
    case 'rdl':
    case 'deadlift':
    case 'goodmorning': {
      // Good mornings carry the bar on the back: no "bar drifting", only
      // "too much knee" like an RDL.
      const gm = kind === 'goodmorning';
      return def({
        view: 'side',
        need: gm ? ['s', 'h', 'k', 'a'] : ['s', 'w', 'h', 'k', 'a'],
        rest: 'high',
        enter: 140,
        back: 165,
        // Standing or from the floor both work: from the floor the first frame
        // is already "folded", and standing up is rep one.
        ready: () => true,
        metric: (j) => ang(j.s, j.h, j.k),
        start: (j) => ({
          minKnee: ang(j.h, j.k, j.a),
          minHip: ang(j.s, j.h, j.k),
          barRun: 0,
          bar: false,
        }),
        frame: (j, r) => {
          const hip = ang(j.s, j.h, j.k);
          const leg = dist(j.h, j.k) + dist(j.k, j.a);
          r.minKnee = Math.min(r.minKnee, ang(j.h, j.k, j.a));
          r.minHip = Math.min(r.minHip, hip);
          // Horizontal gap between the hands and the leg at the hands' height:
          // with bent knees a bar right against the shins is well in front of
          // the ankle, so measuring to the ankle called every rep "far".
          const far = (Math.abs(j.w.x - legXAt(j, j.w.y)) * W) / (leg || 1);
          r.barRun = streak(r.barRun, !gm && hip < 120 && far > RULE.bar.limit);
          if (r.barRun >= RUN_FRAMES) r.bar = true;
        },
        live: (r) => [r.bar && 'bar'],
        judge: (r) => [
          r.bar && 'bar',
          kind !== 'deadlift' && r.minKnee < RULE.squatty.limit && 'squatty',
        ],
        detail: (r) => `ירך בנקודה הנמוכה: ${deg(r.minHip)}, ברך: ${deg(r.minKnee)}`,
      });
    }
    case 'split':
      return def({
        view: 'side',
        need: ['s', 'h', 'k', 'a'],
        both: ['k', 'a'],
        rest: 'high',
        // Counts a shallow rep too (130°), so it can be called out as shallow.
        enter: 130,
        back: 150,
        ready: (j) => ang(j.h, j.front.k, j.front.a) > 150,
        metric: (j) => ang(j.h, j.front.k, j.front.a),
        target: RULE.splitDepth.limit,
        start: () => ({ minKnee: 180, leanBottom: 0 }),
        frame: (j, r) => {
          const kn = ang(j.h, j.front.k, j.front.a);
          if (kn < r.minKnee) {
            r.minKnee = kn;
            r.leanBottom = lean(j.s, j.h);
          }
        },
        judge: (r) => [
          r.minKnee > RULE.splitDepth.limit && 'splitDepth',
          r.leanBottom > RULE.splitLean.limit && 'splitLean',
        ],
        detail: (r) => `ברך קדמית בנקודה הנמוכה: ${deg(r.minKnee)}, נטייה: ${deg(r.leanBottom)}`,
      });
    case 'bridge':
      return def({
        view: 'side',
        need: ['s', 'h', 'k'],
        rest: 'low',
        enter: 155,
        back: 140,
        ready: (j) => horiz(j.s, j.h) < 45 && ang(j.h, j.k, j.a) < 140 && ang(j.s, j.h, j.k) < 150,
        metric: (j) => ang(j.s, j.h, j.k),
        start: () => ({ maxHip: 0 }),
        frame: (j, r) => {
          r.maxHip = Math.max(r.maxHip, ang(j.s, j.h, j.k));
        },
        judge: (r) => [r.maxHip < RULE.bridgeTop.limit && 'bridgeTop'],
        detail: (r) => `ירך בשיא: ${deg(r.maxHip)}`,
      });
    case 'press':
      return def({
        view: 'side',
        need: ['s', 'e', 'w', 'h'],
        rest: 'low',
        enter: 140,
        back: 100,
        ready: (j) => elbow(j) < 100,
        metric: elbow,
        start: () => ({ maxElbow: 0, archRun: 0, arch: false, maxBack: 0 }),
        frame: (j, r) => {
          r.maxElbow = Math.max(r.maxElbow, elbow(j));
          const b = archBack(j);
          r.maxBack = Math.max(r.maxBack, b);
          r.archRun = streak(r.archRun, b > RULE.arch.limit);
          if (r.archRun >= RUN_FRAMES) r.arch = true;
        },
        live: (r) => [r.arch && 'arch'],
        judge: (r) => [r.arch && 'arch', r.maxElbow < RULE.lockout.limit && 'lockout'],
        detail: (r) => `מרפק בשיא: ${deg(r.maxElbow)}, נטייה אחורה: ${deg(r.maxBack)}`,
      });
    case 'bench': {
      // Hip lift is measured against where the hips lay before the set.
      let base: number | null = null;
      return def({
        view: 'side',
        need: ['s', 'e', 'w', 'h'],
        rest: 'high',
        enter: 120,
        back: 150,
        ready: (j) => {
          const isReady = elbow(j) > STRAIGHT && horiz(j.s, j.h) < 58 && j.w.y < j.s.y;
          if (isReady) base = base == null ? j.h.y : base * 0.8 + j.h.y * 0.2;
          return isReady;
        },
        metric: elbow,
        start: (_j, _peak, descentStartAt) => ({
          minElbow: 180,
          t0: descentStartAt ?? null,
          tMin: 0,
          upRun: 0,
          up: false,
        }),
        frame: (j, r, t, v) => {
          lowering(j, r, t, v);
          const lift = (((base ?? j.h.y) - j.h.y) * H) / (dist(j.s, j.h) || 1);
          r.upRun = streak(r.upRun, lift > RULE.hipUp.limit);
          if (r.upRun >= RUN_FRAMES) r.up = true;
        },
        live: (r) => [r.up && 'hipUp'],
        judge: (r) => [
          r.minElbow < 110 && dropSec(r) < RULE.dropFast.limit && 'dropFast',
          r.up && 'hipUp',
        ],
        detail: (r) =>
          `מרפק בנקודה הנמוכה: ${deg(r.minElbow)}, הורדה: ${dropSec(r).toFixed(1)} שנ׳`,
      });
    }
    case 'bentrow':
      return def({
        view: 'side',
        need: ['s', 'e', 'w', 'h'],
        rest: 'high',
        enter: 130,
        back: 155,
        ready: (j) => lean(j.s, j.h) > 30 && elbow(j) > 150 && j.w.y > j.s.y,
        metric: elbow,
        start: () => ({ minElbow: 180, torso: newSpan() }),
        frame: (j, r) => {
          r.minElbow = Math.min(r.minElbow, elbow(j));
          widen(r.torso, tilt(j));
        },
        live: (r) => [spread(r.torso) > RULE.torsoRise.limit && 'torsoRise'],
        judge: (r) => [
          spread(r.torso) > RULE.torsoRise.limit && 'torsoRise',
          r.minElbow > RULE.rowShort.limit && 'rowShort',
        ],
        detail: (r) => `מרפק בשיא: ${deg(r.minElbow)}, תזוזת גב: ${deg(spread(r.torso))}`,
      });
    case 'kb': {
      // Counted by wrist height: down between the legs, up to the chest = one.
      const lift = (j: Joints) => ((j.s.y - j.w.y) * H) / (dist(j.s, j.e) + dist(j.e, j.w) || 1);
      return def({
        view: 'side',
        need: ['s', 'e', 'w', 'h', 'k', 'a'],
        rest: 'high',
        enter: -0.6,
        back: -0.25,
        ready: () => true,
        metric: lift,
        start: () => ({ minKnee: 180, hip: 180 }),
        frame: (j, r) => {
          r.minKnee = Math.min(r.minKnee, ang(j.h, j.k, j.a));
          r.hip = ang(j.s, j.h, j.k);
        },
        fast: true,
        turn: 0.1,
        judge: (r) => [
          r.minKnee < RULE.squatty.limit && 'squatty',
          r.hip < RULE.kbArms.limit && 'kbArms',
        ],
        detail: (r) => `ברך בנקודה הנמוכה: ${deg(r.minKnee)}, ירך כשהקטלבל בחזה: ${deg(r.hip)}`,
      });
    }
    case 'slrdl':
      return def({
        view: 'side',
        need: ['s', 'h', 'k', 'a'],
        both: ['h', 'k', 'a'],
        rest: 'low',
        enter: 35,
        back: 15,
        ready: (j) => lean(j.s, j.h) < 15 && ang(j.h, j.front.k, j.front.a) > 150,
        metric: (j) => lean(j.s, j.h),
        start: () => ({ maxLean: 0, gap: 0, line: 180 }),
        frame: (j, r) => {
          const l = lean(j.s, j.h);
          if (l < r.maxLean) return;
          r.maxLean = l;
          r.gap = (Math.abs(j.front.h.y - j.back.h.y) * H) / (dist(j.s, j.h) || 1);
          r.line = ang(j.s, j.h, j.back.a);
        },
        judge: (r) => [
          r.gap > RULE.hipOpen.limit && 'hipOpen',
          r.line < RULE.seesaw.limit && 'seesaw',
        ],
        detail: (r) => `נטייה: ${deg(r.maxLean)}, רגל אחורית וגב: ${deg(r.line)}`,
      });
    case 'hangraise':
      return def({
        view: 'side',
        need: ['s', 'w', 'h', 'k'],
        rest: 'high',
        enter: 140,
        back: 160,
        ready: (j) => j.w.y < j.s.y && ang(j.s, j.h, j.k) > 160,
        metric: (j) => ang(j.s, j.h, j.k),
        start: () => ({ minHip: 180, torso: newSpan() }),
        frame: (j, r) => {
          r.minHip = Math.min(r.minHip, ang(j.s, j.h, j.k));
          widen(r.torso, tilt(j));
        },
        live: (r) => [spread(r.torso) > RULE.hangSwing.limit && 'hangSwing'],
        judge: (r) => [
          r.minHip > RULE.hangHalf.limit && 'hangHalf',
          spread(r.torso) > RULE.hangSwing.limit && 'hangSwing',
        ],
        detail: (r) => `זווית רגליים–גו בשיא: ${deg(r.minHip)}, נדנוד: ${deg(spread(r.torso))}`,
      });
    case 'upright':
      return def({
        view: 'front',
        need: ['s', 'e', 'w', 'h'],
        rest: 'low',
        enter: -0.5,
        back: -0.8,
        ready: (j) => armLift(j) < -0.8,
        metric: armLift,
        start: () => ({ elbowUp: -1, highRun: 0, high: false }),
        frame: (j, r) => {
          // Positive: elbow above the shoulder, in upper-arm lengths.
          const up = Math.max(
            ...[j.l, j.r].map((x) => ((x.s.y - x.e.y) * H) / (dist(x.s, x.e) || 1))
          );
          r.elbowUp = Math.max(r.elbowUp, up);
          r.highRun = streak(r.highRun, up > RULE.elbowHigh.limit);
          if (r.highRun >= RUN_FRAMES) r.high = true;
        },
        live: (r) => [r.high && 'elbowHigh'],
        turn: 0.1,
        judge: (r) => [r.high && 'elbowHigh'],
        detail: (r) =>
          `מרפק בשיא: ${pct(Math.abs(r.elbowUp))} מאורך הזרוע ${r.elbowUp > 0 ? 'מעל' : 'מתחת ל'}כתף`,
      });
    case 'fly': {
      // The arm opens toward the camera and looks shorter: measure height in
      // the arm length taken before the set.
      let arm: number | null = null;
      const lift = (j: Joints) => ((j.s.y - j.w.y) * H) / (arm || 1);
      return def({
        view: 'side',
        need: ['s', 'e', 'w', 'h'],
        rest: 'low',
        enter: -0.5,
        back: -0.8,
        ready: (j) => {
          const a = dist(j.s, j.e) + dist(j.e, j.w);
          const refArm = arm ?? a;
          const liftNow = ((j.s.y - j.w.y) * H) / (refArm || 1);
          const isReady = lean(j.s, j.h) > 45 && liftNow < -0.8;
          if (isReady) arm = arm == null ? a : arm * 0.8 + a * 0.2;
          return isReady;
        },
        metric: lift,
        start: () => ({ top: -1, torso: newSpan() }),
        frame: (j, r) => {
          r.top = Math.max(r.top, lift(j));
          widen(r.torso, tilt(j));
        },
        live: (r) => [spread(r.torso) > RULE.torsoRise.limit && 'torsoRise'],
        turn: 0.1,
        judge: (r) => [
          spread(r.torso) > RULE.torsoRise.limit && 'torsoRise',
          r.top < -RULE.flyLow.limit && 'flyLow',
        ],
        detail: (r) => `בשיא: היד ${pct(-r.top)} מאורכה מתחת לכתף`,
      });
    }
    case 'kickback':
      return def({
        view: 'side',
        need: ['s', 'e', 'w', 'h'],
        rest: 'low',
        enter: 130,
        back: 105,
        ready: (j) => elbow(j) < 105 && lean(j.s, j.h) > 45,
        metric: elbow,
        start: () => ({ maxElbow: 0, arm: newSpan() }),
        frame: (j, r) => {
          r.maxElbow = Math.max(r.maxElbow, elbow(j));
          widen(r.arm, armDir(j));
        },
        live: (r) => [spread(r.arm) > RULE.armSwing.limit && 'armSwing'],
        judge: (r) => [
          spread(r.arm) > RULE.armSwing.limit && 'armSwing',
          r.maxElbow < RULE.kickShort.limit && 'kickShort',
        ],
        detail: (r) => `מרפק בשיא היישור: ${deg(r.maxElbow)}, תזוזת זרוע: ${deg(spread(r.arm))}`,
      });
    case 'skull':
      return def({
        view: 'side',
        need: ['s', 'e', 'w', 'h'],
        rest: 'high',
        enter: 120,
        back: 155,
        ready: (j) => elbow(j) > STRAIGHT + 5 && horiz(j.s, j.h) < 48 && j.w.y < j.s.y,
        metric: elbow,
        start: (_j, _peak, descentStartAt) => ({
          minElbow: 180,
          t0: descentStartAt ?? null,
          tMin: 0,
          arm: newSpan(),
        }),
        frame: (j, r, t, v) => {
          lowering(j, r, t, v);
          widen(r.arm, armDir(j));
        },
        live: (r) => [spread(r.arm) > RULE.armSwing.limit && 'armSwing'],
        judge: (r) => [
          spread(r.arm) > RULE.armSwing.limit && 'armSwing',
          r.minElbow < 110 && dropSec(r) < RULE.dropFast.limit && 'dropFast',
        ],
        detail: (r) => `מרפק בנקודה הנמוכה: ${deg(r.minElbow)}, תזוזת זרוע: ${deg(spread(r.arm))}`,
      });
    case 'curl':
      // Counted from any angle; swing and elbow drift are judged side-on only.
      return def({
        view: 'side',
        need: ['s', 'e', 'w', 'h'],
        rest: 'high',
        enter: 120,
        back: 150,
        ready: (j) => elbow(j) > STRAIGHT && lean(j.s, j.h) < 20,
        metric: elbow,
        start: () => ({
          minElbow: 180,
          lo: Number.POSITIVE_INFINITY,
          hi: Number.NEGATIVE_INFINITY,
          driftRun: 0,
          drift: false,
        }),
        frame: (j, r) => {
          r.minElbow = Math.min(r.minElbow, elbow(j));
          const t = tilt(j);
          r.lo = Math.min(r.lo, t);
          r.hi = Math.max(r.hi, t);
          r.driftRun = streak(r.driftRun, lean(j.e, j.s) > RULE.elbowDrift.limit);
          if (r.driftRun >= RUN_FRAMES) r.drift = true;
        },
        amount: (r) => r.hi - r.lo,
        live: (r) => (ctx.side() ? [swung(r.hi - r.lo) && 'swing', r.drift && 'elbowDrift'] : []),
        judge: (r) => (ctx.side() ? [swung(r.hi - r.lo) && 'swing', r.drift && 'elbowDrift'] : []),
        detail: (r) =>
          ctx.side()
            ? `מרפק בשיא: ${deg(r.minElbow)}, תנודת גוף: ${deg(r.hi - r.lo)}`
            : `מרפק בשיא: ${deg(r.minElbow)}`,
      });
    case 'dip':
      return def({
        view: 'side',
        need: ['s', 'e', 'w', 'h'],
        rest: 'high',
        enter: 130,
        back: 155,
        ready: (j) => elbow(j) > 155 && j.w.y > j.s.y,
        metric: elbow,
        start: () => ({ minElbow: 180, deepRun: 0, deep: false }),
        frame: (j, r) => {
          r.minElbow = Math.min(r.minElbow, elbow(j));
          r.deepRun = streak(
            r.deepRun,
            ((j.s.y - j.e.y) * H) / (dist(j.s, j.e) || 1) > RULE.dipDeep.limit
          );
          if (r.deepRun >= RUN_FRAMES) r.deep = true;
        },
        live: (r) => [r.deep && 'dipDeep'],
        judge: (r) => [r.deep && 'dipDeep'],
        detail: (r) => `מרפק בנקודה הנמוכה: ${deg(r.minElbow)}`,
      });
    case 'overhead':
      return def({
        view: 'side',
        need: ['s', 'e', 'w', 'h'],
        rest: 'high',
        enter: 110,
        back: 150,
        ready: (j) => elbow(j) > STRAIGHT && j.w.y < j.s.y && j.e.y < j.s.y,
        metric: elbow,
        start: () => ({ minElbow: 180, archRun: 0, arch: false, fwdRun: 0, fwd: false }),
        frame: (j, r) => {
          r.minElbow = Math.min(r.minElbow, elbow(j));
          r.archRun = streak(r.archRun, archBack(j) > RULE.arch.limit);
          if (r.archRun >= RUN_FRAMES) r.arch = true;
          r.fwdRun = streak(r.fwdRun, lean(j.e, j.s) > RULE.armFwd.limit);
          if (r.fwdRun >= RUN_FRAMES) r.fwd = true;
        },
        live: (r) => [r.arch && 'arch', r.fwd && 'armFwd'],
        judge: (r) => [r.arch && 'arch', r.fwd && 'armFwd'],
        detail: (r) => `מרפק בנקודה הנמוכה: ${deg(r.minElbow)}`,
      });
    case 'row':
      return def({
        view: 'side',
        need: ['s', 'e', 'w', 'h', 'a'],
        rest: 'high',
        enter: 130,
        back: 155,
        ready: (j) => elbow(j) > 150 && horiz(j.s, j.a) < 50 && j.w.y < j.s.y,
        metric: elbow,
        start: () => ({ minElbow: 180, sagRun: 0, sag: false }),
        frame: (j, r) => {
          r.minElbow = Math.min(r.minElbow, elbow(j));
          r.sagRun = streak(r.sagRun, line(j.s, j.h, j.a) > RULE.sag.limit);
          if (r.sagRun >= RUN_FRAMES) r.sag = true;
        },
        live: (r) => [r.sag && 'sag'],
        judge: (r) => [r.sag && 'sag', r.minElbow > RULE.rowTop.limit && 'rowTop'],
        detail: (r) => `מרפק בשיא: ${deg(r.minElbow)}`,
      });
    case 'calf': {
      // Heel height over the toe, in leg lengths, against the standing start.
      let base: number | null = null;
      const lift = (j: Joints) =>
        ((j.toe.y - j.heel.y) * H) / (dist(j.h, j.k) + dist(j.k, j.a) || 1);
      return def({
        view: 'side',
        need: ['h', 'k', 'a', 'heel', 'toe'],
        rest: 'low',
        enter: 0.025,
        back: 0.012,
        ready: (j) => {
          const straight = ang(j.h, j.k, j.a) > 160;
          if (!straight) return false;
          const v = lift(j);
          const still = base != null && Math.abs(v - base) < 0.01;
          base = base == null ? v : base * 0.8 + v * 0.2;
          return still;
        },
        metric: (j) => lift(j) - (base ?? 0),
        start: () => ({ max: 0 }),
        frame: (j, r) => {
          r.max = Math.max(r.max, lift(j) - (base ?? 0));
        },
        turn: 0.01,
        judge: (r) => [r.max < RULE.calfLow.limit && 'calfLow'],
        detail: (r) => `עקב עלה ${pct(r.max)} מאורך הרגל`,
      });
    }
    case 'legraise':
      return def({
        view: 'side',
        need: ['s', 'h', 'k', 'a'],
        rest: 'high',
        enter: 140,
        back: 160,
        ready: (j) => horiz(j.s, j.a) < 25 && ang(j.s, j.h, j.a) > 160,
        metric: (j) => ang(j.s, j.h, j.a),
        start: () => ({ minHip: 180, bendRun: 0, bend: false }),
        frame: (j, r) => {
          r.minHip = Math.min(r.minHip, ang(j.s, j.h, j.a));
          r.bendRun = streak(r.bendRun, ang(j.h, j.k, j.a) < RULE.legBend.limit);
          if (r.bendRun >= RUN_FRAMES) r.bend = true;
        },
        live: (r) => [r.bend && 'legBend'],
        judge: (r) => [r.minHip > RULE.legLow.limit && 'legLow', r.bend && 'legBend'],
        detail: (r) => `זווית רגליים–גו בשיא: ${deg(r.minHip)}`,
      });
    case 'pullup':
      return def({
        view: 'front',
        need: ['s', 'e', 'w'],
        head: true,
        rest: 'high',
        enter: 110,
        back: 130,
        ready: (j) => elbows(j) > STRAIGHT && j.l.w.y < j.nose.y && j.r.w.y < j.nose.y,
        metric: elbows,
        // `peak`: how straight the arms got while hanging before this pull.
        start: (_j, peak) => ({ from: peak ?? 180, over: Number.POSITIVE_INFINITY, minElbow: 180 }),
        frame: (j, r) => {
          r.minElbow = Math.min(r.minElbow, elbows(j));
          // Negative: the mouth is above the hands.
          r.over = Math.min(r.over, (j.mouth.y - (j.l.w.y + j.r.w.y) / 2) * H);
        },
        judge: (r) => [
          r.over > RULE.chinUp.limit && 'chinUp',
          r.from < RULE.hangLow.limit && 'hangLow',
        ],
        detail: (r) => `מרפקים בשיא: ${deg(r.minElbow)}, לפני המשיכה: ${deg(r.from)}`,
      });
    case 'jacks':
      return def({
        view: 'front',
        need: ['s', 'e', 'w', 'h', 'a'],
        rest: 'low',
        enter: 0.2,
        back: -0.4,
        ready: (j) => armLift(j) < -0.6,
        metric: armLift,
        start: () => ({ feet: 0, lift: -1 }),
        frame: (j, r) => {
          r.feet = Math.max(r.feet, (Math.abs(j.l.a.x - j.r.a.x) * W) / (dist(j.l.s, j.r.s) || 1));
          r.lift = Math.max(r.lift, armLift(j));
        },
        fast: true,
        turn: 0.1,
        judge: (r) => [
          r.feet < RULE.feetOut.limit && 'feetOut',
          r.lift < RULE.armsUp.limit && 'armsUp',
        ],
        detail: (r) => `רגליים: פי ${r.feet.toFixed(1)} מרוחב הכתפיים, ידיים: ${pct(r.lift)}`,
      });
    case 'lateral': {
      // Front view: the bent leg's thigh points at the camera, so knee angle is
      // unreliable — count by how far the hips sink instead. The bent leg is
      // the one whose ankle is nearer the hip midline.
      let base: { y: number; leg: number; torso: number } | null = null;
      const mid = (j: Joints) => ({ x: (j.l.h.x + j.r.h.x) / 2, y: (j.l.h.y + j.r.h.y) / 2 });
      const torso = (j: Joints) =>
        Math.hypot(
          ((j.l.s.x + j.r.s.x - j.l.h.x - j.r.h.x) / 2) * W,
          ((j.l.s.y + j.r.s.y - j.l.h.y - j.r.h.y) / 2) * H
        );
      const leg = (x: SideJoints) => dist(x.h, x.k) + dist(x.k, x.a);
      return def({
        view: 'front',
        need: ['s', 'h', 'k', 'a'],
        rest: 'low',
        enter: 0.2,
        back: 0.08,
        ready: (j) => {
          const isReady = Math.min(ang(j.l.h, j.l.k, j.l.a), ang(j.r.h, j.r.k, j.r.a)) > 155;
          if (isReady) {
            const now = { y: mid(j).y, leg: (leg(j.l) + leg(j.r)) / 2, torso: torso(j) };
            base =
              base == null
                ? now
                : {
                    y: base.y * 0.8 + now.y * 0.2,
                    leg: base.leg * 0.8 + now.leg * 0.2,
                    torso: base.torso * 0.8 + now.torso * 0.2,
                  };
          }
          return isReady;
        },
        metric: (j) => ((mid(j).y - (base?.y ?? 0)) * H) / (base?.leg || 1),
        start: () => ({ drop: 0, torso: 1, inward: 0 }),
        frame: (j, r) => {
          const m = mid(j);
          const d = ((m.y - (base?.y ?? 0)) * H) / (base?.leg || 1);
          if (d < r.drop) return;
          const bent = Math.abs(j.l.a.x - m.x) < Math.abs(j.r.a.x - m.x) ? j.l : j.r;
          r.drop = d;
          r.torso = torso(j) / (base?.torso || 1);
          r.inward =
            ((Math.abs(bent.a.x - m.x) - Math.abs(bent.k.x - m.x)) * W) /
            (dist(bent.k, bent.a) || 1);
        },
        turn: 0.05,
        judge: (r) => [
          r.inward > RULE.sideKnee.limit && 'sideKnee',
          r.torso < RULE.sideLean.limit && 'sideLean',
        ],
        detail: (r) => `אגן ירד ${pct(r.drop)} מאורך הרגל, גובה הגו: ${pct(r.torso)}`,
      });
    }
    case 'pulldown':
      return def({
        view: 'side',
        need: ['s', 'e', 'w', 'h'],
        rest: 'high',
        enter: 130,
        back: 150,
        target: RULE.pullShort.limit,
        ready: (j) => elbow(j) > STRAIGHT && j.w.y < j.s.y && lean(j.s, j.h) < 40,
        metric: elbow,
        start: () => ({ minElbow: 180, maxLean: 0, leanRun: 0, leanBad: false }),
        frame: (j, r) => {
          r.minElbow = Math.min(r.minElbow, elbow(j));
          const l = lean(j.s, j.h);
          r.maxLean = Math.max(r.maxLean, l);
          r.leanRun = streak(r.leanRun, l > RULE.pullLean.limit);
          if (r.leanRun >= RUN_FRAMES) r.leanBad = true;
        },
        live: (r) => [r.leanBad && 'pullLean'],
        judge: (r) => [r.leanBad && 'pullLean', r.minElbow > RULE.pullShort.limit && 'pullShort'],
        detail: (r) => `מרפק בשיא: ${deg(r.minElbow)}, נטייה: ${deg(r.maxLean)}`,
      });
    case 'cablerow':
      return def({
        view: 'side',
        need: ['s', 'e', 'w', 'h'],
        rest: 'high',
        enter: 130,
        back: 150,
        target: RULE.cableRowShort.limit,
        ready: (j) => elbow(j) > STRAIGHT && lean(j.s, j.h) < 35,
        metric: elbow,
        start: () => ({ minElbow: 180, torso: newSpan() }),
        frame: (j, r) => {
          r.minElbow = Math.min(r.minElbow, elbow(j));
          widen(r.torso, tilt(j));
        },
        live: (r) => [spread(r.torso) > RULE.rowLean.limit && 'rowLean'],
        judge: (r) => [
          spread(r.torso) > RULE.rowLean.limit && 'rowLean',
          r.minElbow > RULE.cableRowShort.limit && 'cableRowShort',
        ],
        detail: (r) => `מרפק בשיא: ${deg(r.minElbow)}, תזוזת גו: ${deg(spread(r.torso))}`,
      });
    case 'pushdown':
      return def({
        view: 'side',
        need: ['s', 'e', 'w'],
        rest: 'low',
        enter: 125,
        back: 105,
        ready: (j) => elbow(j) < 110 && j.e.y > j.s.y,
        metric: elbow,
        start: () => ({ maxElbow: 0, maxDrift: 0, driftRun: 0, drift: false }),
        frame: (j, r) => {
          r.maxElbow = Math.max(r.maxElbow, elbow(j));
          const drift = lean(j.e, j.s);
          r.maxDrift = Math.max(r.maxDrift, drift);
          r.driftRun = streak(r.driftRun, drift > RULE.pushElbow.limit);
          if (r.driftRun >= RUN_FRAMES) r.drift = true;
        },
        live: (r) => [r.drift && 'pushElbow'],
        judge: (r) => [r.drift && 'pushElbow', r.maxElbow < RULE.pushShort.limit && 'pushShort'],
        detail: (r) => `מרפק בשיא היישור: ${deg(r.maxElbow)}, סטיית מרפק: ${deg(r.maxDrift)}`,
      });
    case 'facepull':
      return def({
        view: 'side',
        need: ['s', 'e', 'w'],
        rest: 'high',
        enter: 130,
        back: 150,
        target: RULE.faceShort.limit,
        ready: (j) => elbow(j) > STRAIGHT,
        metric: elbow,
        start: () => ({ minElbow: 180, maxDrop: 0, lowRun: 0, low: false }),
        frame: (j, r) => {
          r.minElbow = Math.min(r.minElbow, elbow(j));
          const drop = ((j.e.y - j.s.y) * H) / (dist(j.s, j.e) || 1);
          r.maxDrop = Math.max(r.maxDrop, drop);
          r.lowRun = streak(r.lowRun, drop > RULE.faceLow.limit);
          if (r.lowRun >= RUN_FRAMES) r.low = true;
        },
        live: (r) => [r.low && 'faceLow'],
        judge: (r) => [r.low && 'faceLow', r.minElbow > RULE.faceShort.limit && 'faceShort'],
        detail: (r) => `מרפק בשיא: ${deg(r.minElbow)}`,
      });
    case 'chestfly': {
      const wristGap = (j: Joints) => (Math.abs(j.l.w.x - j.r.w.x) * W) / (dist(j.l.s, j.r.s) || 1);
      return def({
        view: 'front',
        need: ['s', 'e', 'w'],
        rest: 'high',
        enter: 1.5,
        back: 1.9,
        turn: 0.15,
        target: RULE.flyShort.limit,
        ready: (j) => wristGap(j) > 1.8 && elbows(j) > 100,
        metric: wristGap,
        start: () => ({
          minGap: Number.POSITIVE_INFINITY,
          minElbow: 180,
          bendRun: 0,
          bend: false,
        }),
        frame: (j, r) => {
          r.minGap = Math.min(r.minGap, wristGap(j));
          const el = Math.min(ang(j.l.s, j.l.e, j.l.w), ang(j.r.s, j.r.e, j.r.w));
          r.minElbow = Math.min(r.minElbow, el);
          r.bendRun = streak(r.bendRun, el < RULE.flyBend.limit);
          if (r.bendRun >= RUN_FRAMES) r.bend = true;
        },
        live: (r) => [r.bend && 'flyBend'],
        judge: (r) => [r.bend && 'flyBend', r.minGap > RULE.flyShort.limit && 'flyShort'],
        detail: (r) =>
          `מרחק ידיים בשיא: ${pct(Number.isFinite(r.minGap) ? r.minGap : 1)} מרוחב הכתפיים, מרפק: ${deg(r.minElbow)}`,
      });
    }
    case 'legpress': {
      const knee = (j: Joints) => ang(j.h, j.k, j.a);
      return def({
        view: 'side',
        need: ['h', 'k', 'a'],
        rest: 'high',
        enter: 130,
        back: 155,
        target: RULE.legShallow.limit,
        ready: (j) => knee(j) > 140,
        metric: knee,
        start: (j, peak) => ({ minKnee: 180, topKnee: peak ?? knee(j), lockRun: 0, lock: false }),
        frame: (j, r) => {
          const kn = knee(j);
          r.minKnee = Math.min(r.minKnee, kn);
          r.topKnee = Math.max(r.topKnee, kn);
          r.lockRun = streak(r.lockRun, kn > RULE.legLock.limit);
          if (r.lockRun >= RUN_FRAMES) r.lock = true;
        },
        live: (r) => [r.lock && 'legLock'],
        judge: (r) => [
          r.minKnee > RULE.legShallow.limit && 'legShallow',
          (r.lock || r.topKnee > RULE.legLock.limit) && 'legLock',
        ],
        detail: (r) => `ברך בנקודה העמוקה: ${deg(r.minKnee)}, בשיא הדחיפה: ${deg(r.topKnee)}`,
      });
    }
    case 'legext': {
      const knee = (j: Joints) => ang(j.h, j.k, j.a);
      return def({
        view: 'side',
        need: ['h', 'k', 'a'],
        rest: 'low',
        enter: 125,
        back: 110,
        ready: (j) => knee(j) < 115,
        metric: knee,
        start: () => ({ maxKnee: 0 }),
        frame: (j, r) => {
          r.maxKnee = Math.max(r.maxKnee, knee(j));
        },
        judge: (r) => [r.maxKnee < RULE.extShort.limit && 'extShort'],
        detail: (r) => `ברך בשיא הפשיטה: ${deg(r.maxKnee)}`,
      });
    }
    case 'legcurl': {
      let baseHipY: number | null = null;
      const knee = (j: Joints) => ang(j.h, j.k, j.a);
      return def({
        view: 'side',
        need: ['s', 'h', 'k', 'a'],
        rest: 'high',
        enter: 125,
        back: 145,
        target: RULE.curlShort.limit,
        ready: (j) => {
          const isReady = knee(j) > 135;
          if (isReady) baseHipY = baseHipY == null ? j.h.y : baseHipY * 0.8 + j.h.y * 0.2;
          return isReady;
        },
        metric: knee,
        start: () => ({ minKnee: 180, hipRun: 0, hipBad: false }),
        frame: (j, r) => {
          r.minKnee = Math.min(r.minKnee, knee(j));
          const hipLift = (((baseHipY ?? j.h.y) - j.h.y) * H) / (dist(j.s, j.h) || 1);
          r.hipRun = streak(r.hipRun, hipLift > RULE.curlHip.limit);
          if (r.hipRun >= RUN_FRAMES) r.hipBad = true;
        },
        live: (r) => [r.hipBad && 'curlHip'],
        judge: (r) => [r.hipBad && 'curlHip', r.minKnee > RULE.curlShort.limit && 'curlShort'],
        detail: (r) => `ברך בשיא הכפיפה: ${deg(r.minKnee)}`,
      });
    }
    case 'crunch': {
      const hip = (j: Joints) => ang(j.s, j.h, j.k);
      return def({
        view: 'side',
        need: ['s', 'h', 'k'],
        rest: 'high',
        enter: 130,
        back: 142,
        target: RULE.crunchShort.limit,
        ready: (j) => hip(j) > 135,
        metric: hip,
        start: (j) => ({ minHip: hip(j), hipNow: hip(j), tMin: 0, tLast: 0 }),
        frame: (j, r, t) => {
          const h = hip(j);
          r.hipNow = h;
          r.tLast = t;
          if (h < r.minHip) {
            r.minHip = h;
            r.tMin = t;
          }
        },
        judge: (r) => [
          r.minHip > RULE.crunchShort.limit && 'crunchShort',
          r.tMin > 0 &&
            r.hipNow >= 135 &&
            (r.tLast - r.tMin) / 1000 < RULE.crunchFast.limit &&
            'crunchFast',
        ],
        detail: (r) => `זווית גו–ירך בשיא: ${deg(r.minHip)}`,
      });
    }
    default:
      return null;
  }
}
