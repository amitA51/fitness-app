// ============================================================================
// formCheck/geometry — joint maths for the camera form check.
// ----------------------------------------------------------------------------
// Ported from IronM (github.com/thetahealth/ironm, Apache-2.0,
// ironm_agent/web/formcheck.js). Pose landmarks arrive as 0–1 image
// coordinates; every helper rescales by the frame's width/height first, so an
// angle on a 16:9 video is the real-world angle and not the squashed one.
// ============================================================================

/** One MediaPipe landmark: x/y in 0–1 image space, visibility 0–1. */
export interface Landmark {
  readonly x: number;
  readonly y: number;
  readonly visibility: number;
}

export interface Geometry {
  readonly W: number;
  readonly H: number;
  /** Angle at `b` (degrees) between b→a and b→c. */
  ang(a: Landmark, b: Landmark, c: Landmark): number;
  /** Angle of the shoulder→hip line from vertical (degrees, unsigned). */
  lean(sh: Landmark, hip: Landmark): number;
  /** Angle of a→b from horizontal (degrees, unsigned). */
  horiz(a: Landmark, b: Landmark): number;
  /** Pixel distance between two landmarks. */
  dist(a: Landmark, b: Landmark): number;
  /**
   * How far shoulder–hip–ankle is from a straight line (degrees). Positive:
   * the hip sits below the shoulder→ankle line (sagging); negative: above it
   * (piking).
   */
  line(s: Landmark, h: Landmark, a: Landmark): number;
}

const DEG = 180 / Math.PI;

export function createGeometry(W: number, H: number): Geometry {
  const ang = (a: Landmark, b: Landmark, c: Landmark): number => {
    const v1x = (a.x - b.x) * W;
    const v1y = (a.y - b.y) * H;
    const v2x = (c.x - b.x) * W;
    const v2y = (c.y - b.y) * H;
    const d = (v1x * v2x + v1y * v2y) / (Math.hypot(v1x, v1y) * Math.hypot(v2x, v2y) || 1);
    return Math.acos(Math.max(-1, Math.min(1, d))) * DEG;
  };
  const lean = (sh: Landmark, hip: Landmark): number =>
    Math.atan2(Math.abs((sh.x - hip.x) * W), Math.abs((hip.y - sh.y) * H)) * DEG;
  const horiz = (a: Landmark, b: Landmark): number =>
    Math.atan2(Math.abs((a.y - b.y) * H), Math.abs((a.x - b.x) * W)) * DEG;
  const dist = (a: Landmark, b: Landmark): number => Math.hypot((a.x - b.x) * W, (a.y - b.y) * H);
  const line = (s: Landmark, h: Landmark, a: Landmark): number => {
    const sax = (a.x - s.x) * W;
    const say = (a.y - s.y) * H;
    const shx = (h.x - s.x) * W;
    const shy = (h.y - s.y) * H;
    const cross = (sax * shy - say * shx) * (sax < 0 ? -1 : 1);
    return (cross >= 0 ? 1 : -1) * (180 - ang(s, h, a));
  };
  return { W, H, ang, lean, horiz, dist, line };
}

/** MediaPipe Pose (33 points): the joints we read, per body side. */
export const SIDE_INDEX = {
  l: { ear: 7, s: 11, e: 13, w: 15, h: 23, k: 25, a: 27, heel: 29, toe: 31 },
  r: { ear: 8, s: 12, e: 14, w: 16, h: 24, k: 26, a: 28, heel: 30, toe: 32 },
} as const;

export type JointKey = keyof (typeof SIDE_INDEX)['l'];
export type SideJoints = Record<JointKey, Landmark>;

export const NOSE = 0;
export const MOUTH_L = 9;
export const MOUTH_R = 10;
/** Shoulders, hips, knees, ankles — left/right interleaved. */
export const BODY_POINTS = [11, 12, 23, 24, 25, 26, 27, 28] as const;
export const P = { ls: 11, rs: 12, lh: 23, rh: 24, lk: 25, rk: 26, la: 27, ra: 28 } as const;

/** Skeleton segments drawn over the video. */
export const BONES: ReadonlyArray<readonly [number, number]> = [
  [11, 12],
  [11, 23],
  [12, 24],
  [23, 24],
  [11, 13],
  [13, 15],
  [12, 14],
  [14, 16],
  [23, 25],
  [25, 27],
  [24, 26],
  [26, 28],
  [27, 29],
  [29, 31],
  [27, 31],
  [28, 30],
  [30, 32],
  [28, 32],
];

/** Joints that get a dot in the overlay. */
export const DOTS = [11, 12, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32] as const;
