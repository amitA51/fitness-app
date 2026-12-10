// Every movement family gets a full set of frames — standing, bending, back —
// side-on and facing the camera. Synthetic skeletons can't judge each family's
// faults, but this proves no family throws, every event is well-formed, and
// the per-family code paths (ready / metric / frame / judge) actually run.
import { describe, expect, it } from 'vitest';
import { type FormEvent, createAnalyser } from '../analyser';
import type { Landmark } from '../geometry';
import { KIND_SETUP } from '../moves';
import type { MoveKind } from '../rules';
import { STAND, plankPose, sidePose, squatRep } from './syntheticPose';

/** A body facing the camera: shoulders wide, arms moving with `lift` (−1 down, 1 up). */
function frontPose(lift: number, crouch = 0): Landmark[] {
  const pt = (x: number, y: number): Landmark => ({ x, y, visibility: 0.95 });
  const lm: Landmark[] = Array.from({ length: 33 }, () => pt(0.5, 0.5));
  const hipY = 0.6 + crouch * 0.15;
  const set = (side: -1 | 1, ids: number[]) => {
    const [ear, s, e, w, h, k, a, heel, toe] = ids as [
      number,
      number,
      number,
      number,
      number,
      number,
      number,
      number,
      number,
    ];
    const sx = 0.5 + side * 0.12;
    lm[ear] = pt(0.5 + side * 0.04, 0.22);
    lm[s] = pt(sx, 0.32);
    lm[e] = pt(sx + side * 0.06, 0.32 - lift * 0.08 + 0.1);
    lm[w] = pt(sx + side * 0.08, 0.32 - lift * 0.18 + 0.2);
    lm[h] = pt(0.5 + side * 0.08, hipY);
    lm[k] = pt(0.5 + side * (0.09 - crouch * 0.03), hipY + 0.17);
    lm[a] = pt(0.5 + side * 0.1, 0.94);
    lm[heel] = pt(0.5 + side * 0.1, 0.96);
    lm[toe] = pt(0.5 + side * 0.11, 0.97);
  };
  set(-1, [7, 11, 13, 15, 23, 25, 27, 29, 31]);
  set(1, [8, 12, 14, 16, 24, 26, 28, 30, 32]);
  lm[0] = pt(0.5, 0.2);
  lm[9] = pt(0.49, 0.25);
  lm[10] = pt(0.51, 0.25);
  return lm;
}

const KINDS = Object.keys(KIND_SETUP) as MoveKind[];
const FRAME_MS = 33;

function feed(kind: MoveKind, frames: (Landmark[] | null)[]): FormEvent[] {
  const a = createAnalyser({ width: 720, height: 1280, kind });
  const out: FormEvent[] = [];
  let t = 0;
  for (const f of frames) {
    out.push(...a.step(f, t));
    t += FRAME_MS;
  }
  out.push(...a.endSet());
  return out;
}

const sideSequence = (): Landmark[][] => [
  ...Array.from({ length: 30 }, () => sidePose(STAND)),
  ...squatRep({ shin: 40, thigh: 100, torso: 45 }, 40).map((p) => sidePose(p)),
  ...squatRep({ shin: 20, thigh: 50, torso: 60 }, 40).map((p) => sidePose(p)),
];

const frontSequence = (): Landmark[][] => [
  ...Array.from({ length: 30 }, () => frontPose(-1)),
  ...Array.from({ length: 30 }, (_, i) => frontPose(-1 + (2 * i) / 29, i / 29)),
  ...Array.from({ length: 30 }, (_, i) => frontPose(1 - (2 * i) / 29, 1 - i / 29)),
];

describe('every movement family survives real-looking frames', () => {
  for (const kind of KINDS) {
    it(`${kind}: side view, front view, plank and empty frames`, () => {
      const events = [
        ...feed(kind, sideSequence()),
        ...feed(kind, frontSequence()),
        ...feed(kind, [...Array.from({ length: 40 }, () => plankPose(0)), null, null]),
      ];
      for (const e of events) {
        expect(typeof e.type).toBe('string');
        if (e.type === 'rep') {
          expect(e.n).toBeGreaterThan(0);
          expect(e.durationMs).toBeGreaterThanOrEqual(0);
        }
        if (e.type === 'set') expect(e.text.length).toBeGreaterThan(0);
      }
    });
  }
});
