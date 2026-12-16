import { describe, expect, it } from 'vitest';
import {
  EXERCISE_GUIDES,
  STICK_BONES,
  STICK_JOINT_KEYS,
  interpolatePhase,
} from '../exerciseGuides';
import { KIND_SETUP, formCheckKindFor } from '../moves';
import { POSE_CONFIDENCE_THRESHOLDS } from '../poseModel';
import {
  FAULT_BONES,
  FAULT_JOINTS,
  FAULT_VECTOR,
  type MoveKind,
  PRIMARY_ANGLE_JOINTS,
  RULE,
  RULES,
} from '../rules';

const ALL_KINDS = Object.keys(KIND_SETUP) as MoveKind[];
const FLAGSHIP_MISTAKE_DEMO_KINDS: readonly MoveKind[] = [
  'squat',
  'deadlift',
  'pushup',
  'plank',
  'bench',
  'press',
  'curl',
  'pullup',
  'pulldown',
  'pushdown',
  'legpress',
  'bentrow',
];

describe('EXERCISE_GUIDES completeness and geometry', () => {
  it('covers 100% of 43 MoveKind families from KIND_SETUP and RULES', () => {
    expect(ALL_KINDS).toHaveLength(43);
    expect(Object.keys(EXERCISE_GUIDES)).toHaveLength(ALL_KINDS.length);
    for (const kind of ALL_KINDS) {
      expect(EXERCISE_GUIDES[kind], `Missing guide for ${kind}`).toBeDefined();
      expect(EXERCISE_GUIDES[kind].kind).toBe(kind);
      expect(EXERCISE_GUIDES[kind].view).toBe(KIND_SETUP[kind].view);
    }
    for (const r of RULES) {
      for (const kind of r.kinds) {
        expect(EXERCISE_GUIDES[kind]).toBeDefined();
      }
    }
  });

  it('has valid Hebrew copy, linked rules, and [0..100] stick-figure coordinates for every MoveKind', () => {
    for (const kind of ALL_KINDS) {
      const g = EXERCISE_GUIDES[kind];
      expect(g.titleHe.trim().length).toBeGreaterThan(1);
      expect(g.targetCue.trim().length).toBeGreaterThan(5);
      // Avoid Unicode math comparison glyphs (≤/≥/</>) that visually mirror in Hebrew RTL.
      expect(g.targetCue, `${kind}.targetCue has bidi-mirrored glyph`).not.toMatch(/[≤≥<>]/);
      expect(['floor', 'waist', 'chest']).toContain(g.phonePlacement.height);
      expect(g.phonePlacement.distanceM.trim().length).toBeGreaterThan(1);
      expect(g.phonePlacement.angleHe.trim().length).toBeGreaterThan(3);
      expect(g.primaryMuscles.length).toBeGreaterThanOrEqual(1);
      expect(g.primaryMuscles.length).toBeLessThanOrEqual(3);
      expect(g.steps).toHaveLength(3);
      for (const step of g.steps) {
        expect(step.trim().length).toBeGreaterThan(10);
        expect(step, `${kind}.step has bidi-mirrored glyph`).not.toMatch(/[≤≥<>]/);
      }

      expect(g.mistakes.length).toBeGreaterThanOrEqual(1);
      for (const id of g.mistakes) {
        expect(RULE[id], `${kind} references unknown rule ${id}`).toBeDefined();
        expect(RULE[id].kinds, `${kind} mistake ${id} does not belong to ${kind}`).toContain(kind);
      }

      expect(g.phases.length).toBeGreaterThanOrEqual(3);
      expect(g.phases.length).toBeLessThanOrEqual(4);
      let hasFocus = false;
      for (const phase of g.phases) {
        expect(phase.labelHe.trim().length).toBeGreaterThan(1);
        for (const key of STICK_JOINT_KEYS) {
          const p = phase.joints[key];
          expect(p, `${kind} missing joint ${key}`).toBeDefined();
          expect(Number.isFinite(p.x)).toBe(true);
          expect(Number.isFinite(p.y)).toBe(true);
          expect(p.x, `${kind}.${key}.x out of [0..100]`).toBeGreaterThanOrEqual(0);
          expect(p.x, `${kind}.${key}.x out of [0..100]`).toBeLessThanOrEqual(100);
          expect(p.y, `${kind}.${key}.y out of [0..100]`).toBeGreaterThanOrEqual(0);
          expect(p.y, `${kind}.${key}.y out of [0..100]`).toBeLessThanOrEqual(100);
        }
        if (phase.focusJoint) {
          hasFocus = true;
          expect(STICK_JOINT_KEYS).toContain(phase.focusJoint);
        }
        if (phase.targetAngleDeg !== undefined) {
          expect(phase.targetAngleDeg).toBeGreaterThan(0);
          expect(phase.targetAngleDeg).toBeLessThanOrEqual(180);
        }
        if (phase.floorY !== undefined) {
          expect(phase.floorY).toBeGreaterThanOrEqual(0);
          expect(phase.floorY).toBeLessThanOrEqual(100);
        }
        if (phase.barLine) {
          for (const v of [
            phase.barLine.x1,
            phase.barLine.y1,
            phase.barLine.x2,
            phase.barLine.y2,
          ]) {
            expect(v).toBeGreaterThanOrEqual(0);
            expect(v).toBeLessThanOrEqual(100);
          }
        }
        if (phase.benchRect) {
          expect(phase.benchRect.x).toBeGreaterThanOrEqual(0);
          expect(phase.benchRect.y).toBeGreaterThanOrEqual(0);
          expect(phase.benchRect.x + phase.benchRect.width).toBeLessThanOrEqual(100);
          expect(phase.benchRect.y + phase.benchRect.height).toBeLessThanOrEqual(100);
        }
      }
      expect(hasFocus, `${kind} should highlight a focusJoint on at least one phase`).toBe(true);
    }
  });

  it('provides handcrafted mistakeDemo animations matching guide phases and rules on all 12 flagship exercises', () => {
    for (const kind of FLAGSHIP_MISTAKE_DEMO_KINDS) {
      const guide = EXERCISE_GUIDES[kind];
      const demo = guide.mistakeDemo;
      expect(demo, `Missing mistakeDemo on flagship ${kind}`).toBeDefined();
      if (!demo) continue;
      expect(RULE[demo.ruleId], `${kind}.mistakeDemo references unknown rule`).toBeDefined();
      expect(
        RULE[demo.ruleId].kinds,
        `${kind}.mistakeDemo rule does not belong to ${kind}`
      ).toContain(kind);
      expect(demo.ruleId).toBe(guide.mistakes[0]);
      expect(demo.labelHe.trim().length).toBeGreaterThan(2);
      expect(demo.labelHe).not.toMatch(/[≤≥<>]/);
      expect(demo.phases.length).toBeGreaterThanOrEqual(3);
      expect(demo.phases.length).toBe(guide.phases.length);
      let hasFocus = false;
      for (const phase of demo.phases) {
        expect(phase.labelHe.trim().length).toBeGreaterThan(1);
        for (const key of STICK_JOINT_KEYS) {
          const p = phase.joints[key];
          expect(Number.isFinite(p.x)).toBe(true);
          expect(Number.isFinite(p.y)).toBe(true);
          expect(p.x, `${kind}.mistakeDemo.${key}.x out of [0..100]`).toBeGreaterThanOrEqual(0);
          expect(p.x, `${kind}.mistakeDemo.${key}.x out of [0..100]`).toBeLessThanOrEqual(100);
          expect(p.y, `${kind}.mistakeDemo.${key}.y out of [0..100]`).toBeGreaterThanOrEqual(0);
          expect(p.y, `${kind}.mistakeDemo.${key}.y out of [0..100]`).toBeLessThanOrEqual(100);
        }
        if (phase.focusJoint) {
          hasFocus = true;
          expect(STICK_JOINT_KEYS).toContain(phase.focusJoint);
        }
        if (phase.barLine) {
          for (const v of [
            phase.barLine.x1,
            phase.barLine.y1,
            phase.barLine.x2,
            phase.barLine.y2,
          ]) {
            expect(v).toBeGreaterThanOrEqual(0);
            expect(v).toBeLessThanOrEqual(100);
          }
        }
        if (phase.benchRect) {
          expect(phase.benchRect.x).toBeGreaterThanOrEqual(0);
          expect(phase.benchRect.y).toBeGreaterThanOrEqual(0);
          expect(phase.benchRect.x + phase.benchRect.width).toBeLessThanOrEqual(100);
          expect(phase.benchRect.y + phase.benchRect.height).toBeLessThanOrEqual(100);
        }
        if (phase.floorY !== undefined) {
          expect(phase.floorY).toBeGreaterThanOrEqual(0);
          expect(phase.floorY).toBeLessThanOrEqual(100);
        }
      }
      expect(hasFocus, `${kind}.mistakeDemo should highlight a focusJoint`).toBe(true);
    }
  });

  it('interpolates keyframes cleanly between phases and defines valid bones', () => {
    for (const [a, b] of STICK_BONES) {
      expect(STICK_JOINT_KEYS).toContain(a);
      expect(STICK_JOINT_KEYS).toContain(b);
    }
    const [p0, p1] = EXERCISE_GUIDES.squat.phases;
    if (!p0 || !p1) throw new Error('missing squat phases');
    expect(interpolatePhase(p0, p1, 0)).toEqual(p0.joints);
    expect(interpolatePhase(p0, p1, 1)).toEqual(p1.joints);
    const mid = interpolatePhase(p0, p1, 0.5);
    expect(mid.hipL.y).toBeCloseTo((p0.joints.hipL.y + p1.joints.hipL.y) / 2, 5);
    // Clamps outside [0..1].
    expect(interpolatePhase(p0, p1, -1)).toEqual(p0.joints);
    expect(interpolatePhase(p0, p1, 2)).toEqual(p1.joints);
  });
});

describe('rules.ts fault joints, bones, and primary protractor triples', () => {
  it('maps every RuleId to valid MediaPipe landmark indices and bones', () => {
    for (const r of RULES) {
      const joints = FAULT_JOINTS[r.id];
      const bones = FAULT_BONES[r.id];
      expect(joints.length).toBeGreaterThanOrEqual(2);
      expect(bones.length).toBeGreaterThanOrEqual(1);
      for (const idx of joints) {
        expect(Number.isInteger(idx)).toBe(true);
        expect(idx).toBeGreaterThanOrEqual(0);
        expect(idx).toBeLessThanOrEqual(32);
      }
      for (const [a, b] of bones) {
        expect(a).toBeGreaterThanOrEqual(0);
        expect(a).toBeLessThanOrEqual(32);
        expect(b).toBeGreaterThanOrEqual(0);
        expect(b).toBeLessThanOrEqual(32);
      }
      const vec = FAULT_VECTOR[r.id];
      expect(vec, `Missing FAULT_VECTOR for ${r.id}`).toBeDefined();
      expect(Math.hypot(vec.dx, vec.dy)).toBeGreaterThan(0.5);
      expect(vec.labelHe.trim().length).toBeGreaterThan(1);
    }
  });

  it('maps every MoveKind to a primary protractor angle triple', () => {
    for (const kind of ALL_KINDS) {
      const p = PRIMARY_ANGLE_JOINTS[kind];
      expect(p.nameHe.trim().length).toBeGreaterThan(1);
      for (const side of [p.left, p.right]) {
        expect(side).toHaveLength(3);
        for (const idx of side) {
          expect(idx).toBeGreaterThanOrEqual(0);
          expect(idx).toBeLessThanOrEqual(32);
        }
      }
    }
  });
});

describe('moves.ts expanded matching and poseModel thresholds', () => {
  it('matches case-insensitive English, newly added catalog lifts, and Hebrew custom names', () => {
    // Case-insensitive & extra whitespace
    expect(formCheckKindFor('  back   squat  ')).toBe('squat');
    expect(formCheckKindFor('סקוואט אחורי | back squat')).toBe('squat');
    // Newly added catalog lifts
    expect(formCheckKindFor("היפ ת'ראסט | Hip Thrust")).toBe('bridge');
    expect(formCheckKindFor("מכרעים / לאנג'ים | Lunges")).toBe('split');
    expect(formCheckKindFor('רגליים למוט | Toes-to-Bar')).toBe('hangraise');
    expect(formCheckKindFor('חתירה ברצועות TRX | TRX Row')).toBe('row');
    expect(formCheckKindFor('פוש פרס | Push Press')).toBe('press');
    // Hebrew custom exercise aliases
    expect(formCheckKindFor('סקוואט')).toBe('squat');
    expect(formCheckKindFor('שכיבות סמיכה')).toBe('pushup');
    expect(formCheckKindFor('פלאנק')).toBe('plank');
    expect(formCheckKindFor('מתח')).toBe('pullup');
    expect(formCheckKindFor('לחיצת חזה')).toBe('bench');
    expect(formCheckKindFor('דדליפט')).toBe('deadlift');
    expect(formCheckKindFor('כפיפות מרפקים')).toBe('curl');
    expect(formCheckKindFor('היפ ת׳ראסט')).toBe('bridge');
    // V4 cables, machines, and isometric holds are now supported
    expect(formCheckKindFor('סקוואט בסמית׳ | Smith Machine Squat')).toBe('squat');
    expect(formCheckKindFor('לחיצת חזה במכונה | Chest Press Machine')).toBe('bench');
    expect(formCheckKindFor('פולי עליון | Lat Pulldown')).toBe('pulldown');
    expect(formCheckKindFor('פשיטת מרפקים בכבל | Tricep Pushdown')).toBe('pushdown');
    expect(formCheckKindFor('לחיצת רגליים | Leg Press')).toBe('legpress');
    expect(formCheckKindFor('ישיבת קיר | Wall Sit')).toBe('wallsit');
    expect(formCheckKindFor('החזקת סירה | Hollow Body Hold')).toBe('hollowhold');
    // Locomotion, cardio, and sports stay excluded
    expect(formCheckKindFor('מכרעים בהליכה | Walking Lunges')).toBeNull();
    expect(formCheckKindFor('ריצה | Running')).toBeNull();
    expect(formCheckKindFor('שחייה | Swimming')).toBeNull();
  });

  it('exports tuned MediaPipe pose confidence thresholds', () => {
    expect(POSE_CONFIDENCE_THRESHOLDS).toEqual({
      minPoseDetectionConfidence: 0.55,
      minPosePresenceConfidence: 0.55,
      minTrackingConfidence: 0.6,
    });
  });
});
