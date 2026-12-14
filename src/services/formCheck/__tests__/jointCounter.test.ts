import { describe, expect, it } from 'vitest';
import type { Landmark } from '../geometry';
import { type CountJoint, createJointCounter } from '../jointCounter';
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
});
