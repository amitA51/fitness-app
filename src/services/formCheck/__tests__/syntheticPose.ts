// Synthetic MediaPipe-style skeletons for the form-check tests: a side-on
// trainee on a 1000×1000 frame, posed by a few joint angles. Real recorded
// landmarks would be better; these keep the state machines honest without
// shipping video in the repo.
import type { Landmark } from '../geometry';

const DEG = Math.PI / 180;
const VIS = 0.95;

export interface SidePose {
  /** Shin forward tilt from vertical (deg). */
  shin: number;
  /** Thigh angle from vertical, rotating backwards (deg). 90 = horizontal. */
  thigh: number;
  /** Torso forward lean from vertical (deg). */
  torso: number;
  /** Heel lift (0–1 image units). */
  heelLift?: number;
}

const pt = (x: number, y: number, visibility = VIS): Landmark => ({ x, y, visibility });

/** A side-on (facing +x) standing/squatting body. */
export function sidePose({ shin, thigh, torso, heelLift = 0 }: SidePose): Landmark[] {
  const LS = 0.2;
  const LT = 0.2;
  const LB = 0.28;
  const ankle = { x: 0.5, y: 0.88 - heelLift };
  const knee = { x: ankle.x + LS * Math.sin(shin * DEG), y: ankle.y - LS * Math.cos(shin * DEG) };
  const hip = { x: knee.x - LT * Math.sin(thigh * DEG), y: knee.y - LT * Math.cos(thigh * DEG) };
  const sh = { x: hip.x + LB * Math.sin(torso * DEG), y: hip.y - LB * Math.cos(torso * DEG) };
  const lm: Landmark[] = Array.from({ length: 33 }, () => pt(0.5, 0.5));
  const side = (
    dx: number,
    ids: {
      ear: number;
      s: number;
      e: number;
      w: number;
      h: number;
      k: number;
      a: number;
      heel: number;
      toe: number;
    }
  ) => {
    lm[ids.s] = pt(sh.x + dx, sh.y);
    lm[ids.e] = pt(sh.x + dx + 0.05, sh.y + 0.12);
    lm[ids.w] = pt(sh.x + dx + 0.12, sh.y + 0.12);
    lm[ids.h] = pt(hip.x + dx, hip.y);
    lm[ids.k] = pt(knee.x + dx, knee.y);
    lm[ids.a] = pt(ankle.x + dx, ankle.y);
    lm[ids.heel] = pt(ankle.x + dx - 0.03, 0.9);
    lm[ids.toe] = pt(ankle.x + dx + 0.06, 0.905);
    lm[ids.ear] = pt(sh.x + dx - 0.01, sh.y - 0.09);
  };
  side(0, { ear: 7, s: 11, e: 13, w: 15, h: 23, k: 25, a: 27, heel: 29, toe: 31 });
  side(0.01, { ear: 8, s: 12, e: 14, w: 16, h: 24, k: 26, a: 28, heel: 30, toe: 32 });
  lm[0] = pt(sh.x + 0.04, sh.y - 0.09); // nose in front of the ear: facing +x
  lm[9] = pt(sh.x + 0.035, sh.y - 0.06);
  lm[10] = pt(sh.x + 0.035, sh.y - 0.06);
  // The heel point follows the ankle when lifted.
  if (heelLift) {
    lm[29] = pt(ankle.x - 0.03, 0.9 - heelLift);
    lm[30] = pt(ankle.x - 0.02, 0.9 - heelLift);
  }
  return lm;
}

export const STAND: SidePose = { shin: 0, thigh: 0, torso: 0 };

/** Frames for one squat rep from standing to `bottom` and back (30 fps). */
export function squatRep(bottom: SidePose, frames = 40): SidePose[] {
  const out: SidePose[] = [];
  for (let i = 0; i <= frames; i++) {
    const d = Math.sin((Math.PI * i) / frames); // 0 → 1 → 0
    out.push({
      shin: bottom.shin * d,
      thigh: bottom.thigh * d,
      torso: bottom.torso * d,
      heelLift: (bottom.heelLift ?? 0) * d,
    });
  }
  return out;
}

/** A side-on plank: shoulder, hip, ankle near-horizontal; `sag` drops the hip. */
export function plankPose(sag = 0): Landmark[] {
  const lm: Landmark[] = Array.from({ length: 33 }, () => pt(0.5, 0.5));
  const y = 0.7;
  const put = (
    dx: number,
    s: number,
    e: number,
    w: number,
    h: number,
    k: number,
    a: number,
    ear: number,
    heel: number,
    toe: number
  ) => {
    lm[s] = pt(0.25 + dx, y);
    lm[e] = pt(0.25 + dx, y + 0.12);
    lm[w] = pt(0.27 + dx, y + 0.2);
    lm[h] = pt(0.5 + dx, y + sag);
    lm[k] = pt(0.62 + dx, y + 0.02 + sag / 2);
    lm[a] = pt(0.75 + dx, y + 0.04);
    lm[ear] = pt(0.2 + dx, y - 0.04);
    lm[heel] = pt(0.77 + dx, y + 0.03);
    lm[toe] = pt(0.76 + dx, y + 0.07);
  };
  put(0, 11, 13, 15, 23, 25, 27, 7, 29, 31);
  put(0.005, 12, 14, 16, 24, 26, 28, 8, 30, 32);
  lm[0] = pt(0.17, y - 0.03);
  return lm;
}
