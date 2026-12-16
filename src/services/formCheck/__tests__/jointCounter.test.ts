import { describe, expect, it } from 'vitest';
import type { Landmark } from '../geometry';
import { COUNT_JOINT, type CountJoint, createJointCounter } from '../jointCounter';
import { KIND_SETUP } from '../moves';
import type { MoveKind } from '../rules';
import { presses, worldWithElbow } from './syntheticPose';

const FRAME_MS = 33;

/** Image landmarks: the left arm well seen, the right arm hidden. */
const image = (leftVis = 0.95, rightVis = 0.2): Landmark[] =>
  Array.from({ length: 33 }, (_, i) => ({
    x: 0.5,
    y: 0.5,
    visibility: [11, 13, 15].includes(i) ? leftVis : [12, 14, 16].includes(i) ? rightVis : 0.9,
  }));

function play(spec: CountJoint, angles: number[], tilt = 0) {
  const c = createJointCounter(spec);
  return angles.filter((deg, i) => c.push(image(), worldWithElbow(deg, tilt), i * FRAME_MS));
}

describe('counting by one joint in 3D', () => {
  const bench: CountJoint = { joint: 'elbow', rest: 'high' };

  it('counts presses from the side', () => {
    expect(play(bench, [...presses(4), 160, 160, 160])).toHaveLength(4);
  });

  it('counts the same presses with the camera at an angle', () => {
    expect(play(bench, [...presses(4), 160, 160, 160], 60)).toHaveLength(4);
  });

  it('ignores fidgeting smaller than a real rep', () => {
    expect(play(bench, [...presses(3, 135), 160, 160])).toHaveLength(0);
  });

  it('ignores a dip too quick to be a rep', () => {
    const quick = Array.from({ length: 8 }, (_, i) => 160 - 80 * Math.sin((Math.PI * i) / 8));
    expect(play(bench, [160, 160, ...quick, 160, 160, 160])).toHaveLength(0);
  });

  it('works for a joint that rests bent (presses overhead from the rack)', () => {
    const overhead: CountJoint = { joint: 'elbow', rest: 'low' };
    const angles = presses(3).map((a) => 240 - a); // 80° racked → 160° locked out
    expect(play(overhead, [...angles, 80, 80, 80])).toHaveLength(3);
  });

  it('needs the joint in view and the 3D skeleton', () => {
    const c = createJointCounter(bench);
    c.push(image(0.2, 0.2), worldWithElbow(150), 0);
    expect(c.seen).toBe(false);
    c.push(image(), null, 33);
    expect(c.seen).toBe(false);
    c.push(image(), worldWithElbow(150), 66);
    expect(c.seen).toBe(true);
    expect(c.value).toBeCloseTo(150, 0);
  });

  it('defines accurate 3D COUNT_JOINT entries for all 43 movement families', () => {
    const allKinds = Object.keys(KIND_SETUP) as MoveKind[];
    expect(allKinds).toHaveLength(43);
    for (const kind of allKinds) {
      expect(COUNT_JOINT[kind]).toBeDefined();
      expect(['high', 'low']).toContain(COUNT_JOINT[kind].rest);
    }
    expect(COUNT_JOINT.pulldown).toEqual({ joint: 'elbow', rest: 'high' });
    expect(COUNT_JOINT.pushdown).toEqual({ joint: 'elbow', rest: 'low' });
    expect(COUNT_JOINT.legpress).toEqual({ joint: 'knee', rest: 'high' });
    expect(COUNT_JOINT.legext).toEqual({ joint: 'knee', rest: 'low' });
    expect(COUNT_JOINT.legcurl).toEqual({ joint: 'knee', rest: 'high' });
    expect(COUNT_JOINT.crunch).toEqual({ joint: 'hip', rest: 'high' });
    expect(COUNT_JOINT.chestfly).toEqual({ joint: 'chest', rest: 'high' });
    expect(COUNT_JOINT.calf).toEqual({ joint: 'ankle', rest: 'low' });
  });

  it('skips degenerate NaN/zero-vector 3D sides and auto-selects the valid visible side', () => {
    const c = createJointCounter(bench);
    // Left side has high 2D visibility (0.95) but collapsed zero 3D vectors; right side is valid (0.75).
    const angles = [...presses(2), 160, 160, 160];
    let reps = 0;
    for (let i = 0; i < angles.length; i++) {
      const deg = angles[i] as number;
      const w = worldWithElbow(deg);
      // Mirror valid elbow onto right side (12, 14, 16) and poison left side (11, 13, 15) with NaN/zero
      const rightSh = w[11]!;
      const rightEl = w[13]!;
      const rightWr = w[15]!;
      w[12] = rightSh;
      w[14] = rightEl;
      w[16] = rightWr;
      w[11] = { x: Number.NaN, y: 0, z: 0 };
      w[13] = { x: 0, y: 0, z: 0 };
      w[15] = { x: 0, y: 0, z: 0 };
      if (c.push(image(0.95, 0.75), w, i * FRAME_MS)) reps += 1;
    }
    expect(reps).toBe(2);
    expect(c.seen).toBe(true);
    expect(c.smoothWorld).not.toBeNull();
  });
});
